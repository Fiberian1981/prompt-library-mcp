# Guida di installazione

[English](install.md) · [Torna al README](../README.it.md)

Se usi Claude Desktop o Codex sullo stesso computer, parti da **Locale**. Se vuoi collegarti alla libreria da più dispositivi, usa **Server**.

[Locale](#locale) · [Server](#server) · [Aggiornamenti](#aggiornare-prompt-library)

## Locale

### Requisiti e avvio

Scarica ed estrai lo ZIP **prompt-library-local** da [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest). Installa le app desktop che vuoi usare. Il primo avvio richiede Internet; macOS e Linux richiedono `curl` e `tar`, Windows usa PowerShell. L’installer scarica Node.js 22 dal sito ufficiale e verifica il checksum. Dai sorgenti compila il progetto; il pacchetto precompilato evita la compilazione.

Avvia **Install.command** su macOS, **Install.cmd** su Windows oppure `bash install-local.sh` su Linux. Se macOS impedisce il doppio clic, dalla cartella estratta esegui `bash Install.command`. Su Linux serve un ambiente desktop per aprire la guida.

### Collegare le app

- **Codex in ChatGPT desktop:** se Codex CLI è disponibile, il plugin viene installato automaticamente e la guida lo conferma. Altrimenti usa **Apri plugin in ChatGPT → Installa**. Riavvia l’app e prova `plib` in una nuova conversazione locale di Codex. Se il pulsante apre solo l’app e hai il CLI, esegui `codex plugin add prompt-library@personal` (sostituisci `personal` se il marketplace ha un altro nome).
- **Claude Desktop:** riavvia l’app e verifica **prompt-library** in **Impostazioni → Connettori**, non nella lista Plugin. Dalla guida scarica la skill e importala in **Personalizza → Competenze → Aggiungi → Carica competenza**; attiva `plib`. Se manca il caricamento, verifica **Esecuzione codice e creazione file** nelle funzionalità e i permessi dell’account. Apri una nuova chat e prova `plib`.

I nomi dei menu possono variare. La skill Claude è importata nell’account, ma il connettore locale legge solo i dati di questo computer: non rende l’archivio disponibile sul web. Se il comando breve non viene riconosciuto, chiedi di aprire la dashboard usando il connettore prompt-library.

La configurazione locale prepara Codex e Claude Desktop; Chat e Work richiedono prove separate. L'installazione locale è stata verificata su macOS. Il server Linux è stato verificato, mentre il collegamento ai client desktop Linux non è stato collaudato nativamente. Le configurazioni Windows passano i test di generazione, ma il funzionamento su Windows resta da provare e non è garantito.

### Opzioni e dati

```bash
bash install-local.sh --clients claude --lang it
bash install-local.sh --clients chatgpt --data-dir /percorso/archivio
```

Senza `--clients` prepara entrambe le integrazioni; `--no-open` evita l’apertura della guida. L’archivio predefinito è:

| Sistema | Cartella |
| --- | --- |
| macOS | `~/Library/Application Support/Prompt Library` |
| Windows | `%APPDATA%/Prompt Library` |
| Linux | `$XDG_DATA_HOME/prompt-library` oppure `~/.local/share/prompt-library` |

Le app configurate usano lo stesso archivio. Per verificarlo, salva un prompt da una e leggilo dall’altra. Per il backup conserva la cartella dati. Gli aggiornamenti preservano l’archivio e le configurazioni estranee a Prompt Library.

## Server

### Installare e creare l’account

Scarica lo ZIP **prompt-library-server** da [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest). Estrai i file in una cartella diversa dalla destinazione dell’installazione, che è `~/prompt-library-server`, poi avvia `bash install-server.sh`. Su Debian/Ubuntu l’installer può predisporre Python 3 e proporre Docker; sulle altre distribuzioni devi avere già installati Python 3, Docker Engine e Compose.

Puoi fornire l’URL HTTPS definitivo oppure configurarlo in seguito:

```bash
bash install-server.sh --public-url https://prompts.example.com --lang it
```

L’app ascolta su `0.0.0.0:3001`. Apri il link personale stampato dal terminale e scegli utente e password di almeno 12 caratteri. Se usi il link HTTP, sostituisci solo `SERVER-IP` con l’indirizzo del server: **conserva `#setup=…`**, necessario per creare il primo account. Il link si disattiva dopo il salvataggio; `ACCESS.txt` conserva quel link, non la password scelta.

DNS, HTTPS e proxy vanno configurati secondo la tua rete: [esempi](server-network.it.md). La verifica del container non dimostra che i client possano raggiungerlo. Quando HTTPS è pronto, la guida è su `/setup/` e l’endpoint MCP su `/mcp`.

### Collegare i client

- **ChatGPT:** dal Web apri **Plugin → Aggiungi → Crea server MCP personalizzato**. Nome **Prompt Library**, connessione **URL del server**, indirizzo MCP dalla guida e **OAuth**. Scegli registrazione dinamica **DCR** se richiesta, crea/installa il plugin e autorizza con le credenziali. In una nuova chat seleziona **@ → Prompt Library**. Usa lo stesso account sul desktop. [Guida ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt)
- **Claude Web/Desktop:** dalla guida scarica il plugin, importalo in **Personalizza → Plugin → Aggiungi → Carica plugin** e collega il connettore del plugin con OAuth, **Registra automaticamente/DCR** e le credenziali. Attivalo nella chat: la skill `plib` è già inclusa. In alternativa puoi aggiungere un connettore remoto personalizzato con lo stesso URL. [Guida Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- **QwenWork:** se il tuo account permette di aggiungere un connettore MCP remoto con OAuth, usa l’URL `/mcp` mostrato nella guida e autorizza il collegamento. Attivalo in una nuova sessione, poi scrivi `plib`. I menu e le opzioni di autenticazione dipendono dalla versione e dal piano. [Connettori QwenWork](https://docs.qwenwork.ai/desktop/connectors)
- **Codex desktop:** aggiungi un server MCP **Streamable HTTP**, incolla l’URL e completa l’autenticazione.

La disponibilità dipende dall’account. La skill comandi separata, scaricabile dalla guida, contiene istruzioni: non crea un collegamento MCP. In ChatGPT Web/Chat l’importazione diretta come skill non è verificata; puoi usare il testo nelle istruzioni di progetto o nella chat.

## Aggiornare Prompt Library

- **Locale:** scarica il nuovo ZIP locale e riesegui l’installer per lo stesso utente e archivio. Riapri i client.
- **Server:** fai una copia di `.env` e del volume, poi riesegui l’installer dalla nuova cartella estratta. Indica con `--install-dir` la directory già in uso se hai scelto un percorso personalizzato. Se conservi l’URL, puoi usare il connettore esistente. In ChatGPT usa **Aggiorna strumenti** sul connettore e apri una nuova chat. Per gli altri client, apri una nuova sessione. La pagina `/setup/` serve il plugin e le skill aggiornati, che puoi importare nel client se vuoi aggiornare le copie già installate.
- **Verifica:** scrivi `plib` in una nuova chat. La dashboard indica la versione del widget e quella del server.

### Opzioni del server e versioni precedenti

L’installer conserva account e volume dati. `--bind` e `--port` impostano IP e porta, mentre `--public-url` cambia l’indirizzo OAuth. Un cambio di URL richiede di collegare nuovamente i client. `--prepare-only` genera i file senza avviare Docker.

Prima di aggiornare un server dalla 0.4.16 o precedente, esegui il backup del volume dati Docker. Dalla 0.4.17, l’avvio sostituisce i token OAuth salvati con hash non reversibili. Ripristinare solo il codice precedente non recupera le sessioni esistenti sul database aggiornato. Per conservarle, ripristina il database precedente insieme al vecchio codice; altrimenti ricollega i client. La conversione dei token non modifica i prompt salvati.

### Cambiare o recuperare le credenziali

Per cambiare credenziali, apri `/setup/` e premi **Cambia credenziali**. Se le hai perse, entra nel terminale del server:

```bash
cd ~/prompt-library-server
bash ./admreset.sh
```

Lo script chiede nuovo utente, password e conferma. I prompt restano intatti; sessioni e token vengono revocati: riautentica i provider. Per il backup conserva configurazione `.env`, `ACCESS.txt` e volume Docker. **Non usare `docker compose down -v` se vuoi conservare i dati.**

## Installazioni manuali e compilazione

Per generare i pacchetti partendo dal checkout completo del repository servono Node.js 20, 22 o 24 e npm. I test degli installer richiedono Python 3:

```bash
npm ci
npm run pack
```

Produce MCPB, plugin Codex, ZIP installer e skill in `dist/` (il plugin Codex è in `.agents/plugins/plugins/prompt-library/`). Puoi usare il MCPB tramite **Claude → Impostazioni → Estensioni → Impostazioni avanzate → Installa estensione**, poi importare lo ZIP della skill Claude.

Per una nuova installazione Docker manuale, copia `.env.example` in `.env`, imposta URL HTTPS e credenziali uniche e avvia `docker compose up -d --build`. Per aggiornare un’installazione gestita dallo ZIP server, segui la procedura di aggiornamento sopra. L’esempio per un servizio systemd nativo è disponibile nel repository sorgente in `deploy/systemd/`. Gli esempi proxy sono nella [guida rete](server-network.it.md).

Per ChatGPT Web con archivio locale puoi usare un [Secure MCP Tunnel personale](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels): segui la configurazione ufficiale, associa il tunnel al workspace e collega il server stdio. Nel modulo MCP scegli **Tunnel** e **Nessuna autenticazione** per il server locale. Il percorso richiede permessi Platform e una verifica nel client; non è necessario per l’installazione desktop.
