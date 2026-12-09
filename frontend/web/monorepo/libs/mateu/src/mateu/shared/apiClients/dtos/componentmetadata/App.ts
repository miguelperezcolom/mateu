import type RestSourceEntry from './RestSourceEntry.ts'
import type RestDataSource from "@mateu/shared/apiClients/dtos/componentmetadata/RestDataSource";
import type Component from "@mateu/shared/apiClients/dtos/Component";
import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";
import MenuOption from "@mateu/shared/apiClients/dtos/componentmetadata/MenuOption";
import { AppVariant } from "@mateu/shared/apiClients/dtos/componentmetadata/AppVariant";
import Fab from "@mateu/shared/apiClients/dtos/componentmetadata/Fab";
import AppContextSelector from "./AppContextSelector.ts"
import AppHeaderAction from "@mateu/shared/apiClients/dtos/componentmetadata/AppHeaderAction.ts";
import type Action from "@mateu/shared/apiClients/dtos/componentmetadata/Action.ts";
import type { AppShortcut, HeaderValue, IdleSession } from "@mateu/shared/apiClients/dtos/componentmetadata/AppShellExtras.ts";

export default interface App extends ComponentMetadata {

    route: string
    variant: AppVariant
    layout: string
    title: string | undefined
    subtitle: string | undefined
    logo: string | undefined
    favicon: string | undefined
    menu: MenuOption[]
    // Client-side only, set by the remote-menu completion (ConnectedElement.completeMenu): the
    // whole navigation tree — the remote sections merged in, the hidden ones (visible: false)
    // kept — for what reads the menu rather than draws it (breadcrumbs, the active section).
    // `menu` is what the renderers draw: the same tree without the hidden entries.
    navMenu?: MenuOption[]
    totalMenuOptions: number
    homeRoute: string
    homeBaseUrl: string
    homeServerSideType: string
    homeUriPrefix: string
    homeConsumedRoute: string
    style: string | undefined
    cssClasses: string | undefined
    drawerClosed: boolean
    initialRoute: string
    serverSideType: string
    uriPrefix: string
    baseUrl: string
    sseUrl: string | undefined
    mcpUrl: string | undefined
    uploadUrl: string | undefined
    /** @AI(followLabel) / YAML ai.followLabel: the Follow mode button's text while off; absent = the renderer's own */
    followLabel?: string
    /** @AI(followingLabel) / YAML ai.followingLabel: its text while on; absent = the renderer's own */
    followingLabel?: string
    /** @AI(conversations) / YAML ai.conversations: where the agent keeps the user's conversations; absent = none */
    conversationsUrl?: string
    fabs: Fab[] | undefined
    themeToggle: boolean
    /** @App(density) / YAML AppShell.density: `"compact"` = the whole app condensed; absent = ordinary (density.ts) */
    density?: 'compact' | null
    /** @App(densityToggle): the user's "Compact view" switch beside the theme toggle */
    densityToggle?: boolean
    /** @App(defaultColorScheme) / YAML defaultColorScheme: 'light' | 'dark'; absent = the device decides (colorScheme.ts) */
    defaultColorScheme?: string
    contextSelectors: AppContextSelector[] | undefined
    contextActions: AppHeaderAction[] | undefined
    rootRoute: string | undefined
    notificationsEnabled?: boolean
    /** The app has offline data the caller may hold (AppDto.offline): its pages work without a connection. */
    offline?: boolean
    /** @App(osNotifications): the app opts in to OS-level notifications (osNotifications.ts) */
    osNotifications?: boolean
    globalSearchEnabled?: boolean
    /** Live UI push is on (mateu.mcp.push.enabled): the UI opens its agent channel (`_agent-channel`)
     *  and the header offers "Connect AI" (`_agent-pair` / `_agent-unpair`). */
    agentPush?: boolean
    /** A data-authored shell's inbox (`notifications.source`): listed from this REST source instead
     *  of the `_notifications-list` action of a NotificationsSupplier class. */
    notificationsSource?: RestDataSource | null
    /** …and its "mark as read" call (`notifications.markRead`), with ${state.ids}/${state.id}/${state.all}. */
    notificationsReadSource?: RestDataSource | null
    /** A data-authored shell's palette search (`globalSearch.source`), with ${state.searchText}. */
    globalSearchSource?: RestDataSource | null
    commandCenterEnabled?: boolean
    chromeless?: boolean
    /** @App(accessKeys): holding Alt shows a key next to every visible button and tab */
    accessKeys?: boolean
    /** @App(mobileQr): the header offers "Open on mobile" — the QR that adds this UI to the Mateu mobile app */
    mobileQr?: boolean
    /** The UI language (BCP 47) the server's Translator chose; absent = the browser's. Set on <html lang>. */
    locale?: string
    /** `@NoBreadcrumbs` on the shell: no automatic breadcrumb trail on its pages. */
    noBreadcrumbs?: boolean
    /** @App(askLabel): the brand of the shell's "ask" entry; absent = the renderer's own */
    askLabel?: string
    /** @App(askIcon): its icon (an initial, an image or an icon name); absent = the renderer's own */
    askIcon?: string
    /** @App(accentColor): the app's brand accent, a CSS colour (not the primary colour); absent = none */
    accentColor?: string
    /** @App(pageWidth) / YAML `AppShell.pageWidth`: the width (fixed|fullWidth|edgeToEdge) of every
     * page that declares none, before the renderer infers one; absent = the inference decides. */
    pageWidth?: string

