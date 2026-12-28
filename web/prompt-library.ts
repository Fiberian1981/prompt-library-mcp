import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { CallToolResult } from "@modelcontextprotocol/client";
import "./style.css";
import { fillTemplate, insertTemplateVariable, removeTemplateVariable, templateVariables } from "./template.js";
import { archiveSchema, exportArchive, previewArchive, type Archive } from "../src/archive.js";
import { version as VERSION } from "../package.json";

type PromptRecord = {
  id: string;
  number: number;
  title: string;
  content: string;
  category: string;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  archiveSourceId?: string;
};

type PromptState = {
  serverVersion?: string;
  revision: number;
  prompts: PromptRecord[];
};

type Locale = "en" | "it";
type LocaleMode = "auto" | Locale;

const messages = {
  en: {
    exportArchive: "Export library", importArchive: "Import library", importPreview: "Import preview",
    exportFallback: "If the download is blocked, copy the JSON into a UTF-8 text file and save it as prompt-library.json.",
    downloadJson: "Download JSON", copyJson: "Copy JSON", jsonCopied: "JSON copied.", close: "Close", cancel: "Cancel",
    confirmImport: "Confirm import", archiveInvalid: "Invalid or unsupported Prompt Library JSON file.",
    archiveSummary: "{count} of {total} prompts will be imported.", archiveAdded: "Imported {count} prompts.",
    archiveFailed: "Import failed. Reopen the file to check the latest library.",
    numberOccupied: "Number already used by {prompt}.", duplicatePrompt: "Matches saved prompt {prompt}.",
    inspectPrompt: "View prompt", keepNumber: "Import with original number", skipPrompt: "Skip", assignNumber: "Import with a new number",
    versions: "Widget {widget} · Response server {server}", awaiting: "awaiting response", notReported: "not reported",
    language: "Language", automatic: "Automatic", newPrompt: "New", search: "Search prompts",
    backToList: "Back to prompts", choosePrompt: "Choose a prompt", filters: "Filters",
    allCategories: "All categories", favoritesOnly: "Favorites only", number: "Number", autoNumber: "Auto",
    title: "Title", category: "Category", favorite: "Favorite", prompt: "Prompt", save: "Save", delete: "Delete",
    copy: "Copy", savedCount: "{count} saved prompts",
    noSaved: "No saved prompts.", noResults: "No results.", operationFailed: "Operation failed.",
    required: "Title and prompt text are required.", invalidNumber: "The number must be a positive integer.",
    saving: "Saving…", saved: "Prompt saved.", saveFailed: "Unable to save.", confirmDelete: "Confirm delete",
    confirmDeleteHint: "Click again to delete #{number} “{title}”.",
    deleting: "Deleting…", deleted: "Prompt deleted.", deleteFailed: "Unable to delete.", emptyPrompt: "The prompt text is empty.",
    copied: "Prompt copied. Paste it into the chat, edit it, and send it when ready.",
    copyBlocked: "Automatic copy was blocked. Press {shortcut} to copy the selected text, then paste it into the chat.",
    insertVariable: "Insert variable", variableName: "Variable name", insert: "Insert",
    removeVariables: "Remove all occurrences of", removeVariable: "Remove all occurrences of {name}",
    invalidVariableName: "Start the name with a letter or underscore. Use letters, digits, underscores, dots or hyphens.",
    invalidVariablePosition: "Place the cursor outside the braces or select the entire variable.",
    promptTooLong: "The prompt can contain at most {limit} characters.",
    fillVariables: "Fill variables", originalText: "Back to original", templatePreview: "Preview",
    missingVariables: "Fill in these variables before using the preview: {names}.",
    useInChat: "Insert into chat", openingDraft: "Opening chat draft…", draftAccepted: "Check the chat field, then review and send when ready.",
    draftUnavailable: "This app does not offer an editable draft from the dashboard. Use Copy and paste the prompt into the chat.",
    draftFailed: "The draft could not be confirmed. Check the chat field before pasting again.",
  },
  it: {
    exportArchive: "Esporta archivio", importArchive: "Importa archivio", importPreview: "Anteprima importazione",
    exportFallback: "Se il download è bloccato, copia il JSON in un file di testo UTF-8 e salvalo come prompt-library.json.",
    downloadJson: "Scarica JSON", copyJson: "Copia JSON", jsonCopied: "JSON copiato.", close: "Chiudi", cancel: "Annulla",
    confirmImport: "Conferma importazione", archiveInvalid: "File JSON di Prompt Library non valido o non supportato.",
    archiveSummary: "Verranno importati {count} prompt su {total}.", archiveAdded: "Importati {count} prompt.",
    archiveFailed: "Importazione non riuscita. Riapri il file per controllare l’archivio aggiornato.",
    numberOccupied: "Numero già usato da {prompt}.", duplicatePrompt: "Corrisponde al prompt salvato {prompt}.",
    inspectPrompt: "Mostra prompt", keepNumber: "Importa con il numero originale", skipPrompt: "Salta", assignNumber: "Importa con un numero libero",
    versions: "Widget {widget} · Server della risposta {server}", awaiting: "in attesa", notReported: "non comunicata",
    language: "Lingua", automatic: "Automatica", newPrompt: "Nuovo", search: "Cerca nei prompt",
    backToList: "Torna ai prompt", choosePrompt: "Scegli un prompt", filters: "Filtri",
    allCategories: "Tutte le categorie", favoritesOnly: "Solo preferiti", number: "Numero", autoNumber: "Auto",
    title: "Titolo", category: "Categoria", favorite: "Preferito", prompt: "Prompt", save: "Salva", delete: "Elimina",
    copy: "Copia", savedCount: "{count} prompt salvati",
    noSaved: "Nessun prompt salvato.", noResults: "Nessun risultato.", operationFailed: "Operazione non riuscita.",
    required: "Titolo e testo del prompt sono obbligatori.", invalidNumber: "Il numero deve essere un intero positivo.",
    saving: "Salvataggio…", saved: "Prompt salvato.", saveFailed: "Salvataggio non riuscito.", confirmDelete: "Conferma elimina",
    confirmDeleteHint: "Premi di nuovo per eliminare #{number} “{title}”.",
    deleting: "Eliminazione…", deleted: "Prompt eliminato.", deleteFailed: "Eliminazione non riuscita.", emptyPrompt: "Il testo del prompt è vuoto.",
    copied: "Prompt copiato. Incollalo nella chat, modificalo e invialo quando vuoi.",
    copyBlocked: "Copia automatica bloccata. Premi {shortcut} per copiare il testo selezionato, poi incollalo nella chat.",
    insertVariable: "Inserisci variabile", variableName: "Nome variabile", insert: "Inserisci",
    removeVariables: "Rimuovi tutte le occorrenze di", removeVariable: "Rimuovi tutte le occorrenze di {name}",
    invalidVariableName: "Inizia il nome con una lettera o un trattino basso. Usa lettere, cifre, trattini bassi, punti o trattini.",
    invalidVariablePosition: "Sposta il cursore fuori dalle graffe oppure seleziona l’intera variabile.",
    promptTooLong: "Il prompt può contenere al massimo {limit} caratteri.",
    fillVariables: "Compila variabili", originalText: "Torna all’originale", templatePreview: "Anteprima",
    missingVariables: "Compila queste variabili prima di usare l’anteprima: {names}.",
    useInChat: "Inserisci in chat", openingDraft: "Apertura della bozza…", draftAccepted: "Controlla il campo della chat, rileggi il testo e invialo quando vuoi.",
    draftUnavailable: "Questa app non offre una bozza modificabile dalla dashboard. Usa Copia e incolla il prompt nella chat.",
    draftFailed: "Bozza non confermata. Controlla il campo della chat prima di incollare di nuovo.",
  },
} as const;

