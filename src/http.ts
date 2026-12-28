import { createMcpExpressApp } from "@modelcontextprotocol/express";
import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import type { McpServer } from "@modelcontextprotocol/server";
import cors from "cors";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import type { Request, Response } from "express";
import { createOAuthRuntime } from "./auth.js";
import { createServer } from "./server.js";
import { renderServerSetup } from "./setup.js";

type HttpMode = "local" | "server";

function readMode(): HttpMode {
  if (process.argv.includes("--local")) return "local";
  if (process.argv.includes("--server")) return "server";
  throw new Error("Choose --local for a private HTTP endpoint or --server for OAuth-protected hosting.");
}

function readPort(): number {
  const port = Number.parseInt(process.env.PORT ?? "3001", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

function configureTrustProxy(app: ReturnType<typeof createMcpExpressApp>): void {
  const value = process.env.PROMPT_LIBRARY_TRUST_PROXY?.trim();
  if (value) app.set("trust proxy", /^\d+$/.test(value) ? Number(value) : value);
}

function rejectBrowserOrigins(request: Request, response: Response, next: () => void): void {
  if (request.get("origin")) {
    response.status(403).json({ error: "Browser origins are not allowed on the local endpoint." });
    return;
  }
  next();
}

async function handleMcpRequest(
  serverFactory: () => McpServer,
  request: Request,
  response: Response,
): Promise<void> {
  const server = serverFactory();
  const transport = new NodeStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  response.on("close", () => {
    transport.close().catch(() => undefined);
    server.close().catch(() => undefined);
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  } catch (error) {
    console.error("MCP error:", error);
    if (!response.headersSent) {
      response.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error" },
        id: null,
      });
    }
  }
}

async function startHttpServer(mode: HttpMode): Promise<void> {
  const defaultHost = mode === "local" ? "127.0.0.1" : "0.0.0.0";
  const host = process.env.HOST?.trim() || defaultHost;
  const port = readPort();
  const app = createMcpExpressApp({ host, jsonLimit: "16mb" });

  configureTrustProxy(app);
  if (mode === "local") {
    // The private endpoint has no login. Keep this guard when HOST disables the SDK's localhost validation.
    app.use(rejectBrowserOrigins);
  } else {
    app.use(cors());
  }
  app.use(express.urlencoded({ extended: false }));

  if (mode === "local") {
    app.get("/health", (_request: Request, response: Response) => {
      response.json({ status: "ok", service: "prompt-library", mode });
    });
    app.all("/mcp", (request: Request, response: Response) =>
      handleMcpRequest(createServer, request, response),
    );
  } else {
    const oauth = createOAuthRuntime();
    const publicBaseUrl = new URL(process.env.PROMPT_LIBRARY_PUBLIC_BASE_URL!);
    const setupPath = oauth.mcpPath.replace(/\/mcp$/, "/setup/");
    const claudePluginFile = fileURLToPath(new URL("../assets/claude-plugin.zip", import.meta.url));
    app.get(`${setupPath}claude-plugin.zip`, (_request: Request, response: Response) => {
      if (!existsSync(claudePluginFile)) { response.sendStatus(404); return; }
      response.set("Cache-Control", "no-store").download(claudePluginFile, "prompt-library-claude.zip");
    });
    const commandSkillFile = fileURLToPath(new URL("../assets/prompt-library-skill.zip", import.meta.url));
    const commandInstructionsFile = fileURLToPath(new URL("../assets/prompt-library-SKILL.md", import.meta.url));
    for (const [name, filename] of [["prompt-library-skill.zip", commandSkillFile], ["prompt-library-SKILL.md", commandInstructionsFile]]) {
      app.get(`${setupPath}${name}`, (_request: Request, response: Response) => {
        if (!existsSync(filename)) { response.sendStatus(404); return; }
        response.set("Cache-Control", "no-store").download(filename, name);
      });
    }
    app.get(setupPath, (_request: Request, response: Response) => {
      response.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }).type("html").send(renderServerSetup(
        publicBaseUrl, process.env.PROMPT_LIBRARY_LOCALE ?? "en",
        process.env.PROMPT_LIBRARY_PUBLIC_URL_PENDING === "1", existsSync(claudePluginFile), oauth.setupPending(), existsSync(commandSkillFile) && existsSync(commandInstructionsFile),
      ));
    });
    app.get(oauth.healthPath, (_request: Request, response: Response) => {
      response.json({ status: "ok", service: "prompt-library", mode });
    });
    oauth.attachRoutes(app);
    app.all(oauth.mcpPath, oauth.bearerAuth, (request: Request, response: Response) =>
      handleMcpRequest(createServer, request, response),
    );
  }

  app.listen(port, host, (error) => {
    if (error) {
      console.error("Unable to start HTTP server:", error);
      process.exit(1);
    }
    console.error(`Prompt Library MCP (${mode}): http://${host}:${port}`);
  });
}

startHttpServer(readMode()).catch((error) => {
  console.error(error);
  process.exit(1);
});
