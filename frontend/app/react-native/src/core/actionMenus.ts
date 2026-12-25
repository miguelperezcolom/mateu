/**
 * Hierarchical actions, the part every React renderer (React Native, and the React web renderers —
 * Primer, UI5, SLDS — through `@rn`) draws the same way on top of the corpus-pinned rules of
 * `actionTree.ts` (design/backoffice-components.md §B, "implementation contract"):
 *
 * - the scope an action's `enabledWhen` / `visibleWhen` see, for a page, a listing, a row, the app header;
 * - the two other wire models (a row's `ColumnAction`s, the app header's `AppHeaderAction`s) read as
 *   the same action tree;
 * - a menu drawn as pages (a phone's bottom sheet drills INTO a submenu, with a way back);
 * - an item's accessible name (its reason when disabled), the question a `confirm` asks;
 * - how many buttons fit a toolbar of a given width.
 *
 * Platform-free (no React, no DOM, no React Native).
 */
import { actionState, countedLabel, menuEntries, overflowSplit, selectionOf, type ActionNode, type ActionScope, type MenuEntry } from './actionTree.ts'
import { chromeLanguageOf, type ChromeLanguage } from './chromeLanguage.ts'
import { saysCancel, type ConfirmationDialogTexts } from './actionConfirmation.ts'

type Dict = Record<string, unknown>

/** What a screen knows when it draws an action. */
export interface ActionContext {
    state?: unknown
    data?: unknown
    appState?: unknown
    appData?: unknown
}

const dict = (v: unknown): Dict => (v && typeof v === 'object' && !Array.isArray(v) ? v as Dict : {})

/**
 * The scope of a button: the screen's state/data/app state, and the SELECTED rows — `rows` when the
 * caller holds them (a listing's own toolbar knows its selection), else the contract's rule over the
 * state (`<listingId>_selected_items`, `crud_selected_items`, the first `*_selected_items`).
 */
export function actionScopeOf(ctx: ActionContext, listingId?: string, rows?: unknown[]): ActionScope {
    const state = dict(ctx.state)
    return {
        state,
        data: dict(ctx.data),
        appState: dict(ctx.appState),
        appData: dict(ctx.appData),
        selection: Array.isArray(rows) ? rows : selectionOf(state, listingId),
    }
}

/** The scope of an app header action: app state and data only (`state = {}`, `selection = []`). */
export function appScopeOf(appState?: unknown, appData?: unknown): ActionScope {
    return { state: {}, data: {}, appState: dict(appState), appData: dict(appData), selection: [] }
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined)

/** The action id a row action dispatches (the crud's `action-on-row-<method>`). */
export const rowActionId = (method: string): string => `action-on-row-${method}`

/**
 * A row's `ColumnAction` (row data: methodNameInCrud, label, icon, disabled, disabledReason, confirm,
 * section, separatorBefore, children) as an action-tree node. A group (`children`) has no action of
 * its own. Its enablement is the server's, per row (`disabled`).
 */
export function columnActionNode(a: Dict): ActionNode & { icon?: string } {
    const kids = Array.isArray(a['children']) ? (a['children'] as unknown[]).filter((c): c is Dict => !!c && typeof c === 'object') : []
    const method = str(a['methodNameInCrud']) ?? str(a['actionId'])
    return {
        // its related records ("Notes (3)", capped "25+"); a count implies populated
        label: countedLabel(String(a['label'] ?? method ?? ''), typeof a['count'] === 'number' ? a['count'] : null),
        populated: a['populated'] === true || (typeof a['count'] === 'number' && a['count'] > 0),
        actionId: kids.length === 0 && method ? rowActionId(method) : undefined,
        disabled: a['disabled'] === true,
        disabledReason: str(a['disabledReason']),
        confirm: str(a['confirm']),
        section: str(a['section']),
        separatorBefore: a['separatorBefore'] === true,
        icon: str(a['icon']),
        children: kids.length ? kids.map(columnActionNode) : undefined,
    }
}

/** The row actions of one row: every action cell's `actions`, in column order, as tree nodes. */
export function rowActionNodes(row: Dict, actionColumnIds: string[]): ActionNode[] {
    return actionColumnIds.flatMap((id) => {
        const cell = row[id]
        const actions = dict(cell)['actions']
        return Array.isArray(actions) ? actions.filter((a): a is Dict => !!a && typeof a === 'object').map(columnActionNode) : []
    })
}

