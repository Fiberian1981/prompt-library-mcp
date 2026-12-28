# Server: esempi di accesso e rete

Primo avvio: apri il link personale `/setup/#setup=…` stampato dall’installer, scegli utente e password e premi **Salva e continua**. Per cambiarli in seguito, premi **Cambia credenziali** in `/setup/` e inserisci le credenziali attuali. I prompt restano salvati; dopo il cambio ricollega i provider. Conserva il link iniziale privatamente: non può sostituire un account esistente.

Il bind predefinito è `0.0.0.0` (tutte le interfacce IPv4). Apri la guida con un IP o nome host raggiungibile del server; `SERVER-IP` nell’output è un segnaposto. Le installazioni esistenti conservano il bind salvato; usa `--bind 0.0.0.0` per cambiarlo.

[English](server-network.md)

L’installer gestisce **un solo container Prompt Library**, il suo volume dati, le credenziali e la pubblicazione di una porta HTTP. Le configurazioni seguenti sono esempi da adattare alla propria infrastruttura; l’installer non applica DNS, certificati, proxy, NAT o regole di rete.

## Due indirizzi distinti

- **Backend HTTP:** dove ascolta il container, ad esempio `http://127.0.0.1:3001`. Scelto con `--bind` e `--port`.
- **URL HTTPS dei client:** l’indirizzo definitivo pubblicizzato da OAuth, scelto con `--public-url`, ad esempio `https://prompts.example.com`. Non aggiungere `/mcp`: lo aggiunge l’app.

Il container può essere installato senza conoscere l’URL definitivo. In quel caso `https://localhost` è un valore provvisorio e la guida lo segnala. Prima di collegare i client imposta l’URL HTTPS finale e rendilo raggiungibile con un certificato accettato dai client. L’HTTP del backend serve al proxy e alle verifiche locali; i client si autenticano tramite OAuth con utente e password del proprietario.

## Scenari

Esegui questi comandi dalla cartella dei sorgenti o dello ZIP estratto. Gli indirizzi sono esempi.

| Scenario | Opzioni dell’installer | Gestione esterna |
| --- | --- | --- |
| Solo sulla macchina Docker | `--bind 127.0.0.1 --port 3001` | Health e guida HTTP disponibili sulla macchina; per i client server occorre comunque HTTPS |
| Proxy sulla stessa macchina | `--bind 127.0.0.1 --public-url https://prompts.example.com` | Il proxy inoltra al backend locale |
| Proxy su un’altra macchina della LAN | `--bind 192.168.1.50 --public-url https://prompts.example.com` | Il proxy deve raggiungere quell’IP e porta |
| Client raggiungibili solo in LAN/VPN | `--bind 192.168.1.50 --public-url https://192.168.1.50` | HTTPS con certificato valido per l’IP e accettato dal client, più accesso LAN/VPN |
| Accesso tramite IP pubblico | `--bind 0.0.0.0 --public-url https://203.0.113.10` | Terminazione HTTPS con certificato valido per l’IP, rete/firewall/NAT secondo l’infrastruttura |
| Dominio con record A/AAAA | `--bind 127.0.0.1 --public-url https://prompts.example.com` | DNS verso il punto di ingresso HTTPS; proxy sulla stessa macchina o bind LAN se è separato |

`--bind` deve essere un IP **presente sulla macchina Docker**, oppure `0.0.0.0` (interfacce IPv4) o `::` (IPv6 secondo Docker). Non scegliere come bind l’IP pubblico del router se non appartiene al server. Con NAT si usa l’IP locale del server. `--bind ::1` pubblica sul loopback IPv6; l’installer gestisce le parentesi nei mapping Docker. Un bind accessibile dalla LAN o su tutte le interfacce pubblica il backend HTTP: scegli chi può raggiungerlo nella tua rete.

**ChatGPT Web e i connettori remoti Claude** contattano il server dalla propria infrastruttura. Un IP LAN, una VPN presente solo sul computer o `localhost` non bastano per questi collegamenti. Serve un indirizzo HTTPS raggiungibile da quella infrastruttura oppure un meccanismo di collegamento supportato dal client. Il percorso locale desktop è descritto nel [README italiano](../README.it.md).

## Esempio 1: Caddy sulla macchina Docker

