export type SupportedLocale = "en" | "it";

type Values = Record<string, string | number>;

const messages = {
  en: {
    operationFailed: "Operation failed.", noPrompts: "No prompts found.", promptCount: "{count} prompts:",
    opened: "Prompt Library opened: {count} saved prompts.", saved: "Prompt #{number} “{title}” saved.",
    updated: "Prompt #{number} “{title}” updated.", deleted: "Prompt #{number} “{title}” deleted.",
    numberPositive: "The prompt number must be a positive integer.", titleRequired: "The prompt title is required.",
    contentRequired: "The prompt text is required.", invalidStore: "The prompt store does not match the expected format.",
    invalidJson: "The prompt store contains invalid JSON.", storeBusy: "The prompt store is busy. Try again in a few seconds.",
    singleSelector: "Provide exactly one prompt reference: number, title, or ID.", promptNotFound: "Prompt not found.",
    numberNotFound: "No prompt uses number #{number}.", titleNotFound: "No prompt has the title “{title}”.",
    titleDuplicate: "More than one prompt has the title “{title}”. Choose a number from {numbers}.",
    numberAssigned: "Number #{number} is already assigned to “{title}”.", changeRequired: "Provide at least one change to apply.",
    deleteConfirmation: "Deletion paused for prompt #{number} “{title}” (preview: {preview}). Ask the user to reply with 'confirm {code}' in a NEW message. Do not call delete again until that reply arrives.",
    deleteConfirmationInvalid: "Deletion confirmation is invalid or expired. Start again with delete.",
    promptChanged: "The prompt changed after deletion was prepared. Start again with delete.",
    archiveChanged: "The library changed after the preview. Reopen the archive to review it again.",
    archiveChoicesInvalid: "Invalid archive conflict choices.",
    archiveNothingSelected: "No prompts selected for import.",
    archiveImported: "Imported {count} prompts.",
    opening: "Opening Prompt Library…", openedShort: "Prompt Library opened",
  },
  it: {
    operationFailed: "Operazione non riuscita.", noPrompts: "Nessun prompt trovato.", promptCount: "{count} prompt:",
    opened: "Prompt Library aperta: {count} prompt salvati.", saved: "Prompt #{number} “{title}” salvato.",
    updated: "Prompt #{number} “{title}” aggiornato.", deleted: "Prompt #{number} “{title}” eliminato.",
    numberPositive: "Il numero del prompt deve essere un intero positivo.", titleRequired: "Il titolo del prompt è obbligatorio.",
    contentRequired: "Il testo del prompt è obbligatorio.", invalidStore: "L'archivio dei prompt non rispetta il formato previsto.",
    invalidJson: "L'archivio dei prompt contiene JSON non valido.", storeBusy: "L'archivio dei prompt è occupato. Riprova tra qualche secondo.",
    singleSelector: "Indica un solo riferimento: numero, titolo oppure ID del prompt.", promptNotFound: "Prompt non trovato.",
    numberNotFound: "Nessun prompt usa il numero #{number}.", titleNotFound: "Nessun prompt ha il titolo “{title}”.",
    titleDuplicate: "Più prompt hanno il titolo “{title}”. Scegli un numero fra {numbers}.",
    numberAssigned: "Il numero #{number} è già assegnato a “{title}”.", changeRequired: "Indica almeno una modifica da applicare.",
    deleteConfirmation: "Eliminazione sospesa per il prompt #{number} “{title}” (anteprima: {preview}). Chiedi all'utente di rispondere 'confermo {code}' in un NUOVO messaggio. Non richiamare delete finché non arriva quella risposta.",
    deleteConfirmationInvalid: "Conferma di eliminazione non valida o scaduta. Ricomincia con delete.",
    promptChanged: "Il prompt è cambiato dopo la preparazione dell'eliminazione. Ricomincia con delete.",
    archiveChanged: "La libreria è cambiata dopo l’anteprima. Riapri il file per rivedere l’importazione.",
    archiveChoicesInvalid: "Le scelte sui conflitti dell’archivio non sono valide.",
    archiveNothingSelected: "Nessun prompt selezionato per l’importazione.",
    archiveImported: "Importati {count} prompt.",
    opening: "Apertura Prompt Library…", openedShort: "Prompt Library aperta",
  },
} as const;

type MessageKey = keyof (typeof messages)["en"];

export function resolveLocale(value = process.env.PROMPT_LIBRARY_LOCALE): SupportedLocale {
  return value?.trim().toLowerCase().startsWith("it") ? "it" : "en";
}

export function t(key: MessageKey, values: Values = {}): string {
  const template: string = messages[resolveLocale()][key];
  return Object.entries(values).reduce(
    (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
    template,
  );
}