type MessageKey = keyof (typeof messages)["en"];

const app = new App({ name: "Prompt Library", version: VERSION });

const appShell = document.querySelector(".app-shell") as HTMLElement;
const versionLabel = document.getElementById("version-label") as HTMLParagraphElement;
let receivedState = false;
const countLabel = document.getElementById("count-label") as HTMLParagraphElement;
const newButton = document.getElementById("new-button") as HTMLButtonElement;
const languageSelect = document.getElementById("language-select") as HTMLSelectElement;
const promptPicker = document.getElementById("prompt-picker") as HTMLSelectElement;
const filtersToggle = document.getElementById("filters-toggle") as HTMLButtonElement;
const searchInput = document.getElementById("search-input") as HTMLInputElement;
const categoryFilter = document.getElementById("category-filter") as HTMLSelectElement;
const favoriteFilter = document.getElementById("favorite-filter") as HTMLInputElement;
const promptList = document.getElementById("prompt-list") as HTMLElement;
const editorForm = document.getElementById("editor-form") as HTMLFormElement;
const backToListButton = document.getElementById("back-to-list") as HTMLButtonElement;
const numberInput = document.getElementById("number-input") as HTMLInputElement;
const titleInput = document.getElementById("title-input") as HTMLInputElement;
const categoryInput = document.getElementById("category-input") as HTMLInputElement;
const categoryList = document.getElementById("category-list") as HTMLDataListElement;
const favoriteInput = document.getElementById("favorite-input") as HTMLInputElement;
const contentInput = document.getElementById("content-input") as HTMLTextAreaElement;
const originalPrompt = document.querySelector<HTMLElement>("#original-prompt")!;
const variableTools = document.querySelector<HTMLElement>("#variable-tools")!;
const openVariableInsert = document.querySelector<HTMLButtonElement>("#open-variable-insert")!;
const variableInsert = document.querySelector<HTMLElement>("#variable-insert")!;
const variableName = document.querySelector<HTMLInputElement>("#variable-name")!;
const variableEditStatus = document.querySelector<HTMLParagraphElement>("#variable-edit-status")!;
const removeVariables = document.querySelector<HTMLElement>("#remove-variables")!;
const variableRemovals = document.querySelector<HTMLElement>("#variable-removals")!;
let variableEditedText: string | null = null;
const variablesToggle = document.querySelector<HTMLButtonElement>("#variables-toggle")!;
const variablesPanel = document.querySelector<HTMLDivElement>("#variables-panel")!;
const variablesFields = document.querySelector<HTMLDivElement>("#variables-fields")!;
const variablesStatus = document.querySelector<HTMLParagraphElement>("#variables-status")!;
const templatePreview = document.querySelector<HTMLTextAreaElement>("#template-preview")!;
const variableValues = new Map<string, string>();
const variableInputs = new Map<string, HTMLInputElement>();
const saveButton = document.getElementById("save-button") as HTMLButtonElement;
const deleteButton = document.getElementById("delete-button") as HTMLButtonElement;
const copyButton = document.getElementById("copy-button") as HTMLButtonElement;
const sendButton = document.getElementById("send-button") as HTMLButtonElement;
const statusMessage = document.getElementById("status-message") as HTMLParagraphElement;

