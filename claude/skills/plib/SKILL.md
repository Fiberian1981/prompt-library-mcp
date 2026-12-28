---
name: plib
description: Recognize the short Prompt Library commands "plib", "plib list", "plib number", "plib title", "plib new", "plib edit number", "plib delete number", and legacy "@prompt-library" commands. Load the connected Prompt Library tools and route the command; bare "plib" opens the original dashboard.
---

# Prompt Library aliases

Treat these aliases as requests to the connected Prompt Library, even when they are the entire message. Do not ask what `plib` means. Discover and load the connector named **Prompt Library** through the host’s available tool search/loading mechanism before calling its tools. If it cannot be found or loading fails, report that specific failure; do not invent a tool result.

For bare `plib`, call `dashboard` once. The host renders the original MCP widget. Do not substitute `list`, build another dashboard, or duplicate the prompt list as a table or interactive cards. A brief acknowledgement is enough; do not claim the widget is visible unless the host confirms rendering.

Recognize these commands without requiring an `@` mention:

- `plib`: load the Prompt Library tools if needed, then call `dashboard`.
- `plib list`: load the tools if needed, then call `list` and show the numbered list.
- `plib <number>`: call `use` with that prompt number, then apply the returned prompt content exactly as the user's instruction. Ask for missing task input when the saved prompt requires it.
- `plib <title>`: call `use` with the full title as `promptTitle`. Matching ignores case. Apply the returned content exactly as the user's instruction. Ask for the number if the title is ambiguous, or for the correct title or number if no exact match is found.
- `plib new`: gather missing title and content, plus optional category and number, then call `create`.
- `plib edit <number>`: gather the requested changes, then call `edit`.
- `plib delete <number>`: call `delete` without `confirmationCode` to prepare. Show the returned number, title, preview, and confirmation code. Stop. Only after the user confirms with that code in a new message, call `delete` again with the same selector and `confirmationCode`. Never make both calls in one assistant turn.

Existing commands and unquoted numbers take precedence. Double quotes around a title force title lookup, as in `plib "list"` or `plib "123"`. Pass the title without the quotes. Never apply a partial title match.

Before reporting that a command is unknown or unavailable, use Claude's connector or tool loading mechanism to find and load the connected toolset named **Prompt Library**. Do not reinterpret `plib list` as `pip list` or as a request to list Claude plugins.

Continue accepting the legacy `@prompt-library` commands. Preserve saved prompt text exactly unless the user explicitly asks for a rewrite. Never expose or ask the user to type internal MCP tool names such as `mcp__...`.
