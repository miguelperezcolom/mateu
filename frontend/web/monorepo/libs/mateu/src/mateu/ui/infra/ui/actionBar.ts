/**
 * The action bar every toolbar surface shares (design/backoffice-components.md §B4): the page
 * header, a listing's toolbar, a dialog/drawer footer. It reads the PURE rules of `actionTree.ts`
 * (never a copy of them) and adds what the DOM needs: the scope a surface's expressions see, the
 * measured capacity that decides which buttons go into "More ▾", the confirmation asked before an
 * item runs, and the mapping of the two other wire models (a row's ColumnAction, the app header's
 * AppHeaderAction) onto the action tree.
 */
import { actionState, countedLabel, overflowSplit, selectionOf, type ActionNode, type ActionScope } from '@infra/ui/actionTree.ts'
import { confirmationDialogTexts } from '@infra/ui/confirmationTexts.ts'
import { openConfirmDialog } from '@infra/ui/confirmDialog.ts'
import { announce } from '@infra/a11y/announcer.ts'
import type Action from '@mateu/shared/apiClients/dtos/componentmetadata/Action'

export interface ScopeSource {
    state?: Record<string, unknown>
    data?: Record<string, unknown>
    appState?: Record<string, unknown>
    appData?: Record<string, unknown>
}

/** What the expressions of a surface's buttons see; `listingId` names the listing whose rows they act on. */
export const actionScopeOf = (source: ScopeSource, listingId?: string): ActionScope => ({
    state: source.state ?? {},
    data: source.data ?? {},
    appState: source.appState ?? {},
    appData: source.appData ?? {},
    selection: selectionOf(source.state, listingId),
})

/**
 * How many buttons of a bar fit, measured: everything inline first, then — while the bar still
 * overflows after a render — one slot fewer, until it fits or only "More ▾" is left. Monotonic, so
 * it converges; `reset()` starts over (new buttons, a resize).
 */
export class ActionBarFit {
    capacity = Number.POSITIVE_INFINITY

    /** Back to "everything inline". True when that changed something (the bar must render again). */
    reset(): boolean {
        if (this.capacity === Number.POSITIVE_INFINITY) return false
        this.capacity = Number.POSITIVE_INFINITY
        return true
    }

    /**
     * After a render: when the bar overflows, one slot fewer (never below one, the "More" trigger).
     * `shown` is the number of buttons the bar had to place. True when the capacity changed.
     */
    shrink(overflowing: boolean, shown: number): boolean {
        if (!overflowing) return false
        const current = Math.min(this.capacity, shown)
        if (current <= 1) return false
        this.capacity = current - 1
        return true
    }

    /** Which buttons stay inline and which go into "More ▾" at the measured capacity. */
    split<B extends ActionNode>(buttons: B[], scope: ActionScope = {}): { inline: B[]; overflow: B[] } {
        return overflowSplit(buttons, this.capacity, scope)
    }
}

/**
 * Whether a bar overflows its row: it ran past the row's right edge, wrapped onto a second line
 * (an item starts below the first one's bottom), or an item sticks out of the row on either side —
 * a right-aligned bar that does not wrap overflows to the LEFT, which neither its width nor its
 * scrollWidth shows. Pure on boxes, so testable without layout.
 */
export const barOverflows = (
    bar: { right: number },
    row: { right: number; left?: number },
    items: Array<{ top: number; bottom: number; height: number; left?: number; right?: number }>,
): boolean => {
    if (bar.right > row.right + 1) return true
    const shown = items.filter(i => i.height > 0)
    if (row.left !== undefined && shown.some(i => (i.left ?? row.left!) < row.left! - 1 || (i.right ?? row.right) > row.right + 1)) return true
    const first = shown[0]
    return !!first && shown.some(i => i.top >= first.bottom - 1)
}

/** The measured form of {@link barOverflows} for a bar element: its children against its own box. */
export const elementOverflows = (bar: HTMLElement, row: HTMLElement = bar): boolean =>
    barOverflows(bar.getBoundingClientRect(), row.getBoundingClientRect(),
        [...bar.children].map(c => c.getBoundingClientRect()))

/**
 * Runs an action-tree item the way every surface must: nothing when it is disabled (its reason is
 * announced, so a keyboard user who pressed it hears why), its `confirm` question first when it
 * declares one (Cancel sends nothing), then `run(confirmed)` — `confirmed` tells the dispatcher the
 * question was already asked, so the action's own `confirmationRequired` does not ask it again.
 */
export const runActionItem = (node: ActionNode, scope: ActionScope, run: (confirmed: boolean) => void, signal?: AbortSignal): void => {
    const st = actionState(node, scope)
    if (!st.enabled) {
        if (st.reason) announce(st.reason)
        return
    }
    if (!st.confirm) {
        run(false)
        return
    }
    const texts = confirmationDialogTexts({ id: node.actionId ?? '', confirmationTexts: { message: st.confirm } } as unknown as Action,
        { label: node.label, color: node.color === 'error' ? 'error' : undefined })
    openConfirmDialog(texts, () => run(true), signal)
}

/** A row action (`ColumnAction`, row data) as an action-tree node. Its enablement is the server's (`disabled`). */
export interface ColumnActionLike {
    methodNameInCrud?: string
    label?: string
    icon?: string
    disabled?: boolean
    section?: string
    separatorBefore?: boolean
    disabledReason?: string
    confirm?: string
    /** related records behind it ("Notes 3"); more than zero implies populated */
    count?: number | null
    populated?: boolean
    children?: ColumnActionLike[]
}

export const columnActionNode = (a: ColumnActionLike): ActionNode & { icon?: string } => ({
    label: countedLabel(a.label ?? '', a.count),
    populated: !!a.populated || (a.count ?? 0) > 0,
    actionId: a.methodNameInCrud,
    disabled: !!a.disabled,
    section: a.section,
    separatorBefore: a.separatorBefore,
    disabledReason: a.disabledReason,
    confirm: a.confirm,
    icon: a.icon,
    children: a.children?.length ? a.children.map(columnActionNode) : undefined,
})

/** The app header's actions are evaluated against the app's state only: no page state, no selection. */
export const appHeaderScopeOf = (appState?: Record<string, unknown>, appData?: Record<string, unknown>): ActionScope => ({
    state: {},
    data: {},
    appState: appState ?? {},
    appData: appData ?? {},
    selection: [],
})

/**
 * A menu button over an action tree, as a surface asks a renderer to draw it
 * (`ComponentRenderer.renderActionMenu`; the neutral default is `mateu-action-menu`).
 */
export interface ActionMenuSpec {
    /** the trigger's text ('label') or its accessible name ('more' = "More ▾", 'kebab' = ⋮) */
    label: string
    trigger: 'label' | 'more' | 'kebab'
    /** the menu's items: action-tree nodes (sections, separators and submenus come from them) */
    items: ActionNode[]
    scope: ActionScope
    /** runs the picked item — called once it is enabled and its `confirm` (if any) was answered */
    pick: (node: ActionNode, confirmed: boolean, from: HTMLElement) => void
    /** the trigger's own look (a design system's button theme) */
    theme?: string
    testId?: string
}
