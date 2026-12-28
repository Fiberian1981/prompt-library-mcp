import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { t } from "./i18n.js";
import { previewArchive, promptFieldsSchema, type ArchiveImport } from "./archive.js";

const legacyPromptRecordSchema = promptFieldsSchema.extend({
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const promptRecordSchema = legacyPromptRecordSchema.extend({
  number: z.number().int().positive(),
  archiveSourceId: z.string().min(1).optional(),
});

const storeSchema = z.object({
  schemaVersion: z.literal(2),
  revision: z.number().int().nonnegative(),
  nextNumber: z.number().int().positive(),
  prompts: z.array(promptRecordSchema),
});

const legacyStoreSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative(),
  prompts: z.array(legacyPromptRecordSchema),
});

export type PromptRecord = z.infer<typeof promptRecordSchema>;
export type PromptStore = z.infer<typeof storeSchema>;

export type PromptDraft = {
  number?: number;
  title: string;
  content: string;
  category?: string;
  favorite?: boolean;
};

export type PromptChanges = Partial<PromptDraft>;

export type PromptSelector = {
  promptId?: string;
  promptNumber?: number;
  promptTitle?: string;
};

function defaultDataDirectory(): string {
  const explicitDirectory = process.env.PROMPT_LIBRARY_DATA_DIR?.trim();
  if (explicitDirectory) {
    return explicitDirectory;
  }

  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Prompt Library");
  }
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA ?? os.homedir(), "Prompt Library");
  }
  return path.join(
    process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share"),
    "prompt-library",
  );
}

const dataDirectory = defaultDataDirectory();
const dataFile = path.join(dataDirectory, "prompts.json");
const lockFile = path.join(dataDirectory, "prompts.lock");

function emptyStore(): PromptStore {
  return { schemaVersion: 2, revision: 0, nextNumber: 1, prompts: [] };
}

function normalizeNumber(number: number): number {
  if (!Number.isSafeInteger(number) || number < 1 || number >= Number.MAX_SAFE_INTEGER) {
    throw new Error(t("numberPositive"));
  }
  return number;
}

function normalizeDraft(draft: PromptDraft): PromptDraft & { category: string; favorite: boolean } {
  const title = draft.title.trim();
  const content = draft.content;
  const category = (draft.category ?? "").trim();

  if (!title) {
    throw new Error(t("titleRequired"));
  }
  if (!content.trim()) {
    throw new Error(t("contentRequired"));
  }

  return {
    number: draft.number === undefined ? undefined : normalizeNumber(draft.number),
    title,
    content,
    category,
    favorite: draft.favorite ?? false,
  };
}

function migrateLegacyStore(store: z.infer<typeof legacyStoreSchema>): PromptStore {
  const prompts = [...store.prompts]
    .sort(
      (left, right) =>
        left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
    )
    .map((prompt, index) => ({ ...prompt, number: index + 1 }));
  return {
    schemaVersion: 2,
    revision: store.revision,
    nextNumber: prompts.length + 1,
    prompts,
  };
}

function parseStore(raw: string): PromptStore {
  const value: unknown = JSON.parse(raw);
  const current = storeSchema.safeParse(value);
  if (current.success) {
    return current.data;
  }
  const legacy = legacyStoreSchema.safeParse(value);
  if (legacy.success) {
    return migrateLegacyStore(legacy.data);
  }
  throw new Error(t("invalidStore"));
}

async function readStore(): Promise<PromptStore> {
  try {
    const raw = await fs.readFile(dataFile, "utf8");
    return parseStore(raw);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyStore();
    }
    if (error instanceof SyntaxError) {
      throw new Error(t("invalidJson"));
    }
    throw error;
  }
}

async function writeStore(store: PromptStore): Promise<void> {
  await fs.mkdir(dataDirectory, { recursive: true });
  const temporaryFile = `${dataFile}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporaryFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    await fs.rename(temporaryFile, dataFile);
  } finally {
    await fs.rm(temporaryFile, { force: true });
  }
}

async function acquireLock(): Promise<() => Promise<void>> {
  await fs.mkdir(dataDirectory, { recursive: true });

  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const handle = await fs.open(
        lockFile,
        constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY,
      );
      await handle.writeFile(`${process.pid}\n`, "utf8");
      return async () => {
        await handle.close();
        await fs.rm(lockFile, { force: true });
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }

      try {
        const lockStats = await fs.stat(lockFile);
        if (Date.now() - lockStats.mtimeMs > 30_000) {
          await fs.rm(lockFile, { force: true });
          continue;
        }
      } catch (statError) {
        if ((statError as NodeJS.ErrnoException).code !== "ENOENT") {
          throw statError;
        }
      }

      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  throw new Error(t("storeBusy"));
}

async function mutateStore<T>(
  mutation: (store: PromptStore) => T,
): Promise<{ store: PromptStore; result: T }> {
  const release = await acquireLock();
  try {
    const store = await readStore();
    const result = mutation(store);
    store.revision += 1;
    await writeStore(store);
    return { store, result };
  } finally {
    await release();
  }
}

export async function getStore(): Promise<PromptStore> {
  return readStore();
}

function findPrompt(store: PromptStore, selector: PromptSelector): PromptRecord {
  const selectors = [
    selector.promptId !== undefined,
    selector.promptNumber !== undefined,
    selector.promptTitle !== undefined,
  ].filter(Boolean).length;
  if (selectors !== 1) {
    throw new Error(t("singleSelector"));
  }

  if (selector.promptId !== undefined) {
    const prompt = store.prompts.find((item) => item.id === selector.promptId);
    if (!prompt) {
      throw new Error(t("promptNotFound"));
    }
    return prompt;
  }

  if (selector.promptNumber !== undefined) {
    const number = normalizeNumber(selector.promptNumber);
    const prompt = store.prompts.find((item) => item.number === number);
    if (!prompt) {
      throw new Error(t("numberNotFound", { number }));
    }
    return prompt;
  }

  const title = selector.promptTitle?.trim();
  if (!title) {
    throw new Error(t("titleRequired"));
  }
  const matches = store.prompts.filter(
    (item) => item.title.toLocaleLowerCase() === title.toLocaleLowerCase(),
  );
  if (matches.length === 0) {
    throw new Error(t("titleNotFound", { title }));
  }
  if (matches.length > 1) {
    const numbers = matches.map((prompt) => prompt.number).sort((a, b) => a - b);
    throw new Error(t("titleDuplicate", { title, numbers: numbers.map((number) => `#${number}`).join(", ") }));
  }
  return matches[0];
}

