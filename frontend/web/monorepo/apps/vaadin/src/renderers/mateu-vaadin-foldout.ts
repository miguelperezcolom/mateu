import { css, html, LitElement, nothing } from "lit";
import { customElement, property, query, state } from 'lit/decorators.js';
import FoldoutPanelInfo from "@mateu/shared/apiClients/dtos/componentmetadata/FoldoutPanelInfo";
import FoldoutNavigation from "@mateu/shared/apiClients/dtos/componentmetadata/FoldoutNavigation";
import { foldoutOpenStates, foldoutSectionStyle, visibleSections, wheelToRow, VerticalScroller } from "@infra/ui/foldoutGeometry.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'

/**
 * Vaadin-specific foldout, drawn as Redwood's (oj-sp-foldout-layout, see foldoutGeometry.ts): a
 * horizontal row of full-height sections — the overview as a fixed 25rem rail, each panel FIXED to
 * its declared wire width (the leftover of the row goes between them, not into them), a panel sent
 * with open=false as a narrow vertical title strip that opens on click, and a row of paging dots
 * when the sections don't all fit.
 *
 * - Every section (the overview + each panel) is fully visible and runs top to bottom; when they
 *   don't all fit, the row scrolls left/right like a carousel, SNAPPING each column flush to the
 *   left edge (scroll-snap) instead of scrolling continuously.
 * - The title, toolbar (object navigation) and badges live INSIDE the first section (the overview
 *   column) — there is no shared full-width header band.
 * - The first section is PINNED to the left edge while you scroll (native `position: sticky`), so
 *   it doesn't disappear on the first scroll; only once the scroll passes the overview's own width
 *   does it slide out smoothly and travel with the rest. Scrolling back re-pins it. Implemented with
 *   a `translateX(min(0, width - scrollLeft))` applied on top of the sticky pin — 0 while pinned,
 *   negative (sliding out) past the threshold, so there is no jump at the release point.
 *
 * Content arrives through light-DOM slots exactly like the shared component: slot="overview" and
 * slot="panel-N".
 */
/** The nearest ancestor that scrolls vertically (across shadow roots), or the document's. */
/** The author set a height (or a max-height) on the layout through its `style`. */
export function declaresHeight(el: HTMLElement): boolean {
    return !!(el.style.height || el.style.maxHeight)
}

function scrollParentOf(el: Element): Element | null {
    let node: Node | null = el
    while (node) {
        const parent: Node | null = (node as Element).parentElement
            ?? ((node.getRootNode() as ShadowRoot).host as Node | undefined) ?? null
        if (!parent || parent === node) break
        if (parent instanceof Element) {
            const oy = getComputedStyle(parent).overflowY
            if (oy === 'auto' || oy === 'scroll') return parent
        }
        node = parent
    }
    return document.scrollingElement
}

@customElement('mateu-vaadin-foldout')
export class MateuVaadinFoldout extends LitElement {

    @property({ type: Array })
    panels: FoldoutPanelInfo[] = []

    @property({ type: String })
    headerTitle = ''

    @property({ type: Array })
    badges: string[] = []

    @property({ attribute: false })
    navigation: FoldoutNavigation | null = null

    // actionId dispatched by the overview's Edit affordance ('' = no Edit button)
    @property({ type: String })
    overviewEditActionId = ''

    @query('.rail') private _rail?: HTMLElement
    @query('.section--first') private _first?: HTMLElement

    private _raf = 0
    private _snapping = false

    // Whether the carousel can still scroll left / right (drive the paging dots).
    @state()
    private _less = false
    @state()
    private _more = false

    // Open/closed per panel: from the wire (open=false → strip; autoOpen → open while it fits the
    // row, foldoutOpenStates), then what the user toggles — a toggle wins for that panel until
    // another set of panels arrives (a navigation).
    @state()
    private _open: boolean[] = []
    private _openKey = ''
    private _toggled: (boolean | undefined)[] = []

    // Which sections are in view (overview first): the filled paging dots.
    @state()
    private _visible: boolean[] = []

    protected willUpdate(changed: Map<string, unknown>) {
        if (changed.has('panels')) {
            const key = (this.panels ?? []).map(p => p?.title ?? '').join('\u0001')
            if (key !== this._openKey) {
                this._openKey = key
                this._toggled = []
            }
            this._applyOpen()
        }
    }

