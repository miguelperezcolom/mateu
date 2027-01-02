import {customElement, property, state} from "lit/decorators.js";
import { takeSplitMove } from '@infra/ui/splitRecord.ts'
import {css, html, LitElement, nothing} from "lit";
import { stripRoutePrefix } from '@infra/ui/routePrefix.ts'
import {appData, appState} from "@domain/state";
import './mateu-ux'
import './mateu-api-caller'
import './mateu-debug-overlay'
import {Subscription} from "rxjs";
import {componentRenderer} from "@infra/ui/renderers/ComponentRenderer.ts";
import {dirtyGuard} from "@infra/ui/dirtyGuard.ts";
import {installHistoryIndex, isListingEntry, notePopState, stay} from "@infra/ui/historyIndex.ts";
import { isOwnTabPop, noteTabPop } from "@infra/ui/inTabHistory.ts";
import {registerNeutralNotifier} from "@infra/notify/neutralNotifier.ts";
import { installActionOriginTracker } from "@infra/ui/actionOrigin.ts";
import {mountConnectivityBanner} from "@infra/ui/mateu-connectivity-banner.ts";
import {installAnnouncer} from "@infra/a11y/announcer.ts";
import {mountSkipLink} from "@infra/ui/mateu-skip-link.ts";
import {loadBundleManifest} from "@infra/http/bundleStore.ts";
import {installClientErrorReporting} from "@infra/http/clientErrorReporter.ts";
import {mirrorThemeAttribute} from "@infra/theme/themeScope.ts";
import {nanoid} from "nanoid";
import { nextHistoryUrl, routeTargetUrl, isScreenChange, isListingMove } from './navigationUrl'
import { keyed } from 'lit/directives/keyed.js'
import { applyUiLanguage } from '@infra/ui/chromeTexts.ts'
import { installLiveReload } from '@infra/dev/liveReload.ts'
import { leavePage, returnToPage } from '@infra/ui/pageScroll.ts'
import { installPrintSupport } from '@infra/ui/documents.ts'
import { unclaimedActionWarning } from '@infra/ui/unclaimedAction.ts'
import { trustRootBaseUrl } from '@infra/http/credentialScope.ts'
import { effectiveBaseUrl } from '@infra/http/pageBackend.ts'
import { useMountForTokenCookie } from '@infra/http/authToken.ts'
import { publicBase as currentPublicBase, setPublicBase } from '@infra/http/publicBase.ts'
import { routeQueryOf } from '@infra/ui/routeQuery.ts'
import { announceUrlChange, URL_CHANGED_EVENT } from '@infra/ui/urlChanges.ts'
import { startTabSessionClaim } from '@infra/http/tabSession.ts'
import { rememberedTasks } from '@infra/progress/taskMemory.ts'
import { signInGate } from '@infra/auth/signIn.ts'
import { takeCarriedMessages, toastOfCarried } from '@infra/notify/messageCarryOver.ts'
import { notify } from '@application/Notifier.ts'
// the step-up dialog: a @StepUp action asks the user to confirm who they are (stepUp.ts)
import '@infra/ui/mateu-step-up-dialog.ts'

// A duplicated tab copied this tab's sessionStorage, its UI session id included: find out FIRST
// (before any request carries the id) whether another tab holds it, and take a fresh one if so.
startTabSessionClaim()
// Install the design-system-neutral toast adapter as the default. A DS app (e.g. Vaadin) may
// override it with setNotifier after importing mateu-ui.
registerNeutralNotifier()
// remembers the user's last click/key so each action request can tell how it was set off
installActionOriginTracker()
// Losing the connection is a state, not an event: one document-wide strip states it for as long
// as it lasts, on every renderer, without any shell having to render it.
mountConnectivityBanner()
// Live regions must EXIST before anything is written into them, or the first announcement is
// frequently dropped — so they are created here, at boot, not on first use.
installAnnouncer()
// WCAG 2.4.1: a way past the navigation, which otherwise costs a keyboard user twenty Tabs on
// every screen. Mounted first in the body so it is the first thing Tab reaches.
mountSkipLink()
// The browser's own print (Ctrl+P) leaves the app chrome out, like the Print command does.
installPrintSupport()


@customElement('mateu-ui')
export class MateuUi extends LitElement {

    protected createRenderRoot(): HTMLElement | DocumentFragment {
        if (componentRenderer.mustUseShadowRoot()) {
            return super.createRenderRoot()
        }
        return this;
    }

    // public properties
    @property()
    baseUrl = ''

