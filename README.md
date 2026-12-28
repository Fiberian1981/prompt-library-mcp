# Prompt Library

[Italiano](README.it.md)

<img src="assets/logo.png" alt="Prompt Library logo" width="96" />

Save, organize and reuse your prompts inside AI conversations, with an interactive dashboard.

**Your data stays on your computer or your server.** English and Italian UI; saved prompt text remains unchanged.

## Choose your setup

| Mode | Clients | Data location |
| --- | --- | --- |
| **Local** | Claude Desktop and Codex in ChatGPT desktop | Your computer |
| **Server** | Claude and ChatGPT web/desktop, Codex | Your server |

Use stdio for desktop installations. For self-hosting, run your own instance and configure your own HTTPS URL for remote clients.

The two archives are separate and do not sync automatically. Local integration in Chat and Work requires separate validation.

**Platform status:** macOS local installation and the Linux self-hosted server have been verified. The Linux desktop installer is available, but its native client flow has not been tested. Windows is available for testing; its operation is not yet guaranteed.

## Local installation

You need the desktop apps installed and Internet on first run.

1. Download this repository with **Code → Download ZIP** and extract it, or use the prebuilt local package from [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest).
2. Run the script for your system:

   | macOS | Windows | Linux |
   | --- | --- | --- |
   | Double-click **Install.command** | Double-click **Install.cmd** | `bash install-local.sh` |

3. Follow the page that opens: complete the Codex plugin installation and import the **plib** skill into Claude, if you use that client.
4. Restart the app, start a new chat and write **`plib`**.

The script prepares the runtime and connections. [Guide and troubleshooting](docs/install.md#local).

## Server installation

On your Linux server, download and extract the source or server package. From the extracted directory:

```bash
bash install-server.sh
```

Open the **personal link** printed by the installer, including `#setup=…`, and create your credentials. The page then guides you through connecting Claude and ChatGPT.

The installer prepares Docker and the app. For remote clients, provide a reachable **HTTPS address**. [Server guide](docs/install.md#server) · [Network and proxy examples](docs/server-network.md).

## Commands

| Write | Result |
| --- | --- |
| `plib` | Open the dashboard |
| `plib list` | List prompts |
| `plib 9` | Use prompt 9 |
| `plib new` | Create a prompt |
| `plib edit 9` | Edit prompt 9 |
| `plib delete 9` | Prepare deletion; reply with the shown code in a new message to confirm |

The prompt list scrolls independently of the editor. You can search and filter the list before choosing a prompt. On phones, choose a prompt from the system menu. **Filters** opens the search and category options. **Use in chat** appears in hosts that can open the editor text as a draft. Review and submit it in the chat. For other hosts, use **Copy** and paste the text manually. If `plib` is not recognized, ask **“Open the Prompt Library dashboard.”**

## Updates and other options

Rerun the new version’s installer: it preserves data and credentials. [Backups, password recovery, manual installation and building from source](docs/install.md).

[MIT](LICENSE) license.
