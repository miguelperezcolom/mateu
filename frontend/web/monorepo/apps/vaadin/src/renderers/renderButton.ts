import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import { middleClickAsClick } from '@infra/ui/newTab.ts'
import { domIdOf } from "@infra/ui/renderers/domId.ts";
import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button";
import { html, nothing } from "lit";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { interpolate } from "@infra/ui/interpolation.ts";
import { formatShortcut } from "@infra/ui/shortcuts.ts";
import { builtInButtonLabel } from "@infra/ui/builtInButtonLabels.ts";
import { isButtonGroup, isSplitButton, pressButton, resolvedRoute, routeUnresolved, runGroupMember } from "@infra/ui/renderers/buttonRenderer.ts";
import { chromeText } from "@infra/ui/chromeTexts.ts";
import { actionState, menuEntries, type ActionScope } from "@infra/ui/actionTree.ts";
import { actionScopeOf, runActionItem } from "@infra/ui/actionBar.ts";
import { actionMenuItems, onMenuItemSelected } from "./actionMenu";
import "@vaadin/menu-bar";
import "@vaadin/tooltip";
import "@vaadin/icon";
import "@vaadin/icons";

/**
 * Vaadin adapter Button → vaadin-button (Lumo theme attribute + vaadin-icon). Lives in apps/vaadin so the
 * core stays @vaadin-free; registered by VaadinComponentRenderer (the core renders a native <button>).
 */
/**
 * A ButtonGroup in content (a Button with `children` on the wire) → a vaadin-menu-bar with one
 * root item opening the group's buttons; picking one dispatches its action (or follows its route)
 * from the menu bar, exactly like a lone button.
 */
const renderButtonGroup = (component: ClientSideComponent, scope: ActionScope, state?: ComponentState, data?: ComponentData) => {
    const metadata = component.metadata as Button
    const label = builtInButtonLabel(metadata, interpolate(metadata.label, state, data))
    const own = actionState(metadata, scope)
    const items = [{
        text: label,
        disabled: !own.enabled,
        tooltip: own.reason ?? undefined,
        children: actionMenuItems(metadata.children, scope),
    }]
    return html`<vaadin-menu-bar
            id="${domIdOf(component.id)}"
            class="mateu-button-group ${component.cssClasses ?? ''}"
            style="${component.style ?? nothing}"
            theme="${[vaadinButtonStyle(metadata.buttonStyle), 'dropdown-indicators'].filter(Boolean).join(' ')}"
            slot="${component.slot ?? nothing}"
            .items=${items}
            @item-selected=${groupSelected(scope, state, data)}
    ><vaadin-tooltip slot="tooltip"></vaadin-tooltip></vaadin-menu-bar>`
}

/** The item-selected handler of a group's menu: the picked item runs from the menu bar, like a lone button would. */
const groupSelected = (scope: ActionScope, state?: ComponentState, data?: ComponentData) => (e: CustomEvent) => {
    const el = e.currentTarget as HTMLElement
    onMenuItemSelected(scope, (node, confirmed) => runGroupMember(el, node as Button, state, data, confirmed))(e)
}

/** The wire's buttonStyle as a Lumo theme variant (tertiaryInline is Lumo's tertiary-inline). */
export const vaadinButtonStyle = (buttonStyle: string | undefined): string | undefined =>
    buttonStyle === 'tertiaryInline' ? 'tertiary-inline' : buttonStyle || undefined

/** The wire's variant (danger, warning, error) as a Lumo colour variant: danger and error are Lumo's error. */
const VARIANT_THEME: Record<string, string> = { danger: 'error', error: 'error', warning: 'warning' }

/** The theme of a vaadin-button / menu bar from a Mateu button's style, colour, variant and size. */
export const vaadinButtonTheme = (metadata: Button): string => {
    const theme: string[] = []
    const style = vaadinButtonStyle(metadata.buttonStyle)
    if (style) theme.push(style)
    if (metadata.color && metadata.color !== 'none' && metadata.color !== 'normal') theme.push(metadata.color)
    const variant = metadata.variant ? VARIANT_THEME[metadata.variant] : undefined
    if (variant && !theme.includes(variant)) theme.push(variant)
    if (metadata.size && metadata.size !== 'none' && metadata.size !== 'normal') theme.push(metadata.size)
    return theme.join(' ')
}

/** The ▾ of a split button: an icon plus its name for assistive technology ("More actions"). */
const splitArrow = (label: string): HTMLElement => {
    const item = document.createElement('vaadin-menu-bar-item')
    const icon = document.createElement('vaadin-icon')
    icon.setAttribute('icon', 'vaadin:chevron-down-small')
    icon.setAttribute('aria-hidden', 'true')
    const name = document.createElement('span')
    name.textContent = label
    name.setAttribute('style', 'position:absolute; width:1px; height:1px; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap;')
    item.append(icon, name)
    return item
}