const exportButton = document.querySelector<HTMLButtonElement>("#export-archive")!;
const importButton = document.querySelector<HTMLButtonElement>("#import-archive")!;
const archiveFile = document.querySelector<HTMLInputElement>("#archive-file")!;
const importDialog = document.querySelector<HTMLDialogElement>("#import-dialog")!;
const importSummary = document.querySelector<HTMLParagraphElement>("#import-summary")!;
const importRows = document.querySelector<HTMLDivElement>("#import-rows")!;
const importStatus = document.querySelector<HTMLParagraphElement>("#import-status")!;
const cancelImportButton = document.querySelector<HTMLButtonElement>("#cancel-import")!;
const confirmImportButton = document.querySelector<HTMLButtonElement>("#confirm-import")!;
const exportDialog = document.querySelector<HTMLDialogElement>("#export-dialog")!;
const archiveJson = document.querySelector<HTMLTextAreaElement>("#archive-json")!;
const exportStatus = document.querySelector<HTMLParagraphElement>("#export-status")!;
const archiveFilename = "prompt-library.json";
let pendingImport: { archive: Archive; destination: PromptState; renumber: Set<number> } | null = null;

let state: PromptState = { revision: 0, prompts: [] };
let selectedId: string | null = null;
let pendingDeleteId: string | null = null;
let pendingDeleteCode: string | null = null;
let busy = false;
let localeMode: LocaleMode = "auto";
let hostLocale = navigator.language;
let locale: Locale = hostLocale.toLowerCase().startsWith("it") ? "it" : "en";

function tr(key: MessageKey, values: Record<string, string | number> = {}): string {
  const template: string = messages[locale][key];
  return Object.entries(values).reduce(
    (result, [name, value]) => result.replaceAll(`{${name}}`, () => String(value)),
    template,
  );
}

function applyTranslations(): void {
  resetDeleteConfirmation();
  document.documentElement.lang = locale;
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((element) => {
    element.textContent = tr(element.dataset.i18n as MessageKey);
  });
  document.querySelectorAll<HTMLInputElement>("[data-i18n-placeholder]").forEach((element) => {
    element.placeholder = tr(element.dataset.i18nPlaceholder as MessageKey);
  });
  languageSelect.value = localeMode;
  render();
  renderImportPreview();
  renderVariableControls();
  renderTemplatePreview();
}

function setLocale(nextMode: LocaleMode): void {
  localeMode = nextMode;
  const requested = nextMode === "auto" ? hostLocale : nextMode;
  locale = requested.toLowerCase().startsWith("it") ? "it" : "en";
  applyTranslations();
}

function handleHostContext(context: McpUiHostContext): void {
  if (context.locale) {
    hostLocale = context.locale;
    if (localeMode === "auto") setLocale("auto");
  }
  if (context.theme) {
    applyDocumentTheme(context.theme);
  }
  if (context.styles?.variables) {
    applyHostStyleVariables(context.styles.variables);
  }
  if (context.styles?.css?.fonts) {
    applyHostFonts(context.styles.css.fonts);
  }
  if (context.safeAreaInsets) {
    for (const side of ["top", "right", "bottom", "left"] as const) {
      appShell.style.setProperty(`--host-inset-${side}`, `${context.safeAreaInsets[side]}px`);
    }
  }
}