    /** @App(backLink = PARENT): the route and label of the "← Parent" link (else undefined). */
    backRoute?: string

    backLabel?: string
    /** The app's REST source catalogue: every named endpoint its screens reference, declared once.
     * App-wide configuration, so it arrives with the shell rather than on every response. */
    restSources?: RestSourceEntry[] | undefined

    /** The app's business-component catalogue (coherence-plan #13): every named composition its
     * screens reference by `ComponentRef`, already mapped to the wire. App-wide; it is what lets a
     * reference resolve in the browser (or the client-side expander) with no backend. */
    components?: { name: string; component: Component }[] | undefined

    /** The app's app-scope data source: the shell fetches it ONCE on boot into the app-data store,
     * shared across routes (declared by a mount's root route `appData` in routes.yaml). */
    appDataSource?: RestDataSource | undefined

    /** Capability tokens this app REQUIRES from whatever renderer/shell hosts it (see
     * infra/capabilities). The shell compares them against what this build PROVIDES and reports what
     * is missing instead of rendering a broken screen — compatibility by capability, not by version. */
    requiredCapabilities?: string[] | undefined

    /** The shell's declared FLOWS (`actions:` on a `type: AppShell`, `AppShell.actions` in code),
     * each with its steps lowered to `commands`. A menu leaf whose RunAction rule names one runs
     * those commands in the browser — no server round-trip (see infra/ui/shellFlows.ts). */
    actions?: Action[] | undefined
    /** True when the server runs in SAMPLE mode (`mateu.sources.mock=true`): REST sources carrying
     * sample data answer with it, on the direct leg (browser) as on the proxied one. */
    mockSources?: boolean | null

    /** The app's ACTION catalogue (`specs/ui/actions.yaml`, any `type: Actions` file,
     * `ActionCatalogSupplier` beans): named client-runnable actions, lowered like `actions`. An id the
     * owner (page or shell) does not declare resolves here before going to the server (see
     * infra/ui/actionCatalogue.ts). */
    actionCatalogue?: Action[] | undefined

    /** App-wide keyboard shortcuts and quick-launch codes (`@AppShortcut`, `shortcuts:`). */
    shortcuts?: AppShortcut[] | undefined

    /** Live values on the header (`HeaderValuesSupplier`, `headerValues:`); UpdateHeaderValue changes them. */
    headerValues?: HeaderValue[] | undefined

    /** `@App(liveUpdates)`: one app event stream per browser carries header-value changes. */
    liveUpdates?: boolean

    /** `@App(presence)`: record pages tell who else has the same record open and who edits it (presence.ts). */
    presence?: boolean
    /** `@App(webMcp)`: in a browser with WebMCP the page offers the browser's agent tools (webMcpHost.ts). Experimental. */
    webMcp?: boolean
    /** The caller's saved listing views are kept on the server (`_saved-views-*`); else in the browser. */
    savedViewsOnServer?: boolean
    /** The signed-in user, for the header's user menu (null/absent for an anonymous caller). Display only. */
    user?: { name: string, email?: string, picture?: string }

    /** `@App(idleTimeoutMinutes)`: the idle-session warning; absent = off. */
    idleSession?: IdleSession | null

}
