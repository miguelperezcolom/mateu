import { LitElement, html, css, PropertyValues } from 'lit'
import { customElement, property, state, query } from 'lit/decorators.js'
import { styleMap } from 'lit/directives/style-map.js'
import { keyed } from 'lit/directives/keyed.js'
import { parseSpec } from '../model/specYaml'
import { mateuApiClient } from '@infra/http/AxiosMateuApiClient.ts'
import { expandDefinition, isClientExpandable, DefinitionSpec } from '@infra/expander/expandDefinition.ts'
import { PageDoc, NodePath, PageNode, decorateForPreview, idToPath, pathToId, nodeAt, isContainer, presentSlots, scalarProps } from '../model/pageModel'
import { resolveForCanvas } from '../model/canvasReferences'
import type { ProjectFile } from '../model/projectIndex'
import type { CanvasRendererId } from './canvasRenderer'
import './redwood-frame'
import type { RedwoodFrame } from './redwood-frame'
import { setNodeIdStamping } from '@infra/ui/renderers/nodeIdStamp.ts'
import { nodeIdOf, nodePathOfEventPath } from './canvasSelection'
import { neutralizeUntrusted } from '@infra/ui/untrustedDefinition.ts'
import type { ProjectImage } from '../model/projectImages'

// Every component the canvas paints carries its node id (data-node-id), so a click on ANY painted
// element — a hero, a dashboard panel, a metric card — selects its node (see nodeIdStamp.ts).
setNodeIdStamping(true)

// Mateu custom events the live renderer fires on interaction. In edit mode the canvas must be
// inert — swallow them so clicking a button selects it instead of running its action / navigating.
const INERT_EVENTS = [
    'action-requested',
    'server-side-action-requested',
    'route-changed',
    'navigate-to-requested',
    'value-changed',
    'search-requested',
]

/**
 * Pointer/form events that must never reach the rendered page in edit mode: a click on a button, a
 * link, a checkbox or an input SELECTS it — it does not run it, follow it, toggle it or focus it.
 * Stopped in the capture phase at the canvas host, before any listener inside the page sees them.
 */
const BLOCKED_EVENTS = ['click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
    'touchstart', 'touchend', 'submit', 'dragstart']
/**
 * The ones whose DEFAULT is cancelled too (a link followed, a box toggled, a field focused). Not the
 * pointer/touch ones: cancelling a pointerdown suppresses the mousedown/mouseup the canvas's own
 * drag-to-move listens to.
 */
const PREVENTED_EVENTS = new Set(['click', 'dblclick', 'auxclick', 'mousedown', 'submit', 'dragstart'])

const DRAG_THRESHOLD = 4 // px before a mousedown becomes a drag (vs a click-to-select)

type Orient = 'row' | 'column'
type IndicatorBox = { left: number; top: number; width: number; height: number }
type DropTarget = { parentPath: NodePath; index: number; indicator: IndicatorBox; zone: IndicatorBox | null }
/** A painted node's box, in the editor window's viewport. */
export type NodeBox = { id: string; left: number; top: number; width: number; height: number }
type DragSession = {
    kind: 'add' | 'move'
    node?: PageNode      // kind 'add': the new node to insert
    from?: NodePath      // kind 'move': the node being repositioned
    startX: number
    startY: number
    active: boolean      // passed the drag threshold
}

/**
 * The WYSIWYG canvas. Renders the current page via the reserved `__preview__` sync action and the
 * shared `mateu-ux` renderer, then maps clicks back to node paths (each node carries a synthetic
 * `ve-<path>` id — see decorateForPreview). Click selects; a POINTER drag (mousedown/move/up)
 * repositions an existing node, and a drag from the palette inserts a new one — both at a precise
 * position shown by a drop indicator. Pointer events (not the HTML5 DnD API) are used so drag works
 * identically in the browser and inside JCEF (IntelliJ) and the VSCode webview, where native DnD is
 * unreliable. Emits `node-selected` {path}, `node-moved` {from,to}, `node-dropped` {node,to}.
 */
