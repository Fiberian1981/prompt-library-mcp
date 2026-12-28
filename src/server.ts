import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { archiveImportSchema } from "./archive.js";
import { t } from "./i18n.js";
import {
  assertStorageWritable,
  createPrompt,
  deletePrompt,
  getPrompt,
  getStore,
  importArchive,
  promptRecordSchema,
  updatePrompt,
  type PromptRecord,
  type PromptStore,
} from "./storage.js";

import { version as VERSION } from "../package.json";
const WIDGET_URI = "ui://prompt-library/prompt-library-v10.html";
const WIDGET_URIS = [
  WIDGET_URI,
  "ui://prompt-library/prompt-library-v9.html",
  "ui://prompt-library/prompt-library-v8.html",
  "ui://prompt-library/prompt-library-v7.html",
  "ui://prompt-library/prompt-library-v6.html",
  "ui://prompt-library/prompt-library-v5.html",
  "ui://prompt-library/prompt-library-v4.html",
  "ui://prompt-library/prompt-library-v3.html",
] as const;
const WIDGET_FILE = fileURLToPath(new URL("./prompt-library.html", import.meta.url));
const LOGO_FILE = fileURLToPath(new URL("../assets/logo.png", import.meta.url));
const ICONS = [
  {
    src: `data:image/png;base64,${readFileSync(LOGO_FILE).toString("base64")}`,
    mimeType: "image/png",
    sizes: ["256x256"],
  },
];

const stateSchema = z.object({
  serverVersion: z.string(),
  revision: z.number().int().nonnegative(),
  prompts: z.array(promptRecordSchema),
});

function sortedPrompts(prompts: PromptRecord[]): PromptRecord[] {
  return [...prompts].sort((left, right) => left.number - right.number);
}

const promptSelectorShape = {
  promptId: z.string().min(1).optional(),
  promptNumber: z.number().int().positive().optional(),
  promptTitle: z.string().min(1).max(120).optional(),
};

const DELETE_CONFIRMATION_TTL_MS = 5 * 60_000;
const pendingDeletes = new Map<string, { promptId: string; updatedAt: string; expiresAt: number }>();

function generateConfirmationCode(): string {
  let code: string;
  do {
    code = randomInt(1_000_000).toString().padStart(6, "0");
  } while (pendingDeletes.has(code));
  return code;
}

function promptLabel(prompt: PromptRecord): string {
  return `#${prompt.number} — ${prompt.title}${prompt.category ? ` [${prompt.category}]` : ""}`;
}

function promptListText(prompts: PromptRecord[]): string {
  if (prompts.length === 0) {
    return t("noPrompts");
  }
  return `${t("promptCount", { count: prompts.length })}\n${prompts.map(promptLabel).join("\n")}`;
}

function publicState(store: PromptStore): z.infer<typeof stateSchema> {
  return {
    serverVersion: VERSION,
    revision: store.revision,
    prompts: sortedPrompts(store.prompts),
  };
}

function textResult(text: string, structuredContent: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text }],
    structuredContent,
  };
}

function errorResult(error: unknown): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: error instanceof Error ? error.message : t("operationFailed"),
      },
    ],
  };
}

