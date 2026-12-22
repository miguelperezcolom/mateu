import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import MenuBar from "@mateu/shared/apiClients/dtos/componentmetadata/MenuBar";
import { html, LitElement, nothing, render } from "lit";
import MenuOption from "@mateu/shared/apiClients/dtos/componentmetadata/MenuOption";
import ContextMenu from "@mateu/shared/apiClients/dtos/componentmetadata/ContextMenu";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import Component from "@mateu/shared/apiClients/dtos/Component";
import { appData, appState } from "@domain/state.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import type { MenuBarItem } from "@vaadin/menu-bar";
import type { MenuBarItem as AppMenuBarItem } from "@infra/ui/mateu-app.ts";
import { markActiveSection } from "@infra/ui/renderers/activeSection.ts";
import { isMenuGroup, selectContentMenuOption } from "@infra/ui/contentMenus.ts";
import { isPlainClick, navigationWantsNewTab } from "@infra/ui/newTab.ts";
import { routeHref } from "@infra/ui/rowRoute.ts";
import "@vaadin/menu-bar";
import "@vaadin/tooltip";
import "@vaadin/context-menu";

// The app shell's top navigation (menu-on-top), rendered as a vaadin-menu-bar — the Vaadin
// override for the DS-neutral <details> strip (renderNeutralNav). Items arrive already mapped by
// MateuApp.mapItems; a top item with children becomes a dropdown that closes on select / outside
// click (native <details> did neither). onSelect is the shell's existing itemSelected handler.
//
// It is navigation, not a row of links: `tertiary contrast`, so the items are header text rather
// than primary-blue words competing with the content's links (mateu-app's styles set them to the
// body text colour). The top-level item whose section is on screen is marked (markActiveSection),
// and mateu-app paints it with the primary text colour and a thin underline: a quiet "you are
// here", not a selection highlight.
//
// An item with children says so with Vaadin's own chevron (`dropdown-indicators`; Aura always draws
// it): without it a dropdown read as one more link. The ☰ of a narrow viewport is its own sign.
const opensAsMenuIcon = (items: AppMenuBarItem[]) => items.length === 1 && items[0].text === '☰'

/**
 * An entry that goes somewhere (`href`, MateuApp.optionHref) is drawn as an `<a href>` inside the
 * menu-bar item, so Ctrl/⌘-click, a middle click and "Open link in new tab" open it elsewhere
 * (newTab.ts). Its accessible name is still the item's text; it takes no tab stop of its own (the
 * menu bar moves the focus between its items). A plain click keeps the menu bar's own selection —
 * the anchor's default is cancelled only once the click has gone through (the list box under a
 * dropdown ignores a click whose default is already prevented).
 */
const withLinks = (items: AppMenuBarItem[]): AppMenuBarItem[] => items.map(item => {
    const children = item.children?.length ? withLinks(item.children as AppMenuBarItem[]) : undefined
    const href = (item as { href?: string }).href
    if (children) return { ...item, children }
    if (!href || item.component || item.disabled) return item
    const component = linkItem('vaadin-menu-bar-item', href, item.text)
    return component ? { ...item, text: undefined, component } : item
})

/**
 * A menu item holding a link: Vaadin's own item element (a dropdown's list box only selects children
 * that are items; a bare `<a>` there could not be picked) with the `<a href>` and its label inside.
 * The item's `text` must then be left unset — Vaadin writes it over the item's content. The anchor sits
 * inside the `menuitem`, whose children ARIA does not make presentational (the pattern of Vaadin's own
 * RouterLink in a MenuBar).
 */
const linkItem = (tag: string, href: string, text: string | undefined): HTMLElement | undefined => {
    const a = linkComponent(href)
    if (!a) return undefined
    a.textContent = text ?? ''
    const item = document.createElement(tag)
    item.appendChild(a)
    return item
}

/** The `<a>` a menu item is drawn in (see withLinks); undefined outside a browser. */
const linkComponent = (href: string): HTMLAnchorElement | undefined => {
    if (typeof document === 'undefined') return undefined
    const a = document.createElement('a')
    a.href = href
    a.tabIndex = -1
    a.className = 'mateu-menu-link'
    a.setAttribute('style', 'color: inherit; text-decoration: none;')
    a.addEventListener('click', (e: MouseEvent) => {
        if (!isPlainClick(e)) return
        window.addEventListener('click', (late: Event) => late.preventDefault(), { once: true })
    })
    return a
}

