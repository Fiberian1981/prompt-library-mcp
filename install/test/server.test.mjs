import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import Database from 'better-sqlite3';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const root = path.resolve(import.meta.dirname, '../..');
const version = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8')).version;
for (const authMethod of ['none', 'client_secret_post']) {
test(`DCR ${authMethod}: generated credentials support OAuth, password sign-in and authenticated MCP on isolated data`, async t => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-server-auth-'));
  t.after(() => fs.rm(temporary, { recursive: true, force: true }));
  const deployment = path.join(temporary, 'deployment');
  execFileSync('python3', [path.join(root, 'install/server.py'), '--public-url', 'https://prompts.example.com', '--install-dir', deployment, '--prepare-only', '--yes'], { stdio: 'pipe' });
  const environment = Object.fromEntries((await fs.readFile(path.join(deployment, '.env'), 'utf8')).trim().split('\n').map(line => {
    const split = line.indexOf('='); return [line.slice(0, split), line.slice(split + 1)];
  }));
  assert.equal(Object.hasOwn(environment, 'PROMPT_LIBRARY_OAUTH_ENCRYPTION_KEY'), false);
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const oauthDatabase = path.join(temporary, 'oauth.sqlite');
  let child = spawn(process.execPath, [path.join(root, 'server/http.js'), '--server'], {
    env: { ...process.env, ...environment, PORT: String(port), PROMPT_LIBRARY_DATA_DIR: path.join(temporary, 'data'), PROMPT_LIBRARY_OAUTH_DATABASE: oauthDatabase },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let diagnostic = ''; child.stderr.on('data', chunk => { diagnostic += chunk; });
  t.after(async () => { child.kill(); if (child.exitCode === null) await new Promise(resolve => child.once('exit', resolve)); });
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error(`Server startup failed: ${diagnostic}`);
    try { ready = (await fetch(`${base}/health`)).ok; } catch {}
    if (ready) break;
    await delay(100);
  }
  assert.ok(ready, 'server became healthy');
  assert.deepEqual(await (await fetch(`${base}/health`)).json(), { status: 'ok', service: 'prompt-library', mode: 'server' });
  const setupPage = await (await fetch(`${base}/setup/`)).text();
  assert.match(setupPage, /Create your account/);
  assert.match(setupPage, /id="providers" hidden/);
  assert.ok(!setupPage.includes(environment.PROMPT_LIBRARY_SETUP_TOKEN));
  const initialUsername = 'personal-owner';
  const initialPassword = 'chosen-test-password-123';
  const setupBody = { token: environment.PROMPT_LIBRARY_SETUP_TOKEN, username: initialUsername, password: initialPassword, confirmPassword: initialPassword };
  const setup = (body, origin = base) => fetch(`${base}/setup/account`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin }, body: new URLSearchParams(body) });
  assert.equal((await setup({ ...setupBody, token: '' })).status, 403);
  assert.equal((await setup(setupBody, '')).status, 403);
  assert.equal((await setup({ ...setupBody, password: 'short', confirmPassword: 'short' })).status, 400);
  assert.equal((await setup(setupBody, 'https://foreign.example')).status, 403);
  assert.equal((await setup({ ...setupBody, confirmPassword: 'mismatch' })).status, 400);
  assert.equal((await setup({ ...setupBody, username: '<script>' })).status, 400);
  assert.equal((await setup(setupBody)).status, 200);
  assert.equal((await setup(setupBody)).status, 401, 'setup link cannot replace an existing account');
  assert.equal((await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://prompts.example.com' }, body: new URLSearchParams({ username: environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_USERNAME, password: environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD }) })).status, 401);
  // OAuth below must use the custom credentials, not installer bootstrap values.
  environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_USERNAME = initialUsername;
  environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD = initialPassword;
  const legacyDatabase = new Database(oauthDatabase);
  legacyDatabase.prepare('UPDATE oauth_users SET totp_secret = ?, totp_enabled = 1 WHERE id = ?').run('legacy-encrypted-test-value', 'owner');
  legacyDatabase.prepare('INSERT INTO oauth_sessions (id_hash, user_id, csrf_token, expires_at, totp_verified) VALUES (?, ?, ?, ?, ?)').run('legacy-session-hash', 'owner', 'legacy-csrf', Math.floor(Date.now() / 1000) + 3600, 1);
  legacyDatabase.close();
  const guideResponse = await fetch(`${base}/setup/`);
  assert.equal(guideResponse.status, 200);
  assert.match(guideResponse.headers.get('content-type'), /text\/html/);
  const guide = await guideResponse.text();
  assert.match(guide, /https:\/\/prompts.example.com\/mcp/);
  assert.ok(!guide.includes(environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD));
  const legacySetup = await fetch(`${base}/setup-totp`, { redirect: 'manual' });
  assert.equal(legacySetup.status, 302);
  assert.equal(new URL(legacySetup.headers.get('location'), base).pathname, '/consent');
  const unauthorized = await fetch(`${base}/mcp`);
  assert.equal(unauthorized.status, 401);
  assert.match(unauthorized.headers.get('www-authenticate'), /oauth-protected-resource/);
  const metadata = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
  assert.equal(metadata.issuer, 'https://prompts.example.com/');
  assert.notEqual(metadata.client_id_metadata_document_supported, true, 'do not advertise incompatible CIMD');
  assert.equal(metadata.registration_endpoint, 'https://prompts.example.com/register');
  assert.ok(metadata.token_endpoint_auth_methods_supported.includes(authMethod));
  assert.ok(!metadata.token_endpoint_auth_methods_supported.includes('private_key_jwt'));
  const unsupported = await fetch(`${base}/authorize?${new URLSearchParams({ response_type: 'code', client_id: 'https://chatgpt.com/oauth/client.json', redirect_uri: 'https://client.example/callback', code_challenge_method: 'S256', code_challenge: 'isolated-test' })}`, { redirect: 'manual' });
  assert.equal(unsupported.status, 400);
  assert.equal((await unsupported.json()).error, 'invalid_client');
  const registration = await fetch(`${base}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Isolated installer test', redirect_uris: ['https://client.example/callback'], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: authMethod }) });
  assert.equal(registration.status, 201);
  const { client_id, client_secret } = await registration.json();
  assert.equal(Boolean(client_secret), authMethod === 'client_secret_post');
  const verifier = randomBytes(32).toString('base64url');
  const parameters = new URLSearchParams({ response_type: 'code', client_id, redirect_uri: 'https://client.example/callback', scope: 'prompt-library', code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'), resource: 'https://prompts.example.com/mcp', state: 'isolated-test' });
  const authorization = await fetch(`${base}/authorize?${parameters}`, { redirect: 'manual' });
  assert.equal(authorization.status, 302);
  const consentLocation = new URL(authorization.headers.get('location'), base);
  assert.equal(consentLocation.origin, 'https://prompts.example.com');
  assert.equal(consentLocation.pathname, '/consent');
  const returnTo = consentLocation.pathname + consentLocation.search;
  const login = async password => fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://prompts.example.com' }, body: new URLSearchParams({ username: environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_USERNAME, password, returnTo }) });
  assert.equal((await login('incorrect-test-password')).status, 401);
  const signedIn = await login(environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD);
  assert.equal(signedIn.status, 302);
  const cookie = signedIn.headers.get('set-cookie').split(';')[0];
  assert.match(signedIn.headers.get('set-cookie'), /Secure/);
  assert.equal(signedIn.headers.get('location'), returnTo);
  const consentResponse = await fetch(`${base}${returnTo}`, { headers: { cookie }, redirect: 'manual' });
  assert.equal(consentResponse.status, 200);
  const consent = await consentResponse.text();
  assert.doesNotMatch(consent, /name="totp"|name="token"|QR TOTP/);
  const form = new URLSearchParams([...consent.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/g)].map(m => [m[1], m[2].replaceAll('&amp;', '&').replaceAll('&quot;', '"')]));
  assert.ok(form.has('csrf'), 'consent includes csrf');
  for (const headers of [
    { origin: 'https://prompts.example.com' },
    { cookie, origin: 'https://foreign.example' },
  ]) {
    const rejected = await fetch(`${base}/consent`, { method: 'POST', redirect: 'manual', headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' }, body: form });
    assert.ok([401, 403].includes(rejected.status));
  }
  const badCsrf = new URLSearchParams(form); badCsrf.set('csrf', 'invalid');
  assert.equal((await fetch(`${base}/consent`, { method: 'POST', headers: { cookie, origin: 'https://prompts.example.com', 'content-type': 'application/x-www-form-urlencoded' }, body: badCsrf })).status, 403);
  const approved = await fetch(`${base}/consent`, { method: 'POST', redirect: 'manual', headers: { cookie, origin: 'https://prompts.example.com', 'content-type': 'application/x-www-form-urlencoded' }, body: form });
  assert.equal(approved.status, 302);
  const callback = new URL(approved.headers.get('location'));
  assert.equal(callback.searchParams.get('state'), 'isolated-test');
  const tokenBody = { grant_type: 'authorization_code', client_id, redirect_uri: 'https://client.example/callback', code: callback.searchParams.get('code'), code_verifier: verifier, resource: 'https://prompts.example.com/mcp', ...(client_secret ? { client_secret } : {}) };
  if (client_secret) {
    const wrongSecret = await fetch(`${base}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...tokenBody, client_secret: 'wrong-isolated-secret' }) });
    assert.equal(wrongSecret.status, 400);
    assert.equal((await wrongSecret.json()).error, 'invalid_client');
  }
  const tokensResponse = await fetch(`${base}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(tokenBody) });
  assert.equal(tokensResponse.status, 200);
  const tokens = await tokensResponse.json();
  assert.ok(tokens.access_token);
  const client = new Client({ name: 'isolated-auth-client', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${tokens.access_token}` } } }));
  try {
    assert.equal(client.getServerVersion()?.version, version);
    assert.equal((await client.listTools()).tools.length, 6);
    const content = '  \n Server isolated test \n ';
    const created = await client.callTool({ name: 'create', arguments: { title: 'Server installer', content } });
    assert.equal(created.structuredContent.prompt.content, content);
    const number = created.structuredContent.prompt.number;
    const dashboard = await client.callTool({ name: 'dashboard', arguments: {} });
    assert.equal(dashboard.structuredContent.prompts[0].number, number);
    const listed = await client.callTool({ name: 'list', arguments: { query: 'Server installer' } });
    assert.deepEqual(listed.structuredContent.prompts.map(prompt => prompt.number), [number]);
    const selected = await client.callTool({ name: 'use', arguments: { promptNumber: number } });
    assert.equal(selected.structuredContent.prompt.content, content);
    const selectedByTitle = await client.callTool({ name: 'use', arguments: { promptTitle: 'SERVER INSTALLER' } });
    assert.equal(selectedByTitle.structuredContent.prompt.content, content);
    assert.equal(selectedByTitle.structuredContent.prompt.number, number);
    const edited = await client.callTool({ name: 'edit', arguments: { promptNumber: number, title: 'Server edited', favorite: true } });
    assert.equal(edited.structuredContent.prompt.content, content);
    assert.equal(edited.structuredContent.prompt.favorite, true);
    assert.equal((await client.callTool({ name: 'use', arguments: { promptNumber: number } })).structuredContent.prompt.title, 'Server edited');
    for (const uri of ['ui://prompt-library/prompt-library-v10.html', 'ui://prompt-library/prompt-library-v9.html', 'ui://prompt-library/prompt-library-v8.html', 'ui://prompt-library/prompt-library-v7.html', 'ui://prompt-library/prompt-library-v6.html', 'ui://prompt-library/prompt-library-v5.html', 'ui://prompt-library/prompt-library-v4.html', 'ui://prompt-library/prompt-library-v3.html']) {
      const resource = (await client.readResource({ uri })).contents[0].text;
      assert.match(resource, /id="copy-button"/);
      assert.match(resource, /id="send-button"/);
    }
    const prepared = await client.callTool({ name: 'delete', arguments: { promptNumber: number } });
    assert.equal(prepared.isError, undefined);
    assert.equal(prepared.structuredContent.confirmationRequired, true);
    assert.equal((await client.callTool({ name: 'use', arguments: { promptNumber: number } })).structuredContent.prompt.title, 'Server edited');
    const deleted = await client.callTool({ name: 'delete', arguments: { promptNumber: number, confirmationCode: prepared.structuredContent.confirmationCode } });
    assert.equal(deleted.structuredContent.deletedPrompt.number, number);
    assert.equal((await client.callTool({ name: 'use', arguments: { promptNumber: number } })).isError, true);
    const archive = {
      format: 'prompt-library', version: 1,
      prompts: Array.from({ length: 10 }, (_, index) => ({
        id: `archive-prompt-${index}`, number: index + 10, title: `Archive ${index}`,
        category: 'Collaudo', favorite: index === 0, content: '  例🧪\r\n\r\n'.repeat(1500),
      })),
    };
    const archiveResult = await client.callTool({ name: 'create', arguments: {
      archiveImport: { archive, revision: deleted.structuredContent.revision, renumber: [] },
    } });
    assert.equal(archiveResult.isError, undefined);
    assert.equal(archiveResult.structuredContent.importedCount, archive.prompts.length);
    assert.equal((await client.callTool({ name: 'use', arguments: { promptNumber: 10 } })).structuredContent.prompt.content,
      archive.prompts[0].content);
  } finally { await client.close(); }
  const preservedDatabase = new Database(oauthDatabase, { readonly: true });
  assert.deepEqual(preservedDatabase.prepare('SELECT totp_secret, totp_enabled FROM oauth_users WHERE id = ?').get('owner'), {
    totp_secret: 'legacy-encrypted-test-value', totp_enabled: 1,
  });
  assert.equal(preservedDatabase.prepare('SELECT totp_verified FROM oauth_sessions WHERE id_hash = ?').get('legacy-session-hash').totp_verified, 1);
  assert.notEqual(preservedDatabase.prepare('SELECT password_hash FROM oauth_users WHERE id = ?').get('owner').password_hash, initialPassword);
  preservedDatabase.close();
  const archive = path.join(temporary, 'data/prompts.json');
  const beforeChange = await fs.readFile(archive);
  const changed = { username: 'changed-owner', password: 'changed-test-password-456', confirmPassword: 'changed-test-password-456', currentUsername: initialUsername, currentPassword: initialPassword };
  assert.equal((await setup({ ...changed, currentPassword: 'wrong-password' })).status, 401);
  assert.equal((await setup(changed)).status, 200);
  assert.deepEqual(await fs.readFile(archive), beforeChange, 'changing credentials preserves prompts exactly');
  assert.equal((await login(initialPassword)).status, 401);
  assert.equal((await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://prompts.example.com' }, body: new URLSearchParams({ username: changed.username, password: changed.password }) })).status, 302);
  assert.equal((await fetch(`${base}/mcp`, { headers: { authorization: `Bearer ${tokens.access_token}` } })).status, 401);
  const revoked = new Database(oauthDatabase, { readonly: true });
  assert.equal(revoked.prepare('SELECT COUNT(*) AS count FROM oauth_refresh_tokens').get().count, 0);
  assert.equal(revoked.prepare('SELECT COUNT(*) AS count FROM oauth_sessions WHERE id_hash = ?').get('legacy-session-hash').count, 0);
  revoked.close();
  assert.match(await (await fetch(`${base}/setup/`)).text(), /Change credentials/);
  child.kill();
  await new Promise(resolve => child.once('exit', resolve));
  child = spawn(process.execPath, [path.join(root, 'server/http.js'), '--server'], {
    env: { ...process.env, ...environment, PORT: String(port), PROMPT_LIBRARY_DATA_DIR: path.join(temporary, 'data'), PROMPT_LIBRARY_OAUTH_DATABASE: oauthDatabase },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.stderr.on('data', chunk => { diagnostic += chunk; });
  ready = false;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error(`Restart failed: ${diagnostic}`);
    try { ready = (await fetch(`${base}/health`)).ok; } catch {}
    if (ready) break;
    await delay(100);
  }
  assert.ok(ready);
  assert.doesNotMatch(await (await fetch(`${base}/setup/`)).text(), /id="providers" hidden/);
  assert.equal((await fetch(`${base}/login`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://prompts.example.com' }, body: new URLSearchParams({ username: changed.username, password: changed.password }) })).status, 302);


});

}

test('HTTP guide and generated health check work before networking and under a URL prefix', async t => {
  for (const publicUrl of [undefined, 'https://not-resolved.example.invalid/library']) {
    await t.test(publicUrl ? 'URL prefix with unresolved hostname' : 'URL not configured yet', async t => {
      const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-guide-test-'));
      t.after(() => fs.rm(temporary, { recursive: true, force: true }));
      const deployment = path.join(temporary, 'deployment');
      execFileSync('python3', [path.join(root, 'install/server.py'), '--install-dir', deployment, '--prepare-only', '--lang', 'it', '--yes', ...(publicUrl ? ['--public-url', publicUrl] : [])], { stdio: 'pipe' });
      const environment = Object.fromEntries((await fs.readFile(path.join(deployment, '.env'), 'utf8')).trim().split('\n').map(line => {
        const split = line.indexOf('='); return [line.slice(0, split), line.slice(split + 1)];
      }));
      const listener = net.createServer();
      await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
      const port = listener.address().port;
      await new Promise(resolve => listener.close(resolve));
      const base = `http://127.0.0.1:${port}${publicUrl ? '/library' : ''}`;
      await fs.cp(path.join(root, 'server'), path.join(deployment, 'app/server'), { recursive: true });
      await fs.symlink(path.join(root, 'node_modules'), path.join(deployment, 'app/node_modules'), 'dir');
      const child = spawn(process.execPath, [path.join(deployment, 'app/server/http.js'), '--server'], {
        env: { ...process.env, ...environment, PORT: String(port), PROMPT_LIBRARY_DATA_DIR: path.join(temporary, 'data'), PROMPT_LIBRARY_OAUTH_DATABASE: path.join(temporary, 'oauth.sqlite') },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let diagnostic = ''; child.stderr.on('data', chunk => { diagnostic += chunk; });
      t.after(async () => { child.kill(); if (child.exitCode === null) await new Promise(resolve => child.once('exit', resolve)); });
      let ready = false;
      for (let i = 0; i < 60; i++) {
        if (child.exitCode !== null) throw new Error(`Server startup failed: ${diagnostic}`);
        try { ready = (await fetch(`${base}/health`)).ok; } catch {}
        if (ready) break;
        await delay(100);
      }
      assert.ok(ready);
      const response = await fetch(`${base}/setup/`);
      assert.equal(response.status, 200);
      const guide = await response.text();
      assert.match(guide, /lang="it"/);
      assert.ok(!guide.includes(environment.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD));
      if (publicUrl) {
        assert.ok(guide.includes(`${publicUrl}/mcp`));
        assert.ok(guide.includes('https://chatgpt.com/plugins'));
        assert.ok(guide.includes('Apri Plugin ChatGPT'));
        assert.ok(guide.includes('OAuth (DCR se richiesto)'));
        assert.ok(guide.includes('Prova separatamente Chat e Work'));
        assert.ok(guide.includes('Scarica plugin Claude'));
        assert.ok(!guide.includes('Scarica plugin ChatGPT'));
        assert.ok(!guide.includes('Plugin Creator'));
        assert.ok(guide.includes('Aggiungi server MCP personalizzato'));
        assert.ok(guide.includes('Scarica skill comandi'));
        assert.equal((await fetch(`${base}/setup/chatgpt-plugin.zip`)).status, 404);
        const skillDownload = await fetch(`${base}/setup/prompt-library-skill.zip`);
        assert.equal(skillDownload.status, 200);
        assert.deepEqual(Buffer.from(await skillDownload.arrayBuffer()), await fs.readFile(path.join(deployment, 'app/assets/prompt-library-skill.zip')));
        const instructions = await fetch(`${base}/setup/prompt-library-SKILL.md`);
        assert.equal(instructions.status, 200);
        assert.equal(await instructions.text(), await fs.readFile(path.join(root, 'skills/prompt-library/SKILL.md'), 'utf8'));
        const download = await fetch(`${base}/setup/claude-plugin.zip`);
        assert.equal(download.status, 200);
        assert.match(download.headers.get('content-disposition'), /prompt-library-claude.zip/);
        assert.deepEqual(Buffer.from(await download.arrayBuffer()), await fs.readFile(path.join(deployment, 'app/assets/claude-plugin.zip')));
        assert.equal((await fetch(`http://127.0.0.1:${port}/setup/`)).status, 404);
      } else {
        assert.match(guide, /--public-url/);
        assert.equal((await fetch(`${base}/setup/claude-plugin.zip`)).status, 404);
        assert.ok(!guide.includes('id="url"'), 'placeholder is not offered as a client connection URL');
      }
      assert.equal((await fetch(`${base}/mcp`)).status, 401);
      const compose = await fs.readFile(path.join(deployment, 'compose.yaml'), 'utf8');
      const health = JSON.parse(compose.split('\n').find(line => line.trim().startsWith('test:')).trim().slice(5).trim());
      // Run the actual generated health script against the isolated native process.
      execFileSync(process.execPath, ['-e', health[3].replace('127.0.0.1:3001', `127.0.0.1:${port}`)], { env: { ...process.env, ...environment }, stdio: 'pipe' });
    });
  }
});
