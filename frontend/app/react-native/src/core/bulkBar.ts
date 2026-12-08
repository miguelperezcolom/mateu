/**
 * The bulk bar and the dense header (design/backoffice-components.md §4), the part every React
 * renderer (React Native, and the React web renderers — Primer, UI5, SLDS — through `@rn`) decides
 * the same way:
 *
 * - a GRID field with `bulkActions` selects rows (even read-only) and draws those actions in a bar
 *   bound to it, shown only while rows are selected: "{count} selected", the actions (the action
 *   tree of wave 0 — menus, `enabledWhen` against THIS grid's selection, `confirm`, overflow) and
 *   "Clear selection". The selection is written to `<fieldId>_selected_items`;
 * - a LISTING with `bulkBar` draws its toolbar actions that need a selection in that bar instead;
 * - a `propertyCell` field is a read-only cell: the label above the value.
 *
 * Platform-free (no React, no DOM, no React Native).
 */
import { chromeLanguageOf, type ChromeLanguage } from './chromeLanguage.ts'

type Dict = Record<string, unknown>

/** The bar's words, in the six languages of every Mateu renderer. */
export const BULK_BAR_WORDS: Record<ChromeLanguage, { selected: string; clear: string; name: string; selectAll: string; selectRow: string }> = {
    en: { selected: '{count} selected', clear: 'Clear selection', name: 'Actions on the selected rows', selectAll: 'Select all rows', selectRow: 'Select row {n}' },
    es: { selected: '{count} seleccionados', clear: 'Borrar la selección', name: 'Acciones sobre las filas seleccionadas', selectAll: 'Seleccionar todas las filas', selectRow: 'Seleccionar la fila {n}' },
    fr: { selected: '{count} sélectionnés', clear: 'Effacer la sélection', name: 'Actions sur les lignes sélectionnées', selectAll: 'Sélectionner toutes les lignes', selectRow: 'Sélectionner la ligne {n}' },
    de: { selected: '{count} ausgewählt', clear: 'Auswahl aufheben', name: 'Aktionen für die ausgewählten Zeilen', selectAll: 'Alle Zeilen auswählen', selectRow: 'Zeile {n} auswählen' },
    pt: { selected: '{count} selecionados', clear: 'Limpar a seleção', name: 'Ações nas linhas selecionadas', selectAll: 'Selecionar todas as linhas', selectRow: 'Selecionar a linha {n}' },
    it: { selected: '{count} selezionati', clear: 'Cancella la selezione', name: 'Azioni sulle righe selezionate', selectAll: 'Seleziona tutte le righe', selectRow: 'Seleziona la riga {n}' },
}

/** The words for a locale (`pt-BR` → pt; any other language → English). */
export const bulkBarWords = (locale?: string | null) => BULK_BAR_WORDS[chromeLanguageOf(locale)]

/** "2 selected", in the words given. */
export const selectedCountText = (count: number, words = BULK_BAR_WORDS.en): string =>
    words.selected.replace('{count}', String(count))

/** The bar is drawn only while something is selected. */
export const bulkBarShown = (count: number): boolean => count > 0

/** Where a grid field's selection lives in the component state (the server reads it there). */
export const selectionKeyOf = (fieldId: string): string => `${fieldId}_selected_items`

const buttons = (v: unknown): Dict[] => (Array.isArray(v) ? v.filter((b): b is Dict => !!b && typeof b === 'object') : [])

/** A grid field's bulk actions (`FormFieldDto.bulkActions`); none → []. */
export const bulkActionsOf = (fieldMeta: unknown): Dict[] =>
    buttons(fieldMeta && typeof fieldMeta === 'object' ? (fieldMeta as Dict)['bulkActions'] : undefined)

/** Whether a grid field selects rows: it has bulk actions (read-only or not). */
export const gridSelects = (fieldMeta: unknown): boolean => bulkActionsOf(fieldMeta).length > 0

/** Whether a listing asks for a bulk bar (`CrudlDto.bulkBar`). */
export const asksForBulkBar = (listingMeta: unknown): boolean =>
    !!listingMeta && typeof listingMeta === 'object' && (listingMeta as Dict)['bulkBar'] === true

/**
 * Whether a toolbar action needs a selection: `rowsSelectedRequired`, or an `enabledWhen` that reads
 * `selectionCount`. A group (children, no action of its own) needs one when every child does.
 */
