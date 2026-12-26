import "@vaadin/menu-bar"
import "@vaadin/tooltip"
import { menuEntries, type ActionNode, type ActionScope, type MenuEntry } from "@infra/ui/actionTree.ts"
import { runActionItem, type ActionMenuSpec } from "@infra/ui/actionBar.ts"
import { html, nothing, type TemplateResult } from "lit"
import "@vaadin/icon"
import "@vaadin/icons"

/**
 * The Vaadin drawing of an action tree's MENU (design/backoffice-components.md §B): the entries the
 * shared rules produce (`menuEntries`: hidden items dropped, sections with their headings,
 * separators, submenus to three levels) as `vaadin-menu-bar` items. One function for every surface —
 * a content ButtonGroup, a split button's ▾, the page header's and a listing's "More ▾", a row's ⋮,
 * the app header's menus — so they all behave alike.
 *
 * - a heading is a plain element (not a menu item): the keyboard skips it, it still reads in order;
 * - a separator is Vaadin's own `hr`;
 * - a disabled item stays FOCUSABLE (the `accessibleDisabledMenuItems` flag, set in
 *   vaadinElements.ts) and carries its reason as tooltip AND as its accessible description;
 * - an item with children opens a submenu (→ opens, ← closes, as vaadin-menu-bar does).
 */
export interface VaadinMenuItem {
    text?: string
    component?: HTMLElement | string
    disabled?: boolean
    tooltip?: string
    className?: string
    theme?: string | string[]
    children?: VaadinMenuItem[]
    /** the action-tree item this menu item runs */
    entry?: Extract<MenuEntry, { kind: 'item' }>
    [key: string]: unknown
}

/** A section heading inside a menu: muted, small, not an item (the list box only walks items). */
const heading = (label: string): HTMLElement => {
    const el = document.createElement('div')
    el.className = 'mateu-menu-heading'
    el.textContent = label
    el.setAttribute('style', 'padding: var(--lumo-space-xs, .25rem) var(--lumo-space-m, 1rem) 0; font-size: var(--lumo-font-size-xs, .75rem); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--lumo-secondary-text-color, #555);')
    return el
}

/**
 * An item element of its own, when the item has an icon or is disabled with a reason: the reason
 * becomes its accessible description (`aria-description`, read after the name by screen readers)
 * besides the tooltip — the tooltip alone links by id, which does not cross into the menu's overlay.
 */
const itemElement = (label: string, reason: string | null, iconName?: string, populated = false): HTMLElement => {
    const el = document.createElement('vaadin-menu-bar-item')
    if (iconName) {
        const icon = document.createElement('vaadin-icon')
        icon.setAttribute('icon', iconName)
        icon.setAttribute('aria-hidden', 'true')
        icon.setAttribute('style', 'color: var(--lumo-secondary-text-color); margin-inline-end: var(--lumo-space-s); padding: var(--lumo-space-xs);')
        el.append(icon)
    }
    if (populated) {
        // a row action with records behind it ("Notes (3)"): emphasised, like the action panel's
        const strong = document.createElement('span')
        strong.className = 'mateu-action-populated'
        strong.setAttribute('style', 'font-weight: 600;')
        strong.textContent = label
        el.append(strong)
    } else {
        el.append(document.createTextNode(label))
    }
    if (reason) el.setAttribute('aria-description', reason)
    return el
}

/** The vaadin-menu-bar items of a menu's entries. */
export const menuBarItemsOf = (entries: MenuEntry[]): VaadinMenuItem[] => entries.map(entry => {
    if (entry.kind === 'separator') return { component: 'hr' }
    if (entry.kind === 'heading') return { component: heading(entry.label), className: 'mateu-menu-heading' }
    const item: VaadinMenuItem = {
        disabled: !entry.enabled,
        entry,
        className: entry.enabled ? undefined : 'mateu-action-disabled',
    }
    const reason = entry.enabled ? null : entry.reason
    const iconName = (entry.node as { icon?: string; iconOnLeft?: string }).icon
        ?? (entry.node as { iconOnLeft?: string }).iconOnLeft
    const populated = !!entry.node?.populated
    if (reason || iconName || populated) {
        item.component = itemElement(entry.label, reason, iconName, populated)
        if (reason) item.tooltip = reason
    } else {
        item.text = entry.label
    }
    if (entry.children?.length) item.children = menuBarItemsOf(entry.children)
    return item
})

/** The items of the menu a trigger opens from its `children`, at menu level 1. */
export const actionMenuItems = (children: ActionNode[] | undefined, scope: ActionScope): VaadinMenuItem[] =>
    menuBarItemsOf(menuEntries(children, scope))

/**
 * What picking a menu item does: the item-selected handler every surface binds. The dispatch is the
 * surface's (`dispatch(node, confirmed)`); here only the shared part — a disabled item does nothing
 * (its reason is announced), a `confirm` is asked first.
 */
export const onMenuItemSelected = (
    scope: ActionScope,
    dispatch: (node: ActionNode, confirmed: boolean) => void,
) => (e: CustomEvent) => {
    const entry = (e.detail as { value?: VaadinMenuItem })?.value?.entry
    if (!entry || entry.children?.length) return
    runActionItem(entry.node, scope, confirmed => dispatch(entry.node, confirmed))
}

/** An icon trigger (⋮) for a menu bar root item, named for assistive technology. */
const iconTrigger = (iconName: string, name: string): HTMLElement => {
    const item = document.createElement('vaadin-menu-bar-item')
    const icon = document.createElement('vaadin-icon')
    icon.setAttribute('icon', iconName)
    icon.setAttribute('aria-hidden', 'true')
    const label = document.createElement('span')
    label.textContent = name
    label.setAttribute('style', 'position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap;')
    item.append(icon, label)
    return item
}

/**
 * The Vaadin `renderActionMenu` hook: a vaadin-menu-bar with ONE root item (the trigger) opening
 * the action tree's menu — vaadin-menu-bar is the WAI-ARIA menu button (aria-haspopup,
 * aria-expanded, arrows, Enter/Space, Escape back to the trigger, type-ahead, →/← submenus).
 */
export const renderVaadinActionMenu = (spec: ActionMenuSpec): TemplateResult => {
    const children = actionMenuItems(spec.items, spec.scope)
    if (!children.length) return html``
    const root: VaadinMenuItem = spec.trigger === 'kebab'
        ? { component: iconTrigger('vaadin:ellipsis-dots-v', spec.label), tooltip: spec.label, theme: ['icon', 'tertiary'], children }
        : { text: spec.label, children }
    const selected = (e: CustomEvent) => {
        const from = e.currentTarget as HTMLElement
        onMenuItemSelected(spec.scope, (node, confirmed) => spec.pick(node, confirmed, from))(e)
    }
    const theme = [spec.theme, spec.trigger === 'kebab' ? 'tertiary' : 'dropdown-indicators'].filter(Boolean).join(' ')
    return html`<vaadin-menu-bar
            class="mateu-action-menu"
            theme="${theme}"
            data-testid="${spec.testId ?? nothing}"
            .items=${[root]}
            @item-selected=${selected}
    ><vaadin-tooltip slot="tooltip"></vaadin-tooltip></vaadin-menu-bar>`
}
