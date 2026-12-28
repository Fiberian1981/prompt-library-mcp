import {
  OAuthServer,
  authenticateHandler,
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthRouter,
  requireBearerAuth,
  type AccessToken,
  type AuthorizationCode,
  type ClientIdMetadataDocument,
  type OAuthClientInformationFull,
  type OAuthClientMetadata,
  type OAuthServerModel,
  type RefreshToken,
} from "mcp-oauth-server";
import Database from "better-sqlite3";
import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { resolveLocale } from "./i18n.js";

const ACCESS_TOKEN_LIFETIME_SECONDS = 15 * 60;
const REFRESH_TOKEN_LIFETIME_SECONDS = 14 * 24 * 60 * 60;
const SESSION_LIFETIME_SECONDS = 12 * 60 * 60;
const SESSION_COOKIE = "__Host-prompt-library-session";
const REQUIRED_SCOPE = "prompt-library";
const authLocale = resolveLocale();

const authMessages = {
  en: {
    envRequired: "{name} is required for the protected HTTP MCP server.",
    weakBootstrapPassword: "PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD must be changed from the example value.",
    httpsRequired: "PROMPT_LIBRARY_PUBLIC_BASE_URL must use HTTPS.", accessRequired: "Sign-in required",
    reopenAuthorization: "Open the authorization request again from your MCP client.", requestRejected: "Request rejected",
    securityFailed: "The security check failed.", accessDenied: "Access denied", invalidCredentials: "Invalid credentials.",
    username: "Username", password: "Password", signIn: "Sign in", confirm: "Confirm",
    signInTitle: "Sign in to Prompt Library", authorizeDescription: "Authorize the MCP client to use your saved prompts.",
    authorize: "Authorize {client}", authorizeClient: "Authorize MCP client", clientAccess: "The client can read and manage prompts in your library.",
  },
  it: {
    envRequired: "{name} è obbligatoria per il server MCP HTTP protetto.",
    weakBootstrapPassword: "PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD deve essere diversa dal valore di esempio.",
    httpsRequired: "PROMPT_LIBRARY_PUBLIC_BASE_URL deve usare HTTPS.", accessRequired: "Accesso richiesto",
    reopenAuthorization: "Apri nuovamente la richiesta di autorizzazione dal client MCP.", requestRejected: "Richiesta rifiutata",
    securityFailed: "La verifica di sicurezza non è riuscita.", accessDenied: "Accesso negato", invalidCredentials: "Credenziali non valide.",
    username: "Utente", password: "Password", signIn: "Accedi", confirm: "Conferma",
    signInTitle: "Accedi a Prompt Library", authorizeDescription: "Autorizza il client MCP a usare i tuoi prompt salvati.",
    authorize: "Autorizza {client}", authorizeClient: "Autorizza client MCP", clientAccess: "Il client potrà leggere e gestire i prompt della tua libreria.",
  },
} as const;

type AuthMessageKey = keyof (typeof authMessages)["en"];

function a(key: AuthMessageKey, values: Record<string, string> = {}): string {
  const template: string = authMessages[authLocale][key];
  return Object.entries(values).reduce(
    (result, [name, value]) => result.replaceAll(`{${name}}`, value),
    template,
  );
}

type OAuthConfiguration = {
  publicBaseUrl: URL;
  publicMcpUrl: URL;
  databasePath: string;
  bootstrapUsername: string;
  bootstrapPassword: string;
  setupToken?: string;
};

type Session = {
  id: string;
  userId: string;
  csrfToken: string;
  expiresAt: number;
};

type AuthenticatedRequest = Request & { promptLibrarySession?: Session };

type User = {
  id: string;
  username: string;
  passwordHash: string;
};

function readRequiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(a("envRequired", { name }));
  }
  return value;
}

export function readOAuthConfiguration(): OAuthConfiguration {
  const publicBaseUrl = new URL(readRequiredEnvironment("PROMPT_LIBRARY_PUBLIC_BASE_URL"));
  if (publicBaseUrl.protocol !== "https:") {
    throw new Error(a("httpsRequired"));
  }
  publicBaseUrl.pathname = publicBaseUrl.pathname.replace(/\/$/, "");

  return {
    publicBaseUrl,
    publicMcpUrl: new URL(applicationPath(publicBaseUrl, "/mcp"), publicBaseUrl),
    databasePath: readRequiredEnvironment("PROMPT_LIBRARY_OAUTH_DATABASE"),
    bootstrapUsername: readRequiredEnvironment("PROMPT_LIBRARY_OAUTH_BOOTSTRAP_USERNAME"),
    bootstrapPassword: readRequiredEnvironment("PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD"),
    setupToken: process.env.PROMPT_LIBRARY_WEB_SETUP === "1"
      ? readRequiredEnvironment("PROMPT_LIBRARY_SETUP_TOKEN") : undefined,
  };
}