    @property()
    route: string | undefined = undefined

    @property()
    consumedRoute: string | undefined = '_empty'

    @property()
    config: string | undefined = undefined

    @property()
    top: string | undefined = 'true'

    @property()
    pathPrefix: string | undefined = undefined

    // The app's public base path ('' or '/crm': a servlet context path, a prefix-stripping proxy),
    // written by the server's page (PublicBase). baseUrl and pathPrefix already carry it; it is
    // what a root-relative path the SERVER names is put under (publicBase.ts).
    @property()
    publicBase: string | undefined = undefined

    // Static-bundle mode: URL of a manifest.json (produced by the mateu:bundle Maven goal). When set,
    // route loads are answered from the bundle instead of the backend, so the UI runs from static
    // assets with no server (see infra/http/bundleStore.ts).
    @property()
    bundleUrl: string | undefined = undefined

    // state

    @state()
    instant: string | undefined

    /** Changes on a back/forward to another screen, so the top-level ux is rebuilt from scratch. */
    @state()
    navigationKey = 'initial'

    @property({ type: Boolean })
    debug = false

    /** True while the built-in sign-in runs before the first load (infra/auth): nothing loads yet. */
    @state()
    signingIn = false

    private upstreamSubscription: Subscription | undefined;

    /** URL the user is currently sitting on, so a cancelled back/forward can be undone. */
    private _lastUrl: string = ''

    /** Disposer for the theme-attribute mirror (theming isolation when embedded). */
    private _themeMirrorDisposer: (() => void) | undefined

    routeChangedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()