/** The selection of an entry whose anchor the browser has just opened in a new tab is not the app's. */
const selectUnlessOpenedElsewhere = (onSelect: (item: AppMenuBarItem) => void) => (e: CustomEvent) => {
    const item = (e.detail as { value: AppMenuBarItem }).value
    if ((item as { href?: string }).href && navigationWantsNewTab()) return
    onSelect(item)
}

export const renderTopNav = (items: AppMenuBarItem[], onSelect: (item: AppMenuBarItem) => void, cls?: string) => html`
    <vaadin-menu-bar
        theme="${opensAsMenuIcon(items) ? 'tertiary contrast' : 'tertiary contrast dropdown-indicators'}"
        .items=${withLinks(markActiveSection(items)) as unknown as MenuBarItem[]}
        class="${cls ?? nothing}"
        @item-selected=${selectUnlessOpenedElsewhere(onSelect)}>
        <!-- an item's tooltip (a remote section that did not answer says why it is disabled) -->
        <vaadin-tooltip slot="tooltip"></vaadin-tooltip>
    </vaadin-menu-bar>`
export const renderContextMenu = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as ContextMenu

    return html`
        <vaadin-context-menu .items=${mapItems(container, metadata.menu, baseUrl, state, data, appState, appData)} 
                             style="${component.style}" 
                             class="${component.cssClasses}"
                             open-on="${metadata.activateOnLeftClick?'click':nothing}"
                             @item-selected=${onContentItemSelected}
                             slot="${component.slot??nothing}">
            ${renderComponent(container, metadata.wrapped, baseUrl, state, data, appState, appData)}
        </vaadin-context-menu>
            `
}

export const renderMenuBar = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData) => {
    const metadata = component.metadata as MenuBar

    return html`
        <vaadin-menu-bar .items=${mapItems(container, metadata.options, baseUrl, state, data, appState, appData)}
                         style="${component.style}" class="${component.cssClasses}"
                         @item-selected=${onContentItemSelected}
                         slot="${component.slot??nothing}">
        </vaadin-menu-bar>
            `
}

/** The wire option each item was made from: picking it navigates or runs its action. */
type ContentMenuItem = MenuBarItem & { option?: MenuOption }

export const onContentItemSelected = (e: CustomEvent) => {
    const item = (e.detail as { value?: ContentMenuItem })?.value
    // an entry drawn as a link the browser has just opened in a new tab (Ctrl/⌘-click)
    if (item?.option?.route && item.component instanceof HTMLElement && item.component.querySelector('a.mateu-menu-link') && navigationWantsNewTab()) return
    selectContentMenuOption(e.currentTarget as HTMLElement, item?.option)
}

const createItem = (container: LitElement, component: Component, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const item = document.createElement('vaadin-context-menu-item');
    render(renderComponent(container, component, baseUrl, state, data, appState, appData), item)
    return item
}

export const mapItems = (container: LitElement, options: MenuOption[], baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData): ContentMenuItem[] => {
    return (options ?? []).map(option => {
        // a leaf arrives with `submenus: []` — only a non-empty list makes a group
        if (isMenuGroup(option)) {
            return {
                text: option.component?undefined:option.label,
                route: option.path,
                checked: option.selected,
                disabled: option.disabled,
                className: option.className,
                component: option.component?createItem(container, option.component, baseUrl, state, data, appState, appData):undefined,
                children: mapItems(container, option.submenus, baseUrl, state, data, appState, appData)
            } as ContentMenuItem
        }
        if (option.separator) {
            return {
                component: 'hr'
            } as ContentMenuItem
        }
        // an entry that goes somewhere is a link (newTab.ts: Ctrl/⌘-click opens a new tab)
        const href = !option.component && !option.disabled && option.route ? routeHref(container, option.route) : undefined
        const link = href ? linkItem('vaadin-context-menu-item', href, option.label) : undefined
        return {
            text: option.component || link ? undefined : option.label,
            route: option.path,
            checked: option.selected,
            disabled: option.disabled,
            className: option.className,
            component: option.component?createItem(container, option.component, baseUrl, state, data, appState, appData)
                : link,
            option,
        } as ContentMenuItem
    })
}