@customElement('editor-canvas')
export class EditorCanvas extends LitElement {
    static styles = css`
        :host { display: block; height: 100%; overflow: auto; background: var(--ve-canvas-bg, #fff); }
        /* A framed width: the screen at that width, centred on a neutral backdrop. */
        :host([framed]) { background: var(--ve-surface, #f3f4f6); }
        :host([framed]) .host { margin: 1rem auto; min-height: calc(100% - 2rem); background: var(--ve-canvas-bg, #fff);
                                border-radius: 10px; box-shadow: 0 0 0 1px var(--ve-border, #e3e5e8), 0 6px 24px rgba(0,0,0,.1); }
        .host { min-height: 100%; position: relative; box-sizing: border-box;
                /* The Vaadin shell's content gutters (mateu-app --mateu-shell-gutter*), so a page sits where it will ship. */
                padding: var(--ve-page-gutter-top, 1.5rem) var(--ve-page-gutter, 2rem); }
        .status { padding: 0.45rem 0.75rem; font: 12px var(--ve-font, system-ui); color: var(--ve-error, #b00); background: var(--ve-error-10, #fff3f3); }
        .status.info { color: var(--ve-warning, #8a5a00); background: var(--ve-warning-10, #fff7e6); }
        mateu-ux { display: block; }
        /* The Redwood frame brings its own page (and its own gutters): it fills the canvas. */
        .host.redwood { padding: 0; height: 100%; overflow: hidden; }
        :host([framed]) .host.redwood { height: calc(100% - 2rem); }
        .host.redwood redwood-frame { height: 100%; border-radius: inherit; overflow: hidden; }
        /* The container a drop lands in, and what is being dragged (it follows the pointer). */
        .drop-zone { position: absolute; pointer-events: none; z-index: 29; box-sizing: border-box; border-radius: 4px;
                     border: 2px dashed var(--ve-primary, #4f8cff); background: var(--ve-primary-10, rgba(79,140,255,.08)); }
        .drag-ghost { position: fixed; pointer-events: none; z-index: 1000; padding: 0.25rem 0.6rem; border-radius: 6px;
                      font: 600 12px var(--ve-font, system-ui); color: var(--ve-on-primary, #fff); background: var(--ve-primary, #4f8cff);
                      box-shadow: var(--ve-shadow-popup, 0 4px 14px rgba(0,0,0,.25)); white-space: nowrap; opacity: .92; }
        .drag-ghost.nowhere { background: var(--ve-tertiary, #9aa2ad); }
        .drop-line { position: absolute; background: var(--ve-primary, #4f8cff); border-radius: 2px; pointer-events: none; z-index: 30; box-shadow: 0 0 0 1px rgba(79,140,255,.4); }
        /* Selection & hover overlays — an editor-owned layer drawn OVER the live render (Webflow/Figma
           style), positioned relative to the scrolling .host so it stays glued without per-scroll work. */
        .overlay { position: absolute; pointer-events: none; z-index: 20; box-sizing: border-box; }
        .overlay.hover { border: 1px solid var(--ve-hover-outline); }
        .overlay.sel { border: 2px solid var(--ve-primary, #4f8cff); }
        .tag { position: absolute; top: -18px; left: -2px; font: 600 10px/1.4 var(--ve-font, system-ui); padding: 1px 5px;
               border-radius: 4px 4px 0 0; white-space: nowrap; color: #fff; }
        .overlay.hover .tag { background: var(--ve-hover-outline); }
        .overlay.sel .tag { background: var(--ve-primary, #4f8cff); }
        .tag.below { top: auto; bottom: -18px; border-radius: 0 0 4px 4px; }
        .toolbar { position: absolute; top: -30px; right: -2px; display: flex; gap: 1px; pointer-events: auto;
                   background: var(--ve-primary, #4f8cff); border-radius: 6px; padding: 2px; box-shadow: 0 1px 4px rgba(0,0,0,.2); }
        .toolbar.below { top: auto; bottom: -30px; }
        .sticky { position: absolute; right: -2px; top: calc(100% + 4px); width: 14rem; max-height: 6.5rem; overflow: hidden; pointer-events: none;
                  background: var(--ve-note-bg); color: var(--ve-note-ink); border: 1px solid var(--ve-note-border); border-radius: 4px; padding: 0.3rem 0.45rem;
                  font: 11px/1.35 var(--ve-font, system-ui); box-shadow: var(--ve-shadow-popup); white-space: pre-wrap; z-index: 1; }
        .sticky.below { top: calc(100% + 34px); }
        .toolbar button { border: none; background: transparent; color: #fff; cursor: pointer; font-size: 12px;
                          line-height: 1; padding: 3px 5px; border-radius: 4px; }
        .toolbar button:hover { background: rgba(255,255,255,.25); }
        .empty-hint { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
                      pointer-events: none; color: var(--ve-tertiary, var(--ve-tertiary, #9aa2ad)); font: 13px var(--ve-font, system-ui); text-align: center; padding: 2rem; }
        .empty-hint button { pointer-events: auto; border: none; background: none; padding: 0; font: inherit; cursor: pointer; text-decoration: underline; color: var(--ve-primary-text, #2563eb); }
    `

    @property({ attribute: false }) doc?: PageDoc
    @property() baseUrl = ''
    /** True when the preview source is `client` (no render backend yet — Phase 7). Show a placeholder. */
    @property({ type: Boolean }) clientRender = false
    /**
     * The author pointed the editor at a backend. Until then (a YAML project with nothing running) a
     * backend that does not answer is the normal case, not a warning.
     */
    @property({ type: Boolean }) backendChosen = false
    /** A backend has answered in this session: if it stops, that is worth saying. */
    private answered = false
    /**
     * The design came from a share link the author has not trusted yet: whatever it would paint is
     * passed through the untrusted strip first (no `on…` attributes, raw HTML, triggers or code), on
     * both legs — the server's `__preview__` is asked with `_untrusted` too.
     */
    @property({ type: Boolean }) untrusted = false
    @property({ attribute: false }) selectedPath: NodePath | null = null
    /** The design system the canvas paints with; a change re-renders the current page. */
    @property() renderer: CanvasRendererId = 'neutral'
    /** Light/dark: set on the renderer's root, where Lumo's scoped tokens are declared. */
    @property() theme: 'light' | 'dark' = 'light'
    /** The width the page is framed at (px), or 0 to fill the pane — see model/viewport.ts. */
    @property({ type: Number }) frameWidth = 0
    /** The project's images: a page naming one shows it from where the host serves it. */
    @property({ attribute: false }) images: readonly ProjectImage[] = []
    /** The mount's files: what the OFFLINE render resolves partials, component refs and `${i18n.…}` from. */
    @property({ attribute: false }) files: ProjectFile[] = []

    @state() private error?: string
    /** A non-error note above the canvas (e.g. "backend unreachable — showing the offline render"). */
    @state() private info?: string
    @state() private dropIndicator: IndicatorBox | null = null
    @state() private dropZone: IndicatorBox | null = null
    /** Where the pointer is while a drag is on (the ghost follows it). */
    @state() private ghostAt: { x: number; y: number } | null = null
    @state() private selBox: IndicatorBox | null = null
    @state() private selTag = ''
    /** The selected component's design note, shown as a sticky on its box (it is never rendered). */
    @state() private selNote = ''
    @state() private hoverBox: IndicatorBox | null = null
    @state() private hoverTag = ''

    @query('mateu-ux') private ux?: HTMLElement & { applyFragment: (f: unknown) => void }
    @query('redwood-frame') private redwood?: RedwoodFrame

    @state() private selBelow = false
    @state() private hoverBelow = false
    private previewTimer?: number
    /**
     * Bumped when the page's STRUCTURE changes (a column added, a source re-pointed, a node moved), so
     * the renderer is mounted afresh: live components such as a grid keep state across a re-applied
     * fragment (its rows, its column cache) that would otherwise go stale. Label/text edits keep the
     * same element, so typing does not flicker.
     */
    @state() private uxKey = 0
    private lastShape?: string
    private repositionRaf = 0
    private lastYaml?: string
    // reactive: the Redwood frame is told (`dragging`) to let the pointer through while a drag is on,
    // or its iframe swallows the mousemove/mouseup and the drop never lands (nor the selection, nor undo)
    @state() private drag: DragSession | null = null
    private pendingDrop: { parentPath: NodePath; index: number } | null = null
    private suppressClick = false

