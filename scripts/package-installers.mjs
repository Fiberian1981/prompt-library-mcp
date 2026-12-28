import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { isDistributionFile } from './distribution-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const common = ['package.json', 'README.md', 'README.it.md', 'LICENSE', 'assets', 'docs'];
const distributions = {
  local: [...common, 'Install.command', 'Install.cmd', 'install-local.sh', 'install/local.sh',
    'install/local.ps1', 'install/local.mjs', 'install/page.mjs', 'plugin.json', 'mcp.json',
    '.codex-plugin/plugin.json', '.mcp.json', 'skills', 'claude/skills', 'server/local.js', 'server/prompt-library.html'],
  server: [...common, 'install-server.sh', 'install/server.py', 'install/docker.sh', 'install/admreset.sh', 'skills/prompt-library',
    'scripts/sync-version.mjs', 'scripts/admin-reset.mjs', 'manifest.json', 'plugin.json', '.codex-plugin/plugin.json',
    'Dockerfile', '.dockerignore', '.env.example', 'compose.yaml', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'src', 'web', 'deploy/caddy', 'claude/plugin', 'claude/skills'],
};

await fs.mkdir(path.join(root, 'dist'), { recursive: true });
for (const [mode, files] of Object.entries(distributions)) {
  const entries = {};
  async function collect(relative) {
    if (!isDistributionFile(relative)) return;
    const full = path.join(root, relative);
    const stat = await fs.lstat(full);
    if (stat.isSymbolicLink()) throw new Error(`Refusing symlink: ${relative}`);
    if (stat.isDirectory()) {
      for (const child of (await fs.readdir(full)).sort()) await collect(`${relative}/${child}`);
    } else {
      const executable = /\.(sh|command)$/.test(relative);
      entries[`prompt-library-${mode}/${relative}`] = [new Uint8Array(await fs.readFile(full)), {
        os: 3, attrs: (executable ? 0o100755 : 0o100644) * 65536, level: 6,
      }];
    }
  }
  for (const file of files) await collect(file);
  if (mode === 'local') {
    entries['prompt-library-local/claude/plib-skill.zip'] = new Uint8Array(zipSync({
      'plib/SKILL.md': new Uint8Array(await fs.readFile(path.join(root, 'claude/skills/plib/SKILL.md'))),
    }));
  }
  const output = path.join(root, 'dist', `prompt-library-${mode}-${version}.zip`);
  await fs.writeFile(output, zipSync(entries));
  console.log(output);
}

// Optional standalone instructions; no plugin or MCP configuration is bundled.
const skill = new Uint8Array(await fs.readFile(path.join(root, 'skills/prompt-library/SKILL.md')));
await fs.writeFile(path.join(root, 'dist', `prompt-library-skill-${version}.zip`), zipSync({
  'prompt-library/SKILL.md': [skill, { os: 3, attrs: 0o100644 * 65536, level: 6 }],
}));
await fs.writeFile(path.join(root, 'dist', `prompt-library-claude-skill-${version}.zip`), zipSync({
  'plib/SKILL.md': new Uint8Array(await fs.readFile(path.join(root, 'claude/skills/plib/SKILL.md'))),
}));
