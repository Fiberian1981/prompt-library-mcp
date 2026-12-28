import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { unzipSync } from 'fflate';
import { installLocal, installCodexPlugin, claudeConfigPath, probeLocal } from '../local.mjs';
import { createConnectionPage } from '../page.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const json = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const version = (await json(path.join(root, 'package.json'))).version;
async function extractLocal(home) {
  const files = unzipSync(new Uint8Array(await fs.readFile(path.join(root, `dist/prompt-library-local-${version}.zip`))));
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(home, 'source', name);
    await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, content);
  }
  return path.join(home, 'source/prompt-library-local');
}
async function temporary(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-home with spaces-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  return home;
}
async function connect(config) {
  const client = new Client({ name: 'isolated-installer-test', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ ...config, env: { ...process.env, ...config.env }, stderr: 'pipe' }));
  return client;
}

test('installer preserves unrelated settings; both processes share exact prompt data across reinstall', async t => {
  const home = await temporary(t);
  const claudeFile = claudeConfigPath('darwin', home);
  const marketplaceFile = path.join(home, '.agents/plugins/marketplace.json');
  await fs.mkdir(path.dirname(claudeFile), { recursive: true });
  await fs.mkdir(path.dirname(marketplaceFile), { recursive: true });
  const foreign = { command: '/some/other/tool', args: ['hello'] };
  await fs.writeFile(claudeFile, JSON.stringify({ preferences: { theme: 'dark' }, mcpServers: { other: foreign } }));
  const foreignPlugin = { name: 'other', source: { source: 'local', path: './plugins/other' } };
  await fs.writeFile(marketplaceFile, JSON.stringify({ name: 'existing', custom: 7, plugins: [foreignPlugin] }));
  const options = { home, dataDir: path.join(home, 'data'), platform: 'darwin', locale: 'it', sourceRoot: await extractLocal(home) };
  const installed = await installLocal(options);
  const config = await json(claudeFile);
  assert.deepEqual(config.mcpServers.other, foreign);
  assert.equal(config.preferences.theme, 'dark');
  const marketplace = await json(marketplaceFile);
  assert.equal(marketplace.name, 'existing');
  assert.equal(marketplace.custom, 7);
  assert.deepEqual(marketplace.plugins[0], foreignPlugin);
  // The real client resolves a personal marketplace from the profile root.
  const plugin = path.resolve(home, marketplace.plugins[1].source.path);
  assert.equal(plugin, path.join(home, '.agents/plugins/plugins/prompt-library'));
  assert.equal((await fs.stat(plugin)).isDirectory(), true);
  const skillZip = unzipSync(new Uint8Array(await fs.readFile(installed.claudeSkill)));
  assert.deepEqual(Object.keys(skillZip), ['plib/SKILL.md']);
  assert.equal(new TextDecoder().decode(skillZip['plib/SKILL.md']), await fs.readFile(path.join(root, 'claude/skills/plib/SKILL.md'), 'utf8'));
  const guide = await fs.readFile(installed.page, 'utf8');
  assert.match(guide, /href="\.\/claude-plib-skill.zip" download/);
  assert.match(guide, /Carica competenza/);
  assert.match(guide, /non compare nella lista Plugin/);
  const chatgpt = (await json(path.join(plugin, '.mcp.json'))).mcpServers['prompt-library'];
  assert.deepEqual(chatgpt, { type: 'stdio', ...config.mcpServers['prompt-library'] });
  const agentPlugin = (await json(path.join(plugin, 'mcp.json'))).mcpServers['prompt-library'];
  assert.equal(agentPlugin.command, 'node');
  assert.equal(agentPlugin.args[0], chatgpt.args[0]);
  assert.equal(agentPlugin.cwd, '${PLUGIN_ROOT}');
  assert.equal(agentPlugin.env.PROMPT_LIBRARY_DATA_DIR, installed.dataDir);
  assert.equal(agentPlugin.env.PATH.split(path.delimiter)[0], path.dirname(installed.node));
  assert.equal(new URL(installed.pluginLink).pathname, '/install/prompt-library');
  assert.equal(new URL(installed.pluginLink).searchParams.get('marketplace'), 'existing');
  assert.equal(new URL(installed.pluginLink).searchParams.has('pluginName'), false);
  assert.equal(installed.codexInstallation.status, 'manual');
  assert.equal((await json(path.join(plugin, 'plugin.json'))).version, version);
  assert.equal((await json(path.join(plugin, '.codex-plugin/plugin.json'))).version, version);
  assert.equal((await json(path.join(plugin, 'plugin.json'))).name, path.basename(plugin));
  const a = await connect(config.mcpServers['prompt-library']);
  const b = await connect({ ...agentPlugin, cwd: plugin });
  try {
    assert.equal(a.getServerVersion()?.version, version);
    assert.match(a.getInstructions(), /'plib <title>'.*promptTitle/);
    const tools = (await a.listTools()).tools;
    assert.deepEqual(tools.map(t => t.name).sort(), ['create','dashboard','delete','edit','list','use']);
    assert.equal(tools.find(t => t.name === 'dashboard')._meta.ui.resourceUri, 'ui://prompt-library/prompt-library-v10.html');
    for (const name of ['dashboard', 'list']) {
      const result = await a.callTool({ name, arguments: {} });
      assert.equal(result.structuredContent.serverVersion, version);
    }
    const content = '  \n Test condiviso in italiano \n\n ';
    const created = await a.callTool({ name: 'create', arguments: { title: 'Shared', content } });
    assert.equal(created.isError, undefined);
    const prompt = created.structuredContent.prompt;
    assert.equal((await b.callTool({ name: 'use', arguments: { promptNumber: prompt.number } })).structuredContent.prompt.content, content);
    const byTitle = await b.callTool({ name: 'use', arguments: { promptTitle: '  SHARED  ' } });
    assert.equal(byTitle.structuredContent.prompt.id, prompt.id);
    assert.equal(byTitle.structuredContent.prompt.content, content);
    const partial = await b.callTool({ name: 'use', arguments: { promptTitle: 'Shar' } });
    assert.equal(partial.isError, true);
    const [one, two] = await Promise.all([
      a.callTool({ name: 'create', arguments: { title: 'Shared', content: 'A' } }),
      b.callTool({ name: 'create', arguments: { title: 'Concurrent B', content: 'B' } }),
    ]);
    assert.notEqual(one.structuredContent.prompt.number, two.structuredContent.prompt.number);
    const ambiguous = await b.callTool({ name: 'use', arguments: { promptTitle: 'Shared' } });
    assert.equal(ambiguous.isError, true);
    assert.ok(ambiguous.content[0].text.includes(`#${prompt.number}, #${one.structuredContent.prompt.number}`));
    assert.equal(ambiguous.structuredContent, undefined);
    // Reproduce the wrong 0.4.14 entry; repair only our managed installation.
    marketplace.plugins[1].source.path = './plugins/prompt-library';
    await fs.writeFile(marketplaceFile, JSON.stringify(marketplace));
    await installLocal(options);
    assert.equal((await json(marketplaceFile)).plugins.filter(p => p.name === 'prompt-library').length, 1);
    assert.equal(path.resolve(home, (await json(marketplaceFile)).plugins[1].source.path), plugin);
    assert.deepEqual((await json(marketplaceFile)).plugins[0], foreignPlugin);
    assert.equal((await b.callTool({ name: 'use', arguments: { promptNumber: prompt.number } })).structuredContent.prompt.content, content);
    const edited = await b.callTool({ name: 'edit', arguments: { promptNumber: prompt.number, title: 'Edited' } });
    assert.equal(edited.structuredContent.prompt.content, content);
    for (const uri of ['ui://prompt-library/prompt-library-v10.html', 'ui://prompt-library/prompt-library-v9.html', 'ui://prompt-library/prompt-library-v8.html', 'ui://prompt-library/prompt-library-v7.html', 'ui://prompt-library/prompt-library-v6.html', 'ui://prompt-library/prompt-library-v5.html', 'ui://prompt-library/prompt-library-v4.html', 'ui://prompt-library/prompt-library-v3.html']) {
      const resource = (await a.readResource({ uri })).contents[0].text;
      assert.match(resource, /id="copy-button"/);
      assert.match(resource, /id="send-button"/);
    }
    const prepared = await a.callTool({ name: 'delete', arguments: { promptNumber: prompt.number } });
    assert.equal(prepared.isError, undefined);
    assert.equal(prepared.structuredContent.confirmationRequired, true);
    assert.equal((await b.callTool({ name: 'use', arguments: { promptNumber: prompt.number } })).structuredContent.prompt.title, 'Edited');
    const invalid = await a.callTool({ name: 'delete', arguments: { promptNumber: prompt.number, confirmationCode: '000000' } });
    assert.equal(invalid.isError, true);
    const deleted = await a.callTool({ name: 'delete', arguments: { promptNumber: prompt.number, confirmationCode: prepared.structuredContent.confirmationCode } });
    assert.equal(deleted.structuredContent.deletedPrompt.number, prompt.number);
    assert.equal((await b.callTool({ name: 'use', arguments: { promptNumber: prompt.number } })).isError, true);
  } finally { await a.close(); await b.close(); }
  assert.ok((await fs.readdir(path.dirname(claudeFile))).some(x => x.endsWith('.bak')));
});

