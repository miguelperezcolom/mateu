import { html, nothing } from "lit";
import App from "@mateu/shared/apiClients/dtos/componentmetadata/App.ts";
import { AppVariant } from "@mateu/shared/apiClients/dtos/componentmetadata/AppVariant.ts";
import { MateuApp, MenuBarItem } from "@infra/ui/mateu-app.ts";
import { componentRenderer, HeaderIconButton } from "@infra/ui/renderers/ComponentRenderer.ts";
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import "@infra/ui/mateu-app-context-picker.ts";
import "@infra/ui/mateu-notification-bell.ts";
import "@infra/ui/mateu-user-menu.ts";
import { headerAccountControl } from "@infra/ui/userMenu.ts";
import "@infra/ui/mateu-agent-connect.ts";
import "@infra/ui/mateu-header-values.ts";
import "@infra/ui/mateu-split-stack.ts";
import { requireElement } from "@infra/ui/lazyElements.ts";
import { dispatchAppHeaderAction } from "@infra/ui/renderers/appHeaderActions.ts";
import AppHeaderAction from "@mateu/shared/apiClients/dtos/componentmetadata/AppHeaderAction.ts";
import { actionState, type ActionNode } from "@infra/ui/actionTree.ts";
import { appHeaderScopeOf, runActionItem } from "@infra/ui/actionBar.ts";
import { actionMenuTemplate } from "@infra/ui/mateu-action-menu.ts";
import { shellActionFor } from "@infra/ui/shellFlows.ts";
import { notify } from "@application/Notifier.ts";
import { icon, menuIcon } from "@infra/ui/renderers/neutralIcon.ts";
import { fabPosition, onFabRail } from "@infra/ui/layout/fabRail.ts";
import { leaveToRoute } from "@infra/ui/rowRoute.ts";
import { dirtyGuard } from "@infra/ui/dirtyGuard.ts";
import { isLazyRoute } from "@infra/ui/mateu-when-visible.ts";
import MenuOption from "@mateu/shared/apiClients/dtos/componentmetadata/MenuOption";
import { isMount } from "@infra/ui/navTree.ts";
import "@infra/ui/mateu-card-menu.ts";
import { isCardsGroup } from "@infra/ui/mateu-card-menu.ts";
import { safeHref } from '@infra/ui/safeNavigate.ts'
import { ifDefined } from 'lit/directives/if-defined.js'
import { contentBaseUrl, contentServerSideType } from '@infra/ui/appContentTarget.ts'
import { signOut, signOutAvailable } from '@infra/auth/signIn.ts'

/**
 * A sub-resource island loaded when shown (`@Subresource(load = ON_OPEN)` → `_lazy=1` on its home
 * route): wrapped in mateu-when-visible, so a listing in a closed tab is not fetched until opened.
 */
const lazyWhen = (lazy: boolean, content: () => ReturnType<typeof html>) =>
    lazy ? html`<mateu-when-visible style="display: block; width: 100%;" .content="${content}"></mateu-when-visible>` : content()
// The always-present command-center FAB + full-screen palette (the Ask-Oracle pattern) is mounted
// once, from the shell base class's updated() lifecycle (see commandCenterMount.ts), so it does not
// appear in these templates. What the templates DO account for: the FAB sits bottom-right, so when it
// is on the app FABs stack above it; and in chromeless mode the whole nav chrome is dropped.
// Application-level context selectors (@AppContext fields on the app class): compact pickers on
// the header that fix a value for every screen. This shared appRenderer is the VAADIN shell, so
// they render with Vaadin's own widgets (vaadin-select / searchable vaadin-combo-box) — the other
// design systems' shells keep the DS-neutral mateu-app-context-picker.
// A header action always dispatches against the APP class (same rail as the
// @AppContext pickers' remote search) — never against the on-screen component.
// The dispatch itself lives in appHeaderActions.ts, shared with the DS-native shells.
const runHeaderAction = async (metadata: App, container: MateuApp, action: AppHeaderAction) => {
    // a data-authored shell's button: navigate in the app, or run one of the shell's flows / an
    // action-catalogue entry in the browser (like a menu RuleLink) — else the app class's action
    if (action.route) {
        leaveToRoute(container, action.route)
        return
    }
    const actionId = action.actionId
    if (!actionId) return
    if (shellActionFor(metadata, actionId)) {
        container.runShellAction(actionId)
        return
    }
    try {
        await dispatchAppHeaderAction(metadata, container, actionId)
    } catch (e) {
        notify({ text: chromeTextf('actionFailed', { error: e }), position: 'bottomStart', duration: 6000, variant: 'error' }, container)
    }
}

/**
 * An APP-level @Fab (a method of the app class): dispatched on the app-level rail like a header
 * action — the server runs it on the app instance (ActionInstanceCreator.isAppLevelAction). Sent as
 * an action-requested from the shell it reached the PAGE's component, which does not claim an app
 * method, and nothing was sent at all while a page was on screen.
 */
const runAppFab = async (metadata: App, container: MateuApp, actionId: string) => {
    if (!actionId) return
    try {
        await dispatchAppHeaderAction(metadata, container, actionId)
    } catch (e) {
        notify({ text: chromeTextf('actionFailed', { error: e }), position: 'bottomStart', duration: 6000, variant: 'error' }, container)
    }
}

const renderContextSelectors = (metadata: App, container: MateuApp) => {
    const selectors = metadata.contextSelectors ?? []
    const actions = metadata.contextActions ?? []
    const liveValues = (metadata.headerValues?.length ?? 0) > 0
    if (selectors.length === 0 && actions.length === 0 && !metadata.notificationsEnabled && !liveValues && !metadata.agentPush && !metadata.offline) return nothing
    // the sync indicator of an app that works offline: defined by the offline machinery, which loads
    // lazily for such an app (offline/web/offlineHook.ts) — until then an empty unknown element
    return html`${metadata.offline ? html`<mateu-sync-indicator></mateu-sync-indicator>` : nothing}${liveValues ? html`<mateu-header-values .ids="${(metadata.headerValues ?? []).map(v => v.id)}"></mateu-header-values>` : nothing}${metadata.agentPush ? html`
        <mateu-agent-connect .app="${metadata}" .baseUrl="${container.baseUrl ?? ''}"></mateu-agent-connect>` : nothing}${metadata.notificationsEnabled ? html`
        <mateu-notification-bell .app="${metadata}" .baseUrl="${container.baseUrl ?? ''}"></mateu-notification-bell>` : nothing}${selectors.map(selector => html`
        <mateu-app-context-picker .selector="${selector}" .app="${metadata}" .baseUrl="${container.baseUrl ?? ''}"></mateu-app-context-picker>`)}${renderHeaderActions(metadata, container, actions)}`
}

/**
 * The app header's actions (`AppActionsSupplier`): the action tree over the APP's state — a group
 * is a menu button (sections, separators, submenus, a disabled item's reason, a confirm: the shared
 * rules of actionTree.ts), a leaf a button; hidden ones (visibleWhen) are not drawn.
 */
