import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { scryptSync } from 'node:crypto';
import { resetAccount } from '../../scripts/admin-reset.mjs';

test('terminal recovery preserves prompts and clients, validates fields and revokes authorizations', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-reset-'));
  try {
    const filename = path.join(dir, 'oauth.sqlite');
    const prompts = path.join(dir, 'prompts.json');
    await fs.writeFile(prompts, 'sentinel prompts unchanged');
    const db = new Database(filename);
    db.exec(`CREATE TABLE oauth_users (id TEXT PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT); CREATE TABLE oauth_clients (id TEXT); INSERT INTO oauth_clients VALUES ('client');`);
    for (const table of ['oauth_sessions','oauth_authorization_codes','oauth_access_tokens','oauth_refresh_tokens']) db.exec(`CREATE TABLE ${table} (id TEXT); INSERT INTO ${table} VALUES ('sentinel');`);
    assert.throws(() => resetAccount(filename, 'invalid user', 'temporary-password-123'));
    assert.throws(() => resetAccount(filename, 'owner', 'short'));
    resetAccount(filename, 'NEW-OWNER', 'temporary-password-123');
    const row = db.prepare('SELECT * FROM oauth_users').get();
    assert.equal(row.username, 'new-owner');
    const [,n,r,p,salt,hash] = row.password_hash.split('$');
    assert.equal(scryptSync('temporary-password-123', Buffer.from(salt,'base64url'),64,{N:Number(n),r:Number(r),p:Number(p),maxmem:64*1024*1024}).toString('base64url'), hash);
    for (const table of ['oauth_sessions','oauth_authorization_codes','oauth_access_tokens','oauth_refresh_tokens']) assert.equal(db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM oauth_clients').get().n,1);
    resetAccount(filename, 'another-owner', 'another-test-password-456');
    assert.equal(db.prepare('SELECT * FROM oauth_users').get().id, row.id);
    assert.equal(await fs.readFile(prompts,'utf8'),'sentinel prompts unchanged');
    db.close();
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});
