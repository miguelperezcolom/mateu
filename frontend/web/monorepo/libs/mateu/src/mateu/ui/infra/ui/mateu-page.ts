import { css, html, LitElement, nothing, PropertyValues, TemplateResult } from "lit";
import { pageHeaderWithoutBulkActions } from "@infra/ui/bulkBar.ts";
import type { ActionNode } from "@infra/ui/actionTree.ts";
import { customElement, property, state } from 'lit/decorators.js';
import PageComponent from "@mateu/shared/apiClients/dtos/componentmetadata/PageComponent.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent.ts";
import { ComponentMetadataType } from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import './mateu-content-header'
import { interpolate } from './interpolation'
import { ComponentState, ComponentData } from "@infra/ui/renderers/types"
import { Banner } from "@mateu/shared/apiClients/dtos/componentmetadata/Banner.ts"
import { requestAside } from "@infra/ui/layout/fabRail.ts"
import { indexableSections, showsSectionIndex } from "@infra/ui/layout/sectionIndex.ts"
import type { AsidePlacement } from "@infra/ui/layout/fabRail.ts"
import { linkStyles } from "@infra/ui/linkStyles.ts";
import { bannerStyles } from '@infra/ui/bannerStyles.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { bottomObstruction, composedContains, obscuredScrollDelta } from '@infra/a11y/focusNotObscured.ts'

/** Narrow viewports (the rail's NARROW_VIEWPORT): nothing pins but the section bar, and that compact. */
const NARROW_QUERY = '(max-width: 599px)'
/** The height of a record's pinned header (px): what `.record-header` leaves in view. */
const COMPACT_HEADER_H = 48

/** Next ancestor element, crossing shadow-DOM boundaries via the host, for scroll-container lookup. */
function nextAncestor(el: HTMLElement): HTMLElement | null {
    if (el.parentElement) return el.parentElement
    const root = el.getRootNode()
    return root instanceof ShadowRoot ? (root.host as HTMLElement) : null
}

@customElement('mateu-page')
export class MateuPage extends LitElement {

    @property()
    component?: ClientSideComponent

    @property()
    baseUrl?: string

    @property()
    state?: ComponentState

    @property()
    data?: ComponentData

    @property()
    appState: ComponentState = {}

    @property()
    appData: ComponentData = {}

    @property()
    value?: unknown

    @property({ type: Boolean })
    standalone = false

    @state()
    actionBanners: Banner[] = []

    @state()
    dismissedStaticBannerIndices: Set<number> = new Set()

    // Sticky sections index (table of contents). See the @Toc annotation (backend).
    @state()
    private _tocEntries: { title: string, el: HTMLElement }[] = []

    @state()
    private _activeToc = 0

    @state()
    private _tocVisible = false

    /**
     * Where the index goes (layout/fabRail.ts): in the aside channel to the right of the work area,
     * outside it, as Redwood's vertical anchor navigator does; in a bar over the form where there is
     * no aside (edge-to-edge, narrow); in a column of its own for a page no content view holds (a
     * page embedded in a drawer or dialog, a standalone page).
     */
    @state()
    private _tocPlacement: AsidePlacement = 'column'
    private _releaseAside?: () => void
    private _workEnd?: number

    private _spyTarget?: HTMLElement | Window
    private _tocRebuildScheduled = false
    private _headerH = 0
    private _onResize = () => {
        this._layoutStickyTops()
        // the height of the whole header is measured again at the new width
        this._headerCompact = false
        requestAnimationFrame(() => this._watchRecordHeader())
    }
    // While locked (right after clicking an index entry) the scrollspy leaves the active entry alone,
    // so a clicked section stays highlighted even if it sits near the bottom and can't scroll all the
    // way up to the reading line. Any manual scroll gesture releases the lock.
    private _tocLocked = false
    private _unlockToc = (e?: Event) => {
        // The Ctrl+Alt+<n> index shortcut is itself a keydown that *locks* (it's a jump, like a
        // click), so don't let it immediately release the lock.
        if (e && e.type === 'keydown') {
            const ke = e as KeyboardEvent
            if (ke.ctrlKey && ke.altKey && !ke.shiftKey && !ke.metaKey && /^(?:Digit|Numpad)[1-9]$/.test(ke.code)) return
        }
        this._tocLocked = false
    }

    /** The record's header is pinned as one line (its natural place has scrolled away). */
    @state()
    private _headerCompact = false
    private _recordTarget?: HTMLElement | Window
    private _recordObserver?: ResizeObserver

    /**
     * A record's page: a top-level page with key figures in its header. What they say, and the
     * actions beside them, is needed all the way down its tabs, so the header stays: as one line,
     * once it has scrolled away. A page with a section index pins its whole header already, and below
     * 600px nothing is pinned.
     */
    private _pinsRecordHeader(): boolean {
        const metadata = this.component?.metadata as PageComponent | undefined
        return !!metadata?.title && !!(metadata as any).kpis?.length && !(metadata.level ?? 0)
            && !(metadata as any).noHeader && !this._tocVisible && !this.hasAttribute('data-nested')
            && !window.matchMedia?.(NARROW_QUERY).matches
    }

