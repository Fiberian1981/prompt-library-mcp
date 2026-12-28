import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { build } from 'esbuild';

const serverFile = fileURLToPath(new URL('../server/local.js', import.meta.url));

async function load(entry) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true, format: 'esm', write: false,
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

test('archive transfer over stdio preserves data and requires explicit conflict choices', async (t) => {
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'plib-archive-'));
  const clients = [];
  t.after(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await fs.rm(work, { recursive: true, force: true });
  });
  async function connect(directory) {
    const client = new Client({ name: 'archive-test', version: '1.0.0' });
    clients.push(client);
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [serverFile],
      env: { ...process.env, PROMPT_LIBRARY_DATA_DIR: directory, PROMPT_LIBRARY_LOCALE: 'en' },
    }));
    return (name, args = {}) => client.callTool({ name, arguments: args });
  }
  const { exportArchive, previewArchive } = await load('../src/archive.ts');
  const source = await connect(path.join(work, 'source'));
  const targetDir = path.join(work, 'target');
  const target = await connect(targetDir);
  const targetFile = path.join(targetDir, 'prompts.json');
  const content = '  Caffè 🧪\r\n\r\n {{nome}} / {{nome}} 漢字\n e\u0301  ';
  const first = { number: 2, title: 'Unicode', content, category: 'Prove', favorite: true };
  const second = { number: 3, title: 'Original number', content: 'Keep my number' };
  const third = { number: 5, title: 'Another conflict', content: 'Skip me' };
  for (const prompt of [first, second, third]) {
    assert.equal((await source('create', prompt)).isError, undefined);
  }
  const archive = JSON.parse(JSON.stringify(exportArchive((await source('list')).structuredContent.prompts)));
  assert.deepEqual(Object.keys(archive), ['format', 'version', 'prompts']);
  assert.deepEqual(Object.keys(archive.prompts[0]).sort(), ['category', 'content', 'favorite', 'id', 'number', 'title']);
  assert.equal(archive.prompts[0].content, content);

  await target('create', { number: 2, title: 'Existing', content: 'Keep me' });
  await target('create', { number: 5, title: 'Also existing', content: 'Keep me too' });
  const before = (await target('list')).structuredContent;
  const snapshot = await fs.readFile(targetFile);
  assert.deepEqual(previewArchive(archive, before.prompts).map(({ numberOwner }) => numberOwner?.title), [
    'Existing', undefined, 'Also existing',
  ]);

  for (const invalidArchive of [
    { ...archive, version: 2 },
    { ...archive, prompts: [...archive.prompts, archive.prompts[0]] },
    { ...archive, prompts: [{ ...archive.prompts[0], content: '   ' }] },
    { ...archive, prompts: [{ ...archive.prompts[0], number: 0 }] },
    { ...archive, token: 'invalid extra field' },
  ]) {
    const result = await target('create', { archiveImport: { archive: invalidArchive, revision: before.revision, renumber: [] } });
    assert.equal(result.isError, true);
    assert.deepEqual(await fs.readFile(targetFile), snapshot);
  }
  assert.equal((await target('create', {
    archiveImport: { archive, revision: before.revision - 1, renumber: [2] },
  })).isError, true);
  assert.equal((await target('create', {
    archiveImport: { archive, revision: before.revision, renumber: [3] },
  })).isError, true);
  assert.deepEqual(await fs.readFile(targetFile), snapshot, 'preview and rejected commits leave the file intact');

  const result = await target('create', { archiveImport: { archive, revision: before.revision, renumber: [2] } });
  assert.equal(result.isError, undefined);
  assert.equal(result.structuredContent.importedCount, 2);
  assert.equal(result.structuredContent.revision, before.revision + 1);
  assert.deepEqual(result.structuredContent.prompts.map((prompt) => [prompt.number, prompt.title]), [
    [2, 'Existing'], [3, second.title], [5, 'Also existing'], [6, first.title],
  ]);
  const moved = (await target('use', { promptNumber: 6 })).structuredContent.prompt;
  assert.equal(moved.content, content);
  assert.equal(moved.category, first.category);
  assert.equal(moved.favorite, first.favorite);
  assert.equal((await target('edit', { promptNumber: 6, newNumber: 8, content: 'Edited locally' })).isError, undefined);

  const imported = (await target('list')).structuredContent;
  assert.equal(previewArchive(archive, imported.prompts)[0].duplicate.number, 8);
  const after = await fs.readFile(targetFile);
  const reimport = { archive, revision: imported.revision, renumber: [] };
  assert.equal((await target('create', { archiveImport: reimport })).isError, true);
  assert.deepEqual(await fs.readFile(targetFile), after);
  const explicitCopy = await target('create', { archiveImport: { ...reimport, renumber: [2] } });
  assert.equal(explicitCopy.structuredContent.importedCount, 1);
  assert.equal((await target('use', { promptNumber: 9 })).structuredContent.prompt.content, content);
});

test('variables are unique and substitutions preserve the template and literal values', async () => {
  const { templateVariables, fillTemplate } = await load('../web/template.ts');
  const original = '  Ciao {{nome}} / {{ nome }}\r\n\r\n{{città}} {{progetto}}  ';
  assert.deepEqual(templateVariables(original), ['nome', 'città', 'progetto']);
  const values = new Map([['nome', '$& {{progetto}}'], ['città', '  ']]);
  assert.deepEqual(fillTemplate(original, values), {
    preview: '  Ciao $& {{progetto}} / $& {{progetto}}\r\n\r\n{{città}} {{progetto}}  ',
    missing: ['città', 'progetto'],
  });
  values.set('città', 'Forlì');
  values.set('progetto', 'Prompt Library');
  assert.equal(fillTemplate(original, values).preview,
    '  Ciao $& {{progetto}} / $& {{progetto}}\r\n\r\nForlì Prompt Library  ');
  assert.equal(fillTemplate(original, new Map()).preview, original);
  assert.deepEqual(fillTemplate('Testo normale', values), { preview: 'Testo normale', missing: [] });
});

test('editor inserts at the selected range and removes only the chosen variable', async () => {
  const { insertTemplateVariable, removeTemplateVariable, templateVariables } = await load('../web/template.ts');
  const template = '  Ciao {{nome}} / {{ nome }}\r\n\r\n{{città}} {{progetto}}  ';
  const cursor = template.indexOf(' / ');
  assert.equal(insertTemplateVariable(template, 'anche_ü', cursor, cursor),
    '  Ciao {{nome}}{{anche_ü}} / {{ nome }}\r\n\r\n{{città}} {{progetto}}  ');
  assert.equal(insertTemplateVariable(template, 'persona', 7, cursor),
    '  Ciao {{persona}} / {{ nome }}\r\n\r\n{{città}} {{progetto}}  ');
  assert.equal(insertTemplateVariable(template, 'altro', 10, 10), null);
  const updated = removeTemplateVariable(template, 'nome');
  assert.equal(updated, '  Ciao  / \r\n\r\n{{città}} {{progetto}}  ');
  assert.deepEqual(templateVariables(updated), ['città', 'progetto']);
  assert.equal(removeTemplateVariable('{{{nome}}} {{Nome}} {{nome}}', 'nome'), '{{{nome}}} {{Nome}} ');
});