export function needsSelection(button: Dict): boolean {
    const kids = buttons(button['children'])
    if (kids.length > 0 && !button['actionId']) return kids.every(needsSelection)
    if (button['rowsSelectedRequired'] === true) return true
    const when = button['enabledWhen']
    return typeof when === 'string' && /\bselectionCount\b/.test(when)
}

/**
 * A listing's toolbar split for its bulk bar: with `bulkBar`, the actions that need a selection go to
 * the bar (declared order kept) and the rest stay in the toolbar; without it, all stay.
 */
export function splitBulkToolbar<B extends Dict>(toolbar: B[], bulkBar: boolean): { toolbar: B[]; bulk: B[] } {
    if (!bulkBar) return { toolbar, bulk: [] }
    return { toolbar: toolbar.filter((b) => !needsSelection(b)), bulk: toolbar.filter(needsSelection) }
}

/** The selection after toggling one row (by identity). */
export const toggledRow = <R>(selection: R[], row: R): R[] =>
    selection.includes(row) ? selection.filter((r) => r !== row) : [...selection, row]

/** The selection after the select-all checkbox: every row, or none when all were selected. */
export const toggledAll = <R>(selection: R[], rows: R[]): R[] =>
    rows.length > 0 && rows.every((r) => selection.includes(r)) ? [] : [...rows]

/** The select-all checkbox: on, off or mixed. */
export function selectAllState<R>(selection: R[], rows: R[]): 'on' | 'off' | 'mixed' {
    const n = rows.filter((r) => selection.includes(r)).length
    if (n === 0) return 'off'
    return n === rows.length ? 'on' : 'mixed'
}

/**
 * The selection kept when the rows change: the same rows (by identity, else by equal content — a
 * re-render brings new objects for the same rows), those that went away dropped.
 */
export function keptSelection<R>(selection: R[], rows: R[]): R[] {
    const key = (r: R) => JSON.stringify(r)
    return selection
        .map((s) => (rows.includes(s) ? s : rows.find((r) => key(r) === key(s))))
        .filter((r): r is R => r !== undefined)
}

/** How many property cells a dense header puts in a row for its width (px): 4 wide, fewer narrow. */
export function propertyCellColumns(width: number, declared = 4): number {
    const max = declared > 0 ? declared : 4
    if (!width || width <= 0) return max
    // a phone (< 600dp) two, stacked below 360
    if (width < 360) return 1
    if (width < 600) return Math.min(2, max)
    return Math.max(1, Math.min(max, Math.floor(width / 160)))
}

/**
 * The action ids a page's listings draw in their bulk bars (a `Crud` with `bulkBar` anywhere under
 * the page): the page's own header toolbar — which repeats its listing's toolbar when the listing is
 * the page — leaves them out, so each is drawn once, in the bar.
 */
export function bulkBarActionIds(tree: unknown): Set<string> {
    const ids = new Set<string>()
    const seen = new Set<unknown>()
    const walk = (node: unknown): void => {
        if (!node || typeof node !== 'object' || seen.has(node)) return
        seen.add(node)
        if (Array.isArray(node)) { node.forEach(walk); return }
        const n = node as Dict
        const meta = (n['metadata'] && typeof n['metadata'] === 'object' ? n['metadata'] : n) as Dict
        if (meta['type'] === 'Crud' && asksForBulkBar(meta)) {
            const add = (b: Dict): void => {
                const id = b['actionId']
                if (typeof id === 'string' && id) ids.add(id)
                buttons(b['children']).forEach(add)
            }
            splitBulkToolbar(buttons(meta['toolbar']), true).bulk.forEach(add)
        }
        walk(n['children'])
        if (meta !== n) walk(meta['content'])
    }
    walk(tree)
    return ids
}

/** A toolbar without the buttons (or groups wholly made of them) that a bulk bar draws. */
export function withoutBulkActions<B extends Dict>(toolbar: B[], ids: Set<string>): B[] {
    if (ids.size === 0) return toolbar
    const inBar = (b: Dict): boolean => {
        const kids = buttons(b['children'])
        if (kids.length > 0 && !b['actionId']) return kids.every(inBar)
        return typeof b['actionId'] === 'string' && ids.has(b['actionId'])
    }
    return toolbar.filter((b) => !inBar(b))
}