    private _watchRecordHeader() {
        const wrap = this.shadowRoot?.querySelector('.page-header-wrap') as HTMLElement | null
        const pins = !!wrap && this._pinsRecordHeader()
        const target = pins ? this._scrollContainer() ?? window : undefined
        if (target !== this._recordTarget) {
            this._recordTarget?.removeEventListener('scroll', this._onRecordScroll)
            this._recordTarget = target
            target?.addEventListener('scroll', this._onRecordScroll, { passive: true })
        }
        if (pins && !this._recordObserver) {
            // what scrolls is known only once the tabs have their content
            this._recordObserver = new ResizeObserver(() => this._watchRecordHeader())
            this._recordObserver.observe(this)
        } else if (!pins && this._recordObserver) {
            this._recordObserver.disconnect()
            this._recordObserver = undefined
        }
        if (pins) this._onRecordScroll()
        else this._headerCompact = false
    }

    /**
     * The wrapper keeps the height of the whole header and is pinned with all but its last line above
     * the edge; the compact line sits in that last line. So nothing below moves when it changes.
     */
    private _onRecordScroll = () => {
        const wrap = this.shadowRoot?.querySelector('.page-header-wrap') as HTMLElement | null
        if (!wrap) return
        if (!this._headerCompact) wrap.style.setProperty('--mateu-record-header-h', `${wrap.offsetHeight}px`)
        const root = this._recordTarget instanceof HTMLElement ? this._recordTarget.getBoundingClientRect().top : 0
        const pinnedAt = parseFloat(getComputedStyle(wrap).top)
        this._headerCompact = Number.isFinite(pinnedAt) && pinnedAt < 0
            && wrap.getBoundingClientRect().top <= root + pinnedAt + 0.5
    }

    private _actionBannerTimers: ReturnType<typeof setTimeout>[] = []
    private _staticBannerTimers: ReturnType<typeof setTimeout>[] = []

    // Set while the answer that brought banners is still being applied: its fragments (the same
    // view re-rendered — an action returning `this` AND banners) change `component` in that same
    // task, and the reset below must not wipe the banners that came with them.
    private _bannersJustArrived = false

    // The view loads again after an action redraws it (its OnLoad): that second redraw is not
    // another answer either, and keeps the banners of the action.
    private _loadsAgain = false

    private _requestHandler = (e: Event) => {
        this._loadsAgain = !!(e as CustomEvent).detail?.fromOnLoad
    }

    private _bannersHandler = (e: Event) => {
        this._loadsAgain = false
        this._bannersJustArrived = true
        setTimeout(() => { this._bannersJustArrived = false })
        const detail = (e as CustomEvent).detail
        const newBanners: Banner[] = detail.banners ?? []
        const append: boolean = detail.append ?? false
        if (!append) {
            this._clearActionBannerTimers()
            this.actionBanners = newBanners
        } else {
            this.actionBanners = [...this.actionBanners, ...newBanners]
        }
        const baseIndex = append ? this.actionBanners.length - newBanners.length : 0
        newBanners.forEach((banner, i) => {
            if (banner.timeoutSeconds && banner.timeoutSeconds > 0) {
                const targetIndex = baseIndex + i
                this._actionBannerTimers.push(setTimeout(() => {
                    this.actionBanners = this.actionBanners.filter((_, idx) => idx !== targetIndex)
                }, banner.timeoutSeconds * 1000))
            }
        })
    }

    connectedCallback() {
        super.connectedCallback()
        document.addEventListener('page-banners-received', this._bannersHandler)
        document.addEventListener('server-side-action-requested', this._requestHandler)
        window.addEventListener('resize', this._onResize)
        document.addEventListener('keydown', this._onTocKey)
        this.addEventListener('focusin', this._keepFocusVisible)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        document.removeEventListener('page-banners-received', this._bannersHandler)
        document.removeEventListener('server-side-action-requested', this._requestHandler)
        window.removeEventListener('resize', this._onResize)
        document.removeEventListener('keydown', this._onTocKey)
        this.removeEventListener('focusin', this._keepFocusVisible)
        this._clearAllTimers()
        this._teardownScrollSpy()
        this._syncAside(false)
        this._recordTarget?.removeEventListener('scroll', this._onRecordScroll)
        this._recordTarget = undefined
        this._recordObserver?.disconnect()
        this._recordObserver = undefined
        this._headerCompact = false
    }

    /**
     * The index in the channel starts one gap past the WORK AREA's end, not past this page's: a page
     * capped narrower than the work area (its style's max-width) would otherwise put it inside.
     */
    private _alignAside() {
        const body = this.shadowRoot?.querySelector('.page-body') as HTMLElement | null
        if (!body || this._workEnd === undefined) return
        const shift = Math.max(0, Math.round(this._workEnd - body.getBoundingClientRect().right))
        this.style.setProperty('--mateu-toc-shift', `${shift}px`)
    }

    /** Asks for the aside channel while a top-level page shows its index; gives it back otherwise. */
    private _syncAside(wanted: boolean) {
        if (wanted && !this._releaseAside) {
            this._releaseAside = requestAside(this, (placement, workEnd) => {
                this._workEnd = workEnd
                if (placement === 'aside') requestAnimationFrame(() => this._alignAside())
                if (placement === this._tocPlacement) return
                this._tocPlacement = placement
                // The header pins and the sticky offsets differ per placement.
                requestAnimationFrame(() => this._layoutStickyTops())
            })
        } else if (!wanted && this._releaseAside) {
            this._releaseAside()
            this._releaseAside = undefined
            this._tocPlacement = 'column'
        }
    }