function parseState(result: CallToolResult): PromptState | null {
  const value = result.structuredContent as Partial<PromptState> | undefined;
  if (!value || !Array.isArray(value.prompts) || typeof value.revision !== "number") {
    return null;
  }
  receivedState = true;
  return { revision: value.revision, prompts: value.prompts,
    serverVersion: typeof value.serverVersion === "string" ? value.serverVersion : undefined };
}

function resultError(result: CallToolResult): string {
  const text = result.content?.find((item) => item.type === "text");
  return text?.type === "text" ? text.text : tr("operationFailed");
}

function setStatus(message: string, isError = false): void {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("status-error", isError);
}

function setBusy(value: boolean): void {
  busy = value;
  saveButton.disabled = value;
  deleteButton.disabled = value || !selectedId;
  copyButton.disabled = value;
  newButton.disabled = value;
  exportButton.disabled = value;
  importButton.disabled = value;
  promptPicker.disabled = value || promptPicker.options.length < 2;
}

function resetDeleteConfirmation(): void {
  pendingDeleteId = null;
  pendingDeleteCode = null;
  deleteButton.textContent = tr("delete");
}

function categories(): string[] {
  return [...new Set(state.prompts.map((prompt) => prompt.category).filter(Boolean))].sort(
    (left, right) => left.localeCompare(right, locale),
  );
}

function renderCategories(): void {
  const currentFilter = categoryFilter.value;
  const values = categories();
  categoryFilter.replaceChildren(new Option(tr("allCategories"), ""));
  categoryList.replaceChildren();
  for (const category of values) {
    categoryFilter.add(new Option(category, category));
    categoryList.append(new Option(category, category));
  }
  categoryFilter.value = values.includes(currentFilter) ? currentFilter : "";
}

function filteredPrompts(): PromptRecord[] {
  const query = searchInput.value.trim().toLocaleLowerCase(locale);
  const category = categoryFilter.value;
  return state.prompts.filter((prompt) => {
    const haystack = `${prompt.number}\n${prompt.title}\n${prompt.content}\n${prompt.category}`.toLocaleLowerCase(locale);
    return (
      (!query || haystack.includes(query)) &&
      (!category || prompt.category === category) &&
      (!favoriteFilter.checked || prompt.favorite)
    );
  });
}

function promptButton(prompt: PromptRecord): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.value = prompt.id;
  button.className = "prompt-card";
  button.classList.toggle("selected", prompt.id === selectedId);
  button.setAttribute("aria-pressed", String(prompt.id === selectedId));

  const title = document.createElement("strong");
  title.textContent = promptLabel(prompt);
  button.append(title);
  if (prompt.category) {
    const category = document.createElement("small");
    category.textContent = prompt.category;
    button.append(category);
  }
  button.addEventListener("click", () => selectPrompt(prompt));
  return button;
}

function promptLabel(prompt: Pick<PromptRecord, "number" | "title" | "favorite">): string {
  return `#${prompt.number} · ${prompt.favorite ? "★ " : ""}${prompt.title}`;
}

function renderList(): void {
  const visiblePrompts = filteredPrompts();
  const placeholder = new Option(tr(visiblePrompts.length ? "choosePrompt" : state.prompts.length ? "noResults" : "noSaved"), "");
  placeholder.disabled = true;
  promptPicker.setAttribute("aria-label", tr("choosePrompt"));
  promptPicker.replaceChildren(placeholder, ...visiblePrompts.map((prompt) => new Option(promptLabel(prompt), prompt.id)));
  promptPicker.value = appShell.dataset.view === "editor" && visiblePrompts.some((prompt) => prompt.id === selectedId) ? selectedId ?? "" : "";
  promptPicker.disabled = busy || visiblePrompts.length === 0;
  countLabel.textContent = tr("savedCount", { count: state.prompts.length });
  promptList.replaceChildren();
  if (visiblePrompts.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = state.prompts.length === 0 ? tr("noSaved") : tr("noResults");
    promptList.append(empty);
    return;
  }
  promptList.append(...visiblePrompts.map(promptButton));
}

function render(): void {
  versionLabel.textContent = tr("versions", { widget: VERSION, server: state.serverVersion ?? tr(receivedState ? "notReported" : "awaiting") });
  renderCategories();
  renderList();
  deleteButton.disabled = busy || !selectedId;
}

function originalText(): string {
  const editorText = contentInput.value;
  const savedText = variableEditedText ?? state.prompts.find((prompt) => prompt.id === selectedId)?.content;
  // The textarea normalizes line endings even when the saved prompt is unedited.
  return savedText?.replace(/\r\n?/g, "\n") === editorText ? savedText : editorText;
}

