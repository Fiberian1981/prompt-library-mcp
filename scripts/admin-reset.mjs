import Database from 'better-sqlite3';
import { randomBytes, scryptSync } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function resetAccount(filename, username, password) {
  username = username.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{1,64}$/.test(username)) throw new Error('Username: 1–64 letters, numbers, dots, hyphens or underscores.');
  if (password.length < 12 || password.length > 1024) throw new Error('Password: 12–1024 characters.');
  const db = new Database(filename, { fileMustExist: true });
  try {
    const salt = randomBytes(16);
    const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    const stored = `scrypt$32768$8$1$${salt.toString('base64url')}$${hash.toString('base64url')}`;
    db.transaction(() => {
      const users = db.prepare('SELECT id FROM oauth_users').all();
      if (users.length > 1) throw new Error('Multiple accounts found; reset stopped.');
      if (users.length) db.prepare('UPDATE oauth_users SET username=?, password_hash=? WHERE id=?').run(username, stored, users[0].id);
      else db.prepare('INSERT INTO oauth_users (id, username, password_hash) VALUES (?, ?, ?)').run('owner', username, stored);
      for (const table of ['oauth_sessions', 'oauth_authorization_codes', 'oauth_access_tokens', 'oauth_refresh_tokens']) db.prepare(`DELETE FROM ${table}`).run();
    }).immediate();
  } finally { db.close(); }
}

// Read directly from the terminal: secrets are never echoed or passed in arguments.
function prompt(label, hidden = false) {
  return new Promise((resolve, reject) => {
    process.stdout.write(label);
    let value = '';
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    process.stdin.resume();
    const finish = () => { process.stdin.off('data', onData); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n'); };
    const onData = chunk => {
      for (const char of chunk) {
        if (char === '\u0003' || char === '\u0004') { finish(); reject(new Error('Cancelled / Annullato.')); return; }
        if (char === '\r' || char === '\n') { finish(); resolve(value); return; }
        if (char === '\u007f' || char === '\b') { if (value.length) { value = value.slice(0, -1); if (!hidden) process.stdout.write('\b \b'); } }
        else if (char >= ' ' && char !== '\u001b') { value += char; if (!hidden) process.stdout.write(char); }
      }
    };
    process.stdin.on('data', onData);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.stdin.isTTY) throw new Error('Run in an interactive terminal / Usa un terminale interattivo.');
    console.log('Reset owner credentials. Prompts are preserved; providers must authenticate again.\nReimposta le credenziali. I prompt restano; riautentica i provider.');
    const username = await prompt('New username / Nuovo utente: ');
    const password = await prompt('New password (12+ characters) / Nuova password: ', true);
    const confirmation = await prompt('Confirm password / Conferma password: ', true);
    if (password !== confirmation) throw new Error('Passwords do not match / Le password non coincidono.');
    resetAccount(process.env.PROMPT_LIBRARY_OAUTH_DATABASE || '/data/oauth.sqlite', username, password);
    console.log('Credentials updated / Credenziali aggiornate.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
