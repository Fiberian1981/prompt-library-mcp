import { z } from "zod";

export const promptFieldsSchema = z.object({
  title: z.string().min(1).max(120),
  content: z.string().min(1).max(20_000),
  category: z.string().max(60),
  favorite: z.boolean(),
});

const archivePromptSchema = promptFieldsSchema.extend({
  id: z.string().min(1),
  number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1),
}).strict().refine((prompt) => prompt.title.trim() && prompt.content.trim());

export const archiveSchema = z.strictObject({
  format: z.literal("prompt-library"),
  version: z.literal(1),
  prompts: z.array(archivePromptSchema),
}).refine(({ prompts }) =>
  new Set(prompts.map((prompt) => prompt.number)).size === prompts.length &&
  new Set(prompts.map((prompt) => prompt.id)).size === prompts.length,
);

export type Archive = z.infer<typeof archiveSchema>;
export type ArchivePrompt = Archive["prompts"][number];
type ExistingPrompt = ArchivePrompt & { archiveSourceId?: string };

export const archiveImportSchema = z.strictObject({
  archive: archiveSchema,
  revision: z.number().int().nonnegative(),
  renumber: z.array(z.number().int().positive()),
});

export type ArchiveImport = z.infer<typeof archiveImportSchema>;

export function exportArchive(prompts: ArchivePrompt[]): Archive {
  return {
    format: "prompt-library",
    version: 1,
    prompts: prompts.map(({ id, number, title, content, category, favorite }) =>
      ({ id, number, title, content, category, favorite })),
  };
}

function contentKey({ title, content, category }: ArchivePrompt): string {
  return JSON.stringify([title, content, category]);
}

export function previewArchive(archive: Archive, existing: ExistingPrompt[]) {
  const byNumber = new Map<number, ExistingPrompt>();
  const byId = new Map<string, ExistingPrompt>();
  const bySourceId = new Map<string, ExistingPrompt>();
  const byContent = new Map<string, ExistingPrompt>();
  for (const prompt of existing) {
    byNumber.set(prompt.number, prompt);
    if (prompt.archiveSourceId) bySourceId.set(prompt.archiveSourceId, prompt);
    byId.set(prompt.id, prompt);
    byContent.set(contentKey(prompt), prompt);
  }
  return archive.prompts.map((prompt) => {
    const numberOwner = byNumber.get(prompt.number);
    const duplicate = byId.get(prompt.id) ?? bySourceId.get(prompt.id) ?? byContent.get(contentKey(prompt));
    return { prompt, numberOwner, duplicate };
  });
}
