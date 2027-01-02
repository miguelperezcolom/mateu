import Action from "@mateu/shared/apiClients/dtos/componentmetadata/Action"
import { chromeText, chromeTextf } from "@infra/ui/chromeTexts.ts"
import { humanizeFieldId } from "@infra/ui/humanize.ts"
import { selectionOf } from "@infra/ui/actionTree.ts"

/** What the confirmation dialog shows: the declared texts over the framework's own. */
export interface ConfirmationDialogTexts {
    header: string
    message: string
    confirmationText: string
    denialText: string
    /** the action destroys data: the confirm button is painted as such and the SAFE one takes the focus */
    destructive: boolean
}

/** The crud's bulk delete and a row's delete: their confirmation names the action and its cost. */
export const isDeleteAction = (actionId: string | undefined): boolean =>
    actionId === 'delete' || actionId === 'action-on-row-delete' || actionId === 'deleteSelected'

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

/** The action with the `${…}` of its declared question resolved (`text` resolves one). */
export const withResolvedTexts = (action: Action, text: (s: string) => string): Action => {
    const one = (v: string | undefined) => v?.includes('${') ? text(v) : v
    const texts = action.confirmationTexts
    return {
        ...action,
        modalTitle: one(action.modalTitle),
        confirmationTexts: texts && {
            ...texts,
            title: one(texts.title),
            message: one(texts.message),
            confirmationText: one(texts.confirmationText),
            denialText: one(texts.denialText),
        },
    } as Action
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
const idInWords = (actionId: string): string => humanizeFieldId(actionId.replace(/^action-on-(row|view)-/, ''))

const sentenceOf = (asked: ConfirmationAsked, isDelete: boolean, lang?: string): string => {
    const { name, count = 0 } = asked
    if (count > 1) return chromeTextf(isDelete ? 'confirmDeleteMany' : 'confirmApplyMany', { count }, lang)
    if (name) return chromeTextf(isDelete ? 'confirmDeleteOne' : 'confirmApplyOne', { name }, lang)
    if (count === 1) return chromeText(isDelete ? 'confirmDeleteSelected' : 'confirmApplySelected', lang)
    return chromeText(isDelete ? 'confirmDeleteMessage' : 'confirmContinue', lang)
}

/**
 * Whether a text of the question already says "cancel": "Cancel booking", "Cancelar la reserva",
 * "Yes, cancel it". By the start of its words, so "Cancelling" counts, and in English too, because an
 * app's own texts may be in another language than the UI.
 */
const saysCancel = (text: string | undefined, cancel: string): boolean => {
    const stems = [cancel.toLowerCase().slice(0, 5), 'cance']
    return (text ?? '').toLowerCase().split(/[^\p{L}]+/u).some((word) => stems.some((stem) => word.startsWith(stem)))
}

/**
 * The button that turns the question down: Cancel, or Go back when the question itself talks about
 * cancelling. "Cancel" beside "Cancel booking" reads as two ways of doing the same thing.
 */
export const declineText = (said: (string | undefined)[], lang?: string): string => {
    const cancel = chromeText('cancel', lang)
    return said.some((text) => saysCancel(text, cancel)) ? chromeText('goBack', lang) : cancel
}

/**
 * The wording of the confirmation dialog for an action: its title says the action, its text the
 * record (or how many), the confirm button carries the action's verb and the other says Cancel (or
 * Go back, {@link declineText}) —
 * never "Are you sure? Yes / No", where the user has to go back to the question to know what Yes
 * means (NN/g, "Confirmation dialogs"; Carbon, Fiori and Material label the button with the verb).
 *
 * <p>The declared texts win, each on its OWN. The four travel together in one record, so an action
 * that declares only a message — the common case: the developer wants to say what is about to happen,
 * not to rename the buttons — arrives with three empty strings, and taking the record as a block
 * blanked the header and left both buttons unlabelled. The action's `modalTitle` is the header when
 * the texts declare none.
 */
export const confirmationDialogTexts = (action: Action | undefined, asked: ConfirmationAsked = {}, lang?: string): ConfirmationDialogTexts => {
    const isDelete = isDeleteAction(action?.id)
    const texts = action?.confirmationTexts
    const declared = (text: string | undefined, fallback: string) =>
        text != null && text.trim().length > 0 ? text : fallback
    const verb = asked.label?.trim() || (isDelete || !action?.id ? chromeText(isDelete ? 'delete' : 'ok', lang) : idInWords(action.id))
    const confirmationText = declared(texts?.confirmationText, verb)
    const header = declared(texts?.title, declared(action?.modalTitle, verb))
    return {
        header,
        message: declared(texts?.message, sentenceOf(asked, isDelete, lang)),
        confirmationText,
        denialText: declared(texts?.denialText, declineText([header, confirmationText, texts?.message], lang)),
        destructive: isDelete || asked.color === 'error',
    }
}
