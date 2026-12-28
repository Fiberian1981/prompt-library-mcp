import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test('local HTTP rejects browser origins and accepts requests without Origin', async () => {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-http-'));
  const port = await unusedPort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(root, 'server/http.js'), '--local'], {
    cwd: root,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PROMPT_LIBRARY_DATA_DIR: work },
    stdio: 'ignore',
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      if (child.exitCode !== null) break;
      try {
        const response = await fetch(`${base}/health`);
        if (response.ok) { ready = true; break; }
      } catch { /* Wait for the child to listen. */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(ready, 'local HTTP server started');
    const browser = await fetch(`${base}/health`, { headers: { Origin: 'https://example.test' } });
    assert.equal(browser.status, 403);
    const client = await fetch(`${base}/health`);
    assert.equal(client.status, 200);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await new Promise((resolve) => child.once('close', resolve));
    }
    await fs.rm(work, { recursive: true, force: true });
  }
});
