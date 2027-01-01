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
import { menuIcon } from "@infra/ui/renderers/neutralIcon.ts";
import { markActiveSection } from "@infra/ui/renderers/activeSection.ts";
import { isMenuGroup, selectContentMenuOption } from "@infra/ui/contentMenus.ts";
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
 * An entry that declares an icon draws it before its label: vaadin-menu-bar has no icon field, its way is an item element
 * of one's own. `text` stays, for whoever looks an item up by its label.
 */
const withIcons = (items: AppMenuBarItem[]): AppMenuBarItem[] => items.map(item => {
    const children = item.children ? withIcons(item.children) : undefined
    const name = item.icon as string | undefined
    if (!name || item.component) return children ? { ...item, children } : item
    const component = document.createElement('vaadin-menu-bar-item')
    render(html`${menuIcon(name)}${item.text}`, component)
    return { ...item, component, ...(children ? { children } : {}) }
})

export const renderTopNav = (items: AppMenuBarItem[], onSelect: (item: AppMenuBarItem) => void, cls?: string) => html`
    <vaadin-menu-bar
        theme="${opensAsMenuIcon(items) ? 'tertiary contrast' : 'tertiary contrast dropdown-indicators'}"
        .items=${withIcons(markActiveSection(items)) as unknown as MenuBarItem[]}
        class="${cls ?? nothing}"
        @item-selected=${(e: CustomEvent) => onSelect((e.detail as { value: AppMenuBarItem }).value)}>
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
        return {
            text: option.component?undefined:option.label,
            route: option.path,
            checked: option.selected,
            disabled: option.disabled,
            className: option.className,
            component: option.component?createItem(container, option.component, baseUrl, state, data, appState, appData):undefined,
            option,
        } as ContentMenuItem
    })
}