    // When the index is shown, Ctrl+Alt+<1..9> jumps to the matching section (same as clicking the
    // index entry). Matches both the top-row digits (Digit1..9) and the numeric keypad (Numpad1..9)
    // via e.code, so it works regardless of keyboard layout and NumLock state.
    private _onTocKey = (e: KeyboardEvent) => {
        if (!this._tocVisible) return
        if (!e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey) return
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
        if (!m) return
        const idx = parseInt(m[1], 10) - 1
        if (idx >= this._tocEntries.length) return
        e.preventDefault()
        this._scrollToSection(idx)
    }

    updated(changedProperties: PropertyValues) {
        super.updated(changedProperties)
        // a page whose first thing is the welcome hero (no header above it): the hero keeps its top
        // gap; under a header it drops it (see :host(:not([data-hero-top])))
        this.toggleAttribute('data-hero-top', this._heroOnTop())
        if (changedProperties.has('_activeToc')) this._revealActiveInBar()
        if (changedProperties.has('component') && changedProperties.get('component') !== undefined) {
            this.dismissedStaticBannerIndices = new Set()
            if (!this._bannersJustArrived && !this._loadsAgain) {
                this._clearAllTimers()
                this.actionBanners = []
            }
            if (!this._bannersJustArrived) this._loadsAgain = false
        }
        if (changedProperties.has('component')) {
            // Embedded (level>0) pages — e.g. a ModelViewComponent inside a drawer/dialog — sit
            // inside a host card, so the top-level header->content / inter-block spacing must not
            // apply (it stacks with the host's own chrome and leaves a big empty gap). Reflect it
            // as an attribute the styles below key off.
            const level = (this.component?.metadata as PageComponent)?.level ?? 0
            this.toggleAttribute('data-nested', level > 0)
            this._scheduleStaticBannerTimeouts()
            // an edgeToEdge page (RDS page-width anatomy) drops the shell gutters exactly
            // like a compact page does — same no-padding hook in the app shell. The page
            // header keeps its own gutter (only the CONTENT bleeds) via the data-edge styles.
            const edgeToEdge = ((this.component?.metadata as any)?.pageWidth) === 'edgeToEdge'
            this.toggleAttribute('data-edge', edgeToEdge)
            this.dispatchEvent(new CustomEvent('compact-changed', {
                detail: { compact: !!this.component?.style?.includes('--mateu-compact:1') || edgeToEdge, edge: edgeToEdge },
                bubbles: true,
                composed: true,
            }))
            // The sections (slotted light-DOM cards) are re-rendered on component change; rebuild the
            // index after the browser has laid them out (Vaadin cards populate their shadow async).
            this._scheduleTocRebuild()
        }
    }

    private _scheduleStaticBannerTimeouts() {
        this._staticBannerTimers.forEach(t => clearTimeout(t))
        this._staticBannerTimers = []
        const metadata = this.component?.metadata as PageComponent
        const staticBanners: Banner[] = (metadata as any)?.banners ?? []
        staticBanners.forEach((banner, i) => {
            if (banner.timeoutSeconds && banner.timeoutSeconds > 0) {
                this._staticBannerTimers.push(setTimeout(() => {
                    this.dismissedStaticBannerIndices = new Set([...this.dismissedStaticBannerIndices, i])
                }, banner.timeoutSeconds * 1000))
            }
        })
    }

    private _clearActionBannerTimers() {
        this._actionBannerTimers.forEach(t => clearTimeout(t))
        this._actionBannerTimers = []
    }

    private _clearAllTimers() {
        this._clearActionBannerTimers()
        this._staticBannerTimers.forEach(t => clearTimeout(t))
        this._staticBannerTimers = []
    }

    private _dismissActionBanner(index: number) {
        this.actionBanners = this.actionBanners.filter((_, i) => i !== index)
    }

    private _dismissStaticBanner(index: number) {
        this.dismissedStaticBannerIndices = new Set([...this.dismissedStaticBannerIndices, index])
    }

    bannerThemeClass(banner: Banner): string {
        const t = banner.theme?.toLowerCase() ?? 'info'
        return t === 'none' ? '' : t
    }

    private _evalBannerText(text: string | undefined): string | undefined {
        return interpolate(text, this.state, this.data)
    }

    private _renderBanner(banner: Banner, onDismiss: () => void): TemplateResult {
        const title = this._evalBannerText(banner.title)
        const description = this._evalBannerText(banner.description)
        // Neutral markup (was a vaadin-card): the banner strip renders on EVERY design system.
        return html`
            <div class="page-banner page-banner--${this.bannerThemeClass(banner)}">
                ${title || banner.hasCloseButton ? html`
                    <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
                        <span style="font-weight: 600;">${title ?? ''}</span>
                        ${banner.hasCloseButton ? html`
                            <button class="banner-close" @click=${onDismiss} title="${chromeText('dismiss')}" aria-label="${chromeText('dismiss')}">✕</button>
                        ` : nothing}
                    </div>
                ` : nothing}
                ${description ? html`<p>${description}</p>` : nothing}
            </div>
        `
    }

    // ── Sticky sections index (table of contents) ─────────────────────────────

    private _onSlotChange() {
        this._scheduleTocRebuild()
    }

    private _scheduleTocRebuild() {
        if (this._tocRebuildScheduled) return
        this._tocRebuildScheduled = true
        // Vaadin cards upgrade/populate their shadow after slotting; enumerate on the next frame.
        requestAnimationFrame(() => {
            this._tocRebuildScheduled = false
            this._rebuildToc()
        })
    }

    /** Section cards are slotted light-DOM descendants carrying the mateu-section marker class (any design system). */
    private _sectionCards(): HTMLElement[] {
        return Array.from(this.querySelectorAll('.mateu-section')) as HTMLElement[]
    }