test('foreign server or malformed JSON are rejected before modifying either client', async t => {
  const home = await temporary(t);
  const file = claudeConfigPath('darwin', home);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const original = '{"mcpServers":{"prompt-library":{"command":"foreign"}}}';
  await fs.writeFile(file, original);
  const options = { home, dataDir: path.join(home, 'data'), platform: 'darwin', sourceRoot: await extractLocal(home) };
  await assert.rejects(installLocal(options), /already has/);
  assert.equal(await fs.readFile(file, 'utf8'), original);
  await fs.writeFile(file, '{invalid');
  await assert.rejects(installLocal(options), /Invalid JSON/);
  assert.equal(await fs.readFile(file, 'utf8'), '{invalid');
  assert.equal(await fs.access(path.join(home, '.agents/plugins/marketplace.json')).then(() => true, () => false), false);
  // A broken configuration of an unselected client must not block the other client.
  await installLocal({ ...options, clients: ['chatgpt'] });
  assert.equal(await fs.readFile(file, 'utf8'), '{invalid');
});

test('Windows and Linux paths are generated without touching the real user profile', async t => {
  const home = await temporary(t);
  const oldAppData = process.env.APPDATA;
  process.env.APPDATA = path.join(home, 'AppData/Roaming');
  try {
    for (const platform of ['win32', 'linux']) {
      const plan = await installLocal({ home, platform, dataDir: path.join(home, platform), dryRun: true });
      assert.ok(plan.claudeConfig.startsWith(home));
      assert.ok(plan.installDir.startsWith(home));
      assert.equal(await fs.access(plan.claudeConfig).then(() => true, () => false), false);
    }
  } finally { if (oldAppData === undefined) delete process.env.APPDATA; else process.env.APPDATA = oldAppData; }
});

