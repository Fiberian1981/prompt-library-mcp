# Prompt Library

[English](README.md) · [Scarica](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest) · [Guida di installazione](docs/install.it.md)

<img src="assets/logo.png" alt="Logo Prompt Library" width="72" />

**I prompt che usi spesso, a un comando di distanza.** Scrivi `plib` per aprire la libreria nella chat, `plib 1` per usare il prompt numero 1 o `plib parere tecnico` per richiamarlo per titolo.

Salva i tuoi prompt, ritrovali con ricerca, categorie e preferiti, poi copiali o inseriscili nella chat. L’interfaccia è in italiano e inglese. L’archivio risiede sul tuo computer o sul tuo server.

## Scegli come usarla

| Se vuoi | Scegli |
| --- | --- |
| Tenere i prompt su questo computer e usarli in **Claude Desktop** o **Codex nell’app ChatGPT desktop** | [Installazione locale](#installazione-locale) |
| Accedere allo stesso archivio da più dispositivi tramite il tuo URL HTTPS, con **ChatGPT**, **Claude** o **QwenWork** | [Installazione sul server](#installazione-sul-server) |

Se installi entrambe le modalità, ciascuna ha il proprio archivio. Per spostare i prompt usa [Importa ed esporta](#importa-ed-esporta).

![Dashboard di Prompt Library nella chat, con la lista dei prompt a sinistra e l’editor a destra](docs/images/dashboard-it.png)

## Installazione locale

1. Da [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest), scarica ed estrai lo ZIP **prompt-library-local**. Tieni a portata di mano le app desktop che vuoi collegare e una connessione Internet per il primo avvio.
2. Avvia l’installer dalla cartella estratta.

   | macOS | Windows | Linux |
   | --- | --- | --- |
   | Doppio clic su **Install.command** | Doppio clic su **Install.cmd** | `bash install-local.sh` |

3. Segui la pagina che si apre. Per **Claude Desktop** importa la skill `plib`. Per **Codex** completa l’installazione del plugin se la guida lo richiede.
4. Riavvia l’app, apri una nuova chat e scrivi `plib`. Premi **Nuovo**, salva un prompt e riusalo con il numero che compare nella lista.

L’installer configura il collegamento locale via stdio. L’installazione desktop è stata verificata su macOS. Su Linux desktop e Windows gli installer sono disponibili per il collaudo. [Requisiti, opzioni e risoluzione dei problemi](docs/install.it.md#locale)

## Installazione sul server

1. Scarica lo ZIP **prompt-library-server** da [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest). Estrailo su un server Linux e avvia `bash install-server.sh` dalla cartella estratta.
2. Apri il link stampato nel terminale, completo di `#setup=…`, e scegli utente e password.
3. Predisponi un URL **HTTPS raggiungibile dal client**. Apri la pagina `/setup/` del tuo server e segui le istruzioni per collegare l’app con OAuth.
4. In una nuova chat, attiva il connettore **Prompt Library** e scrivi `plib`.

L’installer prepara l’app Docker e il volume dati. [Guida server e collegamento dei client](docs/install.it.md#server) · [Esempi HTTPS e proxy](docs/server-network.it.md)

## Comandi

| Scrivi | Risultato |
| --- | --- |
| `plib` | Apre la dashboard |
| `plib 1` | Usa il prompt numero 1 |
| `plib parere tecnico` | Usa il prompt dal titolo «Parere tecnico» |
| `plib list` | Elenca i prompt |
| `plib new` | Crea un prompt |
| `plib edit 1` | Modifica il prompt numero 1 |
| `plib delete 1` | Prepara l’eliminazione e ti chiede il codice di conferma in un nuovo messaggio |

Per cercare per titolo, scrivilo per intero. Maiuscole e minuscole sono equivalenti. Se il titolo è condiviso da più prompt, scegli il numero indicato nella risposta. Per un titolo che coincide con un comando o un numero, usa le virgolette, come in `plib "list"`.

Dentro la dashboard puoi scegliere un prompt e premere **Copia**. Se il client supporta l’inserimento in bozza, trovi anche **Inserisci in chat**. Su un telefono scegli il prompt dal menu e tocca **Filtri** per cercare. Se l’app non riconosce `plib`, seleziona il connettore e scrivi «Apri la dashboard di Prompt Library».

## Variabili e anteprima

1. Nell’editor premi **Inserisci variabile**, scrivi `destinatario`, premi **Inserisci** e poi **Salva**. Puoi anche scrivere `{{destinatario}}` nel testo.
2. Premi **Compila variabili** e inserisci un valore. Ogni nome ha un solo campo, anche quando compare più volte.
3. Usa **Copia** o **Inserisci in chat** per riutilizzare l’anteprima. **Torna all’originale** riapre il modello salvato. La **×** accanto a una variabile rimuove tutte le sue occorrenze dall’editor. Premi **Salva** per registrare la modifica.

![Anteprima compilata di un prompt con due variabili nella dashboard](docs/images/variables-it.png)

## Importa ed esporta

1. Premi **Esporta archivio** per ottenere il JSON con tutti i prompt. Se il download è bloccato dal client, copia il JSON e salvalo in un file di testo UTF-8 con estensione `.json`.
2. Nell’altra installazione premi **Importa archivio**, scegli il file e controlla l’anteprima. I conflitti vengono saltati per impostazione predefinita. Per ogni conflitto puoi scegliere un nuovo numero prima di confermare.

Il file conserva testo, titoli, numeri, categorie e preferiti.

## Aggiornamenti

Scarica la nuova versione e riesegui l’installer sulla stessa installazione. Sul server, la pagina `/setup/` offre i download aggiornati di plugin e skill. [Aggiornare i client, fare backup e recuperare l’accesso](docs/install.it.md#aggiornare-prompt-library)

Licenza [MIT](LICENSE).