    private _sectionTitle(card: HTMLElement): string | undefined {
        const fromSlot = card.querySelector('[slot="title"]')?.textContent?.trim()
        if (fromSlot) return fromSlot
        // The reflective @Section path renders the title as a heading inside the card content.
        return card.querySelector('h1,h2,h3,h4,h5,h6')?.textContent?.trim() || undefined
    }

    private _rebuildToc() {
        const cards = this._sectionCards()
        // zone columns / side-by-side sections are never indexed (sectionIndex.ts)
        const entries = indexableSections(cards)
            // a section whose fields the rules hid is not on the page (hiddenSection.ts)
            .filter(el => el.style.display !== 'none')
            .map(el => ({ title: this._sectionTitle(el), el }))
            .filter((e): e is { title: string, el: HTMLElement } => !!e.title)

        const toc = (this.component?.metadata as PageComponent)?.toc
        // @Toc decides; with none, enough sections stacked down the page and none side by side
        const visible = showsSectionIndex(toc, cards, entries.length)

        this._tocEntries = entries
        this._tocVisible = visible
        this._syncAside(visible && !this.hasAttribute('data-nested'))
        requestAnimationFrame(() => this._watchRecordHeader())
        if (this._activeToc >= entries.length) this._activeToc = 0

        this._teardownScrollSpy()
        if (visible) {
            // Attach the scrollspy and compute the stacked sticky offsets after the with-toc grid
            // has been applied.
            requestAnimationFrame(() => {
                this._layoutStickyTops()
                this._setupScrollSpy()
            })
        } else {
            this._layoutStickyTops()
        }
    }

    /**
     * Pins the page header (in docs mode) and stacks every sticky section directly under it, so
     * multiple pinned elements never overlap. Each sticky card's `top` is the header height plus the
     * total height of the sticky cards declared before it.
     */
    private _layoutStickyTops() {
        // The pinned block is the header's WRAPPER — the header plus the decorative band under it:
        // measuring the header alone pinned the section bar under the band, half hidden.
        const header = this.shadowRoot?.querySelector('.page-header-wrap') as HTMLElement | null
        // Below 600px the page header is not pinned (it would take a third of a phone's screen):
        // only the section bar is.
        const headerPinned = !window.matchMedia?.(NARROW_QUERY).matches
        // (a record's header leaves one line pinned, and nothing of its own to the index)
        const headerH = (this._tocVisible && header && headerPinned) ? header.offsetHeight
            : this._pinsRecordHeader() ? COMPACT_HEADER_H : 0
        this.style.setProperty('--mateu-header-h', headerH + 'px')
        // A folded index is a bar pinned under the header: what pins below it starts under the bar.
        this._headerH = headerH + (this._tocBar()?.offsetHeight ?? 0)
        const gap = 12
        let offset = this._headerH + gap
        for (const card of this._sectionCards()) {
            if (!card.classList.contains('mateu-section--sticky')) continue
            card.style.top = offset + 'px'
            // Leave a gap below each pinned card so stacked sticky sections don't touch.
            offset += card.offsetHeight + gap
        }
    }

    /** In the folded bar, keeps the active section's entry in view as the reading position moves. */
    private _revealActiveInBar() {
        const nav = this._tocBar()?.querySelector('nav') as HTMLElement | null
        const item = nav?.querySelector('.page-toc__item.is-active') as HTMLElement | null
        if (!nav || !item) return
        const start = item.offsetLeft - nav.offsetLeft
        if (start < nav.scrollLeft || start + item.offsetWidth > nav.scrollLeft + nav.clientWidth) {
            nav.scrollTo({ left: Math.max(0, start - 16), behavior: 'smooth' })
        }
    }

    /** The index when it is folded into a bar over the form. */
    private _tocBar(): HTMLElement | null {
        return this._tocVisible && this._tocPlacement === 'bar'
            ? this.shadowRoot?.querySelector('.page-toc') as HTMLElement | null
            : null
    }

    /** The bottom of the pinned region: the pinned header and the sticky sections butted against it. */
    private _pinnedBottom(except?: Element): number {
        const gap = 12
        const header = this.shadowRoot?.querySelector('.page-header-wrap') as HTMLElement | null
        const pinned = header && getComputedStyle(header).position === 'sticky'
        let bottom = pinned ? header!.getBoundingClientRect().bottom : 0
        const bar = this._tocBar()
        if (bar) bottom = Math.max(bottom, bar.getBoundingClientRect().bottom)
        for (const card of this._sectionCards()) {
            if (!card.classList.contains('mateu-section--sticky') || (except && composedContains(card, except))) continue
            const r = card.getBoundingClientRect()
            if (r.top <= bottom + gap + 2) bottom = Math.max(bottom, r.bottom)
        }
        return bottom
    }

    /**
     * WCAG 2.4.11 Focus Not Obscured: a control reached by keyboard that lands under the pinned
     * header / sticky sections, or under a floating button, is scrolled clear of them. Only for
     * keyboard focus (`:focus-visible`): a click already sees what it clicked.
     */
    private _keepFocusVisible = (e: FocusEvent) => {
        const target = (e.composedPath()[0] as Element | undefined) ?? null
        if (!target || typeof (target as HTMLElement).getBoundingClientRect !== 'function') return
        try {
            if (!(target as HTMLElement).matches(':focus-visible')) return
        } catch { /* an engine without :focus-visible: go on */ }
        // a control inside the pinned header or a pinned section is never behind them
        const header = this.shadowRoot?.querySelector('.page-header-wrap')
        if (header && composedContains(header, target)) return
        requestAnimationFrame(() => {
            const rect = target.getBoundingClientRect()
            if (!rect.width && !rect.height) return
            const top = this._pinnedBottom(target)
            const bottom = bottomObstruction(target, rect, window.innerHeight)
            const delta = obscuredScrollDelta(rect, top, bottom)
            if (!delta) return
            const container = this._scrollContainer()
            if (container) container.scrollBy({ top: delta })
            else window.scrollBy({ top: delta })
        })
    }

