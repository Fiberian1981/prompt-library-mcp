import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import type { CallToolResult } from "@modelcontextprotocol/client";
import "./style.css";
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
    useInChat: "Use in chat", openingDraft: "Opening chat draft…", draftAccepted: "Check the chat field, then review and send when ready.",
    draftUnavailable: "This app does not offer an editable draft from the dashboard. Use Copy and paste the prompt into the chat.",
    draftFailed: "The draft could not be confirmed. Check the chat field before pasting again.",
  },
  it: {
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
    useInChat: "Usa in chat", openingDraft: "Apertura della bozza…", draftAccepted: "Controlla il campo della chat, rileggi il testo e invialo quando vuoi.",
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
const saveButton = document.getElementById("save-button") as HTMLButtonElement;
const deleteButton = document.getElementById("delete-button") as HTMLButtonElement;
const copyButton = document.getElementById("copy-button") as HTMLButtonElement;
const sendButton = document.getElementById("send-button") as HTMLButtonElement;
const statusMessage = document.getElementById("status-message") as HTMLParagraphElement;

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
    (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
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

function promptLabel(prompt: PromptRecord): string {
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

function clearEditor(): void {
  resetDeleteConfirmation();
  selectedId = null;
  numberInput.value = "";
  titleInput.value = "";
  categoryInput.value = "";
  favoriteInput.checked = false;
  contentInput.value = "";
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

async function savePrompt(): Promise<void> {
  const title = titleInput.value.trim();
  const content = contentInput.value;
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

async function copyPrompt(): Promise<void> {
  const prompt = contentInput.value;
  if (!prompt.trim()) {
    setStatus(tr("emptyPrompt"), true);
    return;
  }

  setBusy(true);
  try {
    contentInput.focus();
    contentInput.select();
    if (!document.execCommand("copy")) {
      await navigator.clipboard.writeText(prompt);
    }
    setStatus(tr("copied"));
  } catch {
    const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘C" : "Ctrl+C";
    setStatus(tr("copyBlocked", { shortcut }), true);
    contentInput.focus();
    contentInput.select();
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
  const editorText = contentInput.value;
  if (!editorText.trim()) {
    setStatus(tr("emptyPrompt"), true);
    return;
  }
  const target = chatDraftTarget();
  if (!target) {
    setStatus(tr("draftUnavailable"), true);
    return;
  }

  const savedText = state.prompts.find((prompt) => prompt.id === selectedId)?.content;
  // The textarea normalizes line endings even when the saved prompt is unedited.
  const text = savedText?.replace(/\r\n?/g, "\n") === editorText ? savedText : editorText;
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
    if (selectedId && !state.prompts.some((prompt) => prompt.id === selectedId)) {
      selectedId = null;
    }
    render();
  }
};
app.onhostcontextchanged = handleHostContext;
app.onerror = (error) => setStatus(String(error), true);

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
copyButton.addEventListener("click", () => void copyPrompt());
sendButton.addEventListener("click", () => void openChatDraft());
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === "s") {
    event.preventDefault();
    void savePrompt();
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
