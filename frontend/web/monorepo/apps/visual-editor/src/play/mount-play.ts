import { LitElement, html, css, PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { keyed } from 'lit/directives/keyed.js'
import { nanoid } from 'nanoid'
import { loadBundleManifest, setBundleLocale, getBundleLocale, setBundleBaseUrl } from '@infra/http/bundleStore.ts'
import { setRestSourceCatalogue } from '@infra/http/restSourceCatalogue.ts'
import '@infra/ui/mateu-api-caller.ts'
import '@infra/ui/mateu-ux.ts'
import type { ProjectFile } from '../model/projectIndex'
import { buildPlayManifest, filesDeclareAccess } from '../model/playManifest'
import { withPreviewImages, type ProjectImage } from '../model/projectImages'
import { VIEWPORTS, ViewportId, viewportWidth } from '../model/viewport'
import { PROJECT_RENDERER_LABELS, type ProjectRendererId } from '../model/projectSettings'
import { playBoundPages, takeBoundPages } from './boundPages'
import './redwood-play'
import '../widgets/ve-select'


/**
 * Play mode (m3e-canvas's "try it"): the mount RUNNING, from the files as edited — click a menu
 * entry, a row, a button, and you land where the app would take you. No backend needed for a
 * definition-only mount: the files become a specs-mode manifest and the shared runtime expands each
 * route in the browser, exactly as a statically deployed bundle does. A route served by a view model
 * falls through to `baseUrl` (the preview backend), when there is one.
 *
 * It plays the part `mateu-ui` plays in an app — the one that owns the address bar — but over a
 * history of its OWN: `mateu-ui` drives `window.history`, and the editor's page is not the app's.
 * So the screen's navigations (`url-update-requested`, `navigate-to-requested`) stop here and move
 * the fake address bar instead. Emits `play-close`.
 *
 * It plays in the PROJECT's renderer (`project.yaml`): Vaadin runs right here (libs/mateu), Redwood
 * runs as the real Visual Builder app in an iframe whose backend is this editor (redwood-play.ts) —
 * the menu, the routes and this address bar's back/forward all work the same in both.
 */
@customElement('mount-play')
export class MountPlay extends LitElement {
    static styles = css`
        :host { display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; background: var(--ve-surface, #f3f4f6); }
        .chrome { display: flex; align-items: center; gap: 0.35rem; padding: 0.4rem 0.6rem; background: var(--ve-base, #fff);
                  border-bottom: 1px solid var(--ve-border, #e3e5e8); font: 12px var(--ve-font, system-ui); }
        .chrome button { font: 500 12px var(--ve-font, system-ui); color: var(--ve-text, #1f2937); background: transparent;
                         border: 1px solid transparent; border-radius: 6px; padding: 0.25rem 0.5rem; cursor: pointer; }
        .chrome button:hover:not(:disabled) { background: var(--ve-hover, #f1f3f5); }
        .chrome button:disabled { opacity: .4; cursor: default; }
        .chrome button.close { border-color: var(--ve-input-border, #d7dade); }
        .address { flex: 1; min-width: 6rem; display: flex; align-items: center; gap: 0.3rem; border: 1px solid var(--ve-input-border, #d7dade);
                   border-radius: 999px; padding: 0.2rem 0.7rem; background: var(--ve-surface, #f7f8fa); }
        .address input { flex: 1; min-width: 0; border: none; background: transparent; outline: none;
                         font: 12px ui-monospace, monospace; color: var(--ve-text, #1f2937); }
        .address .scheme { color: var(--ve-tertiary, #9ca3af); font: 12px ui-monospace, monospace; }
        ve-select { font: 12px var(--ve-font, system-ui); --ve-select-padding: 0.2rem 0.3rem; }
        .badge.note { background: var(--ve-warning-10, #fff4dc); color: var(--ve-warning, #8a5a00); }
        .badge { font-size: 11px; padding: 0.05rem 0.5rem; border-radius: 999px; background: var(--ve-success-10, #e7f6ec); color: var(--ve-success, #13703a); }
        .stage { flex: 1; min-height: 0; min-width: 0; overflow: auto; display: flex; justify-content: center; }
        /* min-width 0: a flex item's automatic minimum is its content's, so a long menu strip widened the
           whole played app (and pushed the address bar out of view) instead of scrolling inside it */
        .device { background: var(--ve-canvas-bg, #fff); min-height: 100%; width: 100%; min-width: 0; box-sizing: border-box; }
        .device.framed { margin: 1rem 0; min-height: calc(100% - 2rem); border-radius: 14px; box-shadow: 0 0 0 1px var(--ve-border, #e3e5e8), var(--ve-shadow-popup); overflow: hidden; }
        mateu-api-caller, mateu-ux { display: block; }
        .empty { display: grid; gap: 0.35rem; padding: 4rem 1.5rem; text-align: center; font: 13px var(--ve-font, system-ui); color: var(--ve-secondary, #6b7280); }
        .empty strong { color: var(--ve-text, #1f2937); }
    `

    /** The mount's files, the edited one already laid over its saved copy. */
    @property({ attribute: false }) files: ProjectFile[] = []
    /** The project's images: Play shows them from where the host serves them (no backend does). */
    @property({ attribute: false }) images: readonly ProjectImage[] = []
    /** The route play opens on ('' = the mount root). */
    @property() start = ''
    /** The backend for what the browser cannot expand (view-model routes, server actions); '' = none. */
    @property() baseUrl = ''
    @property() theme: 'light' | 'dark' = 'light'
    /** The renderer the app plays in — the project's (project.yaml), not the canvas's peek. */
    @property() renderer: ProjectRendererId = 'vaadin'
    /** The catalogue the editor's canvas resolves `ref`s against, put back when play closes. */
    @property({ attribute: false }) editorSources: unknown[] = []

    @state() private history: string[] = []
    @state() private at = -1
    /** The width play frames the app at; starts at the canvas's. */
    @property() viewport: ViewportId = 'fill'
    @state() private ready = false
    /** The preview backend answered on the canvas: a route's view model is asked there. */
    @property({ type: Boolean }) live = false
    /** Bumped to mount the screen afresh (a reload, a back/forward). */
    @state() private navKey = nanoid()
    @state() private instant = nanoid()
    @state() private typed?: string
    /** The locales the project's translations declare, and the one being played. */
    @state() private locales: string[] = []
    @state() private locale?: string
    /** Whether the files declare access rules (cosmetic here: no identity to check them against). */
    @state() private accessRules = false
    /** The files declare no route: there is nothing to open unless a running app answers. */
    @state() private noRoutes = false
    /** Bumped to boot the Redwood app afresh (Reload); navigations travel as messages instead. */
    @state() private bootKey = nanoid()

    private get route(): string { return this.history[this.at] ?? '' }

    private boundPages: ReturnType<typeof takeBoundPages> = []
    private stopBoundPages?: () => void

    connectedCallback() {
        super.connectedCallback()
        this.stopBoundPages = playBoundPages(() => this.boundPages)
        this.addEventListener('url-update-requested', this.onUrlUpdate)
        this.addEventListener('navigate-to-requested', this.onNavigateTo)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.stopBoundPages?.()
        this.removeEventListener('url-update-requested', this.onUrlUpdate)
        this.removeEventListener('navigate-to-requested', this.onNavigateTo)
        // Leave the runtime as the editor had it: no bundle answering route loads, the canvas's catalogue.
        setBundleLocale(undefined)
        setBundleBaseUrl(undefined)
        this.manifestSource = undefined
        loadBundleManifest('mateu-play-manifest.json', emptyFetch)
            .then(() => setRestSourceCatalogue(this.editorSources as never))
            .catch((e) => console.warn('mateu visual editor: leaving play mode', e))
    }

    protected willUpdate(changed: PropertyValues) {
        if (changed.has('files') || changed.has('images') || changed.has('baseUrl') || changed.has('live')) this.loadManifest()
        if (changed.has('start') && this.at < 0) { this.history = [clean(this.start)]; this.at = 0 }
    }

    /** What the loaded manifest was built from — to tell a real edit from the same files handed over again. */
    private manifestSource?: string

    private loadManifest() {
        const built = buildPlayManifest(this.files, undefined, true)
        built.definitions = withPreviewImages(built.definitions, this.images)
        // a page alone has nobody behind its buttons: with the app running, the app answers for it
        this.noRoutes = built.routes.routes.length === 0
        this.boundPages = this.live ? takeBoundPages(built) : []
        const manifest = JSON.stringify(built)
        // The same files arriving again (the editor re-rendering, the IDE pushing the file or image
        // list after any VFS event) is not a change: reloading would remount the running app under
        // the author's pointer — an open submenu closed before its entry could be clicked, and the
        // Redwood app rebooted from scratch.
        // (the build time stamped in the manifest is not part of what it says)
        const source = JSON.stringify({ ...built, generatedAt: '' }) + '\u0000' + this.baseUrl
        if (source === this.manifestSource) return
        const first = this.manifestSource === undefined
        this.manifestSource = source
        this.locales = Object.keys(built.translations ?? {})
        this.accessRules = filesDeclareAccess(this.files)
        // Play's own routes are answered by this bundle even when a preview backend at another origin
        // is configured (VS Code's loopback server, a typed URL): only what the bundle cannot answer
        // goes to the backend — before, a foreign baseUrl skipped the bundle and every screen said "Not found".
        setBundleBaseUrl(this.baseUrl || undefined)
        const fetchImpl = (() => Promise.resolve(new Response(manifest, { headers: { 'content-type': 'application/json' } }))) as unknown as typeof fetch
        if (first) this.ready = false
        loadBundleManifest('mateu-play-manifest.json', fetchImpl)
            .then(() => {
                // the played locale: the one chosen in the toolbar, else the browser's → en → the first
                setBundleLocale(this.locale && this.locales.includes(this.locale) ? this.locale : undefined)
                this.locale = getBundleLocale()
                this.ready = true
                // an edit: show it — the screen is loaded again on the route it is on
                if (first) this.refresh()
                else this.reload()
            })
            .catch((e) => console.warn('mateu visual editor: the mount could not be loaded for play', e))
    }

    render() {
        const w = viewportWidth(this.viewport)
        return html`
            <div class="chrome">
                <button title="Back" ?disabled=${this.at <= 0} @click=${() => this.go(this.at - 1)}>◀</button>
                <button title="Forward" ?disabled=${this.at >= this.history.length - 1} @click=${() => this.go(this.at + 1)}>▶</button>
                <button title="Reload" @click=${this.reload}>⟳</button>
                <label class="address" title="Type a route and press Enter">
                    <span class="scheme">app/</span>
                    <input .value=${this.typed ?? this.route} @input=${(e: Event) => (this.typed = (e.target as HTMLInputElement).value)}
                           @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') this.navigate(this.typed ?? this.route) }} />
                </label>
                <ve-select title="Viewport width" @change=${(e: Event) => (this.viewport = (e.target as HTMLSelectElement).value as ViewportId)}>
                    ${VIEWPORTS.map((v) => html`<option value=${v.id} ?selected=${v.id === this.viewport}>${v.label}</option>`)}
                </ve-select>
                ${this.locales.length > 1 ? html`<ve-select title="Language — resolves the \${i18n.…} labels with the project's translations"
                        aria-label="Language" @change=${this.onLocale}>
                    ${this.locales.map((l) => html`<option value=${l} ?selected=${l === this.locale}>${l}</option>`)}
                </ve-select>` : ''}
                ${this.accessRules ? html`<span class="badge note"
                    title="access / eyesOnly / readOnlyUnless / disabledUnless are decided on the server from the caller's token. Play has no identity, so it shows everything.">access rules: not applied in Play</span>` : ''}
                <span class="badge" title="The files as edited, run in the browser — nothing is saved or deployed">playing</span>
                <span class="badge renderer" title="The project's renderer (project.yaml) — Play always uses it">${PROJECT_RENDERER_LABELS[this.renderer] ?? this.renderer}</span>
                <button class="close" title="Back to the editor (Esc)" @click=${this.close}>Close</button>
            </div>
            <div class="stage">
                <div class="device ${w ? 'framed' : ''}" style=${w ? `width:${w}px; flex:none` : ''}>
                    ${!this.ready ? '' : this.noRoutes && !this.live ? html`
                        <div class="empty" role="status"><strong>There are no routes yet</strong>
                            Add one in the routes file and Play will open the page it leads to.</div>` : this.renderer === 'redwood' ? keyed(this.bootKey, html`
                        <redwood-play .route=${this.route} .baseUrl=${this.baseUrl}
                                      @play-route=${this.onRedwoodRoute}></redwood-play>`) : keyed(this.navKey, html`
                        <mateu-api-caller>
                            <mateu-ux id="_ux" baseurl=${this.baseUrl} route=${this.route} consumedRoute="_empty"
                                      instant=${this.instant} top="true" theme=${this.theme}></mateu-ux>
                        </mateu-api-caller>`)}
                </div>
            </div>`
    }

    /** Navigate to a route as a fresh load (the address bar, a reference picked on the board). */
    navigate(route: string) {
        const r = clean(route)
        this.push(r)
        this.typed = undefined
        this.refresh()
    }

    private push(route: string) {
        if (route === this.route) return
        this.history = [...this.history.slice(0, this.at + 1), route]
        this.at = this.history.length - 1
    }

    private go(i: number) {
        if (i < 0 || i >= this.history.length) return
        this.at = i
        this.typed = undefined
        this.refresh()
    }

    private onLocale = (e: Event) => {
        this.locale = (e.target as HTMLSelectElement).value
        setBundleLocale(this.locale)
        this.reload()
    }

    private reload = () => {
        this.navKey = nanoid()
        this.instant = nanoid()
        this.bootKey = nanoid()
    }

    /** A navigation: Vaadin remounts the screen; the running Redwood app is moved by its route property. */
    private refresh() {
        if (this.renderer === 'redwood') return
        this.navKey = nanoid()
        this.instant = nanoid()
    }

    /** The Redwood app moved (its menu, a row, a link): the address bar follows. */
    private onRedwoodRoute = (e: Event) => {
        e.stopPropagation()
        const route = (e as CustomEvent).detail?.route
        if (typeof route === 'string') { this.push(clean(route)); this.typed = undefined }
    }

    private close = () => this.dispatchEvent(new CustomEvent('play-close', { bubbles: true, composed: true }))

    /** The screen changed the URL (a menu entry, a mediator's own push): move the address bar. */
    private onUrlUpdate = (e: Event) => {
        e.stopPropagation()
        const route = (e as CustomEvent).detail?.route
        if (typeof route === 'string') { this.push(clean(route)); this.typed = undefined }
    }

    /** The screen asked to GO somewhere (a link, a row, a save landing): load it, as mateu-ui does. */
    private onNavigateTo = (e: Event) => {
        e.stopPropagation()
        const route = (e as CustomEvent).detail?.route
        if (typeof route !== 'string') return
        this.push(clean(route))
        this.typed = undefined
        const ux = this.renderRoot.querySelector('mateu-ux')
        if (ux) {
            ux.setAttribute('route', this.route)
            ux.setAttribute('instant', nanoid())
        }
    }
}

const emptyFetch = (() => Promise.resolve(new Response('{}'))) as unknown as typeof fetch

/** A route as the address bar shows it: no leading slash, no origin. */
function clean(route: string): string {
    let r = (route ?? '').trim()
    try { if (/^https?:\/\//.test(r)) { const u = new URL(r); r = u.pathname + u.search } } catch { /* not a URL */ }
    return r.replace(/^\/+/, '')
}

declare global {
    interface HTMLElementTagNameMap { 'mount-play': MountPlay }
}