    // The row's width decides the auto panels; null before the first layout (all auto panels open).
    private _applyOpen() {
        const available = this.clientWidth || null
        const remPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        const gapPx = Number.parseFloat(getComputedStyle(this).getPropertyValue('--mateu-foldout-gap')) || 0
        const next = foldoutOpenStates(this.panels, available, {
            overviewPx: 25 * remPx, stripPx: 3 * remPx, defaultPanelPx: 22 * remPx, remPx, gapPx,
        }).map((open, i) => this._toggled[i] ?? open)
        if (next.join() !== this._open.join()) {
            this._open = next
        }
    }

    /** A rejected save reveals the folded panel holding its first invalid field (revealInvalid.ts). */
    mateuReveal(child: Element) {
        const match = /^panel-(\d+)$/.exec(child.getAttribute('slot') ?? '')
        if (!match) return
        const index = Number(match[1])
        if (this._open[index] === false) this._toggle(index)
    }

    private _toggle(index: number) {
        const next = [...this._open]
        next[index] = !(next[index] ?? true)
        this._toggled[index] = next[index]
        this._open = next
        // the row changed width: re-measure once the strip/panel has been laid out
        requestAnimationFrame(() => this._syncPin())
    }

    // A dot brings its section to the left edge (the overview: back to the start).
    private _goTo(index: number) {
        const rail = this._rail
        if (!rail) {
            return
        }
        const sections = [...this.renderRoot.querySelectorAll<HTMLElement>('.section')]
        // the overview stays pinned for one step, so the first panel is reached from the start;
        // any later one is brought flush to the left edge (the overview has slid out by then)
        const pinnable = (this._first?.offsetWidth ?? 0) < rail.clientWidth * 0.6
        const target = index === 0 || (index === 1 && pinnable) ? 0 : (sections[index]?.offsetLeft ?? 0)
        const max = rail.scrollWidth - rail.clientWidth
        this._snapping = true
        rail.scrollTo({ left: Math.max(0, Math.min(target, max)), behavior: 'smooth' })
        window.setTimeout(() => { this._snapping = false }, 400)
    }

