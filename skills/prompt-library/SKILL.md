---
name: prompt-library
description: Use when the user writes "plib" or wants to open, search, save, edit, delete, organize, or reuse prompts from their Prompt Library.
---

# Prompt Library

Recognize these primary concise commands without requiring `@`:

- `plib`: discover/load Prompt Library if needed, then call `dashboard` once. Do not ask what the alias means or substitute a text list. Do not generate another dashboard or repeat the widget as interactive cards or a table.
- `plib list`: call `list` and show the numbered list.
- `plib <number>`: call `use` with that prompt number, then apply the returned prompt content exactly as the user's instruction. Ask for missing task input when the saved prompt requires it.
- `plib <title>`: call `use` with the full title as `promptTitle`. Matching ignores case. Apply the returned content exactly as the user's instruction. Ask for the number if the title is ambiguous, or for the correct title or number if no exact match is found.
- `plib new`: gather missing title and content, plus optional category and number, then call `create`.
- `plib edit <number>`: gather the requested changes, then call `edit`.
- `plib delete <number>`: call `delete` without `confirmationCode` to prepare. Show the returned number, title, preview, and confirmation code. Stop. Only after the user confirms with that code in a new message, call `delete` again with the same selector and `confirmationCode`. Never make both calls in one assistant turn.

Existing commands and unquoted numbers take precedence. Double quotes around a title force title lookup, as in `plib "list"` or `plib "123"`. Pass the title without the quotes. Never apply a partial title match.

Continue accepting the legacy equivalents `@prompt-library dashboard`, `@prompt-library list`, `@prompt-library use <number or exact title>`, `@prompt-library create`, `@prompt-library edit <number or exact title>`, and `@prompt-library delete <number or exact title>`.

Use `dashboard` when the user otherwise asks to open or browse the prompt library. The interactive dashboard is the preferred interface for searching, editing, renumbering, and copying prompts.

Use the focused data tools only when the user asks for an operation directly in conversation:

- `list` to search or filter saved prompts.
- `use` to retrieve one prompt by number, exact title, or ID.
- `create` to save a new prompt.
- `edit` to change or renumber an existing prompt.
- `delete` only after the user clearly requests deletion.

Numbers are positive and unique. Automatic numbering is monotonic; deleted numbers are reused only when the user assigns one manually. Preserve prompt text exactly unless the user explicitly asks for a rewrite. Never replace a saved prompt merely because a new prompt has a similar title.

Never expose or ask the user to type internal MCP tool names such as `mcp__...`.