/** An `AppHeaderActionDto` as an action-tree node (its members already have the tree's names). */
export function headerActionNode(a: Dict): ActionNode & { icon?: string } {
    const kids = Array.isArray(a['children']) ? (a['children'] as unknown[]).filter((c): c is Dict => !!c && typeof c === 'object') : []
    return {
        label: String(a['label'] ?? a['actionId'] ?? ''),
        actionId: str(a['actionId']),
        route: str(a['route']),
        disabled: a['disabled'] === true,
        disabledReason: str(a['disabledReason']),
        confirm: str(a['confirm']),
        enabledWhen: str(a['enabledWhen']),
        visibleWhen: str(a['visibleWhen']),
        section: str(a['section']),
        separatorBefore: a['separatorBefore'] === true,
        icon: str(a['icon']),
        children: kids.length ? kids.map(headerActionNode) : undefined,
    }
}

/** One page of a menu drawn as drill-in pages: where the user is, what it shows. */
export interface MenuPage {
    /** the trigger's label at the root, else the opened item's */
    title: string
    entries: MenuEntry[]
    /** 0 = the root page; > 0 = a submenu: draw a way back */
    depth: number
}

/**
 * The page of a drill-in menu at `path` (the positions, among each page's entries, of the items
 * opened so far). A position that no longer opens a submenu (the tree changed under it) stops there.
 */
export function menuPageAt(rootTitle: string, root: MenuEntry[], path: number[]): MenuPage {
    let page: MenuPage = { title: rootTitle, entries: root, depth: 0 }
    for (const index of path) {
        const entry = page.entries[index]
        if (!entry || entry.kind !== 'item' || !entry.children) break
        page = { title: entry.label, entries: entry.children, depth: page.depth + 1 }
    }
    return page
}

/** One block of a menu as a design system's list draws it: an optional heading and its items. */
export interface MenuBlock {
    heading?: string
    items: Extract<MenuEntry, { kind: 'item' }>[]
}

/**
 * A menu's entries as BLOCKS (a list's groups): separators split them, a heading names the block it
 * opens. A design system draws each block as a group (heading + items) with a divider between them.
 */
export function menuBlocks(entries: MenuEntry[]): MenuBlock[] {
    const blocks: MenuBlock[] = []
    let current: MenuBlock = { items: [] }
    const close = () => { if (current.items.length || current.heading) blocks.push(current); current = { items: [] } }
    for (const entry of entries) {
        if (entry.kind === 'separator') close()
        else if (entry.kind === 'heading') { if (current.items.length || current.heading) close(); current.heading = entry.label }
        else current.items.push(entry)
    }
    close()
    return blocks.filter((b) => b.items.length > 0)
}

/** The chrome words of action menus, in the six languages of every Mateu renderer. */
export const ACTION_MENU_WORDS: Record<ChromeLanguage, { more: string; moreActions: string; back: string; submenu: string; unavailable: string; ok: string; cancel: string; rowActions: string }> = {
    en: { more: 'More', moreActions: 'More actions', back: 'Back', submenu: 'Opens a submenu', unavailable: 'unavailable', ok: 'OK', cancel: 'Cancel', rowActions: 'Row actions' },
    es: { more: 'Más', moreActions: 'Más acciones', back: 'Volver', submenu: 'Abre un submenú', unavailable: 'no disponible', ok: 'Aceptar', cancel: 'Cancelar', rowActions: 'Acciones de la fila' },
    fr: { more: 'Plus', moreActions: 'Plus d’actions', back: 'Retour', submenu: 'Ouvre un sous-menu', unavailable: 'indisponible', ok: 'OK', cancel: 'Annuler', rowActions: 'Actions de la ligne' },
    de: { more: 'Mehr', moreActions: 'Weitere Aktionen', back: 'Zurück', submenu: 'Öffnet ein Untermenü', unavailable: 'nicht verfügbar', ok: 'OK', cancel: 'Abbrechen', rowActions: 'Zeilenaktionen' },
    pt: { more: 'Mais', moreActions: 'Mais ações', back: 'Voltar', submenu: 'Abre um submenu', unavailable: 'indisponível', ok: 'OK', cancel: 'Cancelar', rowActions: 'Ações da linha' },
    it: { more: 'Altro', moreActions: 'Altre azioni', back: 'Indietro', submenu: 'Apre un sottomenu', unavailable: 'non disponibile', ok: 'OK', cancel: 'Annulla', rowActions: 'Azioni della riga' },
}

