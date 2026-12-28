function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** Connection guide and account forms; stored credentials are never rendered. */
export function renderServerSetup(publicBaseUrl: URL, locale: string, pending: boolean, claudePluginAvailable = false, accountPending = false, commandSkillAvailable = false): string {
  const it = locale === "it";
  const base = publicBaseUrl.href.replace(/\/$/, "");
  const url = `${base}/mcp`;
  const title = it ? "Collega Prompt Library" : "Connect Prompt Library";
  const intro = it
    ? "Tutti i client collegati usano lo stesso archivio sul server. Questa pagina è fornita dall’applicazione, con qualsiasi proxy."
    : "All connected clients share the server archive. This page is provided by the application, with any proxy.";
  const network = pending
    ? (it ? "L’indirizzo HTTPS definitivo deve ancora essere impostato. Riesegui l’installer con --public-url https://TUO-INDIRIZZO. Configura HTTPS e la rete prima di collegare i client."
      : "The final HTTPS address has not been set. Rerun the installer with --public-url https://YOUR-ADDRESS. Configure HTTPS and networking before connecting clients.")
    : (it ? "Prima di collegare i client, verifica che l’indirizzo HTTPS qui sotto sia raggiungibile dal client e che il certificato sia accettato. Il funzionamento del container HTTP non verifica DNS, HTTPS o rete."
      : "Before connecting clients, check that the HTTPS address below is reachable from the client and its certificate is trusted. A working HTTP container does not verify DNS, HTTPS or networking.");
  const cards = [
    ["ChatGPT · Web e Desktop", it
      ? "Da ChatGPT Web apri Plugin → + → Aggiungi server MCP personalizzato. Nome: Prompt Library. Scegli URL del server, incolla l’indirizzo MCP qui sopra e seleziona OAuth (DCR se richiesto). Accetta l’avviso, crea il plugin e installalo dai plugin personali. Accedi con le credenziali scelte e conferma il consenso. Con lo stesso account il collegamento sarà disponibile anche nell’app desktop. In una nuova chat digita @, seleziona Prompt Library e scrivi plib. Prova separatamente Chat e Work. Se plib non viene riconosciuto, seleziona esplicitamente Prompt Library e chiedi di aprire la dashboard."
      : "From ChatGPT on the web open Plugins → + → Add custom MCP server. Name it Prompt Library. Choose Server URL, paste the MCP address above and select OAuth (DCR if requested). Accept the notice, create the plugin and install it from your personal plugins. Sign in with your chosen credentials and approve access. Using the same account makes the connection available in the desktop app too. In a new chat type @, select Prompt Library and write plib. Test Chat and Work separately. If plib is not recognized, explicitly select Prompt Library and ask to open the dashboard.",
      "https://chatgpt.com/plugins"],
    ["Codex · ChatGPT desktop", it
      ? "Impostazioni → Server MCP → Aggiungi server → Streamable HTTP. Incolla l’indirizzo e completa Autentica."
      : "Settings → MCP servers → Add server → Streamable HTTP. Paste the address and select Authenticate."],
  ];
  const claudePlugin = !pending && claudePluginAvailable
    ? `<article><h2>Claude · Web e Desktop</h2><p>${it
      ? 'Scarica il plugin completo, poi vai in Personalizza → Plugin → Aggiungi → Carica plugin. Dalla scheda Connettori del plugin collega Prompt Library con OAuth (Registra automaticamente), utente e password. Usa lo stesso account su Web e Desktop: basta una sola installazione. Attiva il plugin in una nuova chat e prova plib. La skill è già inclusa.'
      : 'Download the complete plugin, then open Customize → Plugins → Add → Upload plugin. Connect Prompt Library from the plugin’s Connectors tab using OAuth (Register automatically), username and password. Use the same account on the web and desktop: one installation is enough. Enable the plugin in a new chat and try plib. The skill is included.'}</p><a href="${escapeHtml(base)}/setup/claude-plugin.zip">${it ? 'Scarica plugin Claude' : 'Download Claude plugin'}</a></article>` : '';
  const credentials = it
    ? "Account pronto. Per collegare i provider usa l’utente e la password che hai scelto durante la configurazione."
    : "Account ready. Connect providers using the username and password chosen during setup.";
  const account = `<article id="account"><h2>${accountPending ? (it ? "Crea il tuo account" : "Create your account") : (it ? "Gestisci le credenziali" : "Manage credentials")}</h2>
${accountPending ? "" : `<p>${it ? "Puoi cambiare utente e password da questa pagina. I prompt restano salvati; dopo il cambio autorizza nuovamente i provider. Se hai perso le credenziali, apri il terminale del server, entra nella cartella di installazione (predefinita: ~/prompt-library-server) e lancia bash ./admreset.sh. Scegli nuovo utente e password e conferma: i prompt restano salvati." : "Change your username and password here. Prompts remain saved; authorize your providers again after changing credentials. If you lost your credentials, open the server terminal, enter the installation directory (default: ~/prompt-library-server) and run bash ./admreset.sh. Choose a new username and password and confirm: prompts remain saved."}</p><button id="change-credentials" type="button">${it ? "Cambia credenziali" : "Change credentials"}</button>`}
<p>${it ? "Scegli le credenziali che userai per collegare tutti i provider alla tua libreria." : "Choose the credentials you will use to connect all providers to your library."}</p>
<form id="account-form" action="account" method="post"${accountPending ? "" : " hidden"}>
${accountPending ? "" : `<label for="current-username">${it ? "Utente attuale" : "Current username"}</label><input id="current-username" name="currentUsername" autocomplete="username" required><label for="current-password">${it ? "Password attuale" : "Current password"}</label><input id="current-password" type="password" name="currentPassword" autocomplete="current-password" required>`}
<label for="username">${accountPending ? (it ? "Utente" : "Username") : (it ? "Nuovo utente" : "New username")}</label><input id="username" name="username" autocomplete="username" pattern="(?:[a-zA-Z0-9_.]|-){1,64}" maxlength="64" required>
<small>${it ? "Da 1 a 64 lettere, numeri, punti, trattini o underscore." : "1–64 letters, numbers, dots, hyphens or underscores."}</small>
<label for="password">${accountPending ? "Password" : (it ? "Nuova password" : "New password")}</label><input id="password" type="password" name="password" autocomplete="new-password" minlength="12" maxlength="1024" required>
<label for="confirm-password">${it ? "Conferma password" : "Confirm password"}</label><input id="confirm-password" type="password" name="confirmPassword" autocomplete="new-password" minlength="12" maxlength="1024" required>
<small>${it ? "Usa almeno 12 caratteri. Salva queste credenziali nel tuo gestore password." : "Use at least 12 characters. Save these credentials in your password manager."}</small>
<p id="account-message" role="status"></p><button id="account-submit" disabled>${it ? "Salva e continua" : "Save and continue"}</button></form></article>`;
  const check = it
    ? "Scrivi plib. Salva un prompt di prova da un client e leggilo dagli altri. I connettori web devono poter raggiungere il server dalla loro infrastruttura: localhost e un IP LAN da soli non bastano. Disponibilità e autorizzazioni dipendono dall’account."
    : "Write plib. Save a test prompt in one client and read it from the others. Web connectors must reach the server from their infrastructure: localhost or a LAN IP alone is insufficient. Availability and permissions depend on your account.";
  return `<!doctype html><html lang="${it ? "it" : "en"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:17px system-ui;max-width:850px;margin:40px auto;padding:0 20px;background:#111827;color:#f3f4f6}article{background:#1f2937;padding:20px;border-radius:12px;margin:16px 0}p{line-height:1.6}input{width:100%;box-sizing:border-box;font:inherit;padding:12px}button,.button{display:inline-block;background:#2563eb;color:white;padding:12px 16px;border:0;border-radius:8px;font:inherit;text-decoration:none;cursor:pointer}label{display:block;margin:14px 0 6px}small{display:block;margin:8px 0;color:#d1d5db}button:disabled{opacity:.5;cursor:default}[hidden]{display:none!important}</style>
<h1>${title}</h1><p>${intro}</p>${account}<div id="providers"${accountPending ? " hidden" : ""}><article><h2>${it ? "Indirizzo e rete" : "Address and networking"}</h2><p>${network}</p></article>
${pending ? "" : `<input id="url" aria-label="MCP URL" readonly value="${escapeHtml(url)}"><button id="copy">${it ? "Copia indirizzo" : "Copy address"}</button>`}
<p>${credentials}</p>${claudePlugin}${cards.map(([name, body, link]) => `<article><h2>${escapeHtml(name)}</h2><p>${escapeHtml(body)}</p>${link ? `<a class="button" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${it ? "Apri Plugin ChatGPT" : "Open ChatGPT Plugins"}</a>` : ""}</article>`).join("")}${commandSkillAvailable ? `<article><h2>${it ? "Supporto comandi · facoltativo" : "Command support · optional"}</h2><p>${it ? "La skill aiuta a usare i comandi plib con il collegamento MCP già attivo. Contiene solo istruzioni. Nei client che importano skill autonome usa lo ZIP. Per ChatGPT Web/Chat non è verificata l’importazione diretta: scarica il testo e incollalo nelle istruzioni di un progetto, oppure allegalo alla chat chiedendo di seguirlo. L’allegato vale per quella conversazione e non installa una skill globale." : "The skill helps use plib commands with an already active MCP connection. It contains only instructions. Use the ZIP in clients that import standalone skills. Direct import in ChatGPT web/Chat has not been verified: download the text and paste it into project instructions, or attach it to a chat and ask the model to follow it. An attachment applies to that conversation and does not install a global skill."}</p><a class="button" href="${escapeHtml(base)}/setup/prompt-library-skill.zip">${it ? "Scarica skill comandi" : "Download command skill"}</a> <a class="button" href="${escapeHtml(base)}/setup/prompt-library-SKILL.md">${it ? "Scarica testo istruzioni" : "Download instructions text"}</a></article>` : ""}<p>${check}</p></div>
<script>document.getElementById('copy')?.addEventListener('click',async()=>{const f=document.getElementById('url');try{await navigator.clipboard.writeText(f.value)}catch{f.select();document.execCommand('copy')}})
const form=document.getElementById('account-form');
if(form){
 const initialSetup=${JSON.stringify(accountPending)};
 let token=new URLSearchParams(location.hash.slice(1)).get('setup')||'';
 history.replaceState(null,'',location.pathname+location.search);
 const message=document.getElementById('account-message');
 const button=document.getElementById('account-submit');
 document.getElementById('change-credentials')?.addEventListener('click',()=>{form.hidden=!form.hidden});
 message.textContent=!initialSetup?${JSON.stringify(it ? "Inserisci le credenziali attuali e scegli quelle nuove." : "Enter your current credentials and choose the new ones.")}:token?${JSON.stringify(it ? "Password di almeno 12 caratteri. Il link di configurazione si disattiva dopo il salvataggio." : "Use a password of at least 12 characters. The setup link is disabled after saving.")}:${JSON.stringify(it ? "Apri il link personale di configurazione fornito dall’installer per creare l’account." : "Open the personal setup link provided by the installer to create your account.")};
 button.disabled=initialSetup&&!token;
 window.addEventListener('hashchange',()=>{
  const linkToken=new URLSearchParams(location.hash.slice(1)).get('setup');
  if(initialSetup&&linkToken){
   token=linkToken;history.replaceState(null,'',location.pathname+location.search);
   message.textContent=${JSON.stringify(it ? "Scegli utente e password, poi salva per continuare." : "Choose username and password, then save to continue.")};button.disabled=false;
  }
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(document.getElementById('password').value!==document.getElementById('confirm-password').value){message.textContent=${JSON.stringify(it ? "Le password non coincidono." : "Passwords do not match.")};return}
  button.disabled=true;
  try{
   const body=new URLSearchParams(new FormData(form));body.set('token',token);
   const response=await fetch(form.action,{method:'POST',body});
   if(response.ok){location.reload();return}
   if(response.status===429){message.textContent=${JSON.stringify(it ? "Troppi tentativi. Attendi 15 minuti e riprova." : "Too many attempts. Wait 15 minutes and try again.")};button.disabled=false;return}
   const result=await response.json();
   message.textContent=result.error==='configured'?${JSON.stringify(it ? "Account già configurato. Ricarica la pagina per continuare." : "Account already configured. Reload the page to continue.")}:result.error==='credentials'?${JSON.stringify(it ? "Utente o password attuali non validi." : "Invalid current username or password.")}:result.error==='fields'?${JSON.stringify(it ? "Controlla utente e password: almeno 12 caratteri e conferma identica." : "Check username and password: at least 12 characters and matching confirmation.")}:${JSON.stringify(it ? "Link non valido o richiesta rifiutata. Riapri il link personale dell’installer." : "Invalid link or rejected request. Reopen your personal installer link.")};
  }catch{message.textContent=${JSON.stringify(it ? "Server non raggiungibile. Riprova." : "Server unavailable. Try again.")}}
  button.disabled=false;
 });
}
</script></html>`;
}