function renderVariableControls(): void {
  const names = templateVariables(contentInput.value);
  const showingPreview = !variablesPanel.hidden;
  variablesToggle.hidden = names.length === 0;
  variablesToggle.textContent = tr(showingPreview ? "originalText" : "fillVariables");
  variablesToggle.setAttribute("aria-expanded", String(showingPreview));
  variableTools.hidden = showingPreview;
  removeVariables.hidden = names.length === 0;
  variableRemovals.replaceChildren(...names.map((name) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button";
    button.textContent = `${name} ×`;
    button.setAttribute("aria-label", tr("removeVariable", { name }));
    button.addEventListener("click", () => {
      if (busy) return;
      variableValues.delete(name);
      updateVariableText(removeTemplateVariable(originalText(), name), contentInput.selectionStart);
    });
    return button;
  }));
}

function setVariableEditStatus(message = ""): void {
  variableEditStatus.textContent = message;
  variableEditStatus.hidden = !message;
}

function setVariableInsertOpen(open: boolean): void {
  variableInsert.hidden = !open;
  openVariableInsert.hidden = open;
  openVariableInsert.setAttribute("aria-expanded", String(open));
  if (!open) variableName.value = "";
  setVariableEditStatus();
}

function updateVariableText(text: string, cursor: number): void {
  variableEditedText = text;
  contentInput.value = text;
  contentInput.setSelectionRange(cursor, cursor);
  setVariableInsertOpen(false);
  renderVariableControls();
  contentInput.focus();
}

function insertVariable(): void {
  if (busy) return;
  const name = variableName.value.trim();
  if (templateVariables(`{{${name}}}`)[0] !== name) {
    setVariableEditStatus(tr("invalidVariableName"));
    variableName.focus();
    return;
  }

  const text = originalText();
  const start = contentInput.selectionStart;
  const end = contentInput.selectionEnd;
  // Translate the textarea's normalized offsets back to the original line endings.
  function originalOffset(offset: number): number {
    for (const match of text.matchAll(/\r\n/g)) {
      if (match.index >= offset) break;
      offset += 1;
    }
    return offset;
  }
  const edited = insertTemplateVariable(text, name, originalOffset(start), originalOffset(end));
  if (edited === null) {
    setVariableEditStatus(tr("invalidVariablePosition"));
    contentInput.focus();
    return;
  }
  if (edited.length > contentInput.maxLength) {
    setVariableEditStatus(tr("promptTooLong", { limit: contentInput.maxLength }));
    return;
  }

  updateVariableText(edited, start + name.length + 4);
}

function resetVariables(): void {
  variableEditedText = null;
  setVariableInsertOpen(false);
  variableValues.clear();
  variableInputs.clear();
  variablesFields.replaceChildren();
  variablesPanel.hidden = true;
  originalPrompt.hidden = false;
  templatePreview.value = "";
  variablesStatus.textContent = "";
  renderVariableControls();
}

function renderTemplatePreview() {
  const result = fillTemplate(originalText(), variableValues);
  if (!variablesPanel.hidden) {
    const missing = new Set(result.missing);
    templatePreview.value = result.preview;
    variablesStatus.textContent = missing.size
      ? tr("missingVariables", { names: result.missing.join(", ") })
      : "";
    for (const [name, input] of variableInputs) {
      input.setAttribute("aria-invalid", String(missing.has(name)));
    }
  }
  return result;
}

function toggleVariablePanel(): void {
  const opening = variablesPanel.hidden;
  variablesPanel.hidden = !opening;
  originalPrompt.hidden = opening;
  renderVariableControls();
  if (!opening) return;

  variableInputs.clear();
  variablesFields.replaceChildren();
  for (const name of templateVariables(originalText())) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "text";
    input.value = variableValues.get(name) ?? "";
    input.addEventListener("input", () => {
      variableValues.set(name, input.value);
      renderTemplatePreview();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") event.preventDefault();
    });
    label.append(name, input);
    variablesFields.append(label);
    variableInputs.set(name, input);
  }
  renderTemplatePreview();
  variableInputs.values().next().value?.focus();
}

function promptForAction(): string | null {
  if (variablesPanel.hidden) return originalText();

  const { preview, missing } = renderTemplatePreview();
  if (missing.length) {
    variableInputs.get(missing[0])?.focus();
    return null;
  }
  return preview;
}

function clearEditor(): void {
  resetDeleteConfirmation();
  selectedId = null;
  numberInput.value = "";
  titleInput.value = "";
  categoryInput.value = "";
  favoriteInput.checked = false;
  contentInput.value = "";
  resetVariables();
  renderList();
  deleteButton.disabled = true;
}

function selectPrompt(prompt: PromptRecord): void {
  if (appShell.dataset.view === "list" && selectedId === prompt.id) {
    showPromptEditor();
    return;
  }
  resetDeleteConfirmation();
  selectedId = prompt.id;
  numberInput.value = String(prompt.number);
  titleInput.value = prompt.title;
  categoryInput.value = prompt.category;
  favoriteInput.checked = prompt.favorite;
  contentInput.value = prompt.content;
  resetVariables();
  const previous = promptList.querySelector(".selected");
  previous?.classList.remove("selected");
  previous?.setAttribute("aria-pressed", "false");
  const button = promptList.querySelector(`button[value="${CSS.escape(prompt.id)}"]`);
  button?.classList.add("selected");
  button?.setAttribute("aria-pressed", "true");
  deleteButton.disabled = busy;
  showPromptEditor();
}

