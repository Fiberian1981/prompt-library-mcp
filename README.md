# Prompt Library

[Italiano](README.it.md) · [Download](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest) · [Installation guide](docs/install.md)

<img src="assets/logo.png" alt="Prompt Library logo" width="72" />

**Your everyday prompts, one command away.** Type `plib` to open the library in chat, `plib 1` to use prompt number 1, or `plib technical review` to look it up by title.

Save your prompts, find them with search, categories and favorites, then copy them or insert them into chat. The interface is available in English and Italian. The library lives on your computer or your own server.

## Choose how to use it

| If you want to | Choose |
| --- | --- |
| Keep prompts on this computer and use them in **Claude Desktop** or **Codex in the ChatGPT desktop app** | [Local installation](#local-installation) |
| Access one library from several devices through your own HTTPS URL, with **ChatGPT**, **Claude** or **QwenWork** | [Server installation](#server-installation) |

If you install both modes, each has its own library. To move prompts between them, use [Import and export](#import-and-export).

![Prompt Library dashboard in chat, with the prompt list on the left and the editor on the right](docs/images/dashboard-en.png)

## Local installation

1. Download the **prompt-library-local** ZIP from [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest) and extract it. Have your desktop apps installed and an Internet connection for the first run.
2. Run the installer from the extracted folder.

   | macOS | Windows | Linux |
   | --- | --- | --- |
   | Double-click **Install.command** | Double-click **Install.cmd** | `bash install-local.sh` |

3. Follow the setup page. For **Claude Desktop**, import the `plib` skill. For **Codex**, finish the plugin installation if the setup page asks you to.
4. Restart the app, start a new chat, and type `plib`. Click **New**, save a prompt, then reuse it by its number in the list.

The installer configures the local connection over stdio. Desktop installation has been verified on macOS. Linux desktop and Windows installers are available for testing. [Requirements, options and troubleshooting](docs/install.md#local)

## Server installation

1. Download the **prompt-library-server** ZIP from [Releases](https://github.com/Fiberian1981/prompt-library-mcp/releases/latest). Extract it on a Linux server and run `bash install-server.sh` from the extracted folder.
2. Open the link printed in the terminal, including `#setup=…`, and choose a username and password.
3. Set up an **HTTPS URL your client can reach**. Open your server’s `/setup/` page and follow the steps to connect your app with OAuth.
4. In a new chat, enable the **Prompt Library** connector and type `plib`.

The installer prepares the Docker app and data volume. [Server and client setup](docs/install.md#server) · [HTTPS and proxy examples](docs/server-network.md)

## Commands

| Type | Result |
| --- | --- |
| `plib` | Opens the dashboard |
| `plib 1` | Uses prompt number 1 |
| `plib technical review` | Uses the prompt titled “Technical review” |
| `plib list` | Lists prompts |
| `plib new` | Creates a prompt |
| `plib edit 1` | Edits prompt number 1 |
| `plib delete 1` | Prepares deletion and asks for a confirmation code in a new message |

Type the full title to look up a prompt. Matching ignores case. If several prompts share a title, use one of the numbers in the reply. Quote titles that match a command or number, as in `plib "list"`.

In the dashboard, choose a prompt and click **Copy**. If your client supports inserting a draft, you also get **Insert into chat**. On a phone, choose a prompt from the menu and tap **Filters** to search. If the app does not recognize `plib`, select the connector and ask it to open the Prompt Library dashboard.

## Variables and preview

1. In the editor, click **Insert variable**, enter `recipient`, click **Insert**, then **Save**. You can also type `{{recipient}}` in the text.
2. Click **Fill variables** and enter a value. Each variable has one field, even if its name appears several times.
3. Use **Copy** or **Insert into chat** to reuse the preview. **Back to original** reopens the saved template. The **×** next to a variable removes all its occurrences from the editor. Click **Save** to keep the change.

![Prompt Library dashboard showing a completed preview with two variables](docs/images/variables-en.png)

## Import and export

1. Click **Export library** to get a JSON file with all your prompts. If your client blocks downloads, copy the JSON and save it as a UTF-8 text file with a `.json` extension.
2. In the other installation select **Import library**, choose the file, and review the preview. Conflicts are skipped by default. You can choose a new number for each conflict before confirming.

The file preserves prompt text, titles, numbers, categories and favorites.

## Updates

Download the new version and rerun the installer on the same installation. On the server, `/setup/` offers the updated plugin and skill downloads. [Update clients, back up data and recover access](docs/install.md#update-prompt-library)

[MIT](LICENSE) license.
