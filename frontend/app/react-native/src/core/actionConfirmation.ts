/**
 * What an action's confirmation asks (`@Action(confirmationRequired)` + `confirmationTexts`) — the
 * port of libs/mateu's `confirmationTexts.ts`, held to conformance/client/confirmation-texts.json: the
 * title says the action, the text the record (or how many), the confirm button carries the action's
 * verb and the other says Cancel; each text the app declares wins on its OWN. Pure. Also serves the
 * React web renderers.
 */
import { selectionOf } from './actionMenus.ts';
import { uiLocale } from './money.ts';
import { chromeLanguageOf, type ChromeLanguage } from './chromeLanguage.ts';

export interface ConfirmationDialogTexts {
  header: string;
  message: string;
  confirmationText: string;
  denialText: string;
  /** the action destroys data: the confirm button is painted as such */
  destructive: boolean;
}

type ActionLike = { id?: unknown; confirmationRequired?: unknown; confirmationTexts?: unknown; modalTitle?: unknown; rowsSelectedRequired?: unknown } | null | undefined;

export const isDeleteAction = (actionId: unknown): boolean =>
  actionId === 'delete' || actionId === 'action-on-row-delete' || actionId === 'deleteSelected';

/** The dialog's words, in the six languages of every Mateu renderer; `{0}`: the name, or how many. */
export const CONFIRMATION_WORDS: Record<ChromeLanguage, Record<'deleteOne' | 'deleteSelected' | 'deleteMany' | 'deleteUnknown' | 'applyOne' | 'applySelected' | 'applyMany' | 'applyUnknown' | 'delete' | 'ok' | 'cancel' | 'goBack', string>> = {
  en: {
    deleteOne: '“{0}” will be deleted. This cannot be undone.',
    deleteSelected: 'The selected record will be deleted. This cannot be undone.',
    deleteMany: '{0} records will be deleted. This cannot be undone.',
    deleteUnknown: 'This cannot be undone.',
    applyOne: 'This applies to “{0}”.',
    applySelected: 'This applies to the selected record.',
    applyMany: 'This applies to {0} records.',
    applyUnknown: 'Do you want to continue?',
    delete: 'Delete',
    ok: 'OK',
    cancel: 'Cancel',
    goBack: 'Go back',
  },
  es: {
    deleteOne: 'Se eliminará «{0}». No se puede deshacer.',
    deleteSelected: 'Se eliminará el registro seleccionado. No se puede deshacer.',
    deleteMany: 'Se eliminarán {0} registros. No se puede deshacer.',
    deleteUnknown: 'No se puede deshacer.',
    applyOne: 'Se aplicará a «{0}».',
    applySelected: 'Se aplicará al registro seleccionado.',
    applyMany: 'Se aplicará a {0} registros.',
    applyUnknown: '¿Quieres continuar?',
    delete: 'Eliminar',
    ok: 'Aceptar',
    cancel: 'Cancelar',
    goBack: 'Volver',
  },
  fr: {
    deleteOne: '« {0} » sera supprimé. Cette action est irréversible.',
    deleteSelected: "L'enregistrement sélectionné sera supprimé. Cette action est irréversible.",
    deleteMany: '{0} enregistrements seront supprimés. Cette action est irréversible.',
    deleteUnknown: 'Cette action est irréversible.',
    applyOne: "S'applique à « {0} ».",
    applySelected: "S'applique à l'enregistrement sélectionné.",
    applyMany: "S'applique à {0} enregistrements.",
    applyUnknown: 'Voulez-vous continuer ?',
    delete: 'Supprimer',
    ok: 'OK',
    cancel: 'Annuler',
    goBack: 'Revenir',
  },
  de: {
    deleteOne: '„{0}“ wird gelöscht. Dies kann nicht rückgängig gemacht werden.',
    deleteSelected: 'Der ausgewählte Datensatz wird gelöscht. Dies kann nicht rückgängig gemacht werden.',
    deleteMany: '{0} Datensätze werden gelöscht. Dies kann nicht rückgängig gemacht werden.',
    deleteUnknown: 'Dies kann nicht rückgängig gemacht werden.',
    applyOne: 'Dies gilt für „{0}“.',
    applySelected: 'Dies gilt für den ausgewählten Datensatz.',
    applyMany: 'Dies gilt für {0} Datensätze.',
    applyUnknown: 'Möchten Sie fortfahren?',
    delete: 'Löschen',
    ok: 'OK',
    cancel: 'Abbrechen',
    goBack: 'Zurück',
  },
  pt: {
    deleteOne: '“{0}” será excluído. Esta ação não pode ser desfeita.',
    deleteSelected: 'O registro selecionado será excluído. Esta ação não pode ser desfeita.',
    deleteMany: '{0} registros serão excluídos. Esta ação não pode ser desfeita.',
    deleteUnknown: 'Esta ação não pode ser desfeita.',
    applyOne: 'Aplica-se a “{0}”.',
    applySelected: 'Aplica-se ao registro selecionado.',
    applyMany: 'Aplica-se a {0} registros.',
    applyUnknown: 'Deseja continuar?',
    delete: 'Excluir',
    ok: 'OK',
    cancel: 'Cancelar',
    goBack: 'Voltar',
  },
  it: {
    deleteOne: "«{0}» verrà eliminato. L'operazione non può essere annullata.",
    deleteSelected: "Il record selezionato verrà eliminato. L'operazione non può essere annullata.",
    deleteMany: "{0} record verranno eliminati. L'operazione non può essere annullata.",
    deleteUnknown: "L'operazione non può essere annullata.",
    applyOne: 'Si applica a «{0}».',
    applySelected: 'Si applica al record selezionato.',
    applyMany: 'Si applica a {0} record.',
    applyUnknown: 'Vuoi continuare?',
    delete: 'Elimina',
    ok: 'OK',
    cancel: 'Annulla',
    goBack: 'Torna indietro',
  },
};