function showPromptEditor(): void {
  appShell.dataset.view = "editor";
  appShell.removeAttribute("data-filters-open");
  filtersToggle.setAttribute("aria-expanded", "false");
  if ([...promptPicker.options].some((option) => option.value === selectedId)) {
    promptPicker.value = selectedId ?? "";
  }
  if (backToListButton.getClientRects().length) {
    backToListButton.focus({ preventScroll: true });
  }
}

function showPromptList(): void {
  appShell.dataset.view = "list";
  promptPicker.value = "";
  (promptPicker.disabled ? newButton : promptPicker).focus({ preventScroll: true });
}

async function callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  const result = await app.callServerTool({ name, arguments: args });
  if (result.isError) {
    throw new Error(resultError(result));
  }
  const nextState = parseState(result);
  if (nextState) {
    state = nextState;
  }
  return result;
}

async function refreshLibrary(): Promise<void> {
  const result = await callTool("list", {});
  if (!Array.isArray((result.structuredContent as Partial<PromptState> | undefined)?.prompts)) throw new Error(tr("operationFailed"));
  render();
}

async function exportLibrary(): Promise<void> {
  setBusy(true);
  try {
    await refreshLibrary();
    const json = JSON.stringify(exportArchive(state.prompts), null, 2) + "\n";
    if (app.getHostCapabilities()?.downloadFile) {
      try {
        const result = await app.downloadFile({
          contents: [{
            type: "resource",
            resource: { uri: `file:///${archiveFilename}`, mimeType: "application/json", text: json },
          }],
        });
        if (!result.isError) return;
      } catch {
        // Hosts may advertise downloads and still block them.
      }
    }
    archiveJson.value = json;
    exportStatus.textContent = "";
    exportDialog.showModal();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : tr("operationFailed"), true);
  } finally {
    setBusy(false);
  }
}

function downloadJson(): void {
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([archiveJson.value], { type: "application/json" }));
  anchor.download = archiveFilename;
  anchor.click();
  const url = anchor.href;
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

async function readArchive(file: File): Promise<void> {
  setBusy(true);
  setStatus("");
  try {
    let archive: Archive;
    try {
      const json = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      archive = archiveSchema.parse(JSON.parse(json));
    } catch {
      throw new Error(tr("archiveInvalid"));
    }
    await refreshLibrary();
    pendingImport = { archive, destination: state, renumber: new Set() };
    importStatus.textContent = "";
    renderImportPreview();
    importDialog.showModal();
  } catch (error) {
    setStatus(error instanceof Error ? error.message : tr("archiveInvalid"), true);
  } finally {
    setBusy(false);
  }
}

function renderImportPreview(): void {
  if (!pendingImport) return;
  const { archive, destination, renumber } = pendingImport;
  const rows = previewArchive(archive, destination.prompts);
  const availableCount = rows.filter(({ numberOwner, duplicate }) => !numberOwner && !duplicate).length;
  function updateSummary(): void {
    const count = availableCount + renumber.size;
    importSummary.textContent = tr("archiveSummary", { count, total: rows.length });
    confirmImportButton.disabled = count === 0 || cancelImportButton.disabled;
  }
  importRows.replaceChildren();
  for (const { prompt, numberOwner, duplicate } of rows) {
    const row = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = promptLabel(prompt);
    row.append(title);
    if (prompt.category) {
      const category = document.createElement("small");
      category.textContent = prompt.category;
      row.append(category);
    }
    const disclosure = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = tr("inspectPrompt");
    const content = document.createElement("pre");
    content.textContent = prompt.content;
    disclosure.append(summary, content);
    row.append(disclosure);
    if (numberOwner || duplicate) {
      const details = document.createElement("small");
      details.textContent = [
        numberOwner && tr("numberOccupied", { prompt: promptLabel(numberOwner) }),
        duplicate && tr("duplicatePrompt", { prompt: promptLabel(duplicate) }),
      ].filter(Boolean).join(" ");
      const select = document.createElement("select");
      select.setAttribute("aria-label", title.textContent);
      select.add(new Option(tr("skipPrompt"), "skip"));
      select.add(new Option(tr("assignNumber"), "renumber"));
      select.value = renumber.has(prompt.number) ? "renumber" : "skip";
      select.disabled = cancelImportButton.disabled;
      select.addEventListener("change", () => {
        if (select.value === "renumber") renumber.add(prompt.number);
        else renumber.delete(prompt.number);
        updateSummary();
      });
      row.append(details, select);
    } else {
      const details = document.createElement("small");
      details.textContent = tr("keepNumber");
      row.append(details);
    }
    importRows.append(row);
  }
  updateSummary();
}