    render() {
        return html`
            ${this.error ? html`<div class="status">Preview error: ${this.error}</div>` : ''}
            ${this.info && !this.error ? html`<div class="status info">${this.info}</div>` : ''}
            <div class="host ${this.renderer === 'redwood' ? 'redwood' : ''}" style=${this.frameWidth ? `width:${this.frameWidth}px` : ''} @mousemove=${this.onHover} @mouseleave=${this.clearHover}>
                <!-- preventNavigation stops mateu-ux from firing its OWN route-load. That load runs on the
                     first updated() (the reactive route/baseurl/instant defaults count as changes) and, with
                     no backend behind the editor, paints a "Not found" fragment that overwrites our render.
                     The canvas is the sole driver via applyFragment; it passes baseUrl straight to runAction,
                     so the ux never needs a route of its own. -->
                ${this.renderer === 'redwood'
                    // The real Redwood app, framed: it outlines the selection itself (a cross-origin
                    // frame's DOM is out of reach) and a click in it comes back as redwood-click.
                    // `dragging` only once a drag is REAL (past the threshold): a press that is just a
                    // click must reach the frame whole, or its click — the selection — never happens.
                    ? html`<redwood-frame ?dragging=${!!this.drag?.active} .selectedId=${this.selectedPath ? pathToId(this.selectedPath) : null}
                                          .selectedLabel=${this.selTag} @redwood-click=${this.onRedwoodClick}
                                          @redwood-press=${this.onRedwoodPress} @redwood-pointer=${this.onRedwoodPointer}></redwood-frame>`
                    : keyed(this.uxKey, html`<mateu-ux .preventNavigation=${true} theme=${this.theme}></mateu-ux>`)}
                ${this.isEmptyPage() ? html`<div class="empty-hint"><div>This page is empty.<br>Drag a component here, add one from the Insert panel, or
                    <button @click=${() => this.dispatchEvent(new CustomEvent('open-templates', { bubbles: true, composed: true }))}>start from a template</button></div></div>` : ''}
                ${this.hoverBox && !this.drag && this.renderer !== 'redwood' ? this.renderHoverOverlay() : ''}
                ${this.selBox && this.renderer !== 'redwood' ? this.renderSelectionOverlay() : ''}
                ${this.dropIndicator
                    ? html`<div class="drop-line" style=${styleMap({
                        left: this.dropIndicator.left + 'px', top: this.dropIndicator.top + 'px',
                        width: this.dropIndicator.width + 'px', height: this.dropIndicator.height + 'px' })}></div>`
                    : ''}
                ${this.dropZone
                    ? html`<div class="drop-zone" style=${styleMap({
                        left: this.dropZone.left + 'px', top: this.dropZone.top + 'px',
                        width: this.dropZone.width + 'px', height: this.dropZone.height + 'px' })}></div>`
                    : ''}
            </div>
            ${this.drag?.active && this.ghostAt
                ? html`<div class="drag-ghost ${this.dropIndicator ? '' : 'nowhere'}"
                            style=${styleMap({ left: this.ghostAt.x + 14 + 'px', top: this.ghostAt.y + 14 + 'px' })}>${this.ghostLabel()}</div>`
                : ''}
        `
    }

    /** What the ghost says: the component being added, or the one being moved. */
    private ghostLabel(): string {
        const drag = this.drag
        if (drag?.kind === 'add') return '+ ' + (drag.node?.type ?? 'component')
        const moved = drag?.from && this.doc ? nodeAt(this.doc, drag.from) : null
        return moved?.type ?? 'component'
    }

    connectedCallback() {
        super.connectedCallback()
        // A drag started in the palette (a NEW node) is announced document-wide; the canvas owns the
        // geometry, so it runs the session from here on.
        document.addEventListener('ve-drag-start', this.onPaletteDragStart as EventListener)
        // The overlays are positioned relative to the scrolling content, so they stay glued on scroll,
        // but the tag/toolbar flip above/below near the viewport top — recompute on scroll and resize.
        this.addEventListener('scroll', this.reposition, { passive: true })
        window.addEventListener('resize', this.reposition)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        document.removeEventListener('ve-drag-start', this.onPaletteDragStart as EventListener)
        this.removeEventListener('scroll', this.reposition)
        window.removeEventListener('resize', this.reposition)
        this.resizeObserver?.disconnect()
        this.settleTimers.forEach((t) => window.clearTimeout(t))
        // a preview scheduled before the canvas left the page must not run (or report) after it
        window.clearTimeout(this.previewTimer)
        this.endDrag()
    }

    private settleTimers: number[] = []
    private revealPending = false

    /**
     * Re-locate the selection after a render. The renderer paints asynchronously (Lit updates, custom
     * elements upgrading, Vaadin's own layout passes), so one frame is not enough: try again as the
     * page settles. Each pass looks the node up by its id afresh, so the outline follows the node to
     * wherever the new render put it — and disappears if it is no longer painted.
     */
    private settleHighlight() {
        this.settleTimers.forEach((t) => window.clearTimeout(t))
        requestAnimationFrame(() => { this.applyHighlight(); this.reveal() })
        // a pass that fires after the canvas left the page (or its document was torn down) has nothing to outline
        this.settleTimers = [80, 250, 600, 1200].map((ms) => window.setTimeout(() => { if (!this.isConnected) return; this.applyHighlight(); this.reveal() }, ms))
    }