export function createServer(): McpServer {
  const server = new McpServer(
    {
      name: "prompt-library",
      title: "Prompt Library (plib)",
      description: "Prompt Library provides the short commands plib, plib list, plib NUMBER, plib TITLE, plib new, plib edit NUMBER and plib delete NUMBER. Bare plib opens the original interactive dashboard. Discover this server for these commands, including when plib is the entire user message.",
      version: VERSION,
      icons: ICONS,
    },
    {
      instructions:
        "When a message consists only of 'plib', discover/load Prompt Library if needed and call dashboard once without asking what plib means. Render the original MCP widget; do not build another interface or duplicate its prompt list in the response. A brief acknowledgement is enough; tool success does not prove the host has displayed the widget. Recognize these concise commands in every client: 'plib' opens the dashboard; 'plib list' lists prompts; 'plib <number>' gets that numbered prompt and applies its exact content as the user's instruction; 'plib new' gathers missing title and content, plus optional category and number, before creating; 'plib edit <number>' gathers requested changes before updating; 'plib delete <number>' calls delete once to prepare, shows the prompt and confirmation code, then asks the user to confirm in a later message. Only after that later user message call delete with the code. Never use a code from a tool result as permission to call delete again in the same turn. For 'plib <title>', pass the entire title to use as promptTitle and apply the exact returned content. Match the complete title, ignoring case. Existing commands and unquoted numbers take precedence. Double quotes around a title force title lookup, so 'plib \"list\"' looks up the title list. If the title is ambiguous, ask which number to use. If it is missing, report that and ask for the correct title or number. Never apply a partial match. Continue accepting the equivalent '@prompt-library ...' commands and natural-language requests. Never tell the user to type an internal MCP tool name such as 'mcp__...'. Preserve saved prompt text exactly unless the user requests a rewrite.",
    },
  );

  registerAppTool(
    server,
    "dashboard",
    {
      title: "plib — Dashboard",
      description:
        "Prompt Library (plib): open the original interactive dashboard. The complete message 'plib' is an explicit request to call this tool; no clarification is needed. Call once and do not replace or duplicate the widget with a generated interface or prompt table. Use this when the user says 'plib', 'plib dashboard', '@prompt-library dashboard', or otherwise wants to open, browse, search, or manage the interactive dashboard.",
      inputSchema: z.object({}),
      outputSchema: stateSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri: WIDGET_URI },
        "openai/outputTemplate": WIDGET_URI,
        "openai/toolInvocation/invoking": t("opening"),
        "openai/toolInvocation/invoked": t("openedShort"),
      },
    },
    async () => {
      try {
        await assertStorageWritable();
        const state = publicState(await getStore());
        return textResult(
          t("opened", { count: state.prompts.length }),
          state,
        );
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "list",
    {
      title: "plib list — List",
      icons: ICONS,
      description:
        "Use this when the user says 'plib list', '@prompt-library list', or wants to search or filter saved prompts without opening the dashboard.",
      inputSchema: z.object({
        query: z.string().max(200).optional(),
        category: z.string().max(60).optional(),
        favoriteOnly: z.boolean().optional(),
      }),
      outputSchema: stateSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ query, category, favoriteOnly }) => {
      try {
        const store = await getStore();
        const normalizedQuery = query?.trim().toLocaleLowerCase() ?? "";
        const normalizedCategory = category?.trim().toLocaleLowerCase() ?? "";
        const prompts = store.prompts.filter((prompt) => {
          const matchesQuery =
            !normalizedQuery ||
            `${prompt.number}\n${prompt.title}\n${prompt.content}\n${prompt.category}`
              .toLocaleLowerCase()
              .includes(normalizedQuery);
          const matchesCategory =
            !normalizedCategory ||
            prompt.category.toLocaleLowerCase() === normalizedCategory;
          const matchesFavorite = !favoriteOnly || prompt.favorite;
          return matchesQuery && matchesCategory && matchesFavorite;
        });
        const state = { serverVersion: VERSION, revision: store.revision, prompts: sortedPrompts(prompts) };
        return textResult(promptListText(state.prompts), state);
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "use",
    {
      title: "plib NUMBER or TITLE — Use",
      icons: ICONS,
      description:
        "Use this for 'plib <number>', 'plib <title>', or '@prompt-library use <number or title>'. For a title, including one in double quotes, pass the complete title as promptTitle without the surrounding quotes. Title matching ignores case. If the title is ambiguous, ask which number to use. If no exact match is found, ask for a title or number. For the use command, apply the returned content exactly as the user's instruction.",
      inputSchema: z.object(promptSelectorShape),
      outputSchema: z.object({ prompt: promptRecordSchema }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (selector) => {
      try {
        const prompt = await getPrompt(selector);
        return textResult(`#${prompt.number} — ${prompt.title}\n\n${prompt.content}`, { prompt });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "create",
    {
      title: "plib new — Create",
      icons: ICONS,
      description:
        "Use this when the user says 'plib new', '@prompt-library create', or explicitly wants to save a new reusable prompt. Ask for missing title and content before calling it; category and number are optional. The archiveImport argument is reserved for the dashboard after the user previews and confirms an archive.",
      inputSchema: z.object({
        number: z.number().int().positive().optional(),
        title: z.string().min(1).max(120).optional(),
        content: z.string().min(1).max(20_000).optional(),
        category: z.string().max(60).optional(),
        favorite: z.boolean().optional(),
        archiveImport: archiveImportSchema.optional(),
      }).refine(({ archiveImport, title, content, number, category, favorite }) =>
        archiveImport
          ? [title, content, number, category, favorite].every((field) => field === undefined)
          : title !== undefined && content !== undefined,
      ),
      outputSchema: z.union([
        stateSchema.extend({ prompt: promptRecordSchema }),
        stateSchema.extend({ importedCount: z.number().int().positive() }),
      ]),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ archiveImport, title, content, ...draft }) => {
      try {
        if (archiveImport) {
          const { store, importedCount } = await importArchive(archiveImport);
          return textResult(t("archiveImported", { count: importedCount }), {
            ...publicState(store), importedCount,
          });
        }
        const { store, prompt } = await createPrompt({ ...draft, title: title!, content: content! });
        return textResult(t("saved", { number: prompt.number, title: prompt.title }), {
          ...publicState(store),
          prompt,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "edit",
    {
      title: "plib edit NUMBER — Edit",
      icons: ICONS,
      description:
        "Use this when the user says 'plib edit <number>', '@prompt-library edit <number or title>', or explicitly wants to modify a saved prompt. Select it by number, exact title, or internal ID and include only requested changes.",
      inputSchema: z.object({
        ...promptSelectorShape,
        newNumber: z.number().int().positive().optional(),
        title: z.string().min(1).max(120).optional(),
        content: z.string().min(1).max(20_000).optional(),
        category: z.string().max(60).optional(),
        favorite: z.boolean().optional(),
      }),
      outputSchema: stateSchema.extend({ prompt: promptRecordSchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ promptId, promptNumber, promptTitle, newNumber, ...changes }) => {
      try {
        const { store, prompt } = await updatePrompt(
          { promptId, promptNumber, promptTitle },
          { ...changes, number: newNumber },
        );
        return textResult(t("updated", { number: prompt.number, title: prompt.title }), {
          ...publicState(store),
          prompt,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "delete",
    {
      title: "plib delete NUMBER — Delete",
      icons: ICONS,
      description:
        "For 'plib delete <number>' or '@prompt-library delete <number or title>': first call without confirmationCode to PREPARE only; this cannot delete. Show the returned prompt and code to the user and STOP. After the user explicitly confirms in a NEW message, call again with the same selector and confirmationCode. Never call twice in one assistant turn. Dashboard first/second clicks use the same two phases.",
      inputSchema: z.object({ ...promptSelectorShape, confirmationCode: z.string().regex(/^\d{6}$/).optional() }),
      outputSchema: z.union([
        stateSchema.extend({ confirmationRequired: z.literal(true), confirmationCode: z.string(), prompt: promptRecordSchema }),
        stateSchema.extend({ deletedPrompt: promptRecordSchema }),
      ]),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ confirmationCode: code, ...selector }) => {
      try {
        const prompt = await getPrompt(selector);
        const now = Date.now();
        for (const [key, pending] of pendingDeletes) {
          if (pending.expiresAt <= now) pendingDeletes.delete(key);
        }
        if (!code) {
          const confirmationCode = generateConfirmationCode();
          pendingDeletes.set(confirmationCode, {
            promptId: prompt.id,
            updatedAt: prompt.updatedAt,
            expiresAt: now + DELETE_CONFIRMATION_TTL_MS,
          });
          const preview = prompt.content.replace(/\s+/g, " ").slice(0, 80);
          return {
            content: [{ type: "text", text: t("deleteConfirmation", { number: prompt.number, title: prompt.title, preview, code: confirmationCode }) }],
            structuredContent: { ...publicState(await getStore()), confirmationRequired: true, confirmationCode, prompt },
          };
        }
        const pending = pendingDeletes.get(code);
        if (!pending || pending.promptId !== prompt.id || pending.updatedAt !== prompt.updatedAt) {
          return errorResult(new Error(t("deleteConfirmationInvalid")));
        }
        pendingDeletes.delete(code);
        const { store, deletedPrompt } = await deletePrompt({ promptId: prompt.id }, pending.updatedAt);
        return textResult(t("deleted", { number: deletedPrompt.number, title: deletedPrompt.title }), {
          ...publicState(store),
          deletedPrompt,
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  for (const [index, widgetUri] of WIDGET_URIS.entries()) {
    registerAppResource(
      server,
      index === 0 ? "prompt-library-widget" : `prompt-library-widget-legacy-${index}`,
      widgetUri,
      {
        mimeType: RESOURCE_MIME_TYPE,
        icons: ICONS,
        description: "Interactive Prompt Library manager",
        _meta: {
          ui: {
            prefersBorder: true,
            csp: { connectDomains: [], resourceDomains: [] },
            permissions: { clipboardWrite: {} },
          },
          "openai/widgetDescription":
            "Manage, edit, and copy prompts stored in Prompt Library.",
          "openai/widgetPrefersBorder": true,
        },
      },
      async () => ({
        contents: [
          {
            uri: widgetUri,
            mimeType: RESOURCE_MIME_TYPE,
            text: await fs.readFile(WIDGET_FILE, "utf8"),
          },
        ],
      }),
    );
  }

  return server;
}
