/**
 * Hierarchical actions (design/backoffice-components.md §B, "implementation contract"): the PURE
 * rules every renderer applies to an action tree — whether an item is shown and enabled (and why
 * not), the question it asks before running, the entries of a menu (sections, separators, nested
 * submenus capped at three levels) and which toolbar buttons overflow into "More ▾".
 *
 * This file is the REFERENCE: `conformance/client/action-enablement.json` pins it, and Redwood
 * (`poc/actionTree.mjs`), React Native (`src/core/actionTree.ts`, a re-export through `src/shared/mateuLib.ts`) and IntelliJ (`ui/ActionTree.kt`)
 * run the same corpus. No DOM, no Lit.
 */
import { evaluate } from './expression.ts'
import { interpolate } from './interpolation.ts'

/** The part of a wire Button (or AppHeaderAction / ColumnAction) the rules read. */
export interface ActionNode {
    label?: string
    actionId?: string
    route?: string
    disabled?: boolean
    rowsSelectedRequired?: boolean
    buttonStyle?: string
    color?: string
    separatorBefore?: boolean
    section?: string
    enabledWhen?: string
    visibleWhen?: string
    disabledReason?: string
    confirm?: string
    /** It has data behind it (a row action's related records): emphasised in a menu. */
    populated?: boolean
    children?: ActionNode[]
}

/** The most a count shows: more reads "25+" (the action panel's rule, shared by row actions). */
export const MAX_SHOWN_COUNT = 25

/** "Notes" with its count of related records: "Notes (3)", "Payments (25+)"; no count, no suffix. */
export const countedLabel = (label: string, count: number | null | undefined): string =>
    typeof count === 'number' && count > 0
        ? `${label} (${count > MAX_SHOWN_COUNT ? MAX_SHOWN_COUNT + '+' : count})`
        : label

/** What an action's expressions see. `selectionCount` is derived from `selection`. */
export interface ActionScope {
    state?: Record<string, unknown>
    data?: Record<string, unknown>
    appState?: Record<string, unknown>
    appData?: Record<string, unknown>
    selection?: unknown
}

export interface ActionState {
    visible: boolean
    enabled: boolean
    /** Why it is disabled (null when enabled or when nothing says why). */
    reason: string | null
    /** The question to ask before running it (null: run at once). */
    confirm: string | null
}

export type MenuEntry =
    | { kind: 'heading'; label: string }
    | { kind: 'separator' }
    | { kind: 'item'; label: string; actionId?: string; route?: string; enabled: boolean; reason: string | null; confirm: string | null; children?: MenuEntry[]; node: ActionNode }

/** Menus are drawn three levels deep at most: the trigger's menu, a submenu, a sub-submenu. */
export const MAX_MENU_DEPTH = 3

const SELECTED_SUFFIX = '_selected_items'

/**
 * The selected rows a button's expressions see: its own listing's (`<listingId>_selected_items`),
 * else the crud's (`crud_selected_items`), else the first `*_selected_items` array by sorted key,
 * else none. The servers apply the same rule with no listing id.
 */
/** Plain code-point order (not the locale's): every port picks the same key. */
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

export const selectionOf = (state: Record<string, unknown> | undefined, listingId?: string): unknown[] => {
    if (!state) return []
    if (listingId) {
        const own = state[listingId + SELECTED_SUFFIX]
        if (Array.isArray(own)) return own
    }
    const crud = state['crud' + SELECTED_SUFFIX]
    if (Array.isArray(crud)) return crud
    const key = Object.keys(state).filter(k => k.endsWith(SELECTED_SUFFIX) && Array.isArray(state[k])).sort(byCodePoint)[0]
    return key ? state[key] as unknown[] : []
}

const contextOf = (scope: ActionScope): Record<string, unknown> => {
    const selection = Array.isArray(scope.selection) ? scope.selection : []
    return {
        state: scope.state ?? {},
        data: scope.data ?? {},
        appState: scope.appState ?? {},
        appData: scope.appData ?? {},
        selection,
        selectionCount: selection.length,
    }
}

/** An expression's truth; a failing one counts as TRUE (fail open: the server re-check is the backstop). */
const holds = (expression: string | undefined, ctx: Record<string, unknown>): boolean => {
    if (!expression || !expression.trim()) return true
    try {
        return !!evaluate(expression, ctx)
    } catch (e) {
        console.warn(`Mateu: could not evaluate "${expression}":`, e)
        return true
    }
}