const renderHeaderActions = (metadata: App, container: MateuApp, actions: AppHeaderAction[]) => {
    const scope = appHeaderScopeOf(container.appState as Record<string, unknown>, container.appData as Record<string, unknown>)
    return actions.map(action => {
        const own = actionState(action as ActionNode, scope)
        if (!own.visible) return nothing
        if ((action.children?.length ?? 0) > 0) {
            return html`<span class="app-header-action-menu" style="flex-shrink: 0;">${actionMenuTemplate({
                label: action.label,
                trigger: 'label',
                items: action.children as ActionNode[],
                scope,
                theme: 'primary',
                pick: node => runHeaderAction(metadata, container, node as AppHeaderAction),
            })}</span>`
        }
        return html`
        <button class="app-header-action-btn" style="flex-shrink: 0;${own.enabled ? '' : ' opacity: .55; cursor: default;'}"
            aria-disabled="${own.enabled ? nothing : 'true'}"
            aria-description="${own.reason ?? nothing}"
            @click="${() => runActionItem(action as ActionNode, scope, () => runHeaderAction(metadata, container, action))}"
            title="${own.reason ?? action.label}">${action.icon ? icon(action.icon) : nothing}${action.label}</button>`
    })
}

// DS-neutral top navigation from the app menu items (was a vaadin-menu-bar). A leaf item is a nav
// button; an item with children is a native <details> dropdown (no component state needed). Reuses the
// existing itemSelected handler directly (onSelect(item)).
const navLeaf = (item: MenuBarItem, onSelect: (item: MenuBarItem) => void) => html`
    <button class="mateu-nav-item ${(item as { selected?: boolean }).selected ? 'mateu-nav-item--active' : ''} ${item.className ?? ''}"
            ?disabled="${item.disabled}"
            title="${(item as { title?: string }).title ?? nothing}"
            @click="${() => onSelect(item)}">${menuIcon(item.icon as string | undefined)}${item.text}</button>`

/**
 * The logo and the title, the header's brand. The title takes part in the row's baseline (see
 * HEADER_ROW); the logo, which has no baseline of its own, is centred on the title's box instead —
 * on its capitals — so it sits with the name rather than on the line under it. With no title there
 * is no text to line up with, and the logo is simply centred. `inset` keeps the logo 10px off the
 * row's start; band 1 of MENU_ON_TOP passes false, its own padding is the content gutter.
 */
const renderBrand = (metadata: App, inset = true) => html`
    <div class="m-hl" style="align-items: ${metadata.title ? 'baseline' : 'center'}; min-width: 0;">
        ${metadata.logo?html`<img src="${metadata.logo}" alt="logo" height="28px" style="margin-left: ${inset ? '10px' : '0'}; align-self: center;">`:nothing}
        ${metadata.title?html`<h2 class="mateu-app-title" style="margin: 0 var(--lumo-space-l, 1.5rem) 0 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0;">${metadata.title}</h2>`:nothing}
    </div>`

/**
 * MENU_ON_LEFT has no header bar: its brand (logo + title) heads the left menu, as in most sidebar
 * apps, and goes home like the other variants' brand. Drawn only when there is something to show.
 */
export const showsLeftMenuBrand = (metadata: App): boolean => !!(metadata.logo || metadata.title)

/** The row of MENU_ON_LEFT and RAIL; `left-menu-open` while the narrow viewport's overlay menu is open. */
const leftShellClass = (container: MateuApp): string =>
    container.leftMenuOpen ? 'm-hl mateu-left-shell left-menu-open' : 'm-hl mateu-left-shell'

/** What closes the overlay menu by clicking beside it; drawn (styles) only while it is open. */
const renderLeftMenuBackdrop = (container: MateuApp) => html`
        <div class="mateu-left-menu-backdrop" @click="${() => container.closeLeftMenu(true)}"></div>`

/** HAMBURGER_MENU's classes: its drawer docked open on a wide viewport, its overlay on a narrow one. */
const hamburgerShellClass = (metadata: App, container: MateuApp): string =>
    ['mateu-app-layout m-app-layout', isDrawerOpen(metadata, container) ? 'drawer-open' : '',
        container.leftMenuOpen ? 'left-menu-open' : '', metadata?.cssClasses ?? ''].filter(Boolean).join(' ')

/** HAMBURGER_MENU's drawer beside the page: the user's last word, else what the app declared. */
const isDrawerOpen = (metadata: App, container: MateuApp): boolean => container.drawerOpen ?? !metadata.drawerClosed

/**
 * NARROW_LEFT_MENU: on a narrow viewport (mateu-app styles) the menu of MENU_ON_LEFT and RAIL is an
 * overlay drawer, closed until this bar's ☰ toggle opens it; the backdrop closes it. Hidden on a wide
 * viewport. HAMBURGER_MENU has a header of its own, whose ☰ does the same.
 */
const renderLeftMenuBar = (metadata: App, container: MateuApp) => {
    const expanded = String(container.leftMenuOpen)
    const title = metadata.title ? html`<h2 class="mateu-left-menu-title">${metadata.title}</h2>` : nothing
    return html`
        <div class="mateu-left-menu-bar">
            <button type="button" class="drawer-toggle mateu-left-menu-toggle"
                    aria-label="${chromeText('menu')}" title="${chromeText('menu')}"
                    aria-controls="mateu-left-menu" aria-expanded="${expanded}"
                    @click="${() => container.toggleLeftMenu()}">${icon('vaadin:menu')}</button>
            ${title}
        </div>
        ${renderLeftMenuBackdrop(container)}`
}

/**
 * The ⌘K palette's button (Go to: menu entries and, with a GlobalSearchSupplier, the app's
 * records). The keyboard shortcut was the only way in, and nothing on screen said so. Drawn when the
 * palette has something to search (a menu) and the command center does not own ⌘K.
 */
export const showsPaletteButton = (metadata: App): boolean =>
    !metadata.commandCenterEnabled && ((metadata.menu?.length ?? 0) > 0 || !!metadata.globalSearchEnabled)

/** How the palette's shortcut reads on this platform: ⌘K on Apple's, Ctrl K elsewhere. */
export const paletteShortcutText = (platform: string | undefined): string =>
    /mac|iphone|ipad|ipod/i.test(platform ?? '') ? '⌘K' : 'Ctrl K'