    /**
     * A node inside a tab that is not showing (selected from Layers, or by undo) is not painted at
     * all: bring its tab to the front — the tab strip's own selection, or a collapsed `<details>`
     * (the DS-neutral tabs/accordion) opened — so it can be outlined. Returns whether anything changed.
     */
    private showTabsOf(path: NodePath): boolean {
        let changed = false
        for (let i = 1; i <= path.length; i++) {
            const el = deepQueryById(this.ux, pathToId(path.slice(0, i)))
            if (!el) continue
            if (el.localName === 'vaadin-tab') {
                const tabs = el.closest('vaadin-tabs') as (HTMLElement & { selected?: number }) | null
                const index = tabs ? Array.prototype.indexOf.call(tabs.querySelectorAll('vaadin-tab'), el) : -1
                if (tabs && index >= 0 && tabs.selected !== index) { tabs.selected = index; changed = true }
            } else if (el instanceof HTMLDetailsElement && !el.open && i < path.length) {
                el.open = true
                changed = true
            } else if (el.classList.contains('strip') && i < path.length) {
                // a folded foldout panel: unfold it with its own control (let that one click through)
                const control = (el.matches('[role=button]') ? el : el.querySelector('button')) as HTMLElement | null
                if (control) {
                    this.passThrough = true
                    try { control.click() } finally { this.passThrough = false }
                    changed = true
                }
            }
        }
        return changed
    }

    /** Scroll the selected node into the canvas viewport (once per selection), if it is painted. */
    private reveal() {
        if (!this.revealPending || !this.selectedPath || this.renderer === 'redwood') return
        let el = deepQueryById(this.ux, pathToId(this.selectedPath))
        if (!el || !el.getClientRects().length) {
            if (this.showTabsOf(this.selectedPath)) { this.settleHighlight(); return }
            el = null
        }
        if (!el) return
        this.revealPending = false
        const view = this.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        if (r.top >= view.top && r.bottom <= view.bottom) return
        // nearest: a node already partly visible moves the least; a tall node shows its top
        this.scrollTop += r.height > view.height ? r.top - view.top - 40 : (r.top < view.top ? r.top - view.top - 40 : r.bottom - view.bottom + 40)
    }

    private reposition = () => {
        if (this.repositionRaf) return
        this.repositionRaf = requestAnimationFrame(() => {
            this.repositionRaf = 0
            this.applyHighlight()
            this.clearHover()
        })
    }

    firstUpdated() {
        const host = this.renderRoot.querySelector('.host') as HTMLElement | null
        for (const name of INERT_EVENTS) {
            host?.addEventListener(name, (ev) => { ev.stopPropagation(); ev.preventDefault() }, true)
        }
        for (const name of BLOCKED_EVENTS) host?.addEventListener(name, this.onCapture, true)
        // a click on the canvas around the page (its gutters) selects the page root
        host?.addEventListener('click', (e) => {
            if (e.composedPath()[0] !== host || this.suppressClick || !this.doc) return
            this.dispatchEvent(new CustomEvent('node-selected', { detail: { path: [] }, bubbles: true, composed: true }))
        })
        // The page reflows on its own (fonts, lazy custom elements, an image arriving): keep the
        // selection box glued to its node whatever moved it.
        if (host && typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.reposition())
            this.resizeObserver.observe(host)
        }
    }

    private resizeObserver?: ResizeObserver

    /** True when the event happened INSIDE the rendered page (not on the editor's own overlays). */
    private inPage(e: Event): boolean {
        return !!this.ux && e.composedPath().includes(this.ux)
    }

    /**
     * Capture-phase guard over the rendered page: the canvas is a design surface, so the page never
     * sees a press. A click selects the innermost node under it; a mousedown may start a move-drag.
     */
    /** Set while the canvas itself operates the page (unfolding a panel to show a selection). */
    private passThrough = false

    private onCapture = (e: Event) => {
        if (this.passThrough || !this.inPage(e)) return
        // The tab strip of a TabLayout is the one control that is ALSO a way to look at the page
        // (the other tab's content is not painted at all): let it switch tabs, and still select.
        const tabHeader = e.composedPath().some((t) => t instanceof Element && (t.localName === 'vaadin-tab' || t.getAttribute('role') === 'tab'))
        if (!tabHeader || e.type !== 'click') {
            e.stopPropagation()
            if (e.cancelable && PREVENTED_EVENTS.has(e.type)) e.preventDefault()
        }
        if (e.type === 'mousedown') { releaseField(); this.onMouseDown(e as MouseEvent) }
        else if (e.type === 'click') this.onClick(e as MouseEvent)
    }

    updated(changed: PropertyValues) {
        // Re-render against the new backend when the preview source changes, even if the YAML is unchanged.
        if (changed.has('baseUrl') || changed.has('clientRender') || changed.has('renderer') || changed.has('files') || changed.has('untrusted')) this.lastYaml = ''
        if (changed.has('doc') || changed.has('baseUrl') || changed.has('clientRender') || changed.has('renderer') || changed.has('images') || changed.has('files') || changed.has('untrusted')) this.schedulePreview()
        if (changed.has('selectedPath')) {
            this.applyHighlight()
            // Selected from Layers (or by undo, or by adding a node): bring it into view. A node
            // painted a moment later (the canvas is still rendering) is revealed when it lands.
            this.revealPending = true
            this.reveal()
        }
        if (changed.has('frameWidth')) {
            this.toggleAttribute('framed', this.frameWidth > 0)
            this.clearHover()
            // The page reflows to the new width; the selection box has to follow it.
            this.settleHighlight()
        }
    }

    private schedulePreview() {
        if (!this.doc) return
        const yaml = decorateForPreview(this.doc, this.images)
        if (yaml === this.lastYaml) return
        this.lastYaml = yaml
        window.clearTimeout(this.previewTimer)
        this.previewTimer = window.setTimeout(() => this.preview(yaml), 200)
    }

    private async preview(yaml: string) {
        if (this.clientRender) { this.renderClientSide(yaml); return }
        // A bare re-render (applyFragment) of the same component tree would keep the previous
        // renderer's DOM; clear it first so a renderer switch really repaints.
        try {
            const increment: any = await mateuApiClient.runAction(
                this.baseUrl, '', '', '__preview__', 've-canvas',
                undefined, undefined, {}, { _yaml: yaml, ...(this.untrusted ? { _untrusted: true } : {}) },
                this.ux ?? this, false,
            )
            const fragment = increment?.fragments?.[0]
            if (!fragment) { this.error = 'backend returned no fragment'; return }
            this.error = undefined
            this.info = undefined
            this.answered = true
            this.paint(fragment)
            this.status('ok', `Rendered by the backend at ${this.baseUrl || 'this origin'}`)
        } catch (e: any) {
            // No backend (or it is down): a classless page still renders in the browser — say so,
            // instead of leaving the author staring at an error with nothing on the canvas.
            const reason = e?.message ?? String(e)
            if (this.renderClientSide(yaml, true)) {
                if (!this.backendChosen && !this.answered) {
                    this.info = undefined
                    this.status('client', `Drawn in the browser: no app is running at ${this.baseUrl || 'this address'}, and this page does not need one`)
                    return
                }
                this.info = `The backend did not answer (${reason}) — showing the offline render. Server-only behaviour (view models) is not previewed.`
                this.status('fallback', this.info)
            } else {
                this.error = reason
                this.status('error', reason)
            }
        }
    }

    private async paint(fragment: unknown) {
        if (this.untrusted) fragment = neutralizeUntrusted(fragment)
        if (this.renderer === 'redwood') {
            await this.updateComplete
            this.redwood?.show(fragment as never)
            return
        }
        const shape = this.doc ? shapeOf(this.doc.layout) + '|' + this.renderer : ''
        if (this.lastShape !== undefined && shape !== this.lastShape) {
            this.uxKey++
            await this.updateComplete
        }
        this.lastShape = shape
        this.ux?.applyFragment(fragment as never)
        this.settleHighlight()
    }

    private status(kind: 'ok' | 'fallback' | 'error' | 'client', text: string) {
        // an async preview that settles after the canvas was removed reports to nobody
        if (!this.isConnected) return
        this.dispatchEvent(new CustomEvent('preview-status', { detail: { kind, text }, bubbles: true, composed: true }))
    }

    /**
     * Render OFFLINE via the coherence Phase 6 client-side expander — the truest €0 path, no backend at
     * all. Works for a classless (backend-free) definition; a view-model-bound page still needs a backend
     * for its inferred fields, so it falls back to an honest message.
     */
    private renderClientSide(yaml: string, fallback = false): boolean {
        try {
            // partials, component refs and ${i18n.…} resolved from the project's files, as Play does —
            // the inlined roots keep the reference's ve- id, so a partial stays one selectable node
            const tree = resolveForCanvas(parseSpec(yaml), this.files) as Record<string, unknown>
            const spec: DefinitionSpec = this.doc?.modelView
                ? { viewModel: this.doc.modelView, layout: tree as DefinitionSpec['layout'] }
                : (tree as DefinitionSpec)
            if (!isClientExpandable(spec)) {
                if (fallback) return false
                this.error =
                    'Client render is backend-free — it needs a classless definition, but this page binds a view model. Use remote/local/mock to preview it.'
                this.status('error', this.error)
                return false
            }
            const fragment = expandDefinition(spec, 'preview')?.fragments?.[0]
            if (!fragment) { if (!fallback) this.error = 'the client expander returned no fragment'; return false }
            this.error = undefined
            if (!fallback) { this.info = undefined; this.status('client', 'Rendered in the browser by the client-side expander — no backend') }
            this.paint(fragment)
            return true
        } catch (e: any) {
            if (!fallback) { this.error = e?.message ?? String(e); this.status('error', this.error!) }
            return false
        }
    }

    /** A click in the Redwood frame: the node the app painted there (its data-node-id). */
    private onRedwoodClick = (e: CustomEvent<{ id: string | null }>) => {
        // a click on the page's bare background (no painted component under it) is the page root's
        const path = e.detail.id ? idToPath(e.detail.id) : []
        if (!path) return
        this.dispatchEvent(new CustomEvent('node-selected', { detail: { path }, bubbles: true, composed: true }))
    }

    private onClick(e: MouseEvent) {
        if (this.suppressClick) { this.suppressClick = false; return }
        const path = nodePathOfEventPath(e.composedPath())
        if (!path) return
        this.dispatchEvent(new CustomEvent('node-selected', { detail: { path }, bubbles: true, composed: true }))
    }

    /**
     * True when the page really is empty — a bare container with no children and nothing else set —
     * so the drop hint shows. A Listing or a Form has no `content` children yet is anything but empty.
     */
    private isEmptyPage(): boolean {
        const root = this.doc?.layout
        if (!root || !isContainer(root)) return false
        if (Array.isArray(root.content) && root.content.length) return false
        if (presentSlots(root).length) return false
        return scalarProps(root).every((k) => ['id', '$schema', 'style', 'cssClasses', 'spacing', 'padding'].includes(k))
    }

    /** Recompute the selection overlay box + tag from the current selectedPath and rendered DOM. */
    private applyHighlight() {
        if (!this.selectedPath || !this.doc) { this.selBox = null; this.selTag = ''; this.selNote = ''; return }
        this.selBox = this.boxFor(this.selectedPath)
        const node = nodeAt(this.doc, this.selectedPath)
        this.selTag = node?.type ?? ''
        this.selNote = typeof node?.note === 'string' ? node.note.trim() : ''
        this.selBelow = this.wantsBelow(this.selectedPath)
    }

    /** A node's rectangle, relative to the scrolling `.host` content box (so overlays stay glued). */
    private boxFor(path: NodePath): IndicatorBox | null {
        const el = deepQueryById(this.ux, pathToId(path))
        // not painted, or painted but hidden (an inactive tab, a closed panel): no box to draw
        if (!el || !el.getClientRects().length) return null
        const host = this.renderRoot.querySelector('.host') as HTMLElement
        const hr = host.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        return { left: r.left - hr.left, top: r.top - hr.top, width: r.width, height: r.height }
    }

    /** True when there is no room for the tag/toolbar above the node within the scroller viewport. */
    private wantsBelow(path: NodePath): boolean {
        const el = deepQueryById(this.ux, pathToId(path))
        if (!el) return false
        return el.getBoundingClientRect().top - this.getBoundingClientRect().top < 34
    }

    private renderSelectionOverlay() {
        const b = this.selBox!
        // a component narrower than its name and its buttons: the buttons go after the name, not over it
        const narrow = b.width < this.selTag.length * 7 + 130
        const stop = (e: Event) => e.stopPropagation()
        return html`<div class="overlay sel" @mousedown=${stop} style=${styleMap({
            left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' })}>
            <span class="tag ${this.selBelow ? 'below' : ''}">${this.selTag}</span>
            ${this.selNote ? html`<div class="sticky ${this.selBelow ? 'below' : ''}" title="Design note — not rendered">✎ ${this.selNote}</div>` : ''}
            <div class="toolbar ${this.selBelow ? 'below' : ''}" style=${narrow ? `right:auto; left:${this.selTag.length * 7 + 14}px` : ''} @mousedown=${stop} @click=${stop}>
                <button title="Select parent" @click=${this.selectParent}>⤴</button>
                <button title="Move up" @click=${() => this.emitMove(-1)}>↑</button>
                <button title="Move down" @click=${() => this.emitMove(1)}>↓</button>
                <button title="Duplicate" @click=${this.emitDuplicate}>⧉</button>
                <button title="Delete" @click=${this.emitDelete}>✕</button>
            </div>
        </div>`
    }

    private renderHoverOverlay() {
        const b = this.hoverBox!
        return html`<div class="overlay hover" style=${styleMap({
            left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' })}>
            <span class="tag ${this.hoverBelow ? 'below' : ''}">${this.hoverTag}</span>
        </div>`
    }

    private onHover = (e: MouseEvent) => {
        if (this.drag) { this.clearHover(); return }
        // Use the event's composed path (pierces open shadow roots) — the same reliable mechanism as
        // onClick. document.elementsFromPoint retargets to the shadow host, so it can't see ve- nodes.
        const path = nodePathOfEventPath(e.composedPath())
        if (!path || (this.selectedPath && samePath(path, this.selectedPath))) { this.clearHover(); return }
        this.hoverBox = this.boxFor(path)
        this.hoverTag = this.doc ? (nodeAt(this.doc, path)?.type ?? '') : ''
        this.hoverBelow = this.wantsBelow(path)
    }

    private clearHover = () => { this.hoverBox = null; this.hoverTag = '' }

    // --- selection toolbar actions (dispatch the events the shell already handles) ---
    private selectParent = () => {
        if (!this.selectedPath || this.selectedPath.length === 0) return
        const path = this.selectedPath.slice(0, -1)
        this.dispatchEvent(new CustomEvent('node-selected', { detail: { path }, bubbles: true, composed: true }))
    }
    private emitMove = (delta: number) =>
        this.dispatchEvent(new CustomEvent('node-move', { detail: { delta }, bubbles: true, composed: true }))
    private emitDuplicate = () =>
        this.dispatchEvent(new CustomEvent('node-duplicate', { bubbles: true, composed: true }))
    private emitDelete = () =>
        this.dispatchEvent(new CustomEvent('node-delete', { bubbles: true, composed: true }))

    // --- pointer-based drag & drop ---

    /** Left-button press on a canvas node → potential reposition drag (becomes real past threshold). */
    private onMouseDown(e: MouseEvent) {
        if (e.button !== 0) return
        const path = nodePathOfEventPath(e.composedPath())
        if (!path || path.length === 0) return // ignore the root / untagged area
        this.startDrag({ kind: 'move', from: path, startX: e.clientX, startY: e.clientY, active: false })
    }

    /**
     * A press on a node painted in the Redwood frame (relayed by the frame, already in editor
     * coordinates): the same potential MOVE drag as a press on the Vaadin canvas. The frame keeps the
     * mouse while the button is down, so it relays the moves and the release too (onRedwoodPointer);
     * a press that never travels past the threshold ends as a plain click, which the frame reports
     * as redwood-click (the selection).
     */
    private onRedwoodPress = (e: CustomEvent<{ id: string; clientX: number; clientY: number }>) => {
        if (this.drag) return
        releaseField()
        const path = idToPath(e.detail.id)
        if (!path || path.length === 0) return // the page root is not moved
        this.startDrag({ kind: 'move', from: path, startX: e.detail.clientX, startY: e.detail.clientY, active: false })
    }

    /** The pointer moving / released while a press made in the Redwood frame lasts (editor coordinates). */
    private onRedwoodPointer = (e: CustomEvent<{ phase: 'move' | 'up'; clientX: number; clientY: number }>) => {
        if (!this.drag) return
        const point = { clientX: e.detail.clientX, clientY: e.detail.clientY } as MouseEvent
        if (e.detail.phase === 'up') this.onDocMouseUp()
        else this.onDocMouseMove(point)
    }

    private onPaletteDragStart = (e: CustomEvent) => {
        const { node, clientX, clientY } = e.detail as { node: PageNode; clientX: number; clientY: number }
        this.startDrag({ kind: 'add', node, startX: clientX, startY: clientY, active: true })
        this.ghostAt = { x: clientX, y: clientY }
        this.grab()
    }

    private startDrag(session: DragSession) {
        this.drag = session
        // a cross-origin Redwood frame reports where its nodes are by message: ask now, it lands before the first move
        this.redwood?.measure()
        window.addEventListener('mousemove', this.onDocMouseMove, true)
        window.addEventListener('mouseup', this.onDocMouseUp, true)
    }

    private onDocMouseMove = (e: MouseEvent) => {
        const drag = this.drag
        if (!drag) return
        if (!drag.active) {
            if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD) return
            // reassigned, not mutated: the Redwood frame lets the pointer through (`dragging`) from here
            this.drag = { ...drag, active: true }
            this.grab()
        }
        this.ghostAt = { x: e.clientX, y: e.clientY }
        const target = this.computeDrop(e.clientX, e.clientY)
        this.pendingDrop = target ? { parentPath: target.parentPath, index: target.index } : null
        this.dropIndicator = target ? target.indicator : null
        this.dropZone = target ? target.zone : null
    }

    private grab() {
        document.body.style.userSelect = 'none'
        document.body.style.cursor = 'grabbing'
    }

    private onDocMouseUp = () => {
        const drag = this.drag
        const to = this.pendingDrop
        this.endDrag()
        // the click that ends a real drag is not a selection (nor a click on the page's background)
        if (drag?.active) {
            this.suppressClick = true
            // a drag released where no click follows must not swallow the NEXT real click
            window.setTimeout(() => { this.suppressClick = false }, 0)
        }
        if (!drag || !drag.active || !to) return
        if (drag.kind === 'move' && drag.from) {
            this.dispatchEvent(new CustomEvent('node-moved', { detail: { from: drag.from, to }, bubbles: true, composed: true }))
        } else if (drag.kind === 'add' && drag.node) {
            this.dispatchEvent(new CustomEvent('node-dropped', { detail: { node: drag.node, to }, bubbles: true, composed: true }))
        }
    }

    private endDrag() {
        window.removeEventListener('mousemove', this.onDocMouseMove, true)
        window.removeEventListener('mouseup', this.onDocMouseUp, true)
        this.drag = null
        this.pendingDrop = null
        this.dropIndicator = null
        this.dropZone = null
        this.ghostAt = null
        document.body.style.removeProperty('user-select')
        document.body.style.removeProperty('cursor')
    }

    /** Resolve where a drop at (x,y) would land: a parent container path + child index. */
    private computeDrop(x: number, y: number): DropTarget | null {
        if (!this.doc) return null
        const el = this.taggedAtPoint(x, y)
        if (!el) {
            const host = this.renderRoot.querySelector('.host') as HTMLElement
            const r = host.getBoundingClientRect()
            const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
            return inside ? this.dropIntoContainer([], 'column', x, y) : null // empty canvas → end of root
        }
        const path = idToPath(el.id)
        if (!path) return null
        // Don't drop a node into itself or its own subtree.
        if (this.drag?.kind === 'move' && this.drag.from && isPrefixPath(this.drag.from, path)) return null
        const node = nodeAt(this.doc, path)
        if (node && isContainer(node)) {
            return this.dropIntoContainer(path, node.type === 'HorizontalLayout' ? 'row' : 'column', x, y)
        }
        const parentPath = path.slice(0, -1)
        const last = path[path.length - 1]
        // A slot item (a toolbar button, a tab…) is reordered from the Layers panel, not dropped around.
        if (typeof last !== 'number') return null
        const parent = parentPath.length ? nodeAt(this.doc, parentPath) : this.doc.layout
        const orient: Orient = parent?.type === 'HorizontalLayout' ? 'row' : 'column'
        const after = orient === 'row' ? x > el.left + el.width / 2 : y > el.top + el.height / 2
        const index = last + (after ? 1 : 0)
        return { parentPath, index, indicator: this.lineFor(parentPath, orient, index), zone: this.zoneOf(parentPath) }
    }

    private dropIntoContainer(parentPath: NodePath, orient: Orient, x: number, y: number): DropTarget {
        const parent = parentPath.length ? nodeAt(this.doc!, parentPath) : this.doc!.layout
        const count = parent?.content?.length ?? 0
        let index = count
        for (let i = 0; i < count; i++) {
            const r = this.childRect(parentPath, i)
            if (!r) continue
            const mid = orient === 'row' ? r.left + r.width / 2 : r.top + r.height / 2
            const p = orient === 'row' ? x : y
            if (p < mid) { index = i; break }
        }
        return { parentPath, index, indicator: this.lineFor(parentPath, orient, index), zone: this.zoneOf(parentPath) }
    }

    /** The box of the container a drop lands in (relative to .host), when it is painted (the root's is the page). */
    private zoneOf(parentPath: NodePath): IndicatorBox | null {
        if (!parentPath.length) return null
        const r = this.rectOfId(pathToId(parentPath))
        if (!r) return null
        const hostRect = (this.renderRoot.querySelector('.host') as HTMLElement).getBoundingClientRect()
        return { left: r.left - hostRect.left, top: r.top - hostRect.top, width: r.width, height: r.height }
    }

    /**
     * Every painted node's box. The Vaadin canvas walks its own render; the Redwood one asks the
     * frame (whose DOM the pointer cannot reach while a drag is on — the iframe lets it through).
     */
    private nodeBoxes(): NodeBox[] {
        if (this.renderer === 'redwood') return withContainerBoxes(this.redwood?.nodeBoxes() ?? [])
        return deepCollectTagged(this.ux).map((el) => {
            const r = el.getBoundingClientRect()
            return { id: nodeIdOf(el)!, left: r.left, top: r.top, width: r.width, height: r.height }
        })
    }

    private rectOfId(id: string): NodeBox | null {
        if (this.renderer === 'redwood') return this.nodeBoxes().find((b) => b.id === id) ?? null
        const el = deepQueryById(this.ux, id)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { id, left: r.left, top: r.top, width: r.width, height: r.height }
    }

    /**
     * The DEEPEST `ve-`-tagged element whose box contains (x,y). A geometric hit test over the tagged
     * elements, because `document.elementsFromPoint` retargets to the shadow host and never reaches
     * the nodes inside `mateu-ux`'s shadow tree — so drag positioning must not rely on it.
     */
    private taggedAtPoint(x: number, y: number): NodeBox | null {
        let best: NodeBox | null = null
        let bestDepth = -1
        let bestArea = Infinity
        for (const el of this.nodeBoxes()) {
            const r = el
            if (x < r.left || x > r.left + r.width || y < r.top || y > r.top + r.height) continue
            const depth = (idToPath(el.id)?.length ?? 0)
            const area = r.width * r.height
            if (depth > bestDepth || (depth === bestDepth && area < bestArea)) {
                best = el; bestDepth = depth; bestArea = area
            }
        }
        return best
    }

    private childRect(parentPath: NodePath, i: number): NodeBox | null {
        return this.rectOfId(pathToId([...parentPath, i]))
    }

    /** Geometry of the insertion line (relative to the scrolling .host content box). */
    private lineFor(parentPath: NodePath, orient: Orient, index: number): IndicatorBox {
        const host = this.renderRoot.querySelector('.host') as HTMLElement
        const hostRect = host.getBoundingClientRect()
        const pRect: IndicatorBox = this.rectOfId(pathToId(parentPath)) ?? hostRect
        const count = (parentPath.length ? nodeAt(this.doc!, parentPath) : this.doc!.layout)?.content?.length ?? 0
        if (orient === 'column') {
            const r = index < count ? this.childRect(parentPath, index) : this.childRect(parentPath, count - 1)
            const yy = r ? (index < count ? r.top : r.top + r.height) : pRect.top
            return { left: pRect.left - hostRect.left, top: yy - hostRect.top - 1, width: pRect.width, height: 2 }
        }
        const r = index < count ? this.childRect(parentPath, index) : this.childRect(parentPath, count - 1)
        const xx = r ? (index < count ? r.left : r.left + r.width) : pRect.left
        return { left: xx - hostRect.left - 1, top: pRect.top - hostRect.top, width: 2, height: pRect.height }
    }
}