async function confirmImport(): Promise<void> {
  if (!pendingImport || confirmImportButton.disabled || cancelImportButton.disabled) return;
  const { archive, destination, renumber } = pendingImport;
  confirmImportButton.disabled = true;
  cancelImportButton.disabled = true;
  for (const choice of importRows.querySelectorAll("select")) choice.disabled = true;
  importStatus.textContent = "";
  try {
    const result = await callTool("create", {
      archiveImport: { archive, revision: destination.revision, renumber: [...renumber] },
    });
    const count = (result.structuredContent as { importedCount?: number } | undefined)?.importedCount;
    if (typeof count !== "number") throw new Error(tr("archiveFailed"));
    importDialog.close();
    render();
    setStatus(tr("archiveAdded", { count }));
  } catch (error) {
    importStatus.textContent = tr("archiveFailed");
    if (error instanceof Error && error.message !== tr("archiveFailed")) {
      importStatus.textContent += ` ${error.message}`;
    }
  } finally {
    confirmImportButton.disabled = false;
    cancelImportButton.disabled = false;
    for (const choice of importRows.querySelectorAll("select")) choice.disabled = false;
  }
}

async function savePrompt(): Promise<void> {
  const title = titleInput.value.trim();
  const content = originalText();
  const numberText = numberInput.value.trim();
  const number = numberText ? Number(numberText) : undefined;
  if (!title || !content.trim()) {
    setStatus(tr("required"), true);
    return;
  }
  if (number !== undefined && (!Number.isInteger(number) || number < 1)) {
    setStatus(tr("invalidNumber"), true);
    return;
  }

  resetDeleteConfirmation();
  setBusy(true);
  setStatus(tr("saving"));
  try {
    const args = {
      title,
      content,
      category: categoryInput.value.trim(),
      favorite: favoriteInput.checked,
    };
    const result = selectedId
      ? await callTool("edit", { promptId: selectedId, newNumber: number, ...args })
      : await callTool("create", { number, ...args });
    const savedPrompt = (result.structuredContent as { prompt?: PromptRecord } | undefined)?.prompt;
    selectedId = savedPrompt?.id ?? selectedId;
    if (savedPrompt) {
      numberInput.value = String(savedPrompt.number);
    }
    render();
    setStatus(tr("saved"));
  } catch (error) {
    setStatus(error instanceof Error ? error.message : tr("saveFailed"), true);
  } finally {
    setBusy(false);
  }
}

async function removePrompt(): Promise<void> {
  if (!selectedId) {
    return;
  }
  const prompt = state.prompts.find((item) => item.id === selectedId);
  if (!prompt) {
    return;
  }
  if (pendingDeleteId !== selectedId || !pendingDeleteCode) {
    setBusy(true);
    try {
      const result = await app.callServerTool({ name: "delete", arguments: { promptId: selectedId } });
      const data = result.structuredContent as { confirmationRequired?: boolean; confirmationCode?: string } | undefined;
      if (!data?.confirmationRequired || !data.confirmationCode) throw new Error(resultError(result));
      pendingDeleteId = selectedId;
      pendingDeleteCode = data.confirmationCode;
      deleteButton.textContent = tr("confirmDelete");
      setStatus(tr("confirmDeleteHint", { number: prompt.number, title: prompt.title }));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : tr("deleteFailed"), true);
    } finally {
      setBusy(false);
    }
    return;
  }

  const confirmationCode = pendingDeleteCode;
  resetDeleteConfirmation();
  setBusy(true);
  setStatus(tr("deleting"));
  try {
    await callTool("delete", { promptId: selectedId, confirmationCode });
    clearEditor();
    if (backToListButton.getClientRects().length) showPromptList();
    else titleInput.focus();
    render();
    setStatus(tr("deleted"));
  } catch (error) {
    setStatus(error instanceof Error ? error.message : tr("deleteFailed"), true);
  } finally {
    setBusy(false);
  }
}

function copyShortcut(): string {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘C" : "Ctrl+C";
}

async function copyText(text: string, field: HTMLTextAreaElement): Promise<void> {
  field.focus();
  field.select();
  if (field.value === text && document.execCommand("copy")) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    if (!document.execCommand("copy")) throw error;
  }
}

async function copyPrompt(): Promise<void> {
  const prompt = promptForAction();
  if (prompt === null) return;
  if (!prompt.trim()) {
    setStatus(tr("emptyPrompt"), true);
    return;
  }

  const field = variablesPanel.hidden ? contentInput : templatePreview;
  setBusy(true);
  try {
    await copyText(prompt, field);
    setStatus(tr("copied"));
  } catch {
    setStatus(tr("copyBlocked", { shortcut: copyShortcut() }), true);
    field.focus();
    field.select();
  } finally {
    setBusy(false);
  }
}

