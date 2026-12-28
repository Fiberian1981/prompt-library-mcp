const placeholder = /(?<!\{)\{\{\s*([\p{L}_][\p{L}\p{M}\p{N}_.-]*)\s*\}\}(?!\})/gu;

export function templateVariables(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(placeholder), (match) => match[1]))];
}

export function insertTemplateVariable(text: string, name: string, start: number, end: number): string | null {
  for (const match of text.matchAll(placeholder)) {
    const after = match.index + match[0].length;
    if ([start, end].some((offset) => match.index < offset && offset < after)) return null;
  }

  const token = `{{${name}}}`;
  const result = text.slice(0, start) + token + text.slice(end);
  for (const match of result.matchAll(placeholder)) {
    if (match.index === start && match[0] === token && match[1] === name) return result;
  }
  return null;
}

export function removeTemplateVariable(text: string, name: string): string {
  return text.replace(placeholder, (token: string, variable: string) => variable === name ? "" : token);
}

export function fillTemplate(text: string, values: ReadonlyMap<string, string>) {
  const missing = new Set<string>();
  const preview = text.replace(placeholder, (original: string, name: string) => {
    const value = values.get(name);
    if (value?.trim()) return value;

    missing.add(name);
    return original;
  });
  return { preview, missing: [...missing] };
}