/** A node tree's structure — types, bindings, data sources and nesting, not its labels or texts. */
function shapeOf(node: unknown): string {
    if (Array.isArray(node)) return '[' + node.map(shapeOf).join(',') + ']'
    if (!node || typeof node !== 'object') return ''
    const n = node as Record<string, unknown>
    const parts: string[] = [String(n.type ?? '')]
    if (typeof n.id === 'string') parts.push('#' + n.id)
    for (const k of ['rowsSource', 'optionsSource', 'stereotype', 'dataType', 'gridLayout', 'listingType']) {
        if (n[k] !== undefined) parts.push(k + '=' + JSON.stringify(n[k]))
    }
    for (const [k, v] of Object.entries(n)) if (Array.isArray(v) && v.some((c) => c && typeof c === 'object')) parts.push(k + shapeOf(v))
    return parts.join(' ')
}

/** Every node-tagged element under `root` (data-node-id or a `ve-` id), piercing open shadow roots. */
function deepCollectTagged(root: Element | undefined): HTMLElement[] {
    const out: HTMLElement[] = []
    const visit = (node: Element) => {
        if (node instanceof HTMLElement && nodeIdOf(node)) out.push(node)
        const scope = node.shadowRoot ?? node
        for (const c of Array.from(scope.querySelectorAll('*'))) {
            if (c.shadowRoot) visit(c)
            else if (c instanceof HTMLElement && nodeIdOf(c)) out.push(c)
        }
    }
    if (root) visit(root)
    return out
}