function unixTime(value: Date): number {
  return Math.floor(value.getTime() / 1000);
}

function dateFromUnixTime(value: number): Date {
  return new Date(value * 1000);
}

function json<T>(value: T): string {
  return JSON.stringify(value);
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}

// Bearer tokens are stored only as SHA-256 digests, like session identifiers.
function tokenDigest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [algorithm, n, r, p, salt, hash] = stored.split("$");
  if (algorithm !== "scrypt" || !n || !r || !p || !salt || !hash) {
    return false;
  }
  const expected = Buffer.from(hash, "base64url");
  const derived = scryptSync(password, Buffer.from(salt, "base64url"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: 64 * 1024 * 1024,
  });
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function hiddenInputs(values: Record<string, string | undefined>): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value ?? "")}">`)
    .join("\n");
}

function htmlDocument(title: string, content: string): string {
  return `<!doctype html>
<html lang="${authLocale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title><style>
body{margin:0;background:#101010;color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:460px;margin:8vh auto;padding:28px;border:1px solid #303030;border-radius:14px;background:#191919}
h1{font-size:22px;margin:0 0 10px}p{color:#c6c6c6;line-height:1.45}label{display:block;margin:16px 0 6px}input{box-sizing:border-box;width:100%;padding:11px;border:1px solid #555;border-radius:8px;background:#0e0e0e;color:#fff;font-size:16px}button{margin-top:22px;width:100%;padding:12px;border:0;border-radius:8px;background:#fff;color:#111;font-weight:650;font-size:16px}small{display:block;color:#a8a8a8;margin-top:18px}</style></head>
<body><main>${content}</main></body></html>`;
}

function applicationPath(baseUrl: URL, suffix: string): string {
  const prefix = baseUrl.pathname.replace(/\/$/, "");
  return `${prefix}${suffix}`;
}

function safeReturnPath(value: unknown, consentPath: string): string {
  if (typeof value !== "string" || !value.startsWith(`${consentPath}?`)) {
    return consentPath;
  }
  return value;
}

function requestOriginIsExpected(request: Request, publicBaseUrl: URL): boolean {
  const origin = request.get("origin");
  return !origin || origin === publicBaseUrl.origin;
}

export class PersistentOAuthModel implements OAuthServerModel {
  readonly database: Database.Database;

  constructor(databasePath: string) {
    this.database = new Database(databasePath);
    this.database.pragma("journal_mode = WAL");
    this.database.pragma("foreign_keys = ON");
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
        code TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_access_tokens (
        token TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        grant_id TEXT,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
        token TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        grant_id TEXT,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_cimd_documents (
        client_id TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);
    this.hashStoredTokens();
  }

  // Upgrade rows written by earlier versions, which kept the raw token as key and in the JSON value.
  private hashStoredTokens(): void {
    this.database.transaction(() => {
      for (const table of ["oauth_access_tokens", "oauth_refresh_tokens"]) {
        const rows = this.database.prepare(`SELECT token, value FROM ${table}`).all() as Array<{ token: string; value: string }>;
        for (const row of rows) {
          const value = parseJson<Record<string, unknown>>(row.value);
          if (typeof value.token !== "string") continue;
          delete value.token;
          this.database.prepare(`UPDATE ${table} SET token = ?, value = ? WHERE token = ?`).run(tokenDigest(row.token), json(value), row.token);
        }
      }
    }).immediate();
  }

  async getClient(clientId: string): Promise<OAuthClientInformationFull | undefined> {
    const row = this.database.prepare("SELECT value FROM oauth_clients WHERE client_id = ?").get(clientId) as { value: string } | undefined;
    return row ? parseJson<OAuthClientInformationFull>(row.value) : undefined;
  }

  async registerClient(client: OAuthClientMetadata): Promise<OAuthClientInformationFull> {
    const fullClient = client as OAuthClientInformationFull;
    this.database.prepare("INSERT INTO oauth_clients (client_id, value) VALUES (?, ?)").run(fullClient.client_id, json(fullClient));
    return fullClient;
  }

  async saveAuthorizationCode(code: AuthorizationCode): Promise<void> {
    this.database.prepare("INSERT INTO oauth_authorization_codes (code, client_id, value) VALUES (?, ?, ?)").run(code.authorizationCode, code.clientId, json({ ...code, expiresAt: unixTime(code.expiresAt) }));
  }

  async consumeAuthorizationCode(code: string, clientId: string): Promise<AuthorizationCode | undefined> {
    const row = this.database.prepare("DELETE FROM oauth_authorization_codes WHERE code = ? AND client_id = ? RETURNING value").get(code, clientId) as { value: string } | undefined;
    if (!row) return undefined;
    const value = parseJson<Omit<AuthorizationCode, "expiresAt"> & { expiresAt: number }>(row.value);
    return { ...value, expiresAt: dateFromUnixTime(value.expiresAt) };
  }

  async revokeAuthorizationCode(code: string): Promise<void> {
    this.database.prepare("DELETE FROM oauth_authorization_codes WHERE code = ?").run(code);
  }

  async saveAccessToken(token: AccessToken): Promise<void> {
    this.database.prepare("INSERT INTO oauth_access_tokens (token, client_id, grant_id, value) VALUES (?, ?, ?, ?)").run(tokenDigest(token.token), token.clientId, token.grantId ?? null, json({ ...token, token: undefined, expiresAt: unixTime(token.expiresAt) }));
  }

  async getAccessToken(token: string): Promise<AccessToken | undefined> {
    const row = this.database.prepare("SELECT value FROM oauth_access_tokens WHERE token = ?").get(tokenDigest(token)) as { value: string } | undefined;
    if (!row) return undefined;
    const value = parseJson<Omit<AccessToken, "expiresAt"> & { expiresAt: number }>(row.value);
    return { ...value, token, expiresAt: dateFromUnixTime(value.expiresAt) };
  }

  async revokeAccessToken(token: string, clientId: string): Promise<AccessToken | undefined> {
    const row = this.database.prepare("DELETE FROM oauth_access_tokens WHERE token = ? AND client_id = ? RETURNING value").get(tokenDigest(token), clientId) as { value: string } | undefined;
    if (!row) return undefined;
    const value = parseJson<Omit<AccessToken, "expiresAt"> & { expiresAt: number }>(row.value);
    return { ...value, token, expiresAt: dateFromUnixTime(value.expiresAt) };
  }

  async saveRefreshToken(token: RefreshToken): Promise<void> {
    this.database.prepare("INSERT INTO oauth_refresh_tokens (token, client_id, grant_id, value) VALUES (?, ?, ?, ?)").run(tokenDigest(token.token), token.clientId, token.grantId ?? null, json({ ...token, token: undefined, expiresAt: unixTime(token.expiresAt) }));
  }

  async revokeRefreshToken(token: string, clientId: string): Promise<RefreshToken | undefined> {
    const row = this.database.prepare("DELETE FROM oauth_refresh_tokens WHERE token = ? AND client_id = ? RETURNING value").get(tokenDigest(token), clientId) as { value: string } | undefined;
    if (!row) return undefined;
    const value = parseJson<Omit<RefreshToken, "expiresAt"> & { expiresAt: number }>(row.value);
    return { ...value, token, expiresAt: dateFromUnixTime(value.expiresAt) };
  }

  async consumeRefreshToken(token: string, clientId: string): Promise<RefreshToken | undefined> {
    return this.revokeRefreshToken(token, clientId);
  }

  async revokeGrant(grantId: string): Promise<void> {
    const revoke = this.database.transaction(() => {
      this.database.prepare("DELETE FROM oauth_access_tokens WHERE grant_id = ?").run(grantId);
      this.database.prepare("DELETE FROM oauth_refresh_tokens WHERE grant_id = ?").run(grantId);
    });
    revoke();
  }

  async saveClientIdMetadataDocument(document: ClientIdMetadataDocument): Promise<void> {
    this.database.prepare("INSERT INTO oauth_cimd_documents (client_id, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(client_id) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at").run(document.client.client_id, json({ ...document, expiresAt: unixTime(document.expiresAt) }), unixTime(document.expiresAt));
  }

  async getClientIdMetadataDocument(clientId: string): Promise<ClientIdMetadataDocument | undefined> {
    const row = this.database.prepare("SELECT value FROM oauth_cimd_documents WHERE client_id = ?").get(clientId) as { value: string } | undefined;
    if (!row) return undefined;
    const value = parseJson<Omit<ClientIdMetadataDocument, "expiresAt"> & { expiresAt: number }>(row.value);
    return { ...value, expiresAt: dateFromUnixTime(value.expiresAt) };
  }
}

class LocalIdentityStore {
  private readonly database: Database.Database;

