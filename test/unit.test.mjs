import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-unit-'));
process.env.PROMPT_LIBRARY_DATA_DIR = path.join(work, 'data');
process.env.PROMPT_LIBRARY_LOCALE = 'en';

async function load(entry, name) {
  const outfile = path.join(root, 'dist', 'unit', name);
  await build({
    entryPoints: [path.join(root, entry)], bundle: true, platform: 'node', format: 'esm', outfile,
    external: ['better-sqlite3'], logLevel: 'silent',
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  });
  return import(pathToFileURL(outfile).href);
}

const storage = await load('src/storage.ts', 'storage.mjs');
const auth = await load('src/auth.ts', 'auth.mjs');
test.after(async () => {
  await fs.rm(work, { recursive: true, force: true });
  await fs.rm(path.join(root, 'dist', 'unit'), { recursive: true, force: true });
});

test('storage: numbering, selectors and revision', async () => {
  const first = await storage.createPrompt({ title: 'One', content: 'a' });
  const second = await storage.createPrompt({ title: 'Two', content: 'b', category: ' x ' });
  assert.deepEqual([first.prompt.number, second.prompt.number, second.prompt.category], [1, 2, 'x']);
  assert.equal((await storage.getPrompt({ promptTitle: 'one' })).id, first.prompt.id);
  await assert.rejects(storage.createPrompt({ title: 'Dup', content: 'c', number: 1 }));
  await assert.rejects(storage.getPrompt({ promptNumber: 1, promptTitle: 'One' }));
  await storage.deletePrompt({ promptNumber: 1 });
  const third = await storage.createPrompt({ title: 'Three', content: 'c' });
  assert.equal(third.prompt.number, 3, 'numbers are never reused');
  assert.equal(third.store.revision, 4);
});

test('storage: concurrent writers do not lose updates', async () => {
  const before = (await storage.getStore()).prompts.length;
  await Promise.all(Array.from({ length: 20 }, (_, i) => storage.createPrompt({ title: `P${i}`, content: 'x' })));
  assert.equal((await storage.getStore()).prompts.length, before + 20);
});

test('storage: legacy v1 store is migrated by creation date', async () => {
  const dir = path.join(work, 'legacy');
  await fs.mkdir(dir, { recursive: true });
  const record = (id, createdAt) => ({ id, title: id, content: 'c', category: '', favorite: false, createdAt, updatedAt: createdAt });
  const legacy = { schemaVersion: 1, revision: 5, prompts: [record('b', '2024-02-01'), record('a', '2024-01-01')] };
  await fs.writeFile(path.join(process.env.PROMPT_LIBRARY_DATA_DIR, 'prompts.json'), JSON.stringify(legacy));
  const store = await storage.getStore();
  assert.deepEqual(store.prompts.map((p) => [p.id, p.number]), [['a', 1], ['b', 2]]);
  assert.equal(store.nextNumber, 3);
});

test('auth: bearer tokens are stored only as digests and legacy rows are upgraded', async () => {
  const databasePath = path.join(work, 'oauth.sqlite');
  const model = new auth.PersistentOAuthModel(databasePath);
  const expiresAt = new Date(Date.now() + 60_000);
  await model.saveAccessToken({ token: 'raw-access', clientId: 'c', scopes: ['prompt-library'], expiresAt });
  await model.saveRefreshToken({ token: 'raw-refresh', clientId: 'c', scopes: ['prompt-library'], expiresAt });
  const dump = JSON.stringify(model.database.prepare('SELECT * FROM oauth_access_tokens').all())
    + JSON.stringify(model.database.prepare('SELECT * FROM oauth_refresh_tokens').all());
  assert.ok(!dump.includes('raw-access') && !dump.includes('raw-refresh'));
  assert.equal((await model.getAccessToken('raw-access')).token, 'raw-access');
  assert.equal(await model.getAccessToken('other'), undefined);
  assert.equal((await model.consumeRefreshToken('raw-refresh', 'c')).token, 'raw-refresh');
  assert.equal(await model.consumeRefreshToken('raw-refresh', 'c'), undefined, 'refresh tokens are single use');

  model.database.prepare('INSERT INTO oauth_access_tokens (token, client_id, grant_id, value) VALUES (?, ?, ?, ?)')
    .run('legacy-token', 'c', null, JSON.stringify({ token: 'legacy-token', clientId: 'c', scopes: [], expiresAt: Math.floor(expiresAt / 1000) }));
  model.database.prepare('INSERT INTO oauth_refresh_tokens (token, client_id, grant_id, value) VALUES (?, ?, ?, ?)')
    .run('legacy-refresh', 'c', null, JSON.stringify({ token: 'legacy-refresh', clientId: 'c', scopes: [], expiresAt: Math.floor(expiresAt / 1000) }));
  model.database.close();
  const upgraded = new auth.PersistentOAuthModel(databasePath);
  assert.equal((await upgraded.getAccessToken('legacy-token')).clientId, 'c');
  assert.ok(!JSON.stringify(upgraded.database.prepare('SELECT * FROM oauth_refresh_tokens').all()).includes('legacy-refresh'));
  assert.equal((await upgraded.consumeRefreshToken('legacy-refresh', 'c')).clientId, 'c');
  assert.ok(!JSON.stringify(upgraded.database.prepare('SELECT * FROM oauth_access_tokens').all()).includes('legacy-token'));
});

test('auth: the example bootstrap password is refused only when creating the first account', () => {
  const env = {
    PROMPT_LIBRARY_PUBLIC_BASE_URL: 'https://example.com', PROMPT_LIBRARY_OAUTH_BOOTSTRAP_USERNAME: 'owner',
    PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD: 'change-this-password',
  };
  Object.assign(process.env, env, { PROMPT_LIBRARY_OAUTH_DATABASE: path.join(work, 'boot.sqlite') });
  assert.throws(() => auth.createOAuthRuntime(), /example value/);
  process.env.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD = 'short';
  assert.ok(auth.createOAuthRuntime(), 'any other password keeps working');
  process.env.PROMPT_LIBRARY_OAUTH_BOOTSTRAP_PASSWORD = 'change-this-password';
  assert.ok(auth.createOAuthRuntime(), 'an existing owner is never blocked');
});
