# Installation guide

[Italiano](install.it.md) · [Back to README](../README.md)

Use **Local** for Claude Desktop or Codex on the same computer. Use **Server** to reach your library from multiple devices.

[Local](#local) · [Server](#server) · [Updates](#update-prompt-library)

## Local

### Requirements and launch

Download the **prompt-library-local** ZIP from [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest) and extract it. Install the desktop apps you want to use. First run needs Internet; macOS and Linux require `curl` and `tar`, Windows uses PowerShell. The installer downloads Node.js 22 from the official site and checks its checksum. Source downloads are built automatically; prebuilt packages skip compilation.

Run **Install.command** on macOS, **Install.cmd** on Windows or `bash install-local.sh` on Linux. If macOS blocks double-click launch, run `bash Install.command` from the extracted directory. Linux needs a desktop environment to open the guide.

### Connect the apps

- **Codex in ChatGPT desktop:** when Codex CLI is available, the installer installs the plugin and confirms it in the guide. Otherwise use **Open plugin in ChatGPT → Install**. Restart the app and try `plib` in a new local Codex conversation. If the button only opens the app and you have the CLI, run `codex plugin add prompt-library@personal` (replace `personal` if your marketplace uses another name).
- **Claude Desktop:** restart the app and check **prompt-library** under **Settings → Connectors**, not Plugins. Download the skill from the guide, import it under **Customize → Skills → Add → Upload a skill**, and enable `plib`. If upload is missing, check **Code execution and file creation** in capabilities and your account permissions. Start a new chat and try `plib`.

Menu labels may vary. The Claude skill is imported into your account, but the local connector reads only this computer’s data: it does not expose the archive on the web. If the short command is not recognized, ask to open the dashboard using the prompt-library connector.

Local setup targets Codex and Claude Desktop; Chat and Work need separate checks. Local installation has been verified on macOS. The Linux server has been verified, while the Linux desktop client flow has not been tested natively. Windows configurations pass generation tests, but Windows operation remains untested and is not guaranteed.

### Options and data

```bash
bash install-local.sh --clients claude --lang en
bash install-local.sh --clients chatgpt --data-dir /path/to/archive
```

Without `--clients`, both integrations are prepared; `--no-open` skips opening the guide. Default archive locations:

| System | Directory |
| --- | --- |
| macOS | `~/Library/Application Support/Prompt Library` |
| Windows | `%APPDATA%/Prompt Library` |
| Linux | `$XDG_DATA_HOME/prompt-library` or `~/.local/share/prompt-library` |

Configured apps share the archive. Check it by saving a prompt in one and reading it in the other. Back up the data directory. Updates preserve the archive and client settings unrelated to Prompt Library.

## Server

### Install and create an account

Download the **prompt-library-server** ZIP from [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest). Extract files into a directory separate from the installation destination, which defaults to `~/prompt-library-server`, then run `bash install-server.sh`. On Debian/Ubuntu the installer can prepare Python 3 and offer Docker installation; other distributions need Python 3, Docker Engine and Compose beforehand.

You can supply the final HTTPS URL now or configure it later:

```bash
bash install-server.sh --public-url https://prompts.example.com --lang en
```

The app listens on `0.0.0.0:3001`. Open the personal link printed in the terminal and choose a username and a password of at least 12 characters. With the HTTP link, replace only `SERVER-IP` with your server address: **keep `#setup=…`**, which is required to create the first account. The link expires after saving; `ACCESS.txt` stores that link, not your chosen password.

Configure DNS, HTTPS and the proxy for your network: [examples](server-network.md). Container checks do not prove clients can reach it. Once HTTPS works, the guide is at `/setup/` and the MCP endpoint at `/mcp`.

### Connect the clients

- **ChatGPT:** on the web, open **Plugins → Add → Create a custom MCP server**. Name it **Prompt Library**, choose **Server URL**, use the MCP address from the guide and select **OAuth**. Choose dynamic registration **DCR** if requested, create/install the plugin and authorize it with your credentials. In a new chat select **@ → Prompt Library**. Use the same account on desktop. [ChatGPT guide](https://developers.openai.com/plugins/deploy/connect-chatgpt)
- **Claude web/desktop:** download the plugin from the guide, import it under **Customize → Plugins → Add → Upload plugin**, and connect its connector with OAuth, **Register automatically/DCR**, and your credentials. Enable it in the chat: the `plib` skill is included. Alternatively, add a custom remote connector using the same URL. [Claude guide](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)
- **QwenWork:** if your account lets you add a remote MCP connector with OAuth, use the `/mcp` URL shown on the setup page and authorize the connection. Enable it in a new session and type `plib`. Menus and authentication options depend on the version and plan. [QwenWork connectors](https://docs.qwenwork.ai/desktop/connectors)
- **Codex desktop:** add a **Streamable HTTP** MCP server, paste the URL and complete authentication.

Availability depends on your account. The separate command skill download contains instructions: it does not create an MCP connection. Direct skill import in ChatGPT web/Chat is not verified; you can use its text in project or chat instructions.

## Update Prompt Library

- **Local:** download the new local ZIP and rerun the installer for the same user and data directory. Reopen your clients.
- **Server:** back up `.env` and the volume, then rerun the installer from the newly extracted folder. Use `--install-dir` to point to your existing installation if you chose a custom path. If you keep the URL, you can use the existing connector. In ChatGPT, select **Refresh** on the connection and start a new chat. In other clients, start a new session. The `/setup/` page serves the updated plugin and skills, which you can import into the client if you want to update the installed copies.
- **Verify:** type `plib` in a new chat. The dashboard shows both the widget and server versions.

### Server options and older versions

The installer preserves the account and data volume. Use `--bind` and `--port` to select the IP and port, or `--public-url` to change the OAuth address. A URL change requires reconnecting clients. `--prepare-only` writes files without starting Docker.

Before upgrading a server from 0.4.16 or earlier, back up its Docker data volume. From 0.4.17, startup replaces stored OAuth tokens with one-way digests. Reverting the application code alone cannot restore existing client sessions on an upgraded database. To preserve those sessions, restore the pre-upgrade database backup with the older code; otherwise reconnect the clients. Saved prompts are unaffected by the token conversion.

### Change or recover credentials

To change credentials, open `/setup/` and select **Change credentials**. If you lost them, open the server terminal:

```bash
cd ~/prompt-library-server
bash ./admreset.sh
```

The script asks for a new username, password and confirmation. Prompts remain intact; sessions and tokens are revoked: authenticate providers again. Back up `.env`, `ACCESS.txt` and the Docker volume. **Do not use `docker compose down -v` if you want to preserve data.**

## Manual installation and building

Building the distribution packages from a full repository checkout requires Node.js 20, 22 or 24 and npm. Installer tests also need Python 3:

```bash
npm ci
npm run pack
```

This produces MCPB, the Codex plugin, installer ZIPs and skills in `dist/` (the Codex plugin is in `.agents/plugins/plugins/prompt-library/`). Install MCPB through **Claude → Settings → Extensions → Advanced settings → Install extension**, then import the Claude skill ZIP.

For a new manual Docker installation, copy `.env.example` to `.env`, set the HTTPS URL and unique credentials, and run `docker compose up -d --build`. To update an installation managed by the server ZIP, follow the update instructions above. The native systemd example is available in the source repository under `deploy/systemd/`. Proxy examples are in the [network guide](server-network.md).

For ChatGPT web with a local archive, you can use a [personal Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels): follow the official setup, associate the tunnel with your workspace and connect the stdio server. In the MCP form select **Tunnel** and **No authentication** for the local server. This route needs Platform permissions and a client check; it is not required for desktop installation.