  constructor(database: Database.Database, username: string, password: string, webSetup: boolean) {
    this.database = database;
    // Retain legacy TOTP columns for rollback compatibility; the current flow ignores them.
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS oauth_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        totp_secret TEXT,
        totp_enabled INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS oauth_sessions (
        id_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        csrf_token TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        totp_verified INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (user_id) REFERENCES oauth_users(id) ON DELETE CASCADE
      );
    `);
    const sessionColumns = this.database.prepare("PRAGMA table_info(oauth_sessions)").all() as Array<{ name: string }>;
    if (!sessionColumns.some((column) => column.name === "totp_verified")) {
      this.database.exec("ALTER TABLE oauth_sessions ADD COLUMN totp_verified INTEGER NOT NULL DEFAULT 0");
    }
    const existing = this.database.prepare("SELECT 1 FROM oauth_users LIMIT 1").get();
    if (!existing && !webSetup) {
      // Only the first start creates the account; existing installations are never blocked.
      if (password === "change-this-password") throw new Error(a("weakBootstrapPassword"));
      this.database.prepare("INSERT INTO oauth_users (id, username, password_hash) VALUES (?, ?, ?)").run("owner", username, hashPassword(password));
    }
  }

  hasOwner(): boolean {
    return Boolean(this.database.prepare("SELECT 1 FROM oauth_users LIMIT 1").get());
  }

  createOwner(username: string, password: string): boolean {
    return this.database.transaction(() => {
      if (this.hasOwner()) return false;
      this.database.prepare("INSERT INTO oauth_users (id, username, password_hash) VALUES (?, ?, ?)")
        .run("owner", username, hashPassword(password));
      return true;
    }).immediate();
  }

  changeCredentials(userId: string, username: string, password: string): void {
    this.database.transaction(() => {
      this.database.prepare("UPDATE oauth_users SET username = ?, password_hash = ? WHERE id = ?")
        .run(username, hashPassword(password), userId);
      this.database.prepare("DELETE FROM oauth_sessions").run();
      this.database.prepare("DELETE FROM oauth_authorization_codes").run();
      this.database.prepare("DELETE FROM oauth_access_tokens").run();
      this.database.prepare("DELETE FROM oauth_refresh_tokens").run();
    }).immediate();
  }

  private rowToUser(row: { id: string; username: string; password_hash: string } | undefined): User | undefined {
    if (!row) return undefined;
    return { id: row.id, username: row.username, passwordHash: row.password_hash };
  }

  verifyCredentials(username: string, password: string): User | undefined {
    const row = this.database.prepare("SELECT id, username, password_hash FROM oauth_users WHERE username = ?").get(username.trim().toLocaleLowerCase()) as { id: string; username: string; password_hash: string } | undefined;
    const user = this.rowToUser(row);
    return user && verifyPassword(password, user.passwordHash) ? user : undefined;
  }

  getUser(id: string): User | undefined {
    const row = this.database.prepare("SELECT id, username, password_hash FROM oauth_users WHERE id = ?").get(id) as { id: string; username: string; password_hash: string } | undefined;
    return this.rowToUser(row);
  }

  createSession(userId: string): { rawToken: string; session: Session } {
    const rawToken = randomBytes(32).toString("base64url");
    const session: Session = { id: createHash("sha256").update(rawToken).digest("hex"), userId, csrfToken: randomBytes(32).toString("base64url"), expiresAt: Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS };
    this.database.prepare("INSERT INTO oauth_sessions (id_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)").run(session.id, session.userId, session.csrfToken, session.expiresAt);
    return { rawToken, session };
  }

  getSession(rawToken: string | undefined): Session | undefined {
    if (!rawToken) return undefined;
    const id = createHash("sha256").update(rawToken).digest("hex");
    const row = this.database.prepare("SELECT id_hash, user_id, csrf_token, expires_at FROM oauth_sessions WHERE id_hash = ? AND expires_at > ?").get(id, Math.floor(Date.now() / 1000)) as { id_hash: string; user_id: string; csrf_token: string; expires_at: number } | undefined;
    return row ? { id: row.id_hash, userId: row.user_id, csrfToken: row.csrf_token, expiresAt: row.expires_at } : undefined;
  }
}

function parseCookies(request: Request): Record<string, string> {
  const raw = request.get("cookie") ?? "";
  return Object.fromEntries(raw.split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const separator = part.indexOf("=");
    return separator < 0 ? [part, ""] : [part.slice(0, separator), decodeURIComponent(part.slice(separator + 1))];
  }));
}

function addSessionCookie(response: Response, value: string, secure: boolean): void {
  response.cookie(SESSION_COOKIE, value, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: SESSION_LIFETIME_SECONDS * 1000 });
}

export type OAuthRuntime = {
  oauthServer: OAuthServer;
  bearerAuth: RequestHandler;
  healthPath: string;
  mcpPath: string;
  setupPending: () => boolean;
  attachRoutes: (app: {
    get: (path: string, handler: RequestHandler) => unknown;
    post: (path: string, ...handlers: RequestHandler[]) => unknown;
    use: {
      (handler: RequestHandler): unknown;
      (path: string, ...handlers: RequestHandler[]): unknown;
    };
  }) => void;
};

export function createOAuthRuntime(): OAuthRuntime {
  const configuration = readOAuthConfiguration();
  const model = new PersistentOAuthModel(configuration.databasePath);
  const identity = new LocalIdentityStore(model.database, configuration.bootstrapUsername.toLocaleLowerCase(), configuration.bootstrapPassword, Boolean(configuration.setupToken));
  const oauthServer = new OAuthServer({
    model,
    issuerUrl: configuration.publicBaseUrl,
    authorizationUrl: new URL(applicationPath(configuration.publicBaseUrl, "/consent"), configuration.publicBaseUrl),
    scopesSupported: [REQUIRED_SCOPE],
    accessTokenLifetime: ACCESS_TOKEN_LIFETIME_SECONDS,
    refreshTokenLifetime: REFRESH_TOKEN_LIFETIME_SECONDS,
    strictResource: false,
    // This library rejects the private_key_jwt preference in ChatGPT's CIMD.
    // Advertise the supported DCR flow until CIMD method negotiation is available.
    dynamicClientRegistration: true,
    clientIdMetadataDocuments: false,
  });
  const secureCookie = configuration.publicBaseUrl.protocol === "https:";
  const loginPath = applicationPath(configuration.publicBaseUrl, "/login");
  const setupTotpPath = applicationPath(configuration.publicBaseUrl, "/setup-totp");
  const consentPath = applicationPath(configuration.publicBaseUrl, "/consent");

  const attachSession: RequestHandler = (request, _response, next) => {
    (request as AuthenticatedRequest).promptLibrarySession = identity.getSession(parseCookies(request)[SESSION_COOKIE]);
    next();
  };
  const requireSession: RequestHandler = (request, response, next) => {
    const session = (request as AuthenticatedRequest).promptLibrarySession;
    if (!session) {
      response.status(401).send(htmlDocument(a("accessRequired"), `<h1>${a("accessRequired")}</h1><p>${a("reopenAuthorization")}</p>`));
      return;
    }
    next();
  };
  const verifyCsrf: RequestHandler = (request, response, next) => {
    const session = (request as AuthenticatedRequest).promptLibrarySession;
    if (!session || !requestOriginIsExpected(request, configuration.publicBaseUrl) || request.body.csrf !== session.csrfToken) {
      response.status(403).send(htmlDocument(a("requestRejected"), `<h1>${a("requestRejected")}</h1><p>${a("securityFailed")}</p>`));
      return;
    }
    next();
  };

  return {
    oauthServer,
    healthPath: applicationPath(configuration.publicBaseUrl, "/health"),
    mcpPath: applicationPath(configuration.publicBaseUrl, "/mcp"),
    setupPending: () => !identity.hasOwner(),
    bearerAuth: requireBearerAuth({ verifier: oauthServer, requiredScopes: [REQUIRED_SCOPE], resource: configuration.publicMcpUrl, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(configuration.publicMcpUrl) }),
    attachRoutes: (app) => {
      app.use(attachSession);
      app.post(applicationPath(configuration.publicBaseUrl, "/setup/account"),
        rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false }),
        (request: Request, response: Response) => {
          response.set("Cache-Control", "no-store");
          // Support the configured HTTPS address and direct same-origin LAN setup.
          const origin = request.get("origin");
          if (!origin || ![configuration.publicBaseUrl.origin, `${request.protocol}://${request.get("host")}`].includes(origin)) {
            response.status(403).json({ error: "origin" }); return;
          }
          const existingOwner = identity.hasOwner();
          const currentUser = existingOwner ? identity.verifyCredentials(
            String(request.body.currentUsername ?? ""), String(request.body.currentPassword ?? ""),
          ) : undefined;
          if (existingOwner && !currentUser) { response.status(401).json({ error: "credentials" }); return; }
          const token = String(request.body.token ?? "");
          const expected = createHash("sha256").update(configuration.setupToken ?? "").digest();
          if (!existingOwner && (!configuration.setupToken || !timingSafeEqual(createHash("sha256").update(token).digest(), expected))) {
            response.status(403).json({ error: "token" }); return;
          }
          const username = String(request.body.username ?? "").trim().toLowerCase();
          const password = String(request.body.password ?? "");
          if (!/^[a-z0-9_.-]{1,64}$/.test(username) || password.length < 12 || password.length > 1024 || password !== request.body.confirmPassword) {
            response.status(400).json({ error: "fields" }); return;
          }
          if (currentUser) identity.changeCredentials(currentUser.id, username, password);
          else if (!identity.createOwner(username, password)) { response.status(409).json({ error: "configured" }); return; }
          response.json({ ok: true });
        });
      app.post(loginPath, rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false }), async (request: Request, response: Response) => {
        if (!requestOriginIsExpected(request, configuration.publicBaseUrl)) {
          response.status(403).send(htmlDocument(a("requestRejected"), `<h1>${a("requestRejected")}</h1>`));
          return;
        }
        const user = identity.verifyCredentials(String(request.body.username ?? ""), String(request.body.password ?? ""));
        const returnTo = safeReturnPath(request.body.returnTo, consentPath);
        if (!user) {
          response.status(401).send(htmlDocument(a("accessDenied"), `<h1>${a("accessDenied")}</h1><p>${a("invalidCredentials")}</p><form method="post" action="${loginPath}">${hiddenInputs({ returnTo })}<label>${a("username")}<input name="username" autocomplete="username" required></label><label>${a("password")}<input type="password" name="password" autocomplete="current-password" required></label><button>${a("signIn")}</button></form>`));
          return;
        }
        const { rawToken } = identity.createSession(user.id);
        addSessionCookie(response, rawToken, secureCookie);
        response.redirect(returnTo);
      });
      // Existing bookmarks remain usable without enrolling an authenticator.
      app.get(setupTotpPath, (request: Request, response: Response) => {
        response.redirect(safeReturnPath(request.query.returnTo, consentPath));
      });
      app.get(consentPath, async (request: Request, response: Response) => {
        const session = (request as AuthenticatedRequest).promptLibrarySession;
        const user = session ? identity.getUser(session.userId) : undefined;
        const returnTo = request.originalUrl;
        if (!user) {
          response.send(htmlDocument(a("signInTitle"), `<h1>${a("signInTitle")}</h1><p>${a("authorizeDescription")}</p><form method="post" action="${loginPath}">${hiddenInputs({ returnTo })}<label>${a("username")}<input name="username" autocomplete="username" required autofocus></label><label>${a("password")}<input type="password" name="password" autocomplete="current-password" required></label><button>${a("signIn")}</button></form>`));
          return;
        }
        const client = typeof request.query.client_id === "string" ? await oauthServer.getClient(request.query.client_id) : undefined;
        const authorizationParameters = Object.fromEntries(Object.entries(request.query).flatMap(([key, value]) => {
          const parameter = Array.isArray(value) ? value[0] : value;
          return typeof parameter === "string" ? [[key, parameter]] : [];
        }));
        const clientName = escapeHtml(client?.client_name ?? "MCP client");
        response.send(htmlDocument(a("authorizeClient"), `<h1>${a("authorize", { client: clientName })}</h1><p>${a("clientAccess")}</p><form method="post" action="${consentPath}">${hiddenInputs(authorizationParameters)}${hiddenInputs({ csrf: session!.csrfToken })}<button>${a("authorize", { client: clientName })}</button></form>`));
      });
      app.use(consentPath, requireSession, verifyCsrf, authenticateHandler({ provider: oauthServer, getUser: (request) => (request as AuthenticatedRequest).promptLibrarySession?.userId ?? "" }));
      app.use(mcpAuthRouter({ provider: oauthServer, baseUrl: configuration.publicBaseUrl, resourceServerUrl: configuration.publicMcpUrl, resourceName: "Prompt Library", scopesSupported: [REQUIRED_SCOPE] }));
    },
  };
}