/**
 * A SPLIT button (a ButtonGroup with a primary) → ONE vaadin-menu-bar with two root items: the
 * primary, which runs its own action, and a ▾ (named "More actions", with a tooltip) whose submenu
 * holds the other buttons. The menu bar gives both parts one look and the keyboard model Vaadin
 * documents for it: Tab reaches the bar, ←/→ move between the two parts, Enter/Space/↓ open the
 * menu, Escape closes it.
 */
const renderSplitButton = (component: ClientSideComponent, scope: ActionScope, state?: ComponentState, data?: ComponentData) => {
    const metadata = component.metadata as Button
    const label = builtInButtonLabel(metadata, interpolate(metadata.label, state, data))
    const more = chromeText('moreActions')
    const own = actionState(metadata, scope)
    const primary = { ...metadata, children: [], split: false }
    const items = [
        {
            text: label,
            disabled: metadata.disabled || routeUnresolved(metadata, state, data) || !own.enabled,
            tooltip: own.reason ?? undefined,
            className: 'mateu-split-primary',
            // the primary runs as an item of its own menu would: confirm first, then dispatch
            entry: { kind: 'item', label, actionId: metadata.actionId, route: metadata.route, enabled: own.enabled,
                reason: own.reason, confirm: own.confirm, node: primary },
        },
        {
            component: splitArrow(more),
            tooltip: more,
            // square, like an icon button, in the bar's own look
            theme: [...vaadinButtonTheme(metadata).split(' ').filter(Boolean), 'icon'],
            className: 'mateu-split-more',
            children: actionMenuItems(metadata.children, scope),
        },
    ]
    return html`<vaadin-menu-bar
            id="${domIdOf(component.id)}"
            class="mateu-split-button ${component.cssClasses ?? ''}"
            style="${component.style ?? nothing}"
            theme="${vaadinButtonTheme(metadata) || nothing}"
            slot="${component.slot ?? nothing}"
            data-action-id="${metadata.actionId ?? nothing}"
            .items=${items}
            @item-selected=${groupSelected(scope, state, data)}
    ><vaadin-tooltip slot="tooltip"></vaadin-tooltip></vaadin-menu-bar>`
}

export const renderButton = (component: ClientSideComponent, state?: ComponentState, data?: ComponentData,
                             appState?: ComponentState, appData?: ComponentData): ReturnType<typeof html> | typeof nothing => {
    const metadata = component.metadata as Button
    // what its expressions see (enabledWhen/visibleWhen/disabledReason/confirm): the page's state,
    // the app's, and the selected rows the page holds
    const scope = actionScopeOf({ state, data, appState, appData })
    // a hidden item, or a group with nothing left to show, is not drawn
    if (!menuEntries([metadata], scope).length) return nothing
    if (isSplitButton(metadata)) return renderSplitButton(component, scope, state, data)
    if (isButtonGroup(metadata)) return renderButtonGroup(component, scope, state, data)
    const own = actionState(metadata, scope)
    // a built-in archetype button whose English label came back untranslated → the UI's language
    const label = builtInButtonLabel(metadata, interpolate(metadata.label, state, data))
    const theme = vaadinButtonTheme(metadata)
    return html`<vaadin-button
            id="${domIdOf(component.id)}"
            data-action-id="${metadata.actionId}"
            data-route="${resolvedRoute(metadata, state, data) ?? nothing}"
            @click="${(e: Event) => {
                const el = e.currentTarget as HTMLElement
                runActionItem(metadata, scope, confirmed => pressButton(el, metadata, confirmed))
            }}"
            @auxclick="${resolvedRoute(metadata, state, data) ? middleClickAsClick : nothing}"
            style="${component.style}"
            class="${component.cssClasses}"
            theme="${theme}"
            ?disabled="${metadata.disabled || routeUnresolved(metadata, state, data) || !own.enabled}"
            aria-description="${own.reason ?? nothing}"
            data-shortcut="${metadata.shortcut ?? nothing}"
            title="${metadata.shortcut ? `${label} (${formatShortcut(metadata.shortcut)})` : nothing}"
            slot="${component.slot??nothing}"
    >${metadata.iconOnLeft?html`<vaadin-icon icon="${metadata.iconOnLeft}"></vaadin-icon>`:nothing}${label}${metadata.iconOnRight?html`<vaadin-icon icon="${metadata.iconOnRight}"></vaadin-icon>`:nothing}${own.reason ? html`<vaadin-tooltip slot="tooltip" text="${own.reason}"></vaadin-tooltip>` : nothing}</vaadin-button>`
}
