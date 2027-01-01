import type App from '@mateu/shared/apiClients/dtos/componentmetadata/App.ts'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import type { AppShortcut } from '@mateu/shared/apiClients/dtos/componentmetadata/AppShellExtras.ts'
import { appShortcutFor, isHelpKey, isTypingTarget } from '@infra/ui/appShortcuts.ts'
import { forgetDetachedHeaderScopes, installHeaderValuesWatcher, seedHeaderValues } from '@infra/ui/headerValues.ts'
import { syncLiveUpdates } from '@infra/ui/liveUpdates.ts'
import { syncPresence } from '@infra/presence/presence.ts'
import { syncSavedViews } from '@infra/savedViewsServer.ts'
import { syncAgentChannel } from '@infra/ui/agentChannel.ts'
import { dispatchAppHeaderAction } from '@infra/ui/renderers/appHeaderActions.ts'
import { navigateToRoute } from '@infra/ui/rowRoute.ts'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import type { MateuShortcutsHelp } from '@infra/ui/mateu-shortcuts-help.ts'
import type { MateuIdleWarning } from '@infra/ui/mateu-idle-warning.ts'
import '@infra/ui/mateu-shortcuts-help.ts'
import { setTaskCenterHost } from '@infra/progress/taskCenterMount.ts'
import { inboxStore } from '@infra/notify/inboxStore.ts'
import { notify } from '@application/Notifier.ts'
import { syncOsNotifications } from '@infra/notify/osNotifications.ts'
import '@infra/ui/mateu-idle-warning.ts'

/**
 * The app-level extras of the E2 patterns, wired from ONE place — the shell's `updated()` — like the
 * command center (commandCenterMount.ts):
 *
 * - app-wide shortcuts (`@AppShortcut`) + the `?` overlay (mateu-shortcuts-help), on a WINDOW
 *   listener so a screen's own shortcut, handled on document first, wins;
 * - live header values: the store is seeded from the shell and follows the other tabs; the event
 *   stream runs when the app asks for it (liveUpdates.ts);
 * - the idle-session warning (mateu-idle-warning), mounted when the app configures one;
 * - the live UI push channel (`agentPush`): this tab's stream of what an agent sends it (agentChannel.ts).
 * - WebMCP (`webMcp`): tools for the browser's own agent (webMcpHost.ts).
 *
 * Document-wide singletons: nested MEDIATOR shells are skipped, the top shell owns them.
 */
type Host = HTMLElement & { renderRoot: ParentNode, component: unknown, baseUrl?: string }

let owner: Host | null = null
let app: App | undefined
let help: MateuShortcutsHelp | null = null
let idle: MateuIdleWarning | null = null
let keysInstalled = false
let inboxToastsInstalled = false

/** Runs an app shortcut from wherever it was picked (key, overlay, palette). */
export const runAppShortcut = (shortcut: AppShortcut, from?: HTMLElement) => {
    const host = (from ?? owner) as Host | null
    if (!host || !app) return
    if (shortcut.route) {
        if (!dirtyGuard.confirmLeave(() => runAppShortcut(shortcut, from))) return
        navigateToRoute(host, shortcut.route)
    } else if (shortcut.actionId) {
        void dispatchAppHeaderAction(app, owner ?? host, shortcut.actionId).catch(() => undefined)
    }
}

const onKeydown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || !app || !owner?.isConnected) return
    const typing = isTypingTarget(document.activeElement)
    const shortcuts = app.shortcuts ?? []
    if (shortcuts.length && isHelpKey(e, typing)) {
        e.preventDefault()
        help?.show()
        return
    }
    const hit = appShortcutFor(shortcuts, e, typing)
    if (!hit) return
    e.preventDefault()
    runAppShortcut(hit)
}

export function syncAppExtras(host: Host): void {
    const md = (host.component as ClientSideComponent | undefined)?.metadata as App | undefined
    if (!md || md.variant === 'MEDIATOR') return
    // live header values: EVERY app shell on screen declares its own — an app embedded under
    // another shell (a MicroFrontend of a whole app) included, which drew none while the top
    // shell owned the store
    forgetDetachedHeaderScopes()
    seedHeaderValues(md.headerValues, host)
    installHeaderValuesWatcher()
    if (owner && owner !== host && owner.isConnected) return // another top shell owns the rest
    owner = host
    app = md
    const baseUrl = host.baseUrl ?? ''

    // the task center lives in the top shell's tree (its navigation bubbles to mateu-ui from there)
    setTaskCenterHost(host.renderRoot)
    // a new unread inbox entry pushed live is announced with a toast — keyed by the entry, as the
    // answer that made it is: in the tab that ran the action, one replaces the other
    if (!inboxToastsInstalled) {
        inboxToastsInstalled = true
        inboxStore.onAdded((entry) => {
            notify({ title: entry.title, text: entry.text ?? '', variant: entry.variant ?? 'info', duration: 5000, key: entry.id },
                (owner as HTMLElement | null) ?? document.body)
        })
    }

    // OS-level notifications (@App(osNotifications)): new inbox entries and background tasks that
    // finish while the tab is hidden
    syncOsNotifications(md, host)
    syncLiveUpdates(md, baseUrl)
    // record presence (@App(presence)): record pages report themselves (mateu-presence-chip)
    syncPresence(md, baseUrl)
    // saved listing views: on the server for a signed-in caller (AppDto.savedViewsOnServer)
    syncSavedViews(md, baseUrl, host)

    // live UI push: what an agent connected through MCP sends to this tab
    syncAgentChannel(md, baseUrl, host)
    // WebMCP (@App(webMcp)): the browser's own agent gets tools to read and operate this screen
    syncWebMcpLazily(md, host)

    // app shortcuts + "?"
    if ((md.shortcuts?.length ?? 0) > 0) {
        if (!help || !help.isConnected) {
            help = document.createElement('mateu-shortcuts-help') as MateuShortcutsHelp
            host.renderRoot.appendChild(help)
        }
        help.shortcuts = md.shortcuts ?? []
        help.run = (s) => runAppShortcut(s)
        if (!keysInstalled) {
            keysInstalled = true
            window.addEventListener('keydown', onKeydown)
        }
    } else if (help) {
        help.remove()
        help = null
    }

    // idle-session warning
    if (md.idleSession && md.idleSession.timeoutSeconds > 0) {
        if (!idle || !idle.isConnected) {
            idle = document.createElement('mateu-idle-warning') as MateuIdleWarning
            document.body.appendChild(idle)
        }
        idle.app = md
        idle.baseUrl = baseUrl
    } else if (idle) {
        idle.remove()
        idle = null
    }
}

/** The app whose shortcuts are active (the palettes read it). */
export const activeAppShortcuts = (): AppShortcut[] => app?.shortcuts ?? []

type WebMcpHost = typeof import('@infra/ui/webMcpHost.ts')
let webMcpHost: Promise<WebMcpHost> | undefined

/**
 * WebMCP's host is a lazy chunk: it loads only for an app with `webMcp` in a browser that has
 * `document.modelContext`; once loaded it hears every later change (an app switched off stops it).
 * The calls stay in order: they all wait on the same import.
 */
function syncWebMcpLazily(md: App | undefined, host: Element): void {
    const able = typeof document !== 'undefined' && typeof (document as unknown as { modelContext?: { registerTool?: unknown } }).modelContext?.registerTool === 'function'
    if (!webMcpHost && !(md?.webMcp && able)) return
    webMcpHost ??= import('@infra/ui/webMcpHost.ts')
    void webMcpHost.then(m => m.syncWebMcp(md, host), e => console.warn('mateu: WebMCP could not start', e))
}