test('all platform profiles register a resolvable marketplace path and no Claude skill when unselected', async t => {
  const home = await temporary(t);
  const sourceRoot = await extractLocal(home);
  for (const platform of ['darwin', 'win32', 'linux']) {
    const profile = path.join(home, platform);
    const installed = await installLocal({ home: profile, platform, clients: ['chatgpt'], sourceRoot });
    const entry = (await json(installed.marketplace)).plugins[0];
    const plugin = path.resolve(profile, entry.source.path);
    assert.equal((await json(path.join(plugin, 'plugin.json'))).version, version);
    assert.match(entry.source.path, /^\.\//);
    assert.equal(installed.claudeSkill, undefined);
    assert.doesNotMatch(await fs.readFile(installed.page, 'utf8'), /claude-plib-skill.zip/);
  }
});

test('legacy or redirected entries without matching installer ownership are preserved', async t => {
  const home = await temporary(t);
  const marketplace = path.join(home, '.agents/plugins/marketplace.json');
  await fs.mkdir(path.dirname(marketplace), { recursive: true });
  const original = JSON.stringify({ plugins: [{ name: 'prompt-library', source: { source: 'local', path: './plugins/prompt-library' } }] });
  await fs.writeFile(marketplace, original);
  await assert.rejects(installLocal({ home, clients: ['chatgpt'], sourceRoot: await extractLocal(home) }), /different Prompt Library/);
  assert.equal(await fs.readFile(marketplace, 'utf8'), original);
});

test('Claude-only English setup supplies a skill without creating a ChatGPT plugin', async t => {
  const home = await temporary(t);
  const installed = await installLocal({ home, platform: 'darwin', clients: ['claude'], locale: 'en', sourceRoot: await extractLocal(home) });
  const page = await fs.readFile(installed.page, 'utf8');
  assert.match(page, /Upload a skill/);
  assert.match(page, /does not appear in the Plugins list/);
  assert.equal(await fs.access(installed.marketplace).then(() => true, () => false), false);
  assert.equal(installed.pluginLink, undefined);
  assert.deepEqual(Object.keys(unzipSync(new Uint8Array(await fs.readFile(installed.claudeSkill)))), ['plib/SKILL.md']);
});

test('official CLI installation is optional and confirmed only for the selected plugin', async t => {
  const home = await temporary(t);
  assert.deepEqual(await installCodexPlugin(undefined, 'personal'), { status: 'manual' });
  assert.equal((await installCodexPlugin(path.join(home, 'missing'), 'personal')).status, 'manual');
  const installed = await installCodexPlugin('fake-codex', 'personal', (command, args, options, done) => {
    assert.equal(command, 'fake-codex');
    assert.deepEqual(args, ['plugin', 'add', 'prompt-library@personal', '--json']);
    assert.equal(options.timeout, 30000);
    done(null, JSON.stringify({ pluginId: 'prompt-library@personal', installedPath: path.join(home, 'cache') }));
  });
  assert.equal(installed.status, 'installed');
  assert.match(createConnectionPage({ mode: 'local', clients: ['chatgpt'], codexInstalled: installed.status === 'installed' }), /client confirmed local plugin installation/);
  const unrelated = (command, args, options, done) => done(null, JSON.stringify({ pluginId: 'another-plugin@personal', installedPath: 'foreign' }));
  assert.equal((await installCodexPlugin('fake-codex', 'personal', unrelated)).status, 'manual');
});

test('prebuilt installer, MCPB and plugin run independently after extraction', async t => {
  const home = await temporary(t);
  const files = unzipSync(new Uint8Array(await fs.readFile(path.join(root, `dist/prompt-library-local-${version}.zip`))));
  assert.equal(JSON.parse(new TextDecoder().decode(files['prompt-library-local/plugin.json'])).version, version);
  assert.equal(JSON.parse(new TextDecoder().decode(files['prompt-library-local/.codex-plugin/plugin.json'])).version, version);
  assert.equal((await json(path.join(root, '.agents/plugins/plugins/prompt-library/plugin.json'))).version, version);
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(home, 'extracted', name);
    await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, content);
  }
  const extracted = path.join(home, 'extracted/prompt-library-local');
  assert.equal(await fs.access(path.join(extracted, 'src')).then(() => true, () => false), false);
  await installLocal({ home: path.join(home, 'profile'), dataDir: path.join(home, 'archive'), sourceRoot: extracted });
  const alias = path.join(home, 'alias');
  await fs.symlink(extracted, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const output = execFileSync(process.execPath, [path.join(alias, 'install/local.mjs'), '--home', path.join(home, 'cli-profile'), '--data-dir', path.join(home, 'cli-archive'), '--no-open'], { encoding: 'utf8' });
  assert.ok(JSON.parse(output).page, 'CLI works through symlinked paths');
  const mcpb = unzipSync(new Uint8Array(await fs.readFile(path.join(root, 'dist/prompt-library.mcpb'))));
  assert.equal(JSON.parse(new TextDecoder().decode(mcpb['manifest.json'])).version, version);
  for (const [name, content] of Object.entries(mcpb)) {
    const target = path.join(home, 'mcpb', name);
    await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, content);
  }
  await probeLocal(process.execPath, path.join(home, 'mcpb/server/local.js'));
  await probeLocal(process.execPath, path.join(root, '.agents/plugins/plugins/prompt-library/server/local.js'));
});