function assertNumberAvailable(
  store: PromptStore,
  number: number,
  currentPromptId?: string,
): void {
  const owner = store.prompts.find(
    (prompt) => prompt.number === number && prompt.id !== currentPromptId,
  );
  if (owner) {
    throw new Error(t("numberAssigned", { number, title: owner.title }));
  }
}

export async function getPrompt(selector: PromptSelector): Promise<PromptRecord> {
  return findPrompt(await readStore(), selector);
}

function appendPrompt(store: PromptStore, prompt: PromptRecord): void {
  store.prompts.push(prompt);
  store.nextNumber = Math.max(store.nextNumber, prompt.number + 1);
}

export async function createPrompt(
  draft: PromptDraft,
): Promise<{ store: PromptStore; prompt: PromptRecord }> {
  const normalized = normalizeDraft(draft);
  const { store, result } = await mutateStore((currentStore) => {
    const now = new Date().toISOString();
    const number = normalizeNumber(normalized.number ?? currentStore.nextNumber);
    assertNumberAvailable(currentStore, number);
    const prompt: PromptRecord = {
      id: randomUUID(),
      number,
      title: normalized.title,
      content: normalized.content,
      category: normalized.category,
      favorite: normalized.favorite,
      createdAt: now,
      updatedAt: now,
    };
    appendPrompt(currentStore, prompt);
    return prompt;
  });
  return { store, prompt: result };
}

export async function updatePrompt(
  selector: PromptSelector,
  changes: PromptChanges,
): Promise<{ store: PromptStore; prompt: PromptRecord }> {
  if (Object.values(changes).every((value) => value === undefined)) {
    throw new Error(t("changeRequired"));
  }

  const { store, result } = await mutateStore((currentStore) => {
    const prompt = findPrompt(currentStore, selector);

    const normalized = normalizeDraft({
      number: changes.number ?? prompt.number,
      title: changes.title ?? prompt.title,
      content: changes.content ?? prompt.content,
      category: changes.category ?? prompt.category,
      favorite: changes.favorite ?? prompt.favorite,
    });
    const number = normalized.number ?? prompt.number;
    assertNumberAvailable(currentStore, number, prompt.id);
    Object.assign(prompt, normalized, { updatedAt: new Date().toISOString() });
    currentStore.nextNumber = Math.max(currentStore.nextNumber, number + 1);
    return prompt;
  });
  return { store, prompt: result };
}

export async function deletePrompt(
  selector: PromptSelector,
  expectedUpdatedAt?: string,
): Promise<{ store: PromptStore; deletedPrompt: PromptRecord }> {
  const { store, result } = await mutateStore((currentStore) => {
    const prompt = findPrompt(currentStore, selector);
    if (expectedUpdatedAt && prompt.updatedAt !== expectedUpdatedAt) {
      throw new Error(t("promptChanged"));
    }
    const promptIndex = currentStore.prompts.findIndex((item) => item.id === prompt.id);
    currentStore.prompts.splice(promptIndex, 1);
    return prompt;
  });
  return { store, deletedPrompt: result };
}

export async function importArchive({ archive, revision, renumber }: ArchiveImport) {
  const { store, result } = await mutateStore((currentStore) => {
    if (currentStore.revision !== revision) {
      throw new Error(t("archiveChanged"));
    }

    const preview = previewArchive(archive, currentStore.prompts);
    const available = preview.filter(({ numberOwner, duplicate }) => !numberOwner && !duplicate);
    const conflicts = preview.filter(({ numberOwner, duplicate }) => numberOwner || duplicate);
    const conflictNumbers = new Set(conflicts.map(({ prompt }) => prompt.number));
    const choices = new Set(renumber);
    if (choices.size !== renumber.length || renumber.some((number) => !conflictNumbers.has(number))) {
      throw new Error(t("archiveChoicesInvalid"));
    }
    const copies = conflicts.filter(({ prompt }) => choices.has(prompt.number));
    if (!available.length && !copies.length) {
      throw new Error(t("archiveNothingSelected"));
    }

    const ids = new Set(currentStore.prompts.map((prompt) => prompt.id));
    // Reserve all original numbers before allocating new numbers to conflicts.
    const now = new Date().toISOString();
    for (const { prompt } of available) {
      appendPrompt(currentStore, { ...prompt, createdAt: now, updatedAt: now });
      ids.add(prompt.id);
    }
    for (const { prompt } of copies) {
      const number = normalizeNumber(currentStore.nextNumber);
      const id = ids.has(prompt.id) ? randomUUID() : prompt.id;
      appendPrompt(currentStore, {
        ...prompt, number, id, archiveSourceId: prompt.id, createdAt: now, updatedAt: now,
      });
    }
    return available.length + copies.length;
  });
  return { store, importedCount: result };
}

export async function assertStorageWritable(): Promise<void> {
  await fs.mkdir(dataDirectory, { recursive: true });
  await fs.access(dataDirectory, constants.R_OK | constants.W_OK);
}
