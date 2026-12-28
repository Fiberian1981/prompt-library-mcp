import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { createConnectionPage } from './page.mjs';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exists = async p => fs.access(p).then(() => true, () => false);
export function defaultDataDir(platform = process.platform, home = os.homedir(), environment = process.env) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Prompt Library');
  if (platform === 'win32') return path.join(environment.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Prompt Library');
  return path.join(environment.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'prompt-library');
}
export function claudeConfigPath(platform, home, environment = process.env) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (platform === 'win32') return path.join(environment.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  return path.join(environment.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude', 'claude_desktop_config.json');
}
export async function writeJSON(filename, value, backup = false) {
  await fs.mkdir(path.dirname(filename), { recursive: true });
  if (backup && await exists(filename)) await fs.copyFile(filename, `${filename}.before-prompt-library-${Date.now()}-${randomUUID()}.bak`);
  const tmp = `${filename}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await fs.rename(tmp, filename);
}
async function readJSON(filename, fallback) {
  if (!await exists(filename)) return fallback;
  try { return JSON.parse(await fs.readFile(filename, 'utf8')); }
  catch { throw new Error(`Invalid JSON: ${filename}. Fix this file before installing; it was not changed.`); }
}
function object(value) { return value && typeof value === 'object' && !Array.isArray(value); }
async function findCodex() {
  const executable = process.platform === 'win32' ? 'codex.exe' : 'codex';
  for (const directory of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    const candidate = path.join(directory, executable);
    if (await exists(candidate)) return candidate;
  }
}
export async function installCodexPlugin(command, marketplaceName, execute = execFile) {
  if (!command) return { status: 'manual' };
  return new Promise(resolve => {
    execute(command, ['plugin', 'add', `prompt-library@${marketplaceName}`, '--json'], { timeout: 30000 }, (error, stdout) => {
      if (error) return resolve({ status: 'manual', reason: 'Codex CLI installation failed; complete installation from the guide.' });
      try {
        const result = JSON.parse(stdout);
        if (result.pluginId !== `prompt-library@${marketplaceName}` || !result.installedPath) throw new Error('Unexpected result');
        resolve({ status: 'installed', pluginId: result.pluginId, installedPath: result.installedPath });
      } catch { resolve({ status: 'manual', reason: 'Codex CLI did not confirm installation; complete installation from the guide.' }); }
    });
  });
}
function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${path.basename(command)} exited with ${code}`)));
  });
}
async function buildSource(root, node) {
  const bundled = await exists(path.join(root, 'server', 'local.js')) && await exists(path.join(root, 'server', 'prompt-library.html'));
  if (!await exists(path.join(root, 'src'))) {
    if (bundled) return;
    throw new Error('Incomplete package: download and extract the complete local installer again.');
  }
  const hash = createHash('sha256');
  async function add(relative) {
    const file = path.join(root, relative);
    if ((await fs.stat(file)).isDirectory()) {
      for (const child of (await fs.readdir(file)).sort()) await add(path.join(relative, child));
    } else { hash.update(relative); hash.update(await fs.readFile(file)); }
  }
  for (const file of ['src', 'web', 'assets', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts']) await add(file);
  const fingerprint = hash.digest('hex');
  const marker = path.join(root, 'server', '.installer-source-hash');
  if (bundled && await fs.readFile(marker, 'utf8').catch(() => '') === fingerprint) return;
  const npm = path.resolve(path.dirname(node), process.platform === 'win32' ? 'node_modules/npm/bin/npm-cli.js' : '../lib/node_modules/npm/bin/npm-cli.js');
  if (!await exists(npm)) throw new Error('Use Install.command / Install.cmd to obtain the bundled Node runtime, or run npm run build first.');
  await run(node, [npm, 'ci', '--ignore-scripts', '--include=dev'], root);
  // Local installation never loads better-sqlite3; no native server dependency build is needed.
  for (const [script, args] of [
    ['node_modules/typescript/bin/tsc', ['--noEmit']],
    ['node_modules/vite/bin/vite.js', ['build']],
  ]) await run(node, [path.join(root, script), ...args], root);
  await run(node, ['--input-type=module', '-e', "import { build } from 'esbuild'; await build({entryPoints:['src/main.ts'],bundle:true,platform:'node',format:'esm',target:'node20',outfile:'server/local.js'});"], root);
  await fs.writeFile(marker, fingerprint);
}
export async function probeLocal(node, server) {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'prompt-library-probe-'));
  const child = spawn(node, [server], { env: { ...process.env, PROMPT_LIBRARY_DATA_DIR: temporary }, stdio: ['pipe', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      let buffer = ''; let settled = false;
      const finish = error => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve(); };
      const timer = setTimeout(() => finish(new Error('Local MCP startup timed out.')), 15000);
      child.on('error', finish);
      child.on('exit', code => finish(new Error(`Local MCP exited (${code}).`)));
      child.stderr.on('data', () => {});
      child.stdout.on('data', chunk => {
        buffer += chunk;
        while (buffer.includes('\n')) {
          const i = buffer.indexOf('\n'); const line = buffer.slice(0, i); buffer = buffer.slice(i + 1);
          let message; try { message = JSON.parse(line); } catch { continue; }
          if (message.error) return finish(new Error(`MCP rejected request ${message.id}.`));
          if (message.id === 1) {
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
            child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
          }
          if (message.id === 2) {
            const names = (message.result?.tools || []).map(t => t.name).sort().join(',');
            finish(names === 'create,dashboard,delete,edit,list,use' ? null : new Error('The expected six MCP tools were not discovered.'));
          }
        }
      });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prompt-library-installer', version: '1.0.0' } } }) + '\n');
    });
  } finally {
    child.kill();
    await new Promise(resolve => { if (child.exitCode !== null) resolve(); else child.once('exit', resolve); });
    await fs.rm(temporary, { recursive: true, force: true });
  }
}
export async function installLocal(options = {}) {
  const home = path.resolve(options.home || os.homedir());
  const platform = options.platform || process.platform;
  const profileEnvironment = options.home ? {} : process.env;
  const dataDir = path.resolve(options.dataDir || defaultDataDir(platform, home, profileEnvironment));
  const root = path.resolve(options.sourceRoot || sourceRoot);
  const installDir = path.resolve(options.installDir || path.join(dataDir, 'installation'));
  const node = path.resolve(options.node || process.execPath);
  const clients = options.clients || ['chatgpt', 'claude'];
  if (clients.some(c => !['chatgpt', 'claude'].includes(c))) throw new Error('Clients must be chatgpt,claude.');
  const locale = options.locale || (/^it/i.test(process.env.LANG || '') ? 'it' : 'en');
  const metadata = await readJSON(path.join(root, 'package.json'), {});
  const stateFile = path.join(installDir, 'installer.json');
  const state = await readJSON(stateFile, {});
  if (!object(state) || (state.managedBy && state.managedBy !== 'prompt-library-installer')) throw new Error('This installation directory belongs to another installer. Choose another --install-dir.');
  if (await exists(installDir) && !state.managedBy && (await fs.readdir(installDir)).some(name => !['runtime'].includes(name))) throw new Error(`Unmanaged installation directory: ${installDir}. Choose another --install-dir.`);
  if (state.managedBy && state.dataDir !== dataDir) throw new Error('The existing installation uses another data directory. Choose a separate installation to keep its archive.');
  const claudeFile = claudeConfigPath(platform, home, profileEnvironment);
  const marketplaceFile = path.join(home, '.agents', 'plugins', 'marketplace.json');
  const pluginDir = path.join(home, '.agents', 'plugins', 'plugins', 'prompt-library');
  // A personal marketplace resolves paths from the user's home, not from
  // the .agents/plugins directory containing marketplace.json.
  const pluginRelative = './.agents/plugins/plugins/prompt-library';
  const claude = clients.includes('claude') ? await readJSON(claudeFile, {}) : {};
  const marketplace = clients.includes('chatgpt') ? await readJSON(marketplaceFile, { name: 'personal', plugins: [] }) : { plugins: [] };
  if (clients.includes('claude') && (!object(claude) || (claude.mcpServers !== undefined && !object(claude.mcpServers)))) throw new Error(`Invalid MCP configuration: ${claudeFile}`);
  if (clients.includes('chatgpt') && (!object(marketplace) || !Array.isArray(marketplace.plugins))) throw new Error(`Invalid marketplace: ${marketplaceFile}`);
  if (clients.includes('chatgpt')) {
    marketplace.name ??= 'personal';
    if (typeof marketplace.name !== 'string' || !marketplace.name.trim()) throw new Error(`Invalid marketplace name: ${marketplaceFile}`);
  }
  const claudeOwned = state.claudeConfig === claudeFile && claude.mcpServers?.['prompt-library']?.args?.[0] === path.join(installDir, 'server', 'local.js');
  if (clients.includes('claude') && claude.mcpServers?.['prompt-library'] && !claudeOwned) throw new Error('Claude already has a prompt-library server. Choose --clients chatgpt or rename that entry before installing. No configuration was changed.');
  const entry = marketplace.plugins.find(p => p.name === 'prompt-library');
  const legacyOwned = state.managedBy === 'prompt-library-installer' && state.pluginDir === pluginDir
    && entry?.source?.source === 'local' && entry.source.path === './plugins/prompt-library';
  if (clients.includes('chatgpt') && ((entry && (entry.source?.source !== 'local' || (entry.source.path !== pluginRelative && !legacyOwned))) || (await exists(pluginDir) && state.pluginDir !== pluginDir))) throw new Error('A different Prompt Library plugin already exists. Choose --clients claude or remove that conflicting installation first. No configuration was changed.');
  const plan = { mode: 'local', version: metadata.version, installDir, dataDir, clients, node, claudeConfig: claudeFile, marketplace: marketplaceFile };
  if (options.dryRun) return plan;
  // Journal ownership before config writes so interruption can be safely retried.
  await buildSource(root, node);
  await probeLocal(node, path.join(root, 'server', 'local.js'));
  await fs.mkdir(path.join(installDir, 'server'), { recursive: true });
  for (const filename of ['local.js', 'prompt-library.html']) await fs.copyFile(path.join(root, 'server', filename), path.join(installDir, 'server', filename));
  await fs.cp(path.join(root, 'assets'), path.join(installDir, 'assets'), { recursive: true });
  await writeJSON(path.join(installDir, 'package.json'), { name: 'prompt-library-local-installation', version: metadata.version, type: 'module' });
  const server = { command: node, args: [path.join(installDir, 'server', 'local.js')], env: { PROMPT_LIBRARY_DATA_DIR: dataDir }, cwd: installDir };
  await writeJSON(stateFile, { ...state, managedBy: 'prompt-library-installer', ...plan, ...(clients.includes('chatgpt') ? { pluginDir } : {}) });
  // Both desktop integrations point at exactly the same archive.
  let claudeSkill;
  if (clients.includes('claude')) {
    claudeSkill = path.join(installDir, 'claude-plib-skill.zip');
    const bundledSkill = path.join(root, 'claude', 'plib-skill.zip');
    if (await exists(bundledSkill)) {
      await fs.copyFile(bundledSkill, claudeSkill);
    } else {
      // Source installations have build dependencies; prebuilt installers carry
      // the ZIP and never need node_modules to prepare the account skill.
      const { zipSync } = await import('fflate');
      await fs.writeFile(claudeSkill, zipSync({
        'plib/SKILL.md': new Uint8Array(await fs.readFile(path.join(root, 'claude', 'skills', 'plib', 'SKILL.md'))),
      }));
    }
    claude.mcpServers ||= {}; claude.mcpServers['prompt-library'] = server;
    await writeJSON(claudeFile, claude, true);
  }
  let pluginLink, codexInstallation;
  if (clients.includes('chatgpt')) {
    await fs.mkdir(path.join(pluginDir, '.codex-plugin'), { recursive: true });
    const manifest = await readJSON(path.join(root, '.codex-plugin', 'plugin.json'), {});
    await writeJSON(path.join(pluginDir, '.codex-plugin', 'plugin.json'), manifest);
    await writeJSON(path.join(pluginDir, 'plugin.json'), await readJSON(path.join(root, 'plugin.json'), {}));
    await writeJSON(path.join(pluginDir, '.mcp.json'), { mcpServers: { 'prompt-library': { type: 'stdio', ...server } } });
    // Agent Plugins accepts a bare executable name, not an absolute command.
    // Put the installer-owned runtime first so the client finds the same Node.
    const runtimePath = `${path.dirname(node)}${path.delimiter}${process.env.Path || process.env.PATH || ''}`;
    await writeJSON(path.join(pluginDir, 'mcp.json'), { $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json', mcpServers: { 'prompt-library': { type: 'stdio', ...server, command: platform === 'win32' ? 'node.exe' : 'node', env: { ...server.env, PATH: runtimePath }, cwd: '${PLUGIN_ROOT}' } } });
    await fs.cp(path.join(root, 'skills'), path.join(pluginDir, 'skills'), { recursive: true });
    await fs.cp(path.join(root, 'assets'), path.join(pluginDir, 'assets'), { recursive: true });
    const newEntry = { name: 'prompt-library', source: { source: 'local', path: pluginRelative }, category: 'Productivity' };
    if (entry) Object.assign(entry, newEntry); else marketplace.plugins.push(newEntry);
    await writeJSON(marketplaceFile, marketplace, true);
    pluginLink = `codex://plugins/install/prompt-library?marketplace=${encodeURIComponent(marketplace.name)}`;
    // Isolated/custom profiles never invoke the real user's CLI implicitly.
    const codex = options.codex === undefined ? (options.home ? undefined : await findCodex()) : options.codex;
    codexInstallation = await installCodexPlugin(codex, marketplace.name);
  }
  const page = path.join(installDir, 'connect.html');
  await fs.writeFile(page, createConnectionPage({ mode: 'local', locale, dataDir, pluginLink, claudeSkill, clients, codexInstalled: codexInstallation?.status === 'installed' }));
  await writeJSON(stateFile, { ...state, managedBy: 'prompt-library-installer', ...plan, ...(clients.includes('claude') ? { claudeConfig: claudeFile } : {}), ...(clients.includes('chatgpt') ? { pluginDir } : {}), page });
  return { ...plan, page, pluginLink, claudeSkill, codexInstallation };
}
export function parseArgs(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--no-open') result.noOpen = true;
    else if (key === '--dry-run') result.dryRun = true;
    else if (['--home', '--install-dir', '--data-dir', '--node', '--clients', '--lang'].includes(key)) {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Missing value for ${key}`);
      const value = args[++i];
      const field = { '--home': 'home', '--install-dir': 'installDir', '--data-dir': 'dataDir', '--node': 'node', '--clients': 'clients', '--lang': 'locale' }[key];
      result[field] = field === 'clients' ? value.split(',') : value;
    } else throw new Error(`Unknown option: ${key}`);
  }
  if (result.locale && !['it', 'en'].includes(result.locale)) throw new Error('Language must be it or en.');
  return result;
}
if (process.argv[1] && await fs.realpath(process.argv[1]).catch(() => '') === await fs.realpath(fileURLToPath(import.meta.url))) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const result = await installLocal(options);
    console.log(JSON.stringify(result, null, 2));
    if (!options.noOpen && !options.dryRun) {
      const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
      const child = spawn(command, [result.page], { stdio: 'ignore', detached: true });
      child.on('error', () => console.log(`Open ${result.page} to complete installation.`)); child.unref();
    }
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
