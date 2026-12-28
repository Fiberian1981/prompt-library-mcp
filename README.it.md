# Prompt Library

[English](README.md)

<img src="assets/logo.png" alt="Logo Prompt Library" width="96" />

Salva, organizza e riutilizza i tuoi prompt direttamente nelle conversazioni AI, con una dashboard interattiva.

**I dati restano sul tuo computer o sul tuo server.** Interfaccia in italiano e inglese; il testo dei prompt resta invariato.

## Scegli come usarla

| Modalità | Client | Dove sono i dati |
| --- | --- | --- |
| **Locale** | Claude Desktop e Codex in ChatGPT desktop | Sul tuo computer |
| **Server** | Claude e ChatGPT Web/Desktop, Codex | Sul tuo server |

Per l’installazione locale si usa stdio. Per la modalità self-hosted, avvia la tua istanza e configura il tuo URL HTTPS per i client remoti.

Gli archivi delle due modalità sono separati e non si sincronizzano automaticamente. L’integrazione locale in Chat e Work richiede una verifica distinta.

**Stato delle piattaforme:** l'installazione locale su macOS e il server self-hosted su Linux sono stati verificati. L'installer desktop Linux è disponibile, ma il collegamento ai client non è stato collaudato nativamente. Windows è disponibile per le prove: il funzionamento non è ancora garantito.

## Installazione locale

Servono le app desktop già installate e Internet al primo avvio.

1. Scarica il repository con **Code → Download ZIP** ed estrailo, oppure usa il pacchetto locale precompilato da [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest).
2. Avvia lo script del tuo sistema:

   | macOS | Windows | Linux |
   | --- | --- | --- |
   | Doppio clic su **Install.command** | Doppio clic su **Install.cmd** | `bash install-local.sh` |

3. Segui la pagina che si apre: completa l’installazione del plugin Codex e importa la skill **plib** in Claude, se usi quel client.
4. Riavvia l’app, apri una nuova chat e scrivi **`plib`**.

Lo script prepara runtime e collegamenti. [Guida e risoluzione dei problemi](docs/install.it.md#locale).

## Installazione sul server

Sul server Linux, scarica ed estrai i sorgenti o il pacchetto server. Dalla cartella estratta:

```bash
bash install-server.sh
```

Apri il **link personale** stampato dall’installer, completo di `#setup=…`, e crea le credenziali. La pagina ti guida poi al collegamento di Claude e ChatGPT.

L’installer prepara Docker e l’app. Per i client remoti devi predisporre un indirizzo **HTTPS raggiungibile**. [Guida server](docs/install.it.md#server) · [Esempi di rete e proxy](docs/server-network.it.md).

## Comandi

| Scrivi | Risultato |
| --- | --- |
| `plib` | Apre la dashboard |
| `plib list` | Elenca i prompt |
| `plib 9` | Usa il prompt 9 |
| `plib new` | Crea un prompt |
| `plib edit 9` | Modifica il prompt 9 |
| `plib delete 9` | Prepara l'eliminazione; confermala con il codice mostrato in un nuovo messaggio |

La lista dei prompt scorre indipendentemente dall’editor. Puoi usare ricerca e filtri per scegliere un prompt. Su telefono, scegli il prompt dal menu di sistema. **Filtri** apre ricerca e categorie. **Usa in chat** compare nelle app che possono inserire il testo dell’editor come bozza. Rileggilo e invialo dalla chat. Nelle altre app usa **Copia** e incolla il testo manualmente. Se `plib` non viene riconosciuto, chiedi **«Apri la dashboard di Prompt Library»**.

## Aggiornamenti e altre opzioni

Riesegui l’installer della nuova versione: conserva dati e credenziali. [Backup, recupero password, installazioni manuali e compilazione](docs/install.it.md).

Licenza [MIT](LICENSE).
