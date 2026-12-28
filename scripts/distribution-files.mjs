// Only product files belong in distributable packages and public source exports.
const privateNames = new Set([
  'agents.md', 'claude.md', 'dossier.md', 'index.md', 'memory.md', 'handoff.md',
  '.git', '.codex', '.codex-attachments', '.ds_store', '__pycache__', 'node_modules', 'dist',
  'archivio_versioni', 'archivio_test', 'rollout_summaries', 'internal', 'private',
  'chats', 'logs',
]);

export function isDistributionFile(relative) {
  return relative.replaceAll('\\', '/').split('/').every(part => {
    const name = part.toLowerCase();
    return !privateNames.has(name) &&
      !(name.startsWith('.env') && name !== '.env.example') &&
      !/\.(?:log|bak|sqlite(?:-shm|-wal)?|db)$/.test(name);
  });
}