    private navAction(actionId?: string) {
        if (!actionId) {
            return
        }
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId, parameters: {} },
            bubbles: true,
            composed: true
        }))
    }

    private _onScroll = () => {
        if (!this._raf) {
            this._raf = requestAnimationFrame(() => {
                this._raf = 0
                this._syncPin()
            })
        }
    }

    // Carousel snapping is done in JS (not CSS scroll-snap, which fights the pin transform on the
    // first section): when free scrolling ends, glide to the nearest section boundary. A scroll
    // driven by the WHEEL is left where it stops (Redwood's foldout scrolls freely under the wheel;
    // snapping each notch back would undo it).
    private _onScrollEnd = () => {
        if (!this._snapping && Date.now() - this._lastWheel > 400) {
            this._snapToNearest()
        }
    }

    private _lastWheel = 0

    // The mouse wheel over the foldout pages the row (down → the folds to the right, up → back),
    // as Redwood's foldout does — unless an inner element under the pointer can still scroll
    // vertically that way, or the row is already at that end (then the page scrolls).
    private _onWheel = (e: WheelEvent) => {
        const rail = this._rail
        if (!rail || e.ctrlKey || e.defaultPrevented) {
            return
        }
        const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? rail.clientWidth : 1
        const inner: VerticalScroller[] = []
        for (const node of e.composedPath()) {
            if (node === rail) {
                break
            }
            if (!(node instanceof HTMLElement)) {
                continue
            }
            const overflowY = getComputedStyle(node).overflowY
            if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 1) {
                inner.push({ scrollTop: node.scrollTop, scrollHeight: node.scrollHeight, clientHeight: node.clientHeight })
            }
        }
        const dx = wheelToRow(e.deltaX * scale, e.deltaY * scale, rail.scrollLeft,
            rail.scrollWidth - rail.clientWidth, inner)
        if (dx == null) {
            return
        }
        e.preventDefault()
        this._lastWheel = Date.now()
        // Applied at once, like a native scroll: a wheel (and above all a trackpad) fires a burst of
        // small events, and a 'smooth' scrollBy per event restarted the animation each time from
        // where the previous one had got to, so the row crawled.
        rail.scrollLeft = Math.max(0, Math.min(rail.scrollWidth - rail.clientWidth, rail.scrollLeft + dx))
    }

    private _stride() {
        const sections = this.renderRoot.querySelectorAll<HTMLElement>('.section')
        return sections.length > 1 ? sections[1].offsetLeft : (this._rail?.clientWidth ?? 0)
    }

    // Snap targets are the actual section offsets (sections may declare their own widths, so the
    // carousel steps are NOT uniform), clamped to the max scroll.
    private _boundaries(): number[] {
        const rail = this._rail
        if (!rail) {
            return []
        }
        const max = rail.scrollWidth - rail.clientWidth
        const offsets = [...this.renderRoot.querySelectorAll<HTMLElement>('.section')]
            .map(section => Math.max(0, Math.min(section.offsetLeft, max)))
        return [...new Set(offsets)]
    }

    private _snapToNearest() {
        const rail = this._rail
        if (!rail) {
            return
        }
        const boundaries = this._boundaries()
        if (!boundaries.length) {
            return
        }
        const target = boundaries.reduce((best, b) =>
            Math.abs(b - rail.scrollLeft) < Math.abs(best - rail.scrollLeft) ? b : best)
        if (Math.abs(target - rail.scrollLeft) < 1) {
            return
        }
        this._snapping = true
        rail.scrollTo({ left: target, behavior: 'smooth' })
        window.setTimeout(() => { this._snapping = false }, 400)
    }

    // Pins the first section to the left edge for exactly ONE carousel step: it counter-translates
    // the scroll (translateX == scrollLeft → stays visually at left:0) up to the stride — the offset
    // of the SECOND section, i.e. one snap step. So the first step keeps section 1 fully pinned
    // (with section 2 hidden behind it), and from the second step on the translate is capped at the
    // stride, letting section 1 slide out and travel with the rest. Scrolling back re-pins it.
    // Done with a plain transform (NOT position: sticky, which fights scroll-snap on the same box).
    private _syncPin() {
        const rail = this._rail
        const first = this._first
        if (!rail || !first) {
            return
        }
        const stride = this._stride()
        // on a narrow row (a phone) the overview takes the whole width: pinning it would hide the
        // panel it pages to, so it scrolls away like any other section
        const pinnable = first.offsetWidth < rail.clientWidth * 0.6
        const pin = pinnable ? Math.min(rail.scrollLeft, stride) : 0
        first.style.transform = pin ? `translateX(${pin}px)` : ''
        first.classList.toggle('floating', rail.scrollLeft > 0)
        const max = rail.scrollWidth - rail.clientWidth
        // only a MEANINGFUL overflow counts: a residual few px (scrollbar width, rounding)
        // must not summon the carousel FABs when every section is already visible
        const scrollable = max > 32
        this._less = scrollable && rail.scrollLeft > 2
        this._more = scrollable && rail.scrollLeft < max - 2
        const railRect = rail.getBoundingClientRect()
        const visible = visibleSections(
            { left: railRect.left, right: railRect.right },
            [...this.renderRoot.querySelectorAll<HTMLElement>('.section')].map(section => {
                const r = section.getBoundingClientRect()
                return { left: r.left, right: r.right }
            }))
        if (visible.join() !== this._visible.join()) {
            this._visible = visible
        }
    }

    // Fills the column height down to the viewport bottom regardless of any chrome above the foldout
    // (the foldout page has no definite-height ancestor to inherit from), so no gap is left below.
    private _fit = () => {
        this._applyOpen()
        // A height the author declared on the layout (its `style`) wins: the viewport fill is only
        // for a foldout that IS the page. It used to be applied as a min-height regardless, so a
        // foldout near the top of a page ignored `height: 24rem` and ran down to the viewport bottom.
        if (declaresHeight(this)) {
            this.style.setProperty('--mateu-foldout-fill', '0px')
            this._syncPin()
            return
        }
        const top = this.getBoundingClientRect().top
        const base = Math.max(240, window.innerHeight - top)
        this.style.setProperty('--mateu-foldout-fill', `${base}px`)
        // What sits below the foldout — the content area's bottom gutter, the row's own horizontal
        // scrollbar — must not push the page past the viewport: a spurious vertical scroll of a few
        // pixels made the page take every wheel event, so the wheel never paged the folds. Measured
        // against the base fill each time (no ratchet); a page whose content really overflows keeps
        // its scroll, because the fill is only a minimum.
        const scroller = scrollParentOf(this)
        if (scroller) {
            const over = scroller.scrollHeight - scroller.clientHeight
            if (over > 0) {
                this.style.setProperty('--mateu-foldout-fill', `${Math.max(240, base - over)}px`)
            }
        }
        this._syncPin()
    }

    // Left/Right arrows step the carousel one section — captured at the DOCUMENT level so it works
    // whether or not the rail itself is focused (a foldout page owns the arrow keys). It stands down
    // when the user is typing in a field or a modifier is held (e.g. Alt+Left = browser back), and
    // stepping it explicitly is also what lets ArrowLeft walk all the way back to scrollLeft 0.
    private _onKeydown = (e: KeyboardEvent) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') {
            return
        }
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || this._isEditingContext()) {
            return
        }
        const rail = this._rail
        if (!rail || rail.scrollWidth <= rail.clientWidth) {
            return
        }
        e.preventDefault()
        this._step(e.key === 'ArrowRight' ? 1 : -1)
    }

    // Glide the carousel one section left (-1) or right (+1), clamped to the ends.
    private _step(dir: number) {
        const rail = this._rail
        if (!rail) {
            return
        }
        const boundaries = this._boundaries()
        if (!boundaries.length) {
            return
        }
        const index = boundaries.reduce((best, b, i) =>
            Math.abs(b - rail.scrollLeft) < Math.abs(boundaries[best] - rail.scrollLeft) ? i : best, 0)
        const target = boundaries[Math.max(0, Math.min(index + dir, boundaries.length - 1))]
        this._snapping = true
        rail.scrollTo({ left: target, behavior: 'smooth' })
        window.setTimeout(() => { this._snapping = false }, 400)
    }

    // True when focus is in a control that needs the arrow keys itself, so the carousel keeps its
    // hands off. Pierces shadow roots (Vaadin fields wrap a native <input> in a shadow DOM).
    private _isEditingContext(): boolean {
        let el: Element | null = document.activeElement
        while (el && el.shadowRoot && el.shadowRoot.activeElement) {
            el = el.shadowRoot.activeElement
        }
        if (!el) {
            return false
        }
        const tag = el.tagName
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
            || (el as HTMLElement).isContentEditable
    }

    // The declared wire width FIXES the panel (Redwood's mateu-fixed-panel); a closed one is a strip.
    private _sectionStyle(panel: { width?: string | null }, index: number): string | typeof nothing {
        return foldoutSectionStyle(panel.width, this._open[index] ?? true) || nothing
    }

    private _resizeObserver?: ResizeObserver
    // re-fits scheduled while the page settles; cleared on disconnect so none runs on a foldout
    // that is no longer on screen
    private _settleTimers: number[] = []

    protected firstUpdated() {
        this._fit()
        for (const delay of [300, 1000, 2500]) {
            this._settleTimers.push(window.setTimeout(() => this._fit(), delay))
        }
        // re-measure when the slotted sections settle (fonts, cards, late data) — without
        // this the nav affordances are decided on a pre-layout scrollWidth
        // (and the foldout's own top moves when the page header above it settles: re-fit, so the
        // columns and the paging dots end at the viewport bottom)
        this._resizeObserver = new ResizeObserver(() => this._fit())
        if (this._rail) this._resizeObserver.observe(this._rail)
        for (const section of this.renderRoot.querySelectorAll('.section')) {
            this._resizeObserver.observe(section)
        }
    }

    connectedCallback() {
        super.connectedCallback()
        document.addEventListener('keydown', this._onKeydown)
        window.addEventListener('resize', this._fit)
    }

    disconnectedCallback() {
        document.removeEventListener('keydown', this._onKeydown)
        window.removeEventListener('resize', this._fit)
        this._resizeObserver?.disconnect()
        this._resizeObserver = undefined
        for (const timer of this._settleTimers) window.clearTimeout(timer)
        this._settleTimers = []
        if (this._raf) {
            cancelAnimationFrame(this._raf)
            this._raf = 0
        }
        super.disconnectedCallback()
    }

    static styles = css`
        :host {
            position: relative;
            display: flex;
            flex-direction: column;
            width: 100%;
            box-sizing: border-box;
            /* a record's detail: the panels GROW with their content (no scroll inside a fold, as
               Redwood) — the viewport fill is a minimum, not a cap */
            min-height: var(--mateu-foldout-fill, var(--mateu-foldout-min-height, 30rem));
            height: auto;
            margin: var(--mateu-foldout-outer-margin, 0);
        }
        /* The row of sections (Redwood: oj-sp-foldout-layout). Fixed-width sections; the leftover
           of the row goes BETWEEN them (space-between), never into them. */
        .rail {
            display: flex;
            flex: 1;
            min-height: var(--mateu-foldout-fill, var(--mateu-foldout-min-height, calc(100dvh - 8rem)));
            gap: var(--mateu-foldout-gap, 0);
            justify-content: space-between;
            align-items: stretch;
            overflow-x: auto;
            overflow-y: hidden;
            padding: var(--mateu-foldout-rail-padding, 0);
            outline: none;
            scrollbar-width: none;
        }
        .rail::-webkit-scrollbar {
            display: none;
        }
        .rail:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #1976d2);
            outline-offset: -2px;
        }
        .section {
            position: relative;
            /* a panel with no declared width shares the row (its basis is a readable column);
               one with a width gets it inline, fixed (foldoutSectionStyle) */
            flex: 1 1 var(--mateu-foldout-section-width, 22rem);
            min-width: min(var(--mateu-foldout-section-min-width, 16rem), 100%);
            background: var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff));
            border: none;
            border-radius: 0;
            /* Redwood's panel gutter: 24px each side */
            padding: var(--mateu-foldout-panel-padding, 1.5rem);
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            gap: .75rem;
            /* no inner scroll, either way: the panel grows, and a long value (a link, an id)
               wraps instead of pushing the panel wider */
            overflow: visible;
            overflow-wrap: anywhere;
        }
        /* alternate the panels' backgrounds, as Redwood's foldout does, so each reads as a column */
        .section.panel-alt {
            background: var(--mateu-foldout-panel-alt-bg, var(--lumo-contrast-5pct, rgba(0, 0, 0, .03)));
        }
        /* The overview: a FIXED rail (Redwood: 25rem), pinned to the left edge for one carousel
           step via a transform (see _syncPin). While floating over the scrolled content it keeps
           an opaque background + a drop shadow. */
        .section--first {
            position: relative;
            z-index: 2;
            flex: 0 0 min(var(--mateu-foldout-overview-width, 25rem), 100%);
            width: min(var(--mateu-foldout-overview-width, 25rem), 100%);
            background: var(--mateu-foldout-overview-bg, var(--lumo-contrast-5pct, #f4f4f4));
            will-change: transform;
        }
        .section--first.floating {
            background: var(--mateu-foldout-overview-bg-floating, var(--lumo-base-color, #fff));
            box-shadow: var(--mateu-foldout-pinned-shadow, 6px 0 12px -6px rgba(0, 0, 0, .25));
        }
        /* A CLOSED panel (open=false): a narrow strip with its title written vertically; the whole
           strip opens it. */
        .section.strip {
            padding: 0;
            overflow: hidden;
        }
        .strip-button {
            all: unset;
            box-sizing: border-box;
            width: 100%;
            height: 100%;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: .75rem;
            padding: 1.5rem 0;
            cursor: pointer;
            color: var(--lumo-body-text-color, inherit);
        }
        .strip-button:hover {
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .04));
        }
        .strip-button:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #1976d2);
            outline-offset: -2px;
        }
        .strip-title {
            writing-mode: vertical-rl;
            font-weight: 600;
            font-size: var(--lumo-font-size-m, 1rem);
            white-space: nowrap;
        }
        .strip-summary {
            writing-mode: vertical-rl;
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #666);
            max-height: 50%;
            overflow: hidden;
        }
        .strip-summary ::slotted(*) { margin: 0; }
        .strip-chevron, .panel-fold {
            font-size: 1.1rem;
            line-height: 1;
            color: var(--lumo-secondary-text-color, #666);
        }
        .panel-fold {
            all: unset;
            cursor: pointer;
            padding: .15rem .35rem;
            border-radius: var(--lumo-border-radius-s, 4px);
        }
        .panel-fold:hover {
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, .08));
        }
        /* Title + toolbar + badges — these live INSIDE the first section, not in a full-width band. */
        .section-head {
            display: flex;
            flex-direction: column;
            gap: .5rem;
        }
        /* in a narrow panel the buttons go under the title, rather than break it word by word */
        .section-head-row {
            display: flex;
            flex-wrap: wrap;
            align-items: flex-start;
            justify-content: space-between;
            gap: .75rem;
        }
        .section-title {
            margin: 0;
            font-size: var(--mateu-foldout-header-title-size, var(--lumo-font-size-xl, 1.375rem));
            font-weight: var(--mateu-foldout-header-title-weight, 700);
            color: var(--lumo-header-text-color, inherit);
            line-height: 1.2;
        }
        .section-toolbar {
            display: inline-flex;
            align-items: center;
            gap: .35rem;
            flex: 0 0 auto;
        }
        .section-toolbar .tb-parent,
        .section-toolbar .tb-edit {
            display: inline-flex;
            align-items: center;
            gap: .3rem;
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, .16));
            background: var(--lumo-base-color, #fff);
            color: var(--lumo-primary-text-color, #1976d2);
            cursor: pointer;
            font: inherit;
            font-weight: 600;
            font-size: var(--lumo-font-size-s, .875rem);
            padding: .2rem .5rem;
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        .section-toolbar .tb-move {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1.9rem;
            height: 1.9rem;
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, .16));
            background: var(--lumo-base-color, #fff);
            border-radius: var(--lumo-border-radius-m, 6px);
            cursor: pointer;
            color: var(--lumo-body-text-color, inherit);
            font-size: 1rem;
            line-height: 1;
        }
        .section-toolbar button:hover {
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .04));
        }
        .section-badges {
            display: flex;
            flex-wrap: wrap;
            gap: .5rem;
        }
        .section-badge {
            border: 1px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, .2));
            border-radius: 999px;
            padding: .1rem .625rem;
            font-size: var(--lumo-font-size-s, .8rem);
            color: var(--lumo-secondary-text-color, inherit);
            white-space: nowrap;
        }
        .overview-body {
            flex: 1;
            min-height: 0;
        }
        .panel-header {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: .5rem;
        }
        /* Redwood's panel title: a heading with a short accent rule under it */
        .panel-header h3::after,
        .section-title::after {
            content: '';
            display: block;
            width: 2.25rem;
            height: 4px;
            margin-top: .6rem;
            border-radius: 2px;
            background: var(--mateu-foldout-accent, var(--mateu-accent, var(--lumo-primary-color, #1976d2)));
        }
        .panel-header h3 {
            margin: 0;
            font-size: var(--mateu-foldout-title-size, var(--lumo-font-size-l, 1.125rem));
            font-weight: var(--mateu-foldout-title-weight, 600);
        }
        .panel-header .subtitle {
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #666);
        }
        .panel-body {
            flex: 1;
            min-height: 0;
        }
        /* Paging dots (Redwood's foldout): one per section, filled while it is in view; shown
           only when the row overflows. A dot brings its section to the left. */
        .dots {
            /* sticky to the viewport's bottom while the (now growing) panels are taller than it;
               it takes no room of its own (negative margin) */
            position: sticky;
            align-self: center;
            bottom: var(--mateu-foldout-nav-bottom, 1rem);
            margin-top: -3.2rem;
            z-index: 3;
            display: inline-flex;
            gap: 0;
            padding: .2rem .5rem;
            border-radius: 999px;
            background: var(--mateu-foldout-dots-bg, rgba(22, 21, 19, .78));
        }
        /* the visible dot stays small, the TARGET is 24x24 (WCAG 2.5.8 Target Size) */
        .dot {
            all: unset;
            box-sizing: border-box;
            width: 24px;
            height: 24px;
            display: inline-grid;
            place-items: center;
            cursor: pointer;
        }
        .dot::before {
            content: '';
            box-sizing: border-box;
            width: .7rem;
            height: .7rem;
            border-radius: 50%;
            border: 1.5px solid #fff;
        }
        .dot.on::before {
            background: #fff;
        }
        .dot:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #1976d2);
            outline-offset: 2px;
        }
    `

    render() {
        const nav = this.navigation
        const hasToolbar = !!(this.overviewEditActionId
            || (nav && (nav.parentActionId || nav.previousActionId || nav.nextActionId)))
        const hasHead = !!(this.headerTitle || hasToolbar || this.badges.length)
        return html`
            <div class="rail" part="rail" tabindex="0"
                 @scroll="${this._onScroll}" @scrollend="${this._onScrollEnd}"
                 @wheel="${{ handleEvent: this._onWheel, passive: false }}">
                <section class="section section--first" part="section overview">
                    ${hasHead ? html`
                        <header class="section-head" part="section-head">
                            <div class="section-head-row">
                                ${this.headerTitle
                                    ? html`<h2 class="section-title">${this.headerTitle}</h2>`
                                    : html`<span></span>`}
                                ${hasToolbar ? html`
                                    <div class="section-toolbar" part="section-toolbar">
                                        ${nav?.parentActionId ? html`
                                            <button class="tb-parent" title="${nav.parentLabel ?? chromeText('back')}"
                                                    @click="${() => this.navAction(nav.parentActionId)}">
                                                <span>‹</span><span>${nav.parentLabel ?? chromeText('back')}</span>
                                            </button>
                                        ` : nothing}
                                        ${nav?.previousActionId ? html`
                                            <button class="tb-move" title="${chromeText('previous')}" aria-label="${chromeText('previous')}"
                                                    @click="${() => this.navAction(nav.previousActionId)}">‹</button>
                                        ` : nothing}
                                        ${nav?.nextActionId ? html`
                                            <button class="tb-move" title="${chromeText('next')}" aria-label="${chromeText('next')}"
                                                    @click="${() => this.navAction(nav.nextActionId)}">›</button>
                                        ` : nothing}
                                        ${this.overviewEditActionId ? html`
                                            <button class="tb-edit" title="${chromeText('edit')}"
                                                    @click="${() => this.navAction(this.overviewEditActionId)}">
                                                <span>✎</span><span>${chromeText('edit')}</span>
                                            </button>
                                        ` : nothing}
                                    </div>
                                ` : nothing}
                            </div>
                            ${this.badges.length ? html`
                                <div class="section-badges">
                                    ${this.badges.map(b => html`<span class="section-badge">${b}</span>`)}
                                </div>
                            ` : nothing}
                        </header>
                    ` : nothing}
                    <div class="overview-body">
                        <slot name="overview"></slot>
                    </div>
                </section>
                ${this.panels.map((panel, index) => {
                    const open = this._open[index] ?? true
                    const alt = index % 2 === 1 ? ' panel-alt' : ''
                    if (!open) {
                        return html`
                            <section class="section strip${alt}" part="section panel strip" data-node-id="${panel.id ?? nothing}"
                                     style="${this._sectionStyle(panel, index)}">
                                <button class="strip-button" title="${panel.title ?? ''}"
                                        aria-expanded="false" @click="${() => this._toggle(index)}">
                                    <span class="strip-chevron" aria-hidden="true">›</span>
                                    <span class="strip-title">${panel.title ?? ''}</span>
                                    <!-- FoldoutPanel.summary: the folded panel's digest -->
                                    <span class="strip-summary"><slot name="summary-${index}"></slot></span>
                                </button>
                            </section>
                        `
                    }
                    const foldable = panel.open === false || panel.autoOpen === true
                    return html`
                    <section class="section${alt}" part="section panel" data-node-id="${panel.id ?? nothing}"
                             style="${this._sectionStyle(panel, index)}">
                        ${panel.title || panel.subtitle || foldable ? html`
                            <div class="panel-header">
                                <div>
                                ${panel.title ? html`<h3>${panel.title}${panel.subtitle ? html` <span class="subtitle" style="font-weight: 400;">· ${panel.subtitle}</span>` : nothing}</h3>` : nothing}
                                ${!panel.title && panel.subtitle ? html`<div class="subtitle">${panel.subtitle}</div>` : nothing}
                                </div>
                                ${foldable ? html`<button class="panel-fold" title="${chromeText('fold')}" aria-label="${chromeText('fold')}" aria-expanded="true"
                                        @click="${() => this._toggle(index)}">‹</button>` : nothing}
                            </div>
                        ` : nothing}
                        <div class="panel-body">
                            <slot name="panel-${index}"></slot>
                        </div>
                    </section>
                `})}
            </div>
            ${this._less || this._more ? html`
                <nav class="dots" part="paging-dots" aria-label="${chromeText('panels')}">
                    ${[this.headerTitle || 'Overview', ...this.panels.map(p => p.title ?? '')].map((title, i) => html`
                        <button class="dot ${this._visible[i] ? 'on' : ''}" title="${title}"
                                aria-label="${title}" aria-current="${this._visible[i] ? 'true' : 'false'}"
                                @click="${() => this._goTo(i)}"></button>
                    `)}
                </nav>
            ` : nothing}
        `
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-vaadin-foldout": MateuVaadinFoldout
    }
}