    private _scrollContainer(): HTMLElement | null {
        let node: HTMLElement | null = nextAncestor(this as HTMLElement)
        while (node) {
            const oy = getComputedStyle(node).overflowY
            if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) {
                return node
            }
            node = nextAncestor(node)
        }
        return null
    }

    private _setupScrollSpy() {
        if (!this._tocEntries.length) return
        this._spyTarget = this._scrollContainer() ?? window
        this._spyTarget.addEventListener('scroll', this._onScrollSpy, { passive: true })
        // A manual scroll gesture releases the click lock (see _tocLocked).
        window.addEventListener('wheel', this._unlockToc, { passive: true })
        window.addEventListener('touchstart', this._unlockToc, { passive: true })
        window.addEventListener('keydown', this._unlockToc)
        this._onScrollSpy()
    }

    private _teardownScrollSpy() {
        this._spyTarget?.removeEventListener('scroll', this._onScrollSpy)
        window.removeEventListener('wheel', this._unlockToc)
        window.removeEventListener('touchstart', this._unlockToc)
        window.removeEventListener('keydown', this._unlockToc)
        this._spyTarget = undefined
        this.removeAttribute('data-header-stuck')
    }

    // Scrollspy: the active entry is the section that occupies the reading area — the strip just
    // below the pinned region (header + any pinned sticky sections). Sticky sections are *included*
    // so a pinned section (e.g. the guests list) is highlighted while it's the one in view and hands
    // off to the next as that scrolls up; sections hidden behind a pinned sticky are never marked
    // active because the reading line sits below the whole pinned region.
    private _onScrollSpy = () => {
        this._markHeaderStuck()
        if (this._tocLocked) return
        const cards = this._sectionCards()
        if (!cards.length) return
        const gap = 12

        // Bottom of the pinned region: the pinned header, extended by each sticky section currently
        // butted up against it. Read straight from the rendered rects so it doesn't depend on the
        // sticky offsets having been computed yet.
        const header = this.shadowRoot?.querySelector('.page-header-wrap') as HTMLElement | null
        let pinnedBottom = header ? header.getBoundingClientRect().bottom : 0
        const bar = this._tocBar()
        if (bar) pinnedBottom = Math.max(pinnedBottom, bar.getBoundingClientRect().bottom)
        for (const card of cards) {
            if (!card.classList.contains('mateu-section--sticky')) continue
            const r = card.getBoundingClientRect()
            // Allow for the gap left between the header and stacked sticky cards.
            if (r.top <= pinnedBottom + gap + 2) pinnedBottom = Math.max(pinnedBottom, r.bottom)
        }

        // +gap matches the gap that click-to-scroll leaves below the pinned region, so a clicked
        // section is highlighted as soon as it lands.
        const readingLine = pinnedBottom + gap + 4
        let active = 0
        this._tocEntries.forEach((entry, i) => {
            if (entry.el.getBoundingClientRect().top <= readingLine) active = i
        })
        this._activeToc = active
    }

    /**
     * Whether the pinned header is covering content (the page scrolled under it): only then does it
     * draw a backdrop. At rest it draws none, like a listing page's header — a pinned header that
     * always painted the base colour showed as a separate box, narrower than the page, over a
     * canvas of another colour (Aura's, Fiori's; the 3.0.19 field report).
     */
    private _markHeaderStuck() {
        const header = this.shadowRoot?.querySelector('.page-header-wrap.sticky-header') as HTMLElement | null
        const body = this.shadowRoot?.querySelector('.page-body') as HTMLElement | null
        const stuck = !!header && !!body
            && body.getBoundingClientRect().top < header.getBoundingClientRect().bottom - 1
        this.toggleAttribute('data-header-stuck', stuck)
    }

    private _scrollToSection(i: number) {
        const entry = this._tocEntries[i]
        if (!entry) return
        this._activeToc = i
        // Keep this entry highlighted until the user scrolls, even if it can't reach the reading line
        // (e.g. a section near the bottom with too little content below it to scroll all the way up).
        this._tocLocked = true
        // Land the section at the start of the visible area, i.e. below the pinned header and any
        // sticky section that sits *above* this one (those overlap the top once pinned). Sticky
        // sections below the target don't overlap it, so they're not counted.
        const gap = 12
        let offset = this._headerH + gap
        for (const card of this._sectionCards()) {
            if (card === entry.el) break
            if (card.classList.contains('mateu-section--sticky')) offset += card.offsetHeight + gap
        }
        const root = this._scrollContainer()
        const rootTop = root ? root.getBoundingClientRect().top : 0
        const delta = entry.el.getBoundingClientRect().top - rootTop - offset
        ;(root ?? window).scrollBy({ top: delta, behavior: 'smooth' })
    }

    /** Design-system hook: a decorative band under the page header — where Redwood draws its
     *  texture strip — invisible by default: Mateu never sets it (Redwood removes the strip as
     *  soon as an app brings its own brand), only an app's or a design system's own CSS can,
     *  through --mateu-page-band-h / --mateu-page-band-image (custom properties pierce shadow DOM).
     *  Listing pages and pages with a welcome banner (a HeroSection in the content) skip it. */
    private _showHeaderBand(): boolean {
        const metadata = this.component?.metadata as PageComponent
        const hasHeader = !!(metadata?.title || metadata?.subtitle || (metadata as any)?.overline
            || (metadata as any)?.titlePlaceholder || (metadata as any)?.toolbar?.length)
        return hasHeader && !this._hasCrud() && !this._hasWelcomeBanner()
    }

    /** Whether the page is a listing: a crud among its own children. */
    private _hasCrud(): boolean {
        return !!this.component?.children?.some(child =>
            (child as ClientSideComponent).metadata?.type === ComponentMetadataType.Crud)
    }

    /** A welcome hero with no page header above it (a home page). */
    private _heroOnTop(): boolean {
        const metadata = this.component?.metadata as PageComponent
        const hasHeader = !!(metadata?.title || metadata?.subtitle || (metadata as any)?.overline
            || (metadata as any)?.titlePlaceholder || (metadata as any)?.toolbar?.length)
        return !hasHeader && this._hasWelcomeBanner()
    }

    /** Whether the page content carries a HeroSection (the welcome banner element). */
    private _hasWelcomeBanner(): boolean {
        const walk = (node: any): boolean => {
            if (node?.metadata?.type === ComponentMetadataType.HeroSection) return true
            return (node?.children ?? []).some(walk)
        }
        return (this.component?.children ?? []).some(walk)
    }

    private _headerFor?: { metadata: unknown, children: unknown, header: unknown }

    /** The header's metadata: a listing on this page that draws a bulk bar takes its selection
     *  actions out of the header (they are in the bar). Same object while nothing changed — the
     *  header re-fits its toolbar whenever it gets a new one. */
    private _headerMetadata(metadata: PageComponent | undefined): PageComponent | undefined {
        const children = this.component?.children
        if (this._headerFor && this._headerFor.metadata === metadata && this._headerFor.children === children) {
            return this._headerFor.header as PageComponent | undefined
        }
        const header = pageHeaderWithoutBulkActions(metadata as unknown as { toolbar?: ActionNode[] } | undefined,
            this.component as unknown as Parameters<typeof pageHeaderWithoutBulkActions>[1]) as unknown as PageComponent | undefined
        this._headerFor = { metadata, children, header }
        return header
    }

    render(): TemplateResult {
        const metadata = this.component?.metadata as PageComponent
        const allStaticBanners: Banner[] = (metadata as any)?.banners ?? []
        const visibleStaticBanners = allStaticBanners
            .map((b, i) => ({ banner: b, index: i }))
            .filter(({ index }) => !this.dismissedStaticBannerIndices.has(index))
        const banners = [
            ...visibleStaticBanners.map(({ banner, index }) => ({ banner, onDismiss: () => this._dismissStaticBanner(index) })),
            ...this.actionBanners.map((banner, i) => ({ banner, onDismiss: () => this._dismissActionBanner(i) }))
        ]
        const inner = html`
            <!-- The pin goes on the wrapper, not on the header inside it: a sticky element only sticks
                 within its parent, and the wrapper is exactly as tall as the header, so a pinned
                 header scrolled away with it and the index's scrollspy never left its first entry. -->
            <div class="page-header-wrap ${this._tocVisible ? 'sticky-header' : ''} ${this._pinsRecordHeader() ? 'record-header' : ''} ${this._headerCompact ? 'record-header--compact' : ''}">
                <mateu-content-header
                    ?compact="${this._headerCompact}"
                    .metadata="${this._headerMetadata(metadata)}"
                    .baseUrl="${this.baseUrl}"
                    .state="${this.state}"
                    .data="${this.data}"
                    .appState="${this.appState}"
                    .appData="${this.appData}"
                ></mateu-content-header>
                ${this._showHeaderBand() ? html`
                    <div class="page-header-band" aria-hidden="true"></div>
                ` : nothing}
            </div>
            ${banners.length > 0 ? html`
                <div class="page-banners">
                    ${banners.map(({ banner, onDismiss }) => this._renderBanner(banner, onDismiss))}
                </div>
            ` : nothing}
            <div class="page-body ${this._tocVisible ? `with-toc toc-${this._tocPlacement}` : ''}">
                <div class="form-content">
                    <slot @slotchange=${this._onSlotChange}></slot>
                    <div style="display: flex; flex-wrap: wrap; justify-content: var(--mateu-form-buttons-justify, flex-start); gap: var(--lumo-space-m, 1rem);" class="form-buttons">
                        <slot name="buttons"></slot>
                    </div>
                </div>
                ${this._tocVisible ? html`
                    <aside class="page-toc" aria-label="${chromeText('sections')}">
                        <nav>
                            ${this._tocEntries.map((entry, i) => html`
                                <a class="page-toc__item ${i === this._activeToc ? 'is-active' : ''}"
                                   @click=${() => this._scrollToSection(i)}
                                   title=${i < 9 ? `${entry.title} (Ctrl+Alt+${i + 1})` : entry.title}>
                                    <span class="page-toc__label">${entry.title}</span>
                                    ${i < 9 ? html`<span class="page-toc__key">${i + 1}</span>` : nothing}
                                </a>
                            `)}
                        </nav>
                    </aside>
                ` : nothing}
            </div>
            <div class="form-footer">
                ${metadata?.footer?.map(component => renderComponent(this, component, this.baseUrl, this.state ?? {}, this.data ?? {}, this.appState, this.appData))}
            </div>
        `
        return html`<div style="display: flex; flex-direction: column; width: 100%;">${inner}</div>`
    }

    static styles = [css`
        /* the welcome hero takes a top gap (heroRenderer) only when nothing is above it: under a
           page header it sits where the header leaves it */
        :host(:not([data-hero-top])) {
            --mateu-hero-margin-top: 0px;
        }

        /* Design-system hook: background behind the page header (the RDS "Header + Background"
           band) — transparent by default; the Redwood renderer paints it with the canvas color
           via a custom property, so the header reads as part of the canvas and the content slab
           starts at the color strip below. */
        .page-header-wrap {
            background: var(--mateu-page-header-bg, transparent);
        }

        /* an edge page (declared or inferred) in a shell without padded content: the header keeps
           the shell's content gutter (mateu-ux sets --mateu-edge-header-gutter) */
        .page-header-wrap,
        .page-banners {
            padding-inline: var(--mateu-edge-header-gutter, 0px);
        }

        /* edgeToEdge (RDS): the shell drops its gutters (no-padding hook) so the CONTENT
           bleeds, but the page header + banners keep their own gutter — like the Redwood
           anatomy, where only the content band reaches the edges. */
        :host([data-edge]) .page-header-wrap,
        :host([data-edge]) .page-banners {
            padding-left: var(--mateu-shell-gutter, 2rem);
            padding-right: var(--mateu-shell-gutter, 2rem);
        }

        .page-header-band {
            width: 100%;
            /* clear of the header's buttons when there is a strip; no gap at all when there is none */
            margin-top: calc(var(--mateu-page-band-h, 0px) * 0.8);
            height: var(--mateu-page-band-h, 0);
            background-image: var(--mateu-page-band-image, none);
            background-repeat: repeat-x;
            background-size: auto var(--mateu-page-band-h, 0);
        }

        :host {
            width: 100%;
        }

        /* in a dialog, the form's buttons stay in sight while it scrolls (mateu-dialog sets these) */
        .form-buttons {
            position: var(--mateu-form-buttons-position, static);
            bottom: 0;
            z-index: 1;
            background: var(--mateu-form-buttons-background, none);
        }
        .form-buttons slot[name='buttons']::slotted(*) {
            margin-block-end: var(--mateu-form-buttons-margin-end, 0);
        }

        .form-content {
            width: 100%;
            min-width: 0;
            display: flex;
            flex-direction: column;
            /* Space the top-level content blocks — full-width bands, @Zones rows and the button bar
               are slotted siblings with no spacing of their own, so e.g. a check-in reservation
               summary band abutted the first section. Floored so @Compact stays dense. */
            gap: max(0.9rem, var(--lumo-space-l));
        }

        /* Embedded (level>0) pages sit inside a host card/drawer — drop the top-level breathing
           room so the host's chrome + these margins don't leave a big empty gap. */
        :host([data-nested]) .form-content {
            gap: var(--lumo-space-s);
        }
        :host([data-nested]) .page-body {
            margin-top: 0;
        }

        /* A record page whose header is wider than its body (a crud's record under a full-width
           listing, mateu-ux data-record-body): the body keeps its column, centred under the
           header. Nested pages (islands, drawers) are sized by their host. */
        /* …and its header reaches over the index/FAB channel, where the listing's header ended
           (fabRail sets the overhang on a record frame only) */
        :host(:not([data-nested])) .page-header-wrap {
            margin-inline-end: calc(-1 * var(--mateu-header-overhang-end, 0px));
        }
        :host(:not([data-nested])) .form-content,
        :host(:not([data-nested])) .page-banners,
        :host(:not([data-nested])) .form-footer {
            max-width: var(--mateu-record-body-cap, none);
            margin-inline: auto;
        }

        .page-body {
            width: 100%;
            /* breathing room between the page header (title + toolbar) and the first section;
               the floor keeps the gap legible under @Compact (which shrinks --lumo-space-l to ~7px) */
            margin-top: max(0.9rem, var(--lumo-space-l));
        }
        /* …and none when the header draws nothing (mateu-content-header[data-empty]): the body is
           then the first thing on the page and starts where the header would have */
        .page-header-wrap:has(> mateu-content-header[data-empty]) ~ .page-body {
            margin-top: 0;
        }

        /* The pinned header (docs mode) draws no box at rest — it reads like a listing's header on the
           canvas. Only while the page scrolls under it does it get a backdrop (the canvas colour,
           slightly translucent and blurred) so the content does not show through its text. */
        .sticky-header {
            position: sticky;
            top: 0;
            z-index: 5;
            background: transparent;
            padding-bottom: 0.25rem;
        }
        :host([data-header-stuck]) .sticky-header {
            background: var(--mateu-pinned-header-bg, color-mix(in srgb, var(--lumo-base-color, #fff) 90%, transparent));
            -webkit-backdrop-filter: blur(8px);
            backdrop-filter: blur(8px);
            box-shadow: 0 1px 0 var(--lumo-contrast-10pct, rgba(0, 0, 0, .08));
        }

        /* A record's header (_pinsRecordHeader): pinned with everything but its last line above the
           edge, so what stays in view is one line high. */
        .record-header {
            --mateu-compact-header-h: ${COMPACT_HEADER_H}px;
            position: sticky;
            top: min(0px, calc(var(--mateu-compact-header-h) - var(--mateu-record-header-h, 0px)));
            z-index: 5;
        }
        .record-header--compact {
            box-sizing: border-box;
            height: var(--mateu-record-header-h);
            display: flex;
            flex-direction: column;
            justify-content: flex-end;
            background: var(--mateu-pinned-header-bg, color-mix(in srgb, var(--lumo-base-color, #fff) 90%, transparent));
            -webkit-backdrop-filter: blur(8px);
            backdrop-filter: blur(8px);
            box-shadow: 0 1px 0 var(--lumo-contrast-10pct, rgba(0, 0, 0, .08));
        }
        .record-header--compact .page-header-band { display: none; }

        .page-body.with-toc {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 15rem;
            gap: 2rem;
            align-items: start;
        }

        .page-toc {
            position: sticky;
            top: calc(var(--mateu-header-h, 0px) + 0.5rem);
            align-self: start;
            max-height: calc(100vh - 8rem);
            overflow: auto;
            font-size: var(--lumo-font-size-s);
        }

        .page-toc nav {
            display: flex;
            flex-direction: column;
            gap: 0.1rem;
            border-left: 1px solid var(--lumo-contrast-10pct);
            padding-left: 0.25rem;
        }

        .page-toc__item {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            padding: 0.2rem 0.5rem;
            cursor: pointer;
            color: var(--lumo-secondary-text-color);
            border-left: 2px solid transparent;
            margin-left: -0.25rem;
            border-radius: var(--lumo-border-radius-s);
        }

        .page-toc__label {
            flex: 1;
            min-width: 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .page-toc__key {
            flex-shrink: 0;
            font-size: var(--lumo-font-size-xxs);
            font-family: var(--lumo-font-family-monospace, monospace);
            color: var(--lumo-secondary-text-color, #5f6b7a);
            background: var(--lumo-contrast-5pct);
            border-radius: var(--lumo-border-radius-s);
            padding: 0 0.3rem;
            line-height: 1.4;
            opacity: 0;
            transition: opacity 0.1s;
        }

        .page-toc:hover .page-toc__key,
        .page-toc__item.is-active .page-toc__key {
            opacity: 1;
        }

        .page-toc__item:hover {
            color: var(--lumo-body-text-color);
            background: var(--lumo-contrast-5pct);
        }

        .page-toc__item.is-active {
            color: var(--lumo-primary-text-color);
            border-left-color: var(--lumo-primary-color);
            font-weight: 600;
        }

        @media (max-width: 900px) {
            .page-body.with-toc.toc-column {
                grid-template-columns: 1fr;
            }
            .toc-column .page-toc {
                display: none;
            }
        }

        /* In the aside channel: OUTSIDE the work area, to its right — the content view leaves the
           room (fabRail.ts: an inset, the 15rem index and its 2rem gap), and the index takes it by
           overflowing a zero-width track. Still sticky, under the pinned header, and short enough
           to leave the FABs at the bottom of the same channel clear. */
        .page-body.with-toc.toc-aside {
            grid-template-columns: minmax(0, 1fr) 0;
            gap: 0;
        }
        .toc-aside .page-toc {
            width: 15rem;
            box-sizing: border-box;
            margin-inline-start: calc(2rem + var(--mateu-toc-shift, 0px));
            max-height: calc(100vh - var(--mateu-header-h, 0px) - 8rem - var(--mateu-fab-slots, 0) * 3.25rem);
        }

        /* No aside (edge-to-edge, narrow): the index folds into a bar over the form — the sections
           in a row that scrolls sideways, pinned under the header, the active one underlined. The
           horizontal form of the same navigator, as Redwood does on a narrow screen: every section
           one tap away, the reading position still shown, no width taken from the form. */
        .page-body.with-toc.toc-bar {
            grid-template-columns: minmax(0, 1fr);
            gap: 0;
        }
        .toc-bar .page-toc {
            order: -1;
            top: var(--mateu-header-h, 0px);
            max-height: none;
            overflow: visible;
            z-index: 4;
            background: var(--lumo-base-color, #fff);
            margin-bottom: var(--lumo-space-m, 1rem);
        }
        .toc-bar .page-toc nav {
            flex-direction: row;
            overflow-x: auto;
            scrollbar-width: none;
            gap: 0.25rem;
            border-left: none;
            border-bottom: 1px solid var(--lumo-contrast-10pct);
            padding-left: 0;
        }
        .toc-bar .page-toc__item {
            flex: none;
            margin-left: 0;
            border-left: none;
            border-bottom: 2px solid transparent;
            border-radius: 0;
            padding: 0.5rem 0.75rem;
        }
        .toc-bar .page-toc__item.is-active {
            border-bottom-color: var(--lumo-primary-color);
        }
        .toc-bar .page-toc__label {
            overflow: visible;
        }
        .toc-bar .page-toc__key {
            display: none;
        }

        /* A phone: the page header scrolls away with the page and the section bar is one compact
           line — pinned, scrolling sideways, still marking the active section. */
        @media (max-width: 599px) {
            .page-header-wrap.sticky-header {
                position: static;
            }
            .toc-bar .page-toc {
                top: 0;
                margin-bottom: var(--lumo-space-s, 0.5rem);
            }
            .toc-bar .page-toc__item {
                padding: 0.3rem 0.6rem;
                font-size: var(--lumo-font-size-xs, 0.8125rem);
                line-height: 1.4;
            }
        }

        .page-banners {
            display: flex;
            flex-direction: column;
            gap: 0.5rem;
            padding-block: 1rem 0.5rem;
            width: 100%;
            box-sizing: border-box;
        }
    `, bannerStyles, linkStyles]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-page': MateuPage
    }
}