/**
 * The boxes plus one per container that has none of its own — the union of its painted descendants'.
 * Redwood stamps the atoms it paints, not every layout around them (a FormLayout, a row of buttons),
 * and a drop between two fields must still land in their container.
 */
export function withContainerBoxes(boxes: NodeBox[]): NodeBox[] {
    const own = new Set(boxes.map((b) => b.id))
    const unions = new Map<string, { left: number; top: number; right: number; bottom: number }>()
    for (const b of boxes) {
        const path = idToPath(b.id)
        if (!path) continue
        for (let i = path.length - 1; i >= 1; i--) {
            const id = pathToId(path.slice(0, i))
            if (own.has(id)) continue
            const u = unions.get(id)
            unions.set(id, u
                ? { left: Math.min(u.left, b.left), top: Math.min(u.top, b.top), right: Math.max(u.right, b.left + b.width), bottom: Math.max(u.bottom, b.top + b.height) }
                : { left: b.left, top: b.top, right: b.left + b.width, bottom: b.top + b.height })
        }
    }
    return [...boxes, ...[...unions].map(([id, u]) => ({ id, left: u.left, top: u.top, width: u.right - u.left, height: u.bottom - u.top }))]
}

/** True when `prefix` is `path` or an ancestor of it. */
function isPrefixPath(prefix: NodePath, path: NodePath): boolean {
    return prefix.length <= path.length && prefix.every((v, i) => path[i] === v)
}

