import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDistributionFile } from './distribution-files.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const target = path.join(root, 'dist', `prompt-library-public-${version}`);
// Explicit product roots: adding a new root requires a deliberate review.
const files = [
  'README.md', 'README.it.md', 'LICENSE', 'package.json', 'package-lock.json',
  'tsconfig.json', 'vite.config.ts', 'Dockerfile', 'compose.yaml', '.dockerignore',
  '.gitignore', '.gitattributes', '.mcpbignore', '.env.example', 'manifest.json',
  'plugin.json', 'mcp.json', '.mcp.json', '.codex-plugin',
  'Install.command', 'Install.cmd', 'install-local.sh', 'install-server.sh',
  'src', 'web', 'assets', 'docs', 'deploy', 'install', 'scripts', 'skills', 'test', '.github',
  'claude/plugin', 'claude/skills', '.agents/plugins/marketplace.json.disabled',
];

async function copy(relative) {
  if (!isDistributionFile(relative)) return;
  const source = path.join(root, relative);
  const stat = await fs.lstat(source);
  if (stat.isSymbolicLink()) throw new Error(`Refusing symlink: ${relative}`);
  const destination = path.join(target, relative);
  if (stat.isDirectory()) {
    await fs.mkdir(destination, { recursive: true });
    for (const name of (await fs.readdir(source)).sort()) await copy(`${relative}/${name}`);
  } else {
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(source, destination);
    await fs.chmod(destination, stat.mode & 0o777);
  }
}

// Do not overwrite an export that may already contain a separate repository.
await fs.mkdir(path.dirname(target), { recursive: true });
await fs.mkdir(target);
try {
  for (const relative of files) await copy(relative);
  console.log(`Public source export (no Git history): ${target}`);
} catch (error) {
  await fs.rm(target, { recursive: true, force: true });
  throw error;
}