Preparazione dell’app:

```bash
bash install-server.sh --bind 127.0.0.1 --public-url https://prompts.example.com --yes
```

Aggiungi al tuo Caddyfile e ricarica Caddy secondo la tua installazione:

```caddy
prompts.example.com {
    reverse_proxy 127.0.0.1:3001
}
```

Il DNS deve puntare alla macchina che riceve HTTPS. Gestisci tu le porte e i requisiti necessari per il rilascio del certificato. Caddy è esterno alla distribuzione Docker di Prompt Library.

## Esempio 2: Caddy su un altro host, anche Proxmox

Esempio: app nell’LXC/VM `192.168.1.50`, Caddy sul relativo host o su un’altra macchina.

```bash
bash install-server.sh --bind 192.168.1.50 --public-url https://prompts.example.com --yes
```

Sul Caddy già presente:

```caddy
prompts.example.com {
    reverse_proxy 192.168.1.50:3001
}
```

Il DNS punta al punto di ingresso di Caddy. Non servono porte 80/443 sul container dell’app. Il proxy deve raggiungere la porta 3001 del server. Se Docker è dentro un LXC, prepara i requisiti Docker del container secondo la tua configurazione Proxmox.

## Altre soluzioni

Puoi usare Nginx, Traefik, Nginx Proxy Manager, un load balancer o un tunnel che fornisca l’HTTPS necessario. Inoltra all’IP/porta pubblicati dal container e preserva percorsi, richieste OAuth, header `Authorization` e streaming MCP. Evita autenticazioni aggiuntive che impediscano ai client di raggiungere gli endpoint OAuth. L’URL pubblicizzato deve coincidere con quello usato dai client.

Per una sottocartella usa `--public-url https://example.com/prompt-library`. Il proxy deve preservare il prefisso `/prompt-library`; health, guida e MCP sono rispettivamente `/prompt-library/health`, `/prompt-library/setup/` e `/prompt-library/mcp`. Anche il controllo interno del container usa questo prefisso.

## Verificare separatamente app e accesso esterno

Dalla macchina Docker, per un’installazione senza sottocartella e con porta predefinita:

```bash
curl --fail http://127.0.0.1:3001/health
curl -i http://127.0.0.1:3001/mcp
```

Health deve restituire `status: ok`, `service: prompt-library`, `mode: server`; `/mcp` deve rifiutare l’accesso senza token con `401` e `WWW-Authenticate`. Se hai scelto un bind LAN, una porta diversa o una sottocartella, adatta questi indirizzi. La guida è nello stesso backend in `/setup/` e non mostra credenziali.

Da una macchina che deve raggiungere l’URL finale:

```bash
curl --fail https://prompts.example.com/health
curl -i https://prompts.example.com/mcp
```

Poi apri `https://prompts.example.com/setup/` e collega i client. Il buon esito dell’installer attesta il container; queste verifiche HTTPS e la prova nelle app attestano l’accesso esterno e il collegamento reale.

Se il bind è locale su un server raggiunto in SSH, puoi leggere la guida dal browser sul tuo computer con un inoltro temporaneo:

```bash
ssh -L 3001:127.0.0.1:3001 USER@SERVER
```

Apri `http://127.0.0.1:3001/setup/` sul tuo computer. Questo inoltro aiuta a leggere la guida e non rende il server raggiungibile dai connettori web.

## Cambiare indirizzo o porta

Riesegui dalla cartella scaricata, indicando la destinazione già usata:

```bash
bash install-server.sh --install-dir ~/prompt-library-server \
  --bind 192.168.1.50 --port 3001 --public-url https://prompts.example.com --yes
```

Volume dati, account e chiave restano quelli dell’installazione. Un cambio dell’URL HTTPS cambia l’identità OAuth: collega e autorizza nuovamente i client. Gli aggiornamenti recuperano le impostazioni salvate se ometti le opzioni. Le installazioni precedenti con Caddy incluso richiedono la migrazione separata del proxy; il nuovo installer si ferma prima di modificarle.

## Fonti

Verificate il 2026-10-03: [pubblicazione porte Docker](https://docs.docker.com/engine/network/port-publishing/), [reverse proxy Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy), [HTTPS Caddy](https://caddyserver.com/docs/automatic-https).