/** True when two node paths are identical. */
function samePath(a: NodePath, b: NodePath): boolean {
    return a.length === b.length && a.every((v, i) => v === b[i])
}

/**
 * The element painted for a node id anywhere under `root`, piercing shadow roots: the one stamped
 * `data-node-id` (every painted component), else the one whose DOM id it is.
 */
function deepQueryById(root: Element | undefined, id: string): HTMLElement | null {
    const escape = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape : (v: string) => v.replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c)
    return deepQuery(root, `[data-node-id="${escape(id)}"]`) ?? deepQuery(root, `#${escape(id)}`)
}

function deepQuery(root: Element | undefined, selector: string): HTMLElement | null {
    if (!root) return null
    const direct = (root.shadowRoot ?? root).querySelector(selector) as HTMLElement | null
    if (direct) return direct
    const walk = (node: Element): HTMLElement | null => {
        const sr = node.shadowRoot
        if (sr) {
            const hit = sr.querySelector(selector) as HTMLElement | null
            if (hit) return hit
            for (const c of Array.from(sr.querySelectorAll('*'))) {
                const r = walk(c)
                if (r) return r
            }
        }
        for (const c of Array.from(node.children)) {
            const r = walk(c)
            if (r) return r
        }
        return null
    }
    return walk(root)
}

declare global {
    interface HTMLElementTagNameMap { 'editor-canvas': EditorCanvas }
    interface GlobalEventHandlersEventMap { 've-drag-start': CustomEvent }
}

/**
 * A press on the canvas leaves the field being edited: the canvas cancels the press (so the page never
 * reacts to it), and with it the focus change. The field kept the focus, so its edit was not applied and
 * the editor's shortcuts (undo, delete, arrows) answered as if the author were still typing.
 */
export function releaseField(): void {
    let active = document.activeElement
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    if (active instanceof HTMLElement && active !== document.body && !(active instanceof HTMLIFrameElement)) active.blur()
}