type Dict = Record<string, unknown>
const dictOf = (v: unknown): Dict | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? v as Dict : undefined)
/** A text to show as it comes: blank, or a template only the renderer's scope can resolve, is none. */
const plainText = (v: unknown): string => (typeof v === 'string' && !v.includes('${') ? v.trim() : '')

/** The nodes of a component tree, depth first, until `visit` answers something. */
const findIn = <T>(root: unknown, visit: (node: Dict) => T | undefined): T | undefined => {
  const seen = new Set<unknown>()
  const walk = (v: unknown, depth: number): T | undefined => {
    if (!v || typeof v !== 'object' || depth > 40 || seen.has(v)) return undefined
    seen.add(v)
    if (!Array.isArray(v)) {
      const found = visit(v as Dict)
      if (found !== undefined) return found
    }
    for (const child of Object.values(v)) {
      const found = walk(child, depth + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  return walk(root, 0)
}

const ROW_ACTION = 'action-on-row-'

/** The button (toolbar, menu item, row action, action column) that runs `actionId`: its words. */
const buttonOf = (root: unknown, actionId: string): { label: string, color?: unknown } | undefined =>
  findIn(root, (node) => {
    const metadata = dictOf(node['metadata'])
    if (metadata?.['dataType'] === 'action' && ROW_ACTION + String(node['id'] ?? metadata['id'] ?? '') === actionId) {
      const label = plainText(metadata['label'])
      return label ? { label } : undefined
    }
    const id = node['actionId'] ?? (node['methodNameInCrud'] ? ROW_ACTION + String(node['methodNameInCrud']) : undefined)
    const label = plainText(node['label'])
    return label && (id === actionId || (id && ROW_ACTION + String(id) === actionId)) ? { label, color: node['color'] } : undefined
  })

type NamingColumn = { id: string, identifier: boolean, text: boolean, labels?: Dict }
const ACTION_COLUMNS = ['action', 'actionGroup', 'menu']

const namingColumnsOf = (columns: unknown[]): NamingColumn[] => {
  const out = columns.map(dictOf).filter((c): c is Dict => !!c).map((c) => ({ c, m: dictOf(c['metadata']) ?? c }))
    .filter(({ m }) => !ACTION_COLUMNS.includes(String(m['dataType'])))
    .map(({ c, m }) => ({ id: String(m['id'] ?? c['id'] ?? ''), identifier: m['identifier'] === true,
      text: m['dataType'] === 'string', labels: dictOf(m['valueLabels']) }))
    .filter((c) => c.id)
  return [...out.filter((c) => c.identifier), ...out.filter((c) => !c.identifier)]
}

/**
 * What a row is called: the text of its identifier column, else of the first column that has one —
 * followed by the next text column when that first one is only a key or a number («BK-7 · Ann»).
 * With no columns to go by, the row's name / title / label / description, else its id.
 */
const rowNameOf = (row: Dict, tree: unknown): string => {
  const named = findIn(tree, (node) => {
    if (!Array.isArray(node['columns'])) return undefined
    const columns = namingColumnsOf(node['columns'])
    const textOf = (c: NamingColumn): string => {
      const v = row[c.id]
      if (typeof v === 'number') return String(v)
      return typeof v === 'string' ? plainText(c.labels?.[v]) || v.trim() : ''
    }
    const first = columns.findIndex((c) => textOf(c))
    if (first < 0) return undefined
    const c = columns[first]
    if (!c.identifier && c.id !== 'id' && typeof row[c.id] !== 'number') return textOf(c)
    const next = columns.slice(first + 1).find((n) => n.text && typeof row[n.id] === 'string' && textOf(n))
    return next ? textOf(c) + ' · ' + textOf(next) : textOf(c)
  })
  if (named) return named
  for (const field of ['name', 'title', 'label', 'description', 'id']) {
    const v = row[field]
    if (typeof v === 'number') return String(v)
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return ''
}

/** What the screen knows of the question an action asks: see {@link confirmationAskedOf}. */
export interface ConfirmationAsked {
  /** what the action is called on its button: the title, and the confirm button */
  label?: string
  /** `error`: the button is painted as destructive */
  color?: string
  /** how many records it applies to, when it works on the selection or on one row */
  count?: number
  /** what the only record is called */
  name?: string
}

/**
 * What the screen knows of the question: what the action is called (its button in `tree`, or in the
 * clicked row's menu) and which records it applies to — the clicked row, the selected ones when the
 * action works on the selection, or the record whose page this is (a crud's view action). The same
 * rules in every renderer (conformance/client/confirmation-texts.json).
 */
export const confirmationAskedOf = (
  action: { rowsSelectedRequired?: unknown } | null | undefined,
  actionId: string, tree: unknown, state: Dict | undefined, parameters?: Dict,
): ConfirmationAsked => {
  const clicked = dictOf(parameters?.['_clickedRow'])
  const button = buttonOf(clicked, actionId) ?? buttonOf(tree, actionId)
  const asked: ConfirmationAsked = {}
  if (button) asked.label = button.label
  if (button?.color === 'error') asked.color = 'error'
  const onSelection = action?.rowsSelectedRequired === true || isDeleteAction(actionId)
  const rows = clicked ? [clicked] : onSelection ? selectionOf(state) : []
  if (rows.length) {
    asked.count = rows.length
    const row = rows.length === 1 ? dictOf(rows[0]) : undefined
    const name = row ? rowNameOf(row, tree) : ''
    if (name) asked.name = name
  } else if (actionId.startsWith('action-on-view-') || isDeleteAction(actionId)) {
    const name = findIn(tree, (node) => node['type'] === 'Page' || node['type'] === 'Form'
      ? plainText(node['title']) || undefined : undefined)
    if (name) asked.name = name
  }
  return asked
}

/** An action id in words, for the rare action with no button on screen: `action-on-row-checkIn` → «Check in». */
const idInWords = (actionId: string): string => {
  const words = actionId.replace(/^action-on-(row|view)-/, '').replace(/[_-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Whether a text of the question already says "cancel" ("Cancel booking"): by the start of its
 * words, in the UI's language and in English (an app's own texts may be in another language).
 */
export const saysCancel = (text: unknown, cancel: string): boolean => {
  if (typeof text !== 'string') return false;
  const stems = [cancel.toLowerCase().slice(0, 5), 'cance'];
  return text.toLowerCase().split(/[^\p{L}]+/u).some((word) => stems.some((stem) => word.startsWith(stem)));
};

/**
 * The button that turns the question down: Cancel, or Go back when the question itself talks about
 * cancelling ("Cancel" beside "Cancel booking" reads as two ways of doing the same thing).
 */
export function declineText(said: unknown[], locale?: string | null): string {
  const words = CONFIRMATION_WORDS[chromeLanguageOf(locale)];
  return said.some((text) => saysCancel(text, words.cancel)) ? words.goBack : words.cancel;
}

/**
 * What the Cancel button of a declared `ConfirmDialog` says: its own text, the reject text when that
 * is the only way out, else the framework's word.
 */
export function declineLabelOf(dialog: Dict, locale: string | null = uiLocale()): string {
  const own = dialog['cancelText'] || (!dialog['canReject'] && dialog['rejectText']);
  return own ? String(own) : declineText([dialog['header'], dialog['confirmText']], locale);
}

/** The action with the `${…}` of its declared question resolved (`text` resolves one). */
export function withResolvedTexts<A extends ActionLike>(action: A, text: (s: string) => string): A {
  if (!action) return action;
  const one = (v: unknown) => (typeof v === 'string' && v.includes('${') ? text(v) : v);
  const texts = action.confirmationTexts as Dict | null | undefined;
  return {
    ...action,
    modalTitle: one(action.modalTitle),
    confirmationTexts: texts && Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, one(v)])),
  };
}

/** The dialog texts when the action asks for confirmation, null when it runs straight away. */
export function confirmationOf(action: ActionLike, asked: ConfirmationAsked = {}, locale?: string | null): ConfirmationDialogTexts | null {
  if (!action || action.confirmationRequired !== true) return null;
  const words = CONFIRMATION_WORDS[chromeLanguageOf(locale)];
  const isDelete = isDeleteAction(action.id);
  const texts = (action.confirmationTexts ?? {}) as Dict;
  const declared = (key: string, fallback: string) => {
    const t = texts[key];
    return typeof t === 'string' && t.trim().length > 0 ? t : fallback;
  };
  const count = asked.count ?? 0;
  // a function as the replacement: a name with `$&` in it is a name
  const say = (sentence: string, value: string) => sentence.replace('{0}', () => value);
  const message = count > 1 ? say(isDelete ? words.deleteMany : words.applyMany, String(count))
    : asked.name ? say(isDelete ? words.deleteOne : words.applyOne, asked.name)
    : count === 1 ? (isDelete ? words.deleteSelected : words.applySelected)
    : (isDelete ? words.deleteUnknown : words.applyUnknown);
  const id = typeof action.id === 'string' ? action.id : '';
  const verb = asked.label?.trim() || (isDelete ? words.delete : id ? idInWords(id) : words.ok);
  const confirmationText = declared('confirmationText', verb);
  const modalTitle = typeof action.modalTitle === 'string' ? action.modalTitle.trim() : '';
  const header = declared('title', modalTitle || verb);
  return {
    header,
    message: declared('message', message),
    confirmationText,
    denialText: declared('denialText', declineText([header, confirmationText, texts['message']], locale)),
    destructive: isDelete || asked.color === 'error',
  };
}