        if (e instanceof CustomEvent) {
            if (this.top == 'true') {
                const targetUrl = routeTargetUrl(e.detail.route, this.baseUrl, this.pathPrefix, window.location.origin, currentPublicBase())
                // Path AND query: a listing's filters live in the query string, so the same path
                // with different filters is a different destination. See nextHistoryUrl.
                const next = nextHistoryUrl(window.location, targetUrl)
                if (next) {
                    // another page (not the same one with other filters) starts at its top
                    if (new URL(next, window.location.origin).pathname !== window.location.pathname) {
                        leavePage(this, window.location.href)
                    }
                    window.history.pushState({},"", next);
                    this._lastUrl = window.location.href
                    announceUrlChange()
                }
            }
        }
    }

    navigateToRequestedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()


        // Backend-initiated navigation (NavigateTo command, e.g. right after a save):
        // the server decided to leave this form, so drop any pending dirty state
        // instead of prompting the user.
        dirtyGuard.markClean()

        if (e instanceof CustomEvent) {
            let route = e.detail.route
            // renderRoot: works both with a shadow root and with light-DOM renderers.
            const uxElement = (this.renderRoot as ParentNode).querySelector('mateu-ux');
            if (uxElement) {
//                uxElement.setAttribute("baseUrl", _baseUrl??this.baseUrl)
//                uxElement.setAttribute("appServerSideType", appServerSideType??metadata.appServerSideType)
                uxElement.setAttribute("route", route)
                uxElement.setAttribute("instant", nanoid())
            }
        }
    }

    connectedCallback() {
        super.connectedCallback()

        // a page served by a CDN / static host (the jar's deployable index.html) writes no baseUrl:
        // the backend is the page's <meta name="mateu-backend">, '' (same origin, behind a
        // /mateu/* proxy) without one. A page that wrote baseUrl keeps it (pageBackend.ts).
        this.baseUrl = effectiveBaseUrl(this, document)

        // the host page wrote this element (data never can — sanitizePolicy.ts): its backend is
        // trusted with the user's credentials (credentialScope.ts)
        trustRootBaseUrl(this.baseUrl)
        // the Bearer token cookie is scoped to this mount (authToken.ts; first mateu-ui wins), and
        // the host page wrote what server-named root-relative paths go under
        if (this.top == 'true') {
            useMountForTokenCookie(this.baseUrl)
            setPublicBase(this.publicBase)
        }

        // <html lang>: the browser's until the app shell says the server's (AppDto.locale).
        applyUiLanguage()

        // Theming isolation: mirror the document's theme onto this container so the scoped token
        // baseline (declared on `mateu-ui`) firewalls the app from a host page's design tokens.
        this._themeMirrorDisposer = mirrorThemeAttribute(this)

        dirtyGuard.install()
        this._lastUrl = window.location.href

        installHistoryIndex(window)
        this.popStateListener = (e: PopStateEvent) => {
            // Back/forward has already changed the URL by the time popstate fires. Our own undo of a
            // refused move (below) fires one too: that one is not a navigation.
            const moved = notePopState(e.state, window)
            if (!moved) return
            // our own step back off a tab's entry (inTabHistory.ts): the screen is already right
            if (isOwnTabPop()) {
                this._lastUrl = window.location.href
                return
            }
            // If the form is dirty and the user cancels, go back to where we were — undoing the
            // move in its own direction (historyIndex.ts), not pushing a copy of our URL.
            // Leaving after all makes the same move again.
            const by = moved.to === undefined ? 0 : moved.to - moved.from.idx
            if (!dirtyGuard.confirmLeave(by ? () => window.history.go(by) : undefined)) {
                stay(moved.to === undefined ? { from: { idx: moved.from.idx, href: this._lastUrl || moved.from.href } } : moved, window)
                return
            }
            const tabMove = noteTabPop(e.state)
            const w = e.target as Window
            // Back from a record opened in a tab: the page again, with the tab's list
            if (tabMove === 'left') {
                this.navigationKey = nanoid()
                this.loadUrl(w)
                announceUrlChange()
                return
            }
            // Between two states of the listing on screen: the listing searches again on its own;
            // rebuilding the screen would re-mount the app and reload the route for a page change.
            if (isListingMove(moved.from, isListingEntry(e.state), w.location)) {
                this._lastUrl = w.location.href
                announceUrlChange()
                return
            }
            // Back/forward within a split list (@SplitCrud): only its record's pane changes, the list
            // keeps its place
            if (takeSplitMove(moved.from.href, w.location.pathname)) {
                this._lastUrl = w.location.href
                announceUrlChange()
                return
            }
            // Back/forward to another screen is a fresh load: rebuild the tree instead of letting
            // the top-level ux keep a nested screen whose URL it never knew (see isScreenChange).
            if (isScreenChange(this._lastUrl, w.location)) {
                this.navigationKey = nanoid()
            }
            this.loadUrl(w)
            announceUrlChange()
            returnToPage(this, w.location.href, moved.from.href)
        };
        // Only the TOP mateu-ui owns the browser's history, and it LISTENS rather than taking
        // window.onpopstate: an embedded widget used to replace the host page's own handler and
        // then load the host's URL as a Mateu route on Back (W-6). Removed on disconnect.
        if (this.top == 'true') window.addEventListener('popstate', this.popStateListener)

        if (this.top == 'true') {
            // The errors the user sees (and uncaught JS errors) go to the server log, at the app's
            // own base URL: POST <baseUrl>/mateu/v3/client-log. First top-level mateu-ui wins.
            installClientErrorReporting(this.baseUrl)
            // the toast of the answer whose NavigateTo loaded this page (messageCarryOver.ts) —
            // after this tick, so a design-system notifier registered at load is the one drawing it
            const carried = takeCarriedMessages()
            if (carried.length > 0) {
                setTimeout(() => carried.forEach((m) => notify(toastOfCarried(m), this)), 0)
            }
            // In bundle mode, kick off the manifest fetch; the route load awaits it in the api
            // client (awaitBundle), so the first load is answered from the bundle (no backend). A
            // failed manifest fetch just falls back to the backend.
            if (this.bundleUrl) {
                loadBundleManifest(this.bundleUrl)
            }
            // The page declares sign-in providers (<meta name="mateu-auth">): complete a callback /
            // sign in first, then load. Without the meta this is null and the app loads at once.
            const gate = signInGate(this.baseUrl)
            if (gate) {
                this.signingIn = true
                void gate.then((proceed) => {
                    if (!proceed) return
                    this.signingIn = false
                    this.loadUrl(window)
                    // "Sign out" for a UI with no header to carry it (lazy: only pages with a sign-in)
                    void import('@infra/auth/mateu-sign-out-corner.ts').then((m) => m.mountSignOutCorner())
                })
            } else {
                this.loadUrl(window)
            }
            // Development mode only (the page carries <meta name="mateu-dev">): re-render on
            // spec edits, IDE reload requests and server restarts. A no-op otherwise.
            installLiveReload(this)
            // tasks this tab's streams started before a reload are still running on the server for
            // a grace period: pick them up again (reattach.ts — loaded only when there are any)
            if (rememberedTasks().length > 0) {
                void import('@infra/progress/reattach.ts').then((m) => m.reattachTasks()).catch(() => undefined)
            }
        } else {
            if (this.route) {
                this.consumedRoute = ''
            }
        }

        if (this.config) {
            try {
                const parsedConfig = JSON.parse(this.config)
                appState.value = {...appState.value, ...parsedConfig}
            } catch (e) {
                appState.value = {...appState.value, config: this.config}
            }
        }

        this.addEventListener('url-update-requested', this.routeChangedListener)
        // a listing writes its page/sort/filters into the URL itself: follow it, or the "stay" of a
        // refused Back and the screen-change test compare with a URL the user already left
        window.addEventListener(URL_CHANGED_EVENT, this.urlChangedListener)
        this.addEventListener('navigate-to-requested', this.navigateToRequestedListener)
        this.addEventListener('action-requested', this.unclaimedActionListener)
    }

    urlChangedListener = () => { this._lastUrl = window.location.href }

    // an action that reached the ROOT was claimed by nobody: say so instead of losing it silently
    unclaimedActionListener = (e: Event) => {
        const warning = unclaimedActionWarning((e as CustomEvent).detail)
        // eslint-disable-next-line no-console -- a developer signal, by design
        if (warning) console.warn(warning)
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._themeMirrorDisposer?.()
        this.upstreamSubscription?.unsubscribe()
        this.removeEventListener('url-update-requested', this.routeChangedListener)
        window.removeEventListener(URL_CHANGED_EVENT, this.urlChangedListener)
        this.removeEventListener('navigate-to-requested', this.navigateToRequestedListener)
        this.removeEventListener('action-requested', this.unclaimedActionListener)
        if (this.popStateListener) window.removeEventListener('popstate', this.popStateListener)
    }

    /** Back/forward of the TOP mateu-ui (built in connectedCallback; W-6). */
    popStateListener: ((e: PopStateEvent) => void) | undefined

    /** Rebuilds the whole tree on the current URL (live reload of an app-level change). */
    remount() {
        this.navigationKey = nanoid()
        this.loadUrl(window)
    }

    loadUrl(w: Window) {
        this.route = this.extractRouteFromUrl(w)
        this.setAttribute('route', this.route)
        this.instant = nanoid()
        this._lastUrl = w.location.href
    }

    extractRouteFromUrl(w: Window) {
       return this.addQueryParams(this.extractRouteWithoutParamsFromUrl(w), w.location)
    }

    extractRouteWithoutParamsFromUrl(w: Window) {
        const route = this.extractGrossRouteFromUrl(w)
        const stripped = stripRoutePrefix(route, this.pathPrefix)
        if ('/' == stripped) {
            return ''
        }
        return stripped
    }

    private addQueryParams(route: string, location: Location) {
        // without the login flow's artefacts (Spring Security's ?continue): routeQuery.ts
        return route + routeQueryOf(location.search)
    }

    extractGrossRouteFromUrl(w: Window) {
        const route = w.location.pathname
        const contextPath = (this.baseUrl && (
            this.baseUrl.startsWith("http://")
            || this.baseUrl.startsWith("https://")
        ))?this.baseUrl.substring(this.getContextPathStartingIndex(this.baseUrl)):this.baseUrl
        return stripRoutePrefix(route, contextPath)
    }

    getContextPathStartingIndex(baseUrl: string) {
        if (baseUrl.startsWith('http:')) {
            return baseUrl.indexOf('/', 7)
        }
        if (baseUrl.startsWith('https:')) {
            return baseUrl.indexOf('/', 8)
        }
        return 0
    }

    render() {
       if (this.signingIn) return nothing
       return html`
           <mateu-api-caller>
                ${keyed(this.navigationKey, html`<mateu-ux id="_ux"
                          baseurl="${this.baseUrl}"
                          route="${this.route}"
                          consumedRoute="${this.consumedRoute}"
                          instant="${this.instant}"
                          top="${this.top}"
                          style="width: 100%;"
                          @app-data-updated="${() => this.requestUpdate()}"
                          .appData="${appData.value}"
                          .appState="${appState.value}"
                ></mateu-ux>`)}
           </mateu-api-caller>
           ${this.debug ? html`
               <mateu-debug-overlay
                   .appState="${appState.value}"
                   .appData="${appData.value}"
               ></mateu-debug-overlay>
           ` : nothing}
       `
    }

    static styles = css`
        :host {
            --lumo-clickable-cursor: pointer;
        }
  `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-ui': MateuUi
    }
}

declare global {
    interface Window {
        __MATEU_REMOTE_BASE_URL__: string
        __MATEU_UI_ID__: string
        location: Location
    }
}