const text = (template: string | undefined, ctx: Record<string, unknown>): string | null => {
    if (!template || !template.trim()) return null
    const { state, data, ...extra } = ctx
    const out = interpolate(template, state as Record<string, unknown>, data as Record<string, unknown>, extra)
    return out && out.trim() ? out : null
}

/** Whether `node` is shown and enabled in `scope`, why not, and what it asks first. */
export const actionState = (node: ActionNode, scope: ActionScope = {}): ActionState => {
    const ctx = contextOf(scope)
    const visible = holds(node.visibleWhen, ctx)
    const enabled = !node.disabled
        && (!node.rowsSelectedRequired || (ctx.selectionCount as number) > 0)
        && holds(node.enabledWhen, ctx)
    return {
        visible,
        enabled,
        reason: enabled ? null : text(node.disabledReason, ctx),
        confirm: text(node.confirm, ctx),
    }
}

/** Whether a group still has something to show: a leaf when visible, a group when a child is. */
const hasVisibleContent = (node: ActionNode, scope: ActionScope): boolean => {
    if (!actionState(node, scope).visible) return false
    if (!node.children?.length) return true
    return node.children.some(child => hasVisibleContent(child, scope))
}

/**
 * The entries of a menu built from `items` (a group's `children`) at menu level `level` (1 = the
 * trigger's own menu): hidden items and emptied groups dropped, a separator before an item that asks
 * for one and wherever the section changes (a heading when the new section has a name), never a
 * leading, trailing or doubled separator; a group opens a submenu up to level {@link MAX_MENU_DEPTH},
 * where it becomes a heading followed by its items, inlined.
 */
export const menuEntries = (items: ActionNode[] | undefined, scope: ActionScope = {}, level = 1): MenuEntry[] => {
    const raw: MenuEntry[] = []
    let currentSection = ''
    let first = true
    for (const node of items ?? []) {
        if (!hasVisibleContent(node, scope)) continue
        const section = node.section?.trim() ?? ''
        const sectionChanged = !first && section !== currentSection
        if (node.separatorBefore || sectionChanged || (first && section)) {
            raw.push({ kind: 'separator' })
            if (section && (sectionChanged || first)) raw.push({ kind: 'heading', label: section })
        }
        currentSection = section
        first = false
        const state = actionState(node, scope)
        if (node.children?.length) {
            if (level >= MAX_MENU_DEPTH) {
                raw.push({ kind: 'separator' })
                raw.push({ kind: 'heading', label: node.label ?? '' })
                raw.push(...menuEntries(node.children, scope, level))
                raw.push({ kind: 'separator' })
                continue
            }
            raw.push({
                kind: 'item', label: node.label ?? '', actionId: node.actionId, route: node.route,
                enabled: state.enabled, reason: state.reason, confirm: state.confirm,
                children: menuEntries(node.children, scope, level + 1), node,
            })
            continue
        }
        raw.push({
            kind: 'item', label: node.label ?? '', actionId: node.actionId, route: node.route,
            enabled: state.enabled, reason: state.reason, confirm: state.confirm, node,
        })
    }
    return tidySeparators(raw)
}

/** No separator first, last or twice in a row (a heading directly after the start keeps none). */
const tidySeparators = (entries: MenuEntry[]): MenuEntry[] => {
    const out: MenuEntry[] = []
    for (const entry of entries) {
        if (entry.kind === 'separator' && (out.length === 0 || out[out.length - 1].kind === 'separator')) continue
        out.push(entry)
    }
    while (out.length && out[out.length - 1].kind === 'separator') out.pop()
    return out
}

/**
 * Which toolbar buttons stay inline and which go into "More ▾" when only `capacity` fit: hidden
 * ones dropped; all inline when they fit; otherwise `capacity - 1` slots (one is the "More" trigger)
 * go first to the primary-styled buttons, then to the rest, both in declared order; the inline ones
 * keep their declared order and the remainder become the "More" menu, in declared order.
 */
export const overflowSplit = <B extends ActionNode>(buttons: B[], capacity: number, scope: ActionScope = {}): { inline: B[]; overflow: B[] } => {
    const shown = buttons.filter(b => hasVisibleContent(b, scope))
    if (shown.length <= capacity) return { inline: shown, overflow: [] }
    const slots = Math.max(0, capacity - 1)
    const chosen = new Set<B>()
    for (const b of shown) if (chosen.size < slots && b.buttonStyle === 'primary') chosen.add(b)
    for (const b of shown) if (chosen.size < slots) chosen.add(b)
    return {
        inline: shown.filter(b => chosen.has(b)),
        overflow: shown.filter(b => !chosen.has(b)),
    }
}