/** The words for a locale (`pt-BR` → pt; any other language → English). */
export const actionMenuWords = (locale?: string | null) => ACTION_MENU_WORDS[chromeLanguageOf(locale)]

/**
 * What a screen reader hears for a menu item: its label, then — when it cannot run — that it is
 * unavailable and WHY (in the NAME, not only the hint: hints are read last and can be switched off),
 * and a hint when it opens a submenu.
 */
export function menuItemA11y(entry: Extract<MenuEntry, { kind: 'item' }>, words = ACTION_MENU_WORDS.en): { label: string; hint?: string; disabled: boolean } {
    const label = entry.enabled
        ? entry.label
        : [entry.label, words.unavailable, entry.reason].filter(Boolean).join(', ')
    return { label, hint: entry.children ? words.submenu : (entry.enabled ? undefined : entry.reason ?? undefined), disabled: !entry.enabled }
}

/**
 * The dialog a `confirm` text asks: titled by the action, the question as its text, the action's own
 * verb on the confirm button, Cancel on the other (Back, when the question is about cancelling);
 * destructive when the action is. With no label to go by, the question alone and OK.
 */
export function itemConfirmation(question: string, node?: { color?: unknown; label?: unknown }, words = ACTION_MENU_WORDS.en): ConfirmationDialogTexts {
    const label = str(node?.label)?.trim()
    const destructive = node?.color === 'error'
    const denialText = saysCancel(label, words.cancel) || saysCancel(question, words.cancel) ? words.back : words.cancel
    if (!label) return { header: question, message: '', confirmationText: words.ok, denialText, destructive }
    return { header: label, message: question, confirmationText: label, denialText, destructive }
}

/**
 * Runs an action that may ask first: `ask` gets the question (when the item has one) and nothing
 * runs on a No. Answers whether it ran.
 */
export async function runConfirmed(question: string | null | undefined, ask: (question: string) => Promise<boolean>, run: () => void): Promise<boolean> {
    if (question && !(await ask(question))) return false
    run()
    return true
}

/** A button's estimated width (px) for a label — a pill with ~18px padding a side. */
export const estimatedButtonWidth = (label: string, charWidth = 8.5, padding = 48): number =>
    Math.ceil(Math.max(1, label.length) * charWidth + padding)

/**
 * How many of `labels` (in order) fit `width` px with `gap` between them, keeping room for a "More"
 * trigger when they do not all fit — the capacity `overflowSplit` takes. 0 or unknown width (not
 * measured yet): all of them (no "More" before the bar is laid out).
 */
export function toolbarCapacity(labels: string[], width: number, gap = 8, moreLabel = 'More'): number {
    if (!width || width <= 0) return labels.length
    const widths = labels.map((l) => estimatedButtonWidth(l))
    const total = widths.reduce((s, w) => s + w, 0) + gap * Math.max(0, widths.length - 1)
    if (total <= width) return labels.length
    const more = estimatedButtonWidth(moreLabel) + 24
    let used = more
    let n = 0
    for (const w of widths) {
        if (used + gap + w > width) break
        used += gap + w
        n++
    }
    // capacity counts the More trigger as one slot
    return Math.max(1, n + 1)
}

/**
 * A toolbar laid out for `capacity`: the buttons drawn inline (in declared order) and, when some do
 * not fit, the "More" trigger as an action-tree node whose children are the rest (sections kept).
 */
export function toolbarLayout<B extends ActionNode>(buttons: B[], capacity: number, scope: ActionScope = {}, moreLabel = 'More'): { inline: B[]; more: ActionNode | null } {
    const { inline, overflow } = overflowSplit(buttons, capacity, scope)
    return { inline, more: overflow.length ? { label: moreLabel, children: overflow } : null }
}

/** The entries of the menu a trigger opens (its children), in a scope. */
export const entriesOf = (trigger: ActionNode, scope: ActionScope): MenuEntry[] => menuEntries(trigger.children, scope)

/**
 * Whether a button is drawn at all and how (enabled, reason, question): a group with every child
 * hidden is not drawn either.
 */
export function triggerState(node: ActionNode, scope: ActionScope) {
    const state = actionState(node, scope)
    const visible = state.visible && (!node.children?.length || menuEntries(node.children, scope).length > 0)
    return { ...state, visible }
}

export { actionState, menuEntries, overflowSplit, selectionOf }
export type { ActionNode, ActionScope, MenuEntry }