const platformOf = (): string => typeof navigator === 'undefined' ? ''
    : ((navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '')

/** A search box look-alike that opens the palette; its shortcut beside the label (aria-keyshortcuts). */
const renderPaletteButton = (metadata: App, container: MateuApp) => {
    if (!showsPaletteButton(metadata)) return nothing
    const shortcut = paletteShortcutText(platformOf())
    return html`
        <button type="button" class="mateu-palette-button" aria-keyshortcuts="${shortcut === '⌘K' ? 'Meta+K' : 'Control+K'}"
                title="${chromeText('goTo')} (${shortcut})" @click="${() => container.openCommandPalette()}">
            ${icon('vaadin:search', 'width: var(--lumo-icon-size-s, 1rem); height: var(--lumo-icon-size-s, 1rem); flex-shrink: 0;')}
            <span class="mateu-palette-button-label">${chromeText('search')}</span>
            <kbd class="mateu-palette-button-kbd" aria-hidden="true">${shortcut}</kbd>
        </button>`
}

/**
 * MENU_ON_LEFT's header, over the content (Redwood's global header): the palette's search on the
 * start, the header widgets on the end (chat, context pickers, live values, the bell, open on mobile,
 * theme, density, the user's menu) — they used to trail the last menu entry, and the user menu and
 * the search had no place at all. On a narrow viewport it is also the bar of the overlay menu: the ☰
 * toggle and the title come first (NARROW_LEFT_MENU), so a phone keeps ONE bar.
 */
const renderLeftHeader = (metadata: App, container: MateuApp) => html`
    <header class="mateu-left-menu-bar mateu-left-header" @navigation-requested="${container.updateRoute}">
        <button type="button" class="drawer-toggle mateu-left-menu-toggle"
                aria-label="${chromeText('menu')}" title="${chromeText('menu')}"
                aria-controls="mateu-left-menu" aria-expanded="${String(container.leftMenuOpen)}"
                @click="${() => container.toggleLeftMenu()}">${icon('vaadin:menu')}</button>
        ${metadata.title ? html`<h2 class="mateu-left-menu-title">${metadata.title}</h2>` : nothing}
        ${renderPaletteButton(metadata, container)}
        <div class="m-hl mateu-app-widgets" style="margin-left: auto; align-items: center;">
            ${renderHeaderWidgets(metadata, container)}
        </div>
    </header>`

/**
 * A header row's items — brand, menu, widgets — share one text baseline. Centring each box on its
 * own left the 24px title 2.5px below the 16px menu and widgets: with centred boxes the baseline
 * depends on the font size alone, so no line-height could fix it. The row lines its items up by
 * baseline and is itself what gets centred in the bar.
 */
const HEADER_ROW = 'flex: 1; min-width: 0; align-items: baseline;'
/** Class of that row: mateu-app's styles make it fit a narrow viewport (see .mateu-app-header). */
const HEADER_ROW_CLASS = 'm-hl mateu-app-header'

const renderNeutralNav = (items: MenuBarItem[], onSelect: (item: MenuBarItem) => void, cls = '') => html`
    <nav class="mateu-nav ${cls}">
        ${items.map(item => (item.children?.length ?? 0) > 0
            ? html`<details class="mateu-nav-group">
                       <summary class="mateu-nav-item">${menuIcon(item.icon as string | undefined)}${item.text} <span class="mateu-nav-chevron" aria-hidden="true">▾</span></summary>
                       <div class="mateu-nav-panel">
                           ${item.children!.map(child => navLeaf(child, onSelect))}
                       </div>
                   </details>`
            : navLeaf(item, onSelect))}
    </nav>`

/**
 * A top navigation bar where some groups open as CARDS (`@Menu(display = cards)`): runs of plain
 * entries keep going to the renderer's own bar (the Vaadin <vaadin-menu-bar>, else the neutral
 * strip) and each cards group becomes a <mateu-card-menu> in its place. A bar without cards
 * groups renders exactly as before.
 */
const renderTopBar = (items: MenuBarItem[], onSelect: (item: MenuBarItem) => void, cls: string) => {
    const plain = (run: MenuBarItem[]) => componentRenderer.get()?.renderTopNav?.(run, onSelect, cls)
        ?? renderNeutralNav(run, onSelect, cls)
    if (!items.some(isCardsGroup)) return plain(items)
    const segments: unknown[] = []
    let run: MenuBarItem[] = []
    for (const item of items) {
        if (isCardsGroup(item)) {
            if (run.length) segments.push(plain(run))
            run = []
            segments.push(html`<mateu-card-menu .item=${item} .onSelect=${onSelect}></mateu-card-menu>`)
        } else run.push(item)
    }
    if (run.length) segments.push(plain(run))
    return html`<div class="mateu-nav-with-cards" style="display: flex; align-items: center; flex-wrap: wrap; min-width: 0;">${segments}</div>`
}

/**
 * The menu folded into one button, for band 1 on a narrow viewport (band 2 is hidden there): the
 * whole menu as the children of a single "☰" item, so the renderer's own menu bar opens it as a
 * dropdown with its keyboard handling. The neutral fallback is a <details> with the same items.
 */
const renderMenuButton = (items: MenuBarItem[], onSelect: (item: MenuBarItem) => void) => {
    const root: MenuBarItem[] = [{ text: '☰', children: items, className: 'mateu-menu-button-root', 'aria-label': chromeText('menu') }]
    return componentRenderer.get()?.renderTopNav?.(root, onSelect, 'menu-button')
        ?? renderNeutralNav(root, onSelect, 'menu-button')
}

const fireSelect = (container: MateuApp, handler: (e: CustomEvent) => void) => (item: MenuBarItem) =>
    handler.call(container, { detail: { value: item } } as unknown as CustomEvent)

/**
 * `@App(backLink = PARENT)`: "← Parent", the way back up OCI-style — to the nearest route above the
 * app's own (the listing a record master was opened from), labelled with that screen's title.
 */
export const renderBackLink = (metadata: App, container: MateuApp) =>
    metadata.backRoute ? html`
        <a href="${ifDefined(safeHref(metadata.backRoute))}" class="mateu-back-link"
           style="align-self: center; margin-left: 10px; white-space: nowrap; font-size: var(--lumo-font-size-s, .875rem);"
           @click="${(e: Event) => {
               e.preventDefault()
               leaveToRoute(container, metadata.backRoute!)
           }}">← ${metadata.backLabel ?? chromeText('back')}</a>` : nothing

/**
 * An icon-only button of the header's chrome. The active renderer draws it with its own design
 * system (the Vaadin adapter: a tertiary icon vaadin-button); otherwise it is a neutral <button>,
 * which takes the header's font (`font: inherit`, mateu-app's .app-chrome-icon-btn) and the
 * header's icon colour (--mateu-header-icon-color).
 */
export const renderHeaderIconButton = (button: HeaderIconButton) =>
    componentRenderer.get()?.renderHeaderIconButton?.(button) ?? html`
        <button class="app-chrome-icon-btn ${button.cssClasses ?? ''}" @click="${button.onClick}"
            title="${button.title ?? button.label}" aria-label="${button.label}"
            aria-pressed="${button.pressed === undefined ? nothing : String(button.pressed)}"
            aria-expanded="${button.expanded === undefined ? nothing : String(button.expanded)}"
            aria-controls="${button.controls ?? nothing}">
            ${icon(button.icon, 'width: var(--lumo-icon-size-m, 1.5rem); height: var(--lumo-icon-size-m, 1.5rem); color: currentColor;')}
        </button>`

/** The dark/light switch, when the app asks for it (@App(themeToggle)). Outline moon / sun. */
export const renderThemeToggle = (metadata: App, container: MateuApp) =>
    metadata.themeToggle ? renderHeaderIconButton({
        icon: container.isDark ? 'vaadin:sun-o' : 'vaadin:moon-o',
        label: chromeText(container.isDark ? 'lightMode' : 'darkMode'),
        cssClasses: 'mateu-theme-toggle',
        onClick: () => container.toggleTheme(),
    }) : nothing

/**
 * The "Compact view" switch (@App(densityToggle)), next to the theme toggle: pressed while the
 * app-wide density is compact; the choice is the user's (localStorage['mateu-density'], density.ts).
 */
export const renderDensityToggle = (metadata: App, container: MateuApp) =>
    metadata.densityToggle ? renderHeaderIconButton({
        icon: container.isCompact ? 'vaadin:grid-small' : 'vaadin:grid-big',
        label: chromeText('compactView'),
        pressed: !!container.isCompact,
        cssClasses: 'mateu-density-toggle',
        onClick: () => container.toggleDensity(),
    }) : nothing

/**
 * "Open on mobile" (@App(mobileQr)): the QR that adds this UI to the Mateu mobile app. The dialog
 * and the QR encoder are a lazy chunk — loaded on the first click, never on page load.
 */
export const renderMobileQrButton = (metadata: App, container: MateuApp) =>
    metadata.mobileQr ? renderHeaderIconButton({
        icon: 'vaadin:qrcode',
        label: chromeText('openOnMobile'),
        cssClasses: 'mateu-mobile-qr',
        onClick: () => {
            void import('@infra/ui/qr/mateu-mobile-qr-dialog.ts').then(({ openMobileQrDialog }) =>
                openMobileQrDialog({ appTitle: metadata.title, baseUrl: container.baseUrl ?? '' }))
        },
    }) : nothing

const leaveAndSignOut = () => {
    if (!dirtyGuard.confirmLeave(leaveAndSignOut)) return
    void signOut()
}

/**
 * "Sign out", when the BUILT-IN sign-in (infra/auth, the page's <meta name="mateu-auth">) holds a
 * session: it drops the tokens and ends the IdP's or the framework's session.
 */
export const renderSignOutButton = () =>
    signOutAvailable() ? renderHeaderIconButton({
        icon: 'vaadin:sign-out',
        label: chromeText('signOut'),
        cssClasses: 'mateu-sign-out',
        onClick: leaveAndSignOut,
    }) : nothing

/**
 * The signed-in user's menu (AppDto.user: avatar, name, Sign out inside it) — or, when the server
 * named nobody but the built-in sign-in holds a session, the bare Sign out icon.
 */
export const renderAccountControl = (metadata: App) => {
    switch (headerAccountControl(metadata.user, signOutAvailable())) {
        case 'menu': return html`<mateu-user-menu .user="${metadata.user}"></mateu-user-menu>`
        case 'signOut': return renderSignOutButton()
        default: return nothing
    }
}

/**
 * The agent's chat toggle: a header widget, not a FAB — the conversation icon, just before the app's
 * own widgets (the inbox bell…), shown only when the app declares the chat (sseUrl). It opens and
 * closes the chat panel on the content's left (see renderChat), and reads as pressed while it is open.
 */
export const renderChatToggle = (metadata: App, container: MateuApp) =>
    metadata.sseUrl ? renderHeaderIconButton({
        icon: 'vaadin:comments-o',
        label: chromeText('chat'),
        title: chromeText(container.chatOpen ? 'closeChat' : 'openChat'),
        pressed: !!container.chatOpen,
        cssClasses: 'mateu-chat-toggle' + (container.chatOpen ? ' mateu-chat-toggle--open' : ''),
        onClick: () => container.showHideIa(),
    }) : nothing

/** The header's widget zone: the chat toggle, the app's widgets, the context pickers and actions, the theme toggle. */
const renderHeaderWidgets = (metadata: App, container: MateuApp) => html`
    ${renderChatToggle(metadata, container)}
    <slot name="widgets"></slot>
    ${renderContextSelectors(metadata, container)}${renderMobileQrButton(metadata, container)}${renderThemeToggle(metadata, container)}${renderDensityToggle(metadata, container)}${renderAccountControl(metadata)}`

/**
 * Whether the header's widget zone has anything to show: the chat toggle, an authored widget (an
 * App child in slot "widgets"), a context picker / header action / notification bell / live header
 * value, the open-on-mobile QR button or the theme toggle — the same conditions the renderers above
 * draw them on. MENU_ON_TOP's band 1 holds only the logo and these, so without either it is an
 * empty 56px strip above the menu band and is not drawn.
 */
export const hasHeaderWidgets = (metadata: App, container: Pick<MateuApp, 'component'>): boolean =>
    !!metadata.sseUrl
    || !!metadata.themeToggle
    || !!metadata.densityToggle
    || signOutAvailable()
    || !!metadata.mobileQr
    || !!metadata.notificationsEnabled
    || !!metadata.offline
    || !!metadata.agentPush
    || (metadata.contextSelectors?.length ?? 0) > 0
    || (metadata.contextActions?.length ?? 0) > 0
    || (metadata.headerValues?.length ?? 0) > 0
    || ((container.component as { children?: { slot?: string }[] } | undefined)?.children ?? [])
        .some(child => child?.slot === 'widgets')

/**
 * With no logo and no more than the theme (and density) switch to hold, MENU_ON_TOP draws no band of
 * its own for them: the switch goes at the end of the line with the app's name.
 */
export const switchesInMenuBand = (metadata: App, container: Pick<MateuApp, 'component'>): boolean =>
    !metadata.logo && hasHeaderWidgets(metadata, container)
    && !hasHeaderWidgets({ ...metadata, themeToggle: false, densityToggle: false }, container)

/** MENU_ON_TOP's band 1 (logo on the start, widgets on the end) is drawn only when it holds either. */
export const showsMenuOnTopBand1 = (metadata: App, container: Pick<MateuApp, 'component'>): boolean =>
    !!metadata.logo || (hasHeaderWidgets(metadata, container) && !switchesInMenuBand(metadata, container))

/**
 * The agent's chat panel. It sits in the content row (.m-md), under the header, and mateu-app's
 * styles put it on the row's START: on a wide viewport it pushes the content aside, on a narrow one
 * it covers the content area — never the header.
 */
const renderChat = (metadata: App, container: MateuApp, appState: ComponentState, appData: ComponentData) =>
    metadata.sseUrl ? (requireElement('mateu-chat'), html`<mateu-chat slot="${container.chatOpen ? 'detail' : 'detail-hidden'}" sseurl="${metadata.sseUrl}" .label="${(metadata as { askLabel?: string }).askLabel}" .mcpUrl="${metadata.mcpUrl}" .uploadUrl="${metadata.uploadUrl}" .followLabel="${metadata.followLabel}" .followingLabel="${metadata.followingLabel}" .conversationsUrl="${metadata.conversationsUrl}" .menu="${metadata.menu}" .contextProvider="${() => ({ url: window.location.pathname + window.location.search, screenTitle: document.title, appState, appData, componentState: container.state, componentData: container.data })}" @navigation-requested="${container.updateRoute}" @close-requested="${container.showHideIa}"></mateu-chat>`) : nothing

export const filterMenu = (e: CustomEvent, container: MateuApp) => {
    if (container.filter != e.detail.value) {
        container.filter = e.detail.value
    }
}

/**
 * From a record of a @SplitCrud back to its list, in place: the list stays as it was (its page, its
 * filters, what was scrolled); only the address and the record's pane change. Asks first about
 * unsaved changes.
 */
export const backToSplitList = (container: MateuApp, listRoute: string | undefined) => {
    if (!dirtyGuard.confirmLeave(() => backToSplitList(container, listRoute))) return
    container.state = { ...container.state, _route: '' }
    container.dispatchEvent(new CustomEvent('route-changed', { detail: { route: listRoute }, bubbles: true, composed: true }))
}

export const chooseRouteForDetail = (state: ComponentState, container: MateuApp, metadata: App) => {
    const defaultRoute = chooseRoute(state, container, metadata)
    const consumedRoute = chooseConsumedRoute(container, metadata)
    if (defaultRoute == 'list' || defaultRoute == consumedRoute) {
        return 'new'
    }
    return defaultRoute
}

export const chooseRoute = (state: ComponentState, container: MateuApp, metadata: App) => {
    const route = state?._route as string | undefined
    if (route != undefined && (route === '' || route.startsWith('/'))) {
        // Preserve any query-string markers from homeRoute (e.g. _embeddedMediator=1,
        // _inline=1) so they keep travelling on every request as the orchestrator
        // navigates internally via setRouteTo.
        const homeRoute = metadata.homeRoute ?? ''
        const queryIdx = homeRoute.indexOf('?')
        const homeQuery = queryIdx >= 0 ? homeRoute.substring(queryIdx + 1) : ''
        const baseRoute = chooseConsumedRoute(container, metadata) + route
        if (!homeQuery) return baseRoute
        const separator = baseRoute.indexOf('?') >= 0 ? '&' : '?'
        return baseRoute + separator + homeQuery
    }
    if (container.selectedRoute) {
        return container.selectedRoute
    }
    return metadata.homeRoute
}
export const chooseConsumedRoute = (container: MateuApp, metadata: App) => {
    if (container.selectedRoute) {
        return container.selectedConsumedRoute??metadata.route // la ruta consumida es la de la app
    }
    return metadata.homeConsumedRoute
}
export const chooseBaseUrl = (container: MateuApp, metadata: App) => contentBaseUrl(container, metadata)
export const chooseAppServerSideType = (container: MateuApp, metadata: App) => contentServerSideType(container, metadata)
export const chooseUriPrefix = (container: MateuApp, metadata: App) => {
    if (container.selectedRoute) {
        return container.selectedUriPrefix
    }
    return metadata.homeUriPrefix
}

/**
 * A STABLE id for the content mateu-ux, derived from the app's route identity (consumed route +
 * server-side type) instead of {@code container.id} — which is a fresh uuid on every render/remount.
 * On Vaadin the app shell REMOUNTS on navigation (each incarnation had a new container.id), so a
 * uuid-based id meant an in-flight route load / search response targeted the previous, now-dead ux
 * and was dropped by applyFragment — the bug where a CRUD showed no initial rows and the page flipped
 * to edge-to-edge (the bare shell) until you re-ran a search. A deterministic route-derived id makes
 * successive incarnations of the same page reuse the same id, so those responses still land. Mirrors
 * the same fix the DS-native shells carried.
 */
export const contentUxId = (container: MateuApp, metadata: App): string => {
    const identity =
        (chooseConsumedRoute(container, metadata) || 'root')
        + '|' + (chooseAppServerSideType(container, metadata) ?? '')
    return 'ux_' + identity.replace(/[^a-zA-Z0-9]/g, '_')
}

/**
 * HAMBURGER_SECTIONS' hamburger: one more of the header's icon buttons (renderHeaderIconButton — the
 * Vaadin adapter's tertiary icon vaadin-button), in the same thin-stroke glyph size and colour as the
 * chat, bell and theme toggles, not a heavier glyph of its own. Lumo's thin `menu` turns into its
 * `cross` while the sections are open, as Redwood's hamburger does.
 */
export const renderSectionsToggle = (container: MateuApp) => renderHeaderIconButton({
    icon: container.sectionsOpen ? 'lumo:cross' : 'lumo:menu',
    label: chromeText('sections'),
    expanded: !!container.sectionsOpen,
    controls: 'mateu-sections-panel',
    cssClasses: 'mateu-sections-toggle' + (container.sectionsOpen ? ' mateu-sections-toggle--open' : ''),
    onClick: () => { container.sectionsOpen = !container.sectionsOpen },
})

/**
 * HAMBURGER_SECTIONS' panel: the sections, the menu's first level and nothing below it. It opens
 * over the content from the hamburger (band 1) and closes on choosing one, on the scrim or on
 * Escape. The section on screen is marked; one whose remote did not answer is dimmed and says why,
 * and choosing it asks the remote again (selectSection).
 */
const renderSectionsPanel = (menu: MenuOption[], active: MenuOption | undefined, container: MateuApp) => container.sectionsOpen ? html`
    <div class="mateu-sections-scrim" @click="${() => { container.sectionsOpen = false }}"></div>
    <nav class="mateu-sections-panel" id="mateu-sections-panel" aria-label="${chromeText('sections')}"
         @keydown="${(e: KeyboardEvent) => { if (e.key === 'Escape') container.sectionsOpen = false }}">
        ${menu.filter(section => !section.separator && section.visible !== false).map(section => html`
            <button class="mateu-section-link ${section === active ? 'mateu-section-link--active' : ''} ${section.unavailable ? 'mateu-nav-unavailable' : ''}"
                    aria-current="${section === active ? 'page' : nothing}"
                    title="${section.unavailable ? (section.description ?? nothing) : nothing}"
                    @click="${() => container.selectSection(section)}">
                ${section.icon ? icon(section.icon, 'width: var(--lumo-icon-size-s, 1.125rem); height: var(--lumo-icon-size-s, 1.125rem); flex-shrink: 0;') : nothing}
                <span>${section.label}</span>
            </button>`)}
    </nav>` : nothing

/**
 * HAMBURGER_SECTIONS' band 2: the section on screen — its name, which goes to its home — and its
 * entries (the menu's second level) as the menu bar, a group of them as a dropdown (the third
 * level). A remote section that has not answered yet shows its name alone: the shell knows it from
 * the route's prefix before the remote says what is in it. With no section on screen (the home)
 * the band has nothing to show and folds away, animated (mateu-app: .mateu-section-band--empty).
 */
const renderSectionBand = (active: MenuOption | undefined, container: MateuApp) => {
    if (!active) return nothing
    const onSelect = fireSelect(container, container.itemSelected)
    const items = isMount(active) ? [] : container.mapItems(active.submenus ?? [], '')
    return html`
        <button type="button" class="mateu-app-band-title mateu-section-title"
           @click="${() => container.selectSection(active)}">${active.label}</button>
        ${items.length > 0
            ? renderTopBar(items, onSelect, 'menu-on-top sections-band')
            : nothing}`
}

export const renderApp = (container: MateuApp, metadata: App, _baseUrl: string | undefined, _state: ComponentState, _data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    // a server may leave out an empty list (the wire's "absent == default")
    if (!metadata.menu) metadata = { ...metadata, menu: [] }

    // The variant is the app's own. A shell fronting remote menus used to be forced to MENU_ON_TOP
    // here (and again by completeMenu once the menus arrived): flipping branches later re-created
    // the content <mateu-ux>. The menu completion no longer touches the variant, so the first frame's
    // is the final one; the server's AUTO picks MENU_ON_TOP for such a shell, as before.

    // Stable content-ux id (see contentUxId): reused across shell remounts so in-flight load/search
    // responses are not orphaned.
    const cuid = contentUxId(container, metadata)
    // Every content ux below carries data-content-view: the view the app renders as its content is
    // the one that owns the aside channel its FABs sit in (layout/fabRail.ts).

    // Chromeless: no header, no menu — the content fills the viewport and the command-center FAB is
    // the only navigation. "Prescindir de la barra de aplicación" for a clean, focused UI.
    if (metadata.chromeless) {
        return html`
            <div class="app chromeless">
                <div role="main" class="${'app-content' + contentPaddingClass(container)}" style="height: 100%;">
                    <div class="m-md">
                        <div class="m-scroll" style="height: 100%;">
                            <mateu-api-caller>
                                <mateu-ux
                                        data-content-view
                                        route="${chooseRoute(_state, container, metadata)}"
                                        id="${cuid}"
                                        baseUrl="${chooseBaseUrl(container, metadata)}"
                                        consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                        serverSideType="${chooseAppServerSideType(container, metadata)}"
                                        uriPrefix="${chooseUriPrefix(container, metadata)}"
                                        style="width: 100%;"
                                        .appState="${appState}"
                                        .appData="${appData}"
                                        instant="${container.instant}"
                                        @navigation-requested="${container.updateRoute}"
                                ></mateu-ux>
                            </mateu-api-caller>
                        </div>
                        ${renderChat(metadata, container, appState, appData)}
                    </div>
                </div>
                <slot></slot>
            </div>
        `
    }

    const items = container.mapItems(metadata.menu, container.filter?.toLowerCase()??'')

    const _splitConsumedRoute = chooseConsumedRoute(container, metadata)
    const _splitDetailRoute = chooseRouteForDetail(_state, container, metadata)
    const _splitDetailId = (_splitDetailRoute && _splitDetailRoute !== 'new' && _splitDetailRoute.startsWith(_splitConsumedRoute + '/'))
        ? _splitDetailRoute.substring(_splitConsumedRoute.length + 1).split('/')[0]
        : undefined

    // The app's FABs take the rail's column from its lowest slot. The agent's chat is not a FAB: its
    // toggle is a header widget (renderChatToggle) and its panel opens on the content's left.

    return html`
                    ${metadata.variant == AppVariant.MEDIATOR?html`

                        ${metadata.layout == 'SPLIT'?html`
                            <mateu-split-stack class="m-md" ?record="${_splitDetailRoute !== 'new'}"
                                    .listRoute="${_splitConsumedRoute}"
                                    @split-back="${() => backToSplitList(container, _splitConsumedRoute)}"
                                    @split-moved="${(e: CustomEvent) => { container.state = { ...container.state, _route: e.detail.route } }}">
                                <mateu-api-caller data-split-list-pane>
                                    <div style="display: block; width: calc(100% - 1rem);">
                                    <mateu-ux
                                            data-content-view
                                            data-split-list
                                            route="${chooseConsumedRoute(container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${{...appState, _splitDetailId}}"
                                            .appData="${appData}"
                                            instant="${_splitConsumedRoute}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                    </div>
                                </mateu-api-caller>
                                <mateu-api-caller slot="detail">
                                    <div style="padding-left: 1rem; width: calc(100% - 1rem);">
                                    <mateu-ux
                                            data-content-view
                                            route="${_splitDetailRoute}"
                                            id="${cuid}_detail"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                    </div>
                                </mateu-api-caller>

                            </mateu-split-stack>
                        `:lazyWhen(isLazyRoute(metadata.homeRoute), () => html`
                            <mateu-api-caller>
                                <mateu-ux
                                        data-content-view
                                        route="${chooseRoute(_state, container, metadata)}"
                                        id="${cuid}"
                                        baseUrl="${chooseBaseUrl(container, metadata)}"
                                        consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                        serverSideType="${chooseAppServerSideType(container, metadata)}"
                                        uriPrefix="${chooseUriPrefix(container, metadata)}"
                                        style="width: 100%;"
                                        .appState="${appState}"
                                        .appData="${appData}"
                                        .initialState="${_state}"
                                        instant="${container.instant}"
                                        @navigation-requested="${container.updateRoute}"
                                ></mateu-ux>
                            </mateu-api-caller>
                        `)}
                        
`:nothing}
            ${metadata.variant == AppVariant.HAMBURGER_MENU?html`
                <div class="${hamburgerShellClass(metadata, container)}" style="${metadata?.style}">
                    <header class="app-navbar">
                        <button type="button" class="drawer-toggle mateu-left-menu-toggle" title="${chromeText('menu')}" aria-label="${chromeText('menu')}"
                                aria-controls="mateu-left-menu" aria-expanded="${String(container.narrowShell ? container.leftMenuOpen : isDrawerOpen(metadata, container))}"
                                @click="${() => container.toggleDrawer(isDrawerOpen(metadata, container))}">
                            ${icon('vaadin:menu')}
                        </button>
                        <h2 style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; margin: 0 .5rem;">${metadata.title}</h2><p style="margin: 0;">${metadata.subtitle}</p>
                        <div class="m-hl" style="margin-left: auto; align-items: center;">
                            ${renderHeaderWidgets(metadata, container)}
                        </div>
                    </header>
                    ${renderLeftMenuBackdrop(container)}
                    <div class="app-body">
                        <aside id="mateu-left-menu" class="app-drawer p-s" @navigation-requested="${container.updateRoute}">
                            ${metadata.menu && metadata.totalMenuOptions > 10?html`
                                <div style="position: sticky; top: 0; z-index: 2; background: var(--lumo-base-color); padding: .25rem 0 .5rem;">
                                    <input class="drawer-search" placeholder="${chromeText('searchMenu')}" aria-label="${chromeText('searchMenu')}" style="width: calc(100% - 20px); margin: 0 10px;"
                                           @input="${(e: any) => filterMenu({ detail: { value: e.target.value } } as CustomEvent, container)}">
                                </div>
                                `:nothing}
                            <nav class="side-nav">
                                ${container.renderSideNav(items, undefined)}
                            </nav>
                        </aside>
                        <div role="main" class="${'app-content' + contentPaddingClass(container)}" style="flex: 1; min-width: 0;">
                            <div class="m-md">
                                <div class="m-scroll" style="height: 100%;">
                                    <mateu-api-caller>
                                        <mateu-ux
                                                data-content-view
                                                route="${chooseRoute(_state, container, metadata)}"
                                                id="${cuid}"
                                                baseUrl="${chooseBaseUrl(container, metadata)}"
                                                consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                                serverSideType="${chooseAppServerSideType(container, metadata)}"
                                                uriPrefix="${chooseUriPrefix(container, metadata)}"
                                                style="width: 100%;"
                                                .appState="${appState}"
                                                .appData="${appData}"
                                                instant="${container.instant}"
                                                @navigation-requested="${container.updateRoute}"
                                        ></mateu-ux>
                                    </mateu-api-caller>
                                </div>
                                ${renderChat(metadata, container, appState, appData)}
                            </div>
                        </div>
                    </div>
                </div>

            `:nothing}
            
            ${metadata.variant == AppVariant.MENU_ON_TOP?html`
                <div class="m-vl" style="width: 100%; height: 100vh; overflow: hidden;">
                    <!-- TWO BANDS, like the Redwood header: band 1 = the logo on the left and the
                         widgets on the right; band 2 = the app's title, then its menu as a horizontal
                         bar. A narrow viewport folds the menu into a ☰ button next to the title.
                         Band 1 is drawn only when there is a logo or a widget to put in it. -->
                    ${showsMenuOnTopBand1(metadata, container) ? html`<div class="m-hl mateu-app-band1"
                            style="width: 100%; height: 3.5rem; flex-shrink: 0; align-items: center; background-color: var(--lumo-base-color);"
                            @navigation-requested="${container.updateRoute}">
                    <div class="${HEADER_ROW_CLASS}" style="${HEADER_ROW}" theme="spacing">
                        <button type="button" @click="${() => container.goHome()}" class="mateu-app-brand" aria-label="${metadata.title || chromeText('home')}" style="text-decoration: none; color: inherit;">
                        ${renderBrand({ ...metadata, title: '' }, false)}
                        </button>
                        <div class="m-hl mateu-app-widgets" style="margin-left: auto; align-items: center;">
                            ${renderHeaderWidgets(metadata, container)}
                        </div>
                    </div>
                    </div>` : nothing}
                    <nav class="mateu-app-band2" aria-label="${metadata.title || chromeText('menu')}"
                            @navigation-requested="${container.updateRoute}">
                        <div class="mateu-app-menu-button">
                            ${renderMenuButton(items, fireSelect(container, container.itemSelected))}
                        </div>
                        ${metadata.title ? html`<button type="button" @click="${() => container.goHome()}" class="mateu-app-band-title">${metadata.title}</button>` : nothing}
                        ${(() => {
                            const onSelect = fireSelect(container, container.itemSelected)
                            // The active renderer may supply its own chrome menu (the Vaadin adapter
                            // returns a <vaadin-menu-bar>); otherwise fall back to the neutral strip.
                            return renderTopBar(items, onSelect, 'menu-on-top menu-band')
                        })()}
                        ${switchesInMenuBand(metadata, container) ? html`<div class="m-hl mateu-app-widgets" style="margin-left: auto; align-items: center;">
                            ${renderHeaderWidgets(metadata, container)}
                        </div>` : nothing}
                    </nav>
                    <div style="flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; width: 100%;">
                        <div class="m-md">
                            <div role="main" class="m-scroll mateu-content-gutter" style="height: 100%;">
                                <mateu-api-caller>
                                    <mateu-ux
                                            data-content-view
                                            route="${chooseRoute(_state, container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                </mateu-api-caller>
                            </div>
                            ${renderChat(metadata, container, appState, appData)}
                        </div>
                    </div>
                </div>

            `:nothing}

            ${metadata.variant == AppVariant.HAMBURGER_SECTIONS?(() => {
                // Opera Cloud's navigation: band 1 = the hamburger, the brand and the widgets; the
                // hamburger opens the SECTIONS (the menu's first level); band 2 = the section on
                // screen and its entries. The section comes from the route and the same tree as the
                // breadcrumbs, so it is known on a cold load before a remote section has answered.
                const active = container.activeSectionOf(metadata.menu)
                return html`
                <div class="m-vl mateu-sections-shell" style="width: 100%; height: 100vh; overflow: hidden; position: relative;">
                    <div class="m-hl mateu-app-band1"
                            style="width: 100%; height: 3.5rem; flex-shrink: 0; align-items: center; background-color: var(--lumo-base-color);"
                            @navigation-requested="${container.updateRoute}">
                    <div class="${HEADER_ROW_CLASS}" style="${HEADER_ROW}" theme="spacing">
                        ${renderSectionsToggle(container)}
                        <button type="button" @click="${() => { container.sectionsOpen = false; container.goHome() }}" class="mateu-app-brand" aria-label="${metadata.title || chromeText('home')}" style="text-decoration: none; color: inherit;">
                        ${renderBrand(metadata, false)}
                        </button>
                        <div class="m-hl mateu-app-widgets" style="margin-left: auto; align-items: center;">
                            ${renderHeaderWidgets(metadata, container)}
                        </div>
                    </div>
                    </div>
                    <nav class="mateu-app-band2 mateu-section-band ${active ? '' : 'mateu-section-band--empty'}"
                            aria-label="${active?.label || metadata.title || chromeText('menu')}" ?inert="${!active}"
                            @navigation-requested="${container.updateRoute}">
                        ${renderSectionBand(active, container)}
                    </nav>
                    ${renderSectionsPanel(metadata.menu ?? [], active, container)}
                    <div style="flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; width: 100%;">
                        <div class="m-md">
                            <div role="main" class="m-scroll mateu-content-gutter" style="height: 100%;">
                                <mateu-api-caller>
                                    <mateu-ux
                                            data-content-view
                                            route="${chooseRoute(_state, container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                </mateu-api-caller>
                            </div>
                            ${renderChat(metadata, container, appState, appData)}
                        </div>
                    </div>
                </div>
            `})():nothing}

            ${metadata.variant == AppVariant.TILES?html`
                <div class="m-vl" style="width: 100%; height: 100vh; overflow: hidden;">
                    <div class="m-hl"
                            style="width: 100%; height: 4rem; flex-shrink: 0; align-items: center; border-bottom: 1px solid var(--lumo-disabled-text-color); background-color: var(--lumo-base-color);"
                            @navigation-requested="${container.updateRoute}">
                    <div class="${HEADER_ROW_CLASS}" style="${HEADER_ROW}" theme="spacing">
                        <button type="button" @click="${() => { container.goHome(); container.tilesMenuOption = null; }}" class="mateu-app-brand" aria-label="${metadata.title || chromeText('home')}" style="text-decoration: none; color: inherit;">
                        ${renderBrand(metadata)}
                        </button>
                        ${renderNeutralNav(container.mapItemsForTiles(metadata.menu), fireSelect(container, container.itemSelectedTiles), 'menu-on-top')}
                        <div class="m-hl mateu-app-widgets" style="margin-left: auto; align-items: center;">
                            ${renderHeaderWidgets(metadata, container)}
                        </div>
                    </div>
                    </div>
                    <div style="flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; box-sizing: border-box; width: 100%;">
                        ${container.tilesMenuOption ? container.renderTilesHub(container.tilesMenuOption) : html`
                        <div class="m-md">
                            <div role="main" class="m-scroll" style="height: 100%;">
                                <mateu-api-caller>
                                    <mateu-ux
                                            data-content-view
                                            route="${chooseRoute(_state, container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                </mateu-api-caller>
                            </div>
                            ${renderChat(metadata, container, appState, appData)}
                        </div>
                        `}
                    </div>
                </div>
            `:nothing}

            ${metadata.variant == AppVariant.RAIL?html`
                <div class="${leftShellClass(container)}" style="display: flex; gap: 0; width: 100%; height: 100vh; overflow: hidden;">
                    ${renderLeftMenuBar(metadata, container)}
                    <div id="mateu-left-menu" class="mateu-app-left-menu mateu-rail-menu">
                        ${container.renderRail(metadata.menu)}
                        ${container.railOpenOption ? container.renderRailSubPanel(container.railOpenOption) : nothing}
                    </div>
                    <div class="mateu-rail-content" style="flex: 1; min-width: 0; min-height: 0; overflow: hidden; box-sizing: border-box; background-color: var(--lumo-contrast-10pct);">
                        <div class="m-md">
                            <div role="main" class="m-scroll" style="height: 100%;">
                                <mateu-api-caller>
                                    <mateu-ux
                                            data-content-view
                                            route="${chooseRoute(_state, container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                </mateu-api-caller>
                            </div>
                            ${renderChat(metadata, container, appState, appData)}
                        </div>
                    </div>
                </div>
            `:nothing}

            ${metadata.variant == AppVariant.MENU_ON_LEFT?html`

                <div class="${leftShellClass(container)}">
                    ${renderLeftMenuBackdrop(container)}
                    <div id="mateu-left-menu" class="m-scroll mateu-app-left-menu" style="width: 16em; border-right: 2px solid var(--lumo-contrast-5pct);">
                        <div class="m-vl"
                                @navigation-requested="${container.updateRoute}">
                            ${showsLeftMenuBrand(metadata)?html`
                            <button type="button" @click="${() => container.goHome()}" class="mateu-app-brand mateu-left-menu-brand" aria-label="${metadata.title || chromeText('home')}" style="text-decoration: none; color: inherit; display: flex; align-items: center; min-height: 3.4rem; box-sizing: border-box; padding: 0; margin-bottom: var(--lumo-space-s, 0.5rem); border-bottom: 1px solid var(--lumo-contrast-10pct);">
                            ${renderBrand(metadata)}
                            </button>`:nothing}
                            ${metadata.menu.map(option => container.renderOptionOnLeftMenu(option))}
                        </div>
                    </div>
                    <div class="mateu-left-main">
                    ${renderLeftHeader(metadata, container)}
                    <div role="main" class="${'app-content' + contentPaddingClass(container)}">
                        <div class="m-md">
                            <div class="m-scroll" style="height: 100%;">
                                <mateu-api-caller>
                                    <mateu-ux
                                            data-content-view
                                            route="${chooseRoute(_state, container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%; padding: 1em; box-sizing: border-box;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                </mateu-api-caller>
                            </div>
                            ${renderChat(metadata, container, appState, appData)}
                        </div>
                    </div>
                    </div>
                </div>


            `:nothing}

            ${metadata.variant == AppVariant.TABS?html`
                <!--
                
                box-shadow: inset 0 -1px 0 0 var(--lumo-contrast-10pct);
                
                -->
                
                <div>
                    <div>
                        <div class="${HEADER_ROW_CLASS} mateu-app-header--tabs ${(metadata.menu?.length ?? 0) < 2 ? 'mateu-app-header--no-tabs' : ''}"
                                style="width: 100%; ${HEADER_ROW} border-bottom: 1px solid var(--lumo-contrast-10pct);" 
                                theme="spacing"
                                @navigation-requested="${container.updateRoute}">
                            ${renderBackLink(metadata, container)}
                            <button type="button" @click="${() => container.goHome()}" class="mateu-app-brand" aria-label="${metadata.title || chromeText('home')}" style="text-decoration: none; color: inherit;">
                            ${renderBrand(metadata)}
                            </button>
                            <nav class="mateu-tabs ${container.component?.cssClasses ?? ''}" style="flex-grow: 1; min-width: 0; margin-left: 1.5rem;"
                                 role="${(metadata.menu?.length ?? 0) < 2 ? nothing : 'tablist'}">
                                ${(metadata.menu?.length ?? 0) < 2 ? nothing : metadata.menu.map((option, i) => html`
                                <button type="button" role="tab"
                                        aria-selected="${i === container.getSelectedIndex(metadata.menu) ? 'true' : 'false'}"
                                        class="mateu-tab ${i === container.getSelectedIndex(metadata.menu) ? 'mateu-tab--active' : ''}"
                                        @click="${() => container.selectRoute(option.consumedRoute, option.route, option.actionId, option.baseUrl, option.serverSideType, option.uriPrefix, option.rules)}"
                                >${menuIcon(option.icon)}${option.label}</button>`)}
                            </nav>
                            <div class="m-hl mateu-app-widgets" style="align-items: center;">
                                ${renderHeaderWidgets(metadata, container)}
                            </div>
                        </div>
                    </div>
                    <div role="main" class="${'app-content' + contentPaddingClass(container)}">
                        <div class="m-md">
                            <div class="m-scroll" style="height: 100%;">
                                <mateu-api-caller>
                                    <mateu-ux
                                            data-content-view
                                            route="${chooseRoute(_state, container, metadata)}"
                                            id="${cuid}"
                                            baseUrl="${chooseBaseUrl(container, metadata)}"
                                            consumedRoute="${chooseConsumedRoute(container, metadata)}"
                                            serverSideType="${chooseAppServerSideType(container, metadata)}"
                                            uriPrefix="${chooseUriPrefix(container, metadata)}"
                                            style="width: 100%;"
                                            .appState="${appState}"
                                            .appData="${appData}"
                                            instant="${container.instant}"
                                            @navigation-requested="${container.updateRoute}"
                                    ></mateu-ux>
                                </mateu-api-caller>
                            </div>
                            ${renderChat(metadata, container, appState, appData)}
                        </div>
                    </div>
                </div>
            
            `:nothing}

            ${metadata.fabs?.map((fab, idx) => html`
                <button class="app-fab" style="${fabPosition(idx)}" ${onFabRail('shell', idx)} aria-label="${fab.label}"
                    @click="${() => { void runAppFab(metadata, container, fab.actionId) }}"
                    title="${fab.label}">
                    ${icon(fab.icon)}
                </button>
            `)}
            ${container.renderCommandPalette()}
            <slot></slot>
       `
}

/** The content area's gutter: every page has the shell's — a @Compact one too —; only an edgeToEdge
 *  @Compact page drops it (its rows run to the edges). */
const contentPaddingClass = (container: { pageCompact?: boolean, pageEdge?: boolean }): string =>
    container.pageCompact && container.pageEdge ? ' no-padding' : ''