function chatDraftTarget(): "openai" | "claude" | null {
  const capabilities = app.getHostCapabilities();
  if (!capabilities?.message?.text) return null;
  if (capabilities.experimental?.["openai/message"]) return "openai";
  // Claude puts the standard ui/message text in its composer for explicit submission.
  return app.getHostVersion()?.name.toLowerCase() === "claude" ? "claude" : null;
}

async function openChatDraft(): Promise<void> {
  const text = promptForAction();
  if (text === null) return;
  if (!text.trim()) {
    setStatus(tr("emptyPrompt"), true);
    return;
  }
  const target = chatDraftTarget();
  if (!target) {
    setStatus(tr("draftUnavailable"), true);
    return;
  }

  sendButton.disabled = true;
  setStatus(tr("openingDraft"));
  try {
    const result = await app.sendMessage({
      role: "user",
      content: [{ type: "text", text }],
      ...(target === "openai" && { _meta: { "openai/message": { target: "active", send: false } } }),
    }, { timeout: 15_000 });
    setStatus(tr(result.isError ? "draftFailed" : "draftAccepted"), result.isError === true);
  } catch {
    setStatus(tr("draftFailed"), true);
  } finally {
    sendButton.disabled = false;
  }
}

app.ontoolresult = (result) => {
  const nextState = parseState(result);
  if (nextState) {
    state = nextState;
    if (selectedId && !state.prompts.some((prompt) => prompt.id === selectedId)) clearEditor();
    render();
  }
};
app.onhostcontextchanged = handleHostContext;
app.onerror = (error) => setStatus(String(error), true);

exportButton.addEventListener("click", () => void exportLibrary());
importButton.addEventListener("click", () => archiveFile.click());
archiveFile.addEventListener("change", () => {
  const file = archiveFile.files?.[0];
  archiveFile.value = "";
  if (file) void readArchive(file);
});
cancelImportButton.addEventListener("click", () => importDialog.close());
confirmImportButton.addEventListener("click", () => void confirmImport());
importDialog.addEventListener("cancel", (event) => {
  if (cancelImportButton.disabled) event.preventDefault();
});
importDialog.addEventListener("close", () => {
  pendingImport = null;
  importRows.replaceChildren();
});
document.querySelector("#close-export")!.addEventListener("click", () => exportDialog.close());
exportDialog.addEventListener("close", () => { archiveJson.value = ""; });
document.querySelector("#download-json")!.addEventListener("click", downloadJson);
document.querySelector("#copy-json")!.addEventListener("click", async () => {
  try {
    await copyText(archiveJson.value, archiveJson);
    exportStatus.textContent = tr("jsonCopied");
  } catch {
    exportStatus.textContent = tr("copyBlocked", { shortcut: copyShortcut() });
  }
});
newButton.addEventListener("click", () => {
  clearEditor();
  showPromptEditor();
  titleInput.focus();
});
backToListButton.addEventListener("click", showPromptList);
promptPicker.addEventListener("change", () => {
  const prompt = state.prompts.find((record) => record.id === promptPicker.value);
  if (prompt) selectPrompt(prompt);
});
filtersToggle.addEventListener("click", () => {
  const open = appShell.toggleAttribute("data-filters-open");
  filtersToggle.setAttribute("aria-expanded", String(open));
});
languageSelect.addEventListener("change", () => setLocale(languageSelect.value as LocaleMode));
searchInput.addEventListener("input", renderList);
categoryFilter.addEventListener("change", renderList);
favoriteFilter.addEventListener("change", renderList);
editorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void savePrompt();
});
deleteButton.addEventListener("click", () => void removePrompt());
contentInput.addEventListener("input", () => {
  variableEditedText = null;
  renderVariableControls();
});
openVariableInsert.addEventListener("click", () => {
  setVariableInsertOpen(true);
  variableName.focus();
});
document.querySelector("#insert-variable")!.addEventListener("click", insertVariable);
document.querySelector("#cancel-variable-insert")!.addEventListener("click", () => {
  setVariableInsertOpen(false);
  openVariableInsert.focus();
});
variableName.addEventListener("input", () => setVariableEditStatus());
variableName.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    insertVariable();
  }
});
variablesToggle.addEventListener("click", toggleVariablePanel);
copyButton.addEventListener("click", () => void copyPrompt());
sendButton.addEventListener("click", () => void openChatDraft());
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "s") {
    event.preventDefault();
    if (!importDialog.open && !exportDialog.open && !busy) void savePrompt();
  }
});

setBusy(false);
applyTranslations();
app.connect().then(() => {
  sendButton.hidden = !chatDraftTarget();
  const context = app.getHostContext();
  if (context) {
    handleHostContext(context);
  }
});
