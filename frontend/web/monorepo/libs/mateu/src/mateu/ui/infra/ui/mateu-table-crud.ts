import { pickedWith } from '@infra/ui/rowPicking.ts'
import { announceUrlChange, URL_CHANGED_EVENT } from '@infra/ui/urlChanges.ts'
import { LISTING_RELOAD_EVENT, rowFieldsReadBy } from './deferredColumns.ts'
import { hasSelection, requiresSelection, sameSelection, selectionStillOnScreen, SELECTION_CHANGED_EVENT } from "@infra/ui/selectionGate";
import { splitForBulkBar, withSelectionCleared } from "@infra/ui/bulkBar.ts";
import "@infra/ui/mateu-bulk-bar.ts";
import { byLine, isMultiLine, linePairTitle, rowLines, splitLines } from './listingLines'
import { needsItsColumns, onAPhone, sortChoices } from './narrowCards'
import { stampButton } from "@infra/ui/renderers/nodeIdStamp.ts";
import {customElement, property, state} from "lit/decorators.js";
import { emptyStateTemplate, noMatchesTemplate } from "@infra/ui/renderers/emptyStateRenderer.ts";
import "@infra/ui/mateu-skeleton.ts";
import { icon } from "@infra/ui/renderers/neutralIcon.ts";
import {css, html, LitElement, nothing, PropertyValues, TemplateResult} from "lit";
import { summaryRows, summaryRowText } from '@infra/ui/summaryBand.ts'
import { toneTextColor } from '@infra/ui/renderers/columnRenderers/tonedCell.ts'
import './mateu-filter-bar'
import './mateu-column-chooser'
import type { ColumnChooserEntry } from './mateu-column-chooser'
import './mateu-content-header'
import { ColumnLike, applyColumnPrefs, isProtectedColumn, readColumnPrefs, writeColumnPrefs } from '../columnPrefsStore.ts'
import { GRID_LAYOUT_GLYPHS, SwitchableGridLayout, chosenGridLayout, gridLayoutScope, offeredGridLayouts, readGridLayout, writeGridLayout } from '../gridLayoutStore.ts'
import { defaultView, layoutOf, loadSavedViews, reconcileView, savedViewsLoaded } from '../savedViewsStore.ts'
import { interpolate, templateResolver } from './interpolation'
import { fetchExternalPage, fetchExternalRows, pageOf, proxiedCallOf } from '@infra/http/externalOptions.ts'
import { interceptRestSource } from '@infra/http/restInterceptor.ts'
import { filterExternalRows, sortExternalRows } from '@infra/http/restRowFilters.ts'
import { rowRouteFields, leaveToRoute, navigateToRoute } from '@infra/ui/rowRoute.ts'
import { shellRouteTrail, trailOf, pathOfPage, navigateLikeMenu, type Crumb } from '@infra/ui/breadcrumbTrail.ts'
import { switchableLevels } from '@infra/ui/levelSwitcher.ts'
import '@infra/ui/mateu-level-switcher.ts'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import { isInsideMicroFrontend } from '@infra/ui/embeddedChrome.ts'
import { rowOpenTargetOf, rowOpens } from '@infra/ui/rowOpen.ts'
import { ancestorKeysOf, treeKeyEffect, visibleNodes, type TreeRow } from '@infra/ui/tree/datasetTree.ts'
import { rememberOpenedRow, takeOpenedRow } from '@infra/ui/tree/openedRowFocus.ts'
import { sameSort, sortAfterChange, sortOfGrid } from './gridSort'
import { isSampled, totalPathOf, viaProxy } from '@infra/http/restSourceCatalogue.ts'
import { readsRouteScope } from '@infra/http/routeScope.ts'
import './mateu-pagination'
import './mateu-card-list'
import Crud from "@mateu/shared/apiClients/dtos/componentmetadata/Crud";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import { notify as showToast } from "@application/Notifier.ts";
import { proxiedFailureOf, restFailureDuration, restFailureText } from "@infra/http/restFailure.ts";
import {componentRenderer} from "@infra/ui/renderers/ComponentRenderer.ts";
import { isButtonGroup, toolbarGroupComponent } from "@infra/ui/renderers/buttonRenderer.ts";
import { actionState, type ActionScope } from "@infra/ui/actionTree.ts";
import { ActionBarFit, actionScopeOf, barOverflows, columnActionNode, runActionItem } from "@infra/ui/actionBar.ts";
import { actionMenuTemplate } from "@infra/ui/mateu-action-menu.ts";
import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn";
import { ListingData } from "@mateu/shared/apiClients/dtos/ListingData.ts";
import {
    ResolvedGridLayout,
    railColumns,
} from "@infra/ui/layout/weightEngine.ts";
import { badge } from "@infra/ui/badgeStyles.ts";
import { getThemeForBadgetType, toStatus } from "@infra/ui/renderers/columnRenderers/statusColumnRenderer.ts";
import { plainCellText, rowCellText } from "@infra/ui/renderers/columnRenderers/plainCellText.ts";
import { lookupCellValue } from '@infra/ui/lookupLabel.ts'
import { onActivate } from '@infra/a11y/activate.ts';
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts';
import { isBackButton, isNavButton } from '@infra/ui/toolbarButtonKinds.ts';
import { buttonTheme, neutralButtonClass } from '@infra/ui/mateu-content-header.ts';
import { IDS_PARAM, SEARCH_ALIAS, SEARCH_PARAM } from '@infra/ui/idSetFilter.ts';
import { LISTING_ENTRY, listingUrlPrefix, ownParams, ownQueryText, registerListing, unregisterListing, withOwnParams } from '@infra/ui/listingUrlScope.ts';
import { sortDirectionOf } from '@infra/ui/sortDirection.ts';
import { isListingOwnLoad } from '@infra/http/localRequests.ts';
import { ChromeTextKey, chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { showsPreSearch } from '@infra/ui/listingPreSearch.ts'
import { defaultPageSize, effectivePageSize, pageSizeOptions, pageSizeUrlParam } from '@infra/ui/listingControls.ts'
import { conditionKeysOf, hasConditions, type ConditionFilter } from '@infra/ui/listingConditions.ts'
import { isPieceOfPage } from '@infra/ui/pagePiece.ts'
import { listingEmptyMessage } from '@infra/ui/listingEmptyMessage.ts'
import { sharesThePageWithAnotherListing } from '@infra/ui/listingUrlScope.ts'
import { formatMoneyValue } from '@infra/ui/moneyFormat.ts'
import { renderComponent } from '@infra/ui/renderers/renderComponent.ts'
import { live } from 'lit/directives/live.js'
import { ref } from 'lit/directives/ref.js'
import { keyed } from 'lit/directives/keyed.js'
import { collectionKeyOf, hasRestore, PageLoader, registerPageLoader, rememberOpening, takeRestore } from '@infra/ui/collectionMemory.ts'
import { fetchedPageOf, focusOpenedRow, ListingSnapshot, rememberedPageOf, rowOfRoute, scrollerOf } from '@infra/ui/collectionOpening.ts'
import { listingSearchOf, pageSearchKey, searchPage } from '@infra/ui/listingSearches.ts'
import { currentRoute } from '@infra/ui/rowRoute.ts'
import { isInsideEmbeddedIsland } from '@infra/ui/embeddedIsland.ts'
import { pressedControl } from '@infra/ui/pendingIndicator.ts'

/**
 * A card's picture, one <img> per address: re-rendered with another row (a new search, the next
 * page) a reused element only changed its src, and the browser kept painting the PREVIOUS row's
 * picture under the new label until the new one arrived — seconds on a slow image host.
 */
const cardImage = (src: unknown, alt: string) => {
    const url = src == null ? '' : String(src)
    return keyed(url, html`<img src="${url}" alt="${alt}" style="width: 100%; max-height: 160px; object-fit: cover; border-radius: var(--lumo-border-radius-m, 8px);" />`)
}


/**
 * The row of the search field and the column chooser, in every way a listing is painted. Its
 * edges are the TABLE's: the search bar starts where the table starts and the chooser ends where it
 * ends (a 3px inset to leave room for the focus ring put the bar 3px in from the table — the ring
 * is drawn INSIDE the bar now, mateu-filter-bar). It keeps 3px above and below — one place for all
 * the variants. The chooser stretches to the row and
 * takes the search box's own vertical padding (mateu-column-chooser), so it is exactly as tall.
 */
/**
 * On an EDGE page in a shell without padded content (MENU_ON_TOP's two bands) the listing's header
 * rows — title + toolbar, search, pagination — keep the shell's gutter while the table bleeds, as in
 * the Redwood anatomy. The variable is 0 everywhere else (mateu-ux sets it), so nothing moves there.
 */
const EDGE_GUTTER = 'padding-inline: var(--mateu-edge-header-gutter, 0px); box-sizing: border-box;'
const FILTER_ROW_STYLE = 'flex-shrink: 0; display: flex; align-items: center; gap: var(--lumo-space-s, 0.5rem); padding-block: 3px var(--lumo-space-s, 0.5rem);'

/**
 * Whether a listing's search is coming without the user asking: the enclosing component fires
 * `search` on load. A SEARCH-FIRST listing (HeroSearch, SmartSearchPage —
 * `searchesOnOpening() = false`) has no such trigger, and it used to shimmer a skeleton for 15 s and
 * then say "Nothing here yet." — a wait for nothing, then a claim that is not true (Nielsen #1; UX
 * review W-V-SEARCHFIRST). Outside a mateu-component (tests, the editor) it assumes the old way.
 */
type WalkedNode = { tagName?: string, parentElement?: WalkedNode | null, getRootNode?: () => { host?: WalkedNode },
    component?: { triggers?: Array<{ type?: string, actionId?: string }> } }

export const listingSearchesOnLoad = (start: unknown): boolean => {
    let node = start as WalkedNode | null | undefined
    while (node) {
        if (node.tagName === 'MATEU-COMPONENT') {
            const triggers = node.component?.triggers ?? []
            return triggers.some(t => t?.type === 'OnLoad' && t?.actionId === 'search')
        }
        // node env (tests): no DOM classes; a shadow root is recognised by its host
        node = node.parentElement ?? node.getRootNode?.()?.host ?? null
    }
    return true
}

/** The file id an import upload answered: the raw body, or a JSON string / {fileId} / {id}. */
export const importFileIdOf = (responseText: unknown): string | undefined => {
    if (typeof responseText !== 'string') return undefined
    const text = responseText.trim()
    try {
        const parsed = JSON.parse(text)
        if (typeof parsed === 'string') return parsed
        if (parsed && typeof parsed === 'object') {
            const id = (parsed as { fileId?: unknown, id?: unknown }).fileId ?? (parsed as { id?: unknown }).id
            if (id !== undefined && id !== null) return String(id)
        }
    } catch { /* not JSON: the body is the id */ }
    return text
}

/** Below this width a multi-line listing (@Line) is drawn as its card list (effectiveGridLayout). */
export const NARROW_LISTING_PX = 640

/** The columns a listing shows a value in: a group (a header over several columns) gives its own. */
const leafColumnsOf = (columns: ClientSideComponent[] | undefined): GridColumn[] => (columns ?? []).flatMap(c => {
    const metadata = (c as { metadata?: { type?: unknown, columns?: ClientSideComponent[] } }).metadata
    return metadata?.type === 'GridGroupColumn' ? leafColumnsOf(metadata.columns) : [metadata as unknown as GridColumn]
})

@customElement('mateu-table-crud')
export class MateuTableCrud extends LitElement {

    /** The row whose box was used last, and whether Shift was down on this one: the rows between both follow it. */
    private pickedLast: unknown
    private pickingRange = false


    @property()
    component: ClientSideComponent | undefined = undefined

    @property()
    baseUrl: string | undefined

    @property({ type: Boolean })
    standalone = false

    @property()
    state: Record<string, any> = {}

    @property()
    data: Record<string, any> = {}

    @property()
    appState: Record<string, any> = {}

    @property()
    appData: Record<string, any> = {}

    @state()
    showImportDialog = false

    @state()
    private availableWidthPx = 1024

    /** Narrower than {@link NARROW_LISTING_PX}: a MULTI-LINE listing (@Line) reads as cards there. */
    @state()
    private narrow = false
    // the toolbar's "More ▾" overflow (actionBar.ts, §B4): as many actions inline as fit
    private toolbarFit = new ActionBarFit()
    private toolbarShown = 0

    @state()
    private selectedItem: any = null

    /** The tree layout's collapsed groups (keys of datasetTree) — a tree opens fully expanded. */
    @state()
    private treeCollapsed: Set<string> = new Set()

    /** Where an opened row is remembered across the page painted again (openedRowFocus). */
    private get treeFocusScope(): string {
        // rows that open by ROUTE change the page: the listing is the same one when its route template is
        const rowRoute = (this.component?.metadata as Crud | undefined)?.rowRoute
        const where = rowRoute ? 'route:' + rowRoute : ((globalThis as { location?: Location }).location?.pathname ?? '')
        return where + '#' + (this.id ?? '')
    }

    /** The tree row holding the roving tab stop (treegrid keyboard pattern). */
    @state()
    private treeFocusKey: string | undefined

    private resizeObserver?: ResizeObserver

    // ── user column personalization (client-only, columnPrefsStore) ──────────
    // The crud is the single choke point feeding columns to EVERY renderer (the shared
    // list/cards/masterDetail/tree templates below via `cols`, and each design system's
    // renderTableComponent via the component passed to it), so the prefs are applied here once:
    // render() works against `effectiveComponent`, a derived copy of the component whose
    // metadata.columns is filtered/reordered. Memoized so consumers diffing by property identity
    // (mateu-table & friends) don't re-render on every pass.

    /** bumped by the column chooser after each store write → re-render with fresh prefs */
    @state()
    private _columnPrefsRevision = 0

    private _prefsSource?: ClientSideComponent
    private _prefsRevisionApplied = -1
    private _prefsApplied?: ClientSideComponent

    private get columnPrefsScope(): string {
        return window.location.pathname
    }

    private get effectiveComponent(): ClientSideComponent | undefined {
        const source = this.component
        const metadata = source?.metadata as Crud | undefined
        if (!source || !metadata?.columns) return source
        if (this._prefsSource === source && this._prefsRevisionApplied === this._columnPrefsRevision) {
            return this._prefsApplied
        }
        const prefs = readColumnPrefs(this.columnPrefsScope)
        const columns = applyColumnPrefs(metadata.columns, prefs, c => (c.metadata ?? {}) as ColumnLike)
        this._prefsApplied = columns === metadata.columns
            ? source
            : { ...source, metadata: { ...metadata, columns } as Crud }
        this._prefsSource = source
        this._prefsRevisionApplied = this._columnPrefsRevision
        return this._prefsApplied
    }

    /** every top-level column (groups count as one) as the chooser needs it, in WIRE order */
    private get columnChooserEntries(): ColumnChooserEntry[] {
        const metadata = this.component?.metadata as Crud | undefined
        return (metadata?.columns ?? [])
            .map(c => {
                const col = (c.metadata ?? {}) as ColumnLike & { label?: string }
                const id = col.id ?? c.id
                return id ? { id, label: col.label ?? id, protected: isProtectedColumn(col) } : undefined
            })
            .filter((entry): entry is ColumnChooserEntry => !!entry)
    }

    // ── user-switchable result views (gridLayouts, gridLayoutStore) ──────────────
    // A listing that offers several layouts lets the user switch its rows between them: the SAME
    // rows, re-drawn here, no request. The choice is remembered per listing (route + id) and
    // travels with a saved view (the filter bar asks for it and hands it back by event).

    /** The user's choice in this page's life: undefined = untouched (the stored one applies), '' = the default. */
    @state()
    private userGridLayout: string | undefined

    private get gridLayoutStorageScope(): string {
        return gridLayoutScope(this.component?.id)
    }

    private get offeredLayouts(): SwitchableGridLayout[] {
        return offeredGridLayouts((this.component?.metadata as Crud | undefined)?.gridLayouts)
    }

    /** The layout the user chose, when the listing offers a choice (else undefined). */
    private get chosenLayout(): string | undefined {
        const offered = this.offeredLayouts
        if (!offered.length) return undefined
        const metadata = this.component?.metadata as Crud | undefined
        const remembered = this.userGridLayout !== undefined ? this.userGridLayout : readGridLayout(this.gridLayoutStorageScope)
        const chosen = chosenGridLayout(offered, metadata?.gridLayout, remembered)
        return chosen && (offered as string[]).includes(chosen) ? chosen : offered[0]
    }

    /** Switches the rows to another offered layout and remembers it (the default forgets the choice). */
    selectGridLayout(layout: string | undefined) {
        const offered = this.offeredLayouts
        if (!offered.length) return
        const next = layout && (offered as string[]).includes(layout) ? layout : ''
        const wireDefault = (this.component?.metadata as Crud | undefined)?.gridLayout
        writeGridLayout(this.gridLayoutStorageScope, next || undefined, wireDefault)
        this.userGridLayout = next
    }

    // the filter bar saving a view asks which result view to keep in it
    gridLayoutSnapshotListener = (e: Event) => {
        const chosen = this.chosenLayout
        if (!chosen) return
        e.stopPropagation()
        const detail = (e as CustomEvent).detail as { active?: string, default?: string }
        detail.active = chosen
        detail.default = (this.component?.metadata as Crud | undefined)?.gridLayout
    }

    // a saved view applied in the filter bar: its result view, or the listing's default
    gridLayoutApplyListener = (e: Event) => {
        if (!this.offeredLayouts.length) return
        e.stopPropagation()
        this.selectGridLayout(((e as CustomEvent).detail as { gridLayout?: string } | undefined)?.gridLayout)
    }

    private renderGridLayoutSwitcher(): TemplateResult | typeof nothing {
        const offered = this.offeredLayouts
        if (!offered.length) return nothing
        const active = this.chosenLayout
        const edge = 'var(--lumo-contrast-20pct, rgba(0,0,0,.2))'
        return html`
            <div role="group" class="mateu-grid-layout-switcher" aria-label="${chromeText('gridLayoutSwitcher')}"
                 style="display: inline-flex; flex-shrink: 0; align-self: center; border: 1px solid ${edge}; border-radius: var(--lumo-border-radius-m, 6px); overflow: hidden;">
                ${offered.map((layout, i) => {
                    const label = chromeText(`gridLayout_${layout}` as ChromeTextKey)
                    const pressed = layout === active
                    return html`<button type="button" data-grid-layout="${layout}"
                        aria-pressed="${pressed ? 'true' : 'false'}" aria-label="${label}" title="${label}"
                        style="font: inherit; line-height: 1; min-width: 2rem; min-height: 2rem; padding: .3rem .5rem; cursor: pointer; border: 0; ${i > 0 ? `border-inline-start: 1px solid ${edge};` : ''} background: ${pressed ? 'var(--lumo-primary-color-10pct, rgba(22,118,243,.12))' : 'var(--lumo-base-color, #fff)'}; color: ${pressed ? 'var(--lumo-primary-text-color, #1676f3)' : 'var(--lumo-body-text-color, #1a1a1a)'};"
                        @click="${() => { if (!pressed) this.selectGridLayout(layout) }}"
                    ><span aria-hidden="true">${GRID_LAYOUT_GLYPHS[layout]}</span></button>`
                })}
            </div>
        `
    }

    private renderColumnChooser(): TemplateResult | typeof nothing {
        const entries = this.columnChooserEntries
        if (entries.filter(entry => !entry.protected).length === 0) return nothing
        // a listing with no column headers at all (a navigation list or tree) has no columns to choose
        const metadata = this.component?.metadata as Crud | undefined
        if ((metadata?.columns ?? []).every(c => !(c.metadata as { label?: string } | undefined)?.label)) return nothing
        return html`
            <mateu-column-chooser
                .columns="${entries}"
                .scope="${this.columnPrefsScope}"
                @column-prefs-changed="${(e: Event) => {
                    e.stopPropagation()
                    this._columnPrefsRevision++
                }}"
            ></mateu-column-chooser>
        `
    }

    /** the columns that carry a value, whether or not a header groups them */
    private get cols(): GridColumn[] {
        const metadata = this.effectiveComponent?.metadata as Crud | undefined
        return leafColumnsOf(metadata?.columns)
    }

    private get identifierFieldName(): string | undefined {
        const annotated = this.cols.find(c => c.identifier)
        if (annotated) return annotated.id
        return this.cols.find(c => c.id === 'id')?.id
    }

    /** Whether this listing, declaring no layout, is drawn as cards on a phone. */
    private get narrowAsCards(): boolean {
        const metadata = this.component?.metadata as Crud | undefined
        return !!metadata && onAPhone() && !needsItsColumns(metadata, this.cols)
    }

    /**
     * The layout the listing renders in: what the model DECLARES, and a table when it declares
     * nothing.
     *
     * <p>An undeclared listing used to be measured — total column weight against the available
     * width — and came out a table, a two-line list, cards or a master/detail split depending on
     * the result. It made the same screen look like a different screen on a narrower window, on a
     * second monitor, or once a column was added, and none of it was written down anywhere in the
     * model: the developer had declared a listing and could not tell you what it would look like.
     * A table is what a listing is, so that is what an undeclared one gets; a listing that wants
     * to be cards, a list or a master/detail says so with {@code gridLayout()}.
     *
     * <p>On a phone a table pushes its columns off the screen, so there an undeclared listing is
     * cards, unless it needs its columns (narrowCards.ts); a listing that declares {@code table}
     * keeps it. Rows on several lines (@Line) are cards in any listing narrower than
     * {@link NARROW_LISTING_PX}.
     */
    private get effectiveGridLayout(): ResolvedGridLayout {
        const metadata = this.component?.metadata as Crud | undefined
        // a listing that offers the user a choice (gridLayouts) draws the one chosen
        const chosen = this.chosenLayout
        if (chosen) return chosen as ResolvedGridLayout
        const raw = metadata?.gridLayout ?? 'auto'
        if (raw === 'auto') {
            // listingType is the model's other way of declaring cards (fluent Listing.listingType)
            if (metadata?.crudlType === 'card') return 'cards'
            // A listing whose rows DECLARE several lines (@Line) also declares how a row reads as a
            // card — line 1 its main fields, lines 2+ its «Label: value» pairs — so on a narrow
            // screen it is drawn as that card list instead of a table scrolled sideways (a listing that
            // declares `table` keeps it).
            if (this.narrow && isMultiLine((metadata?.columns ?? []).map(c => c.metadata as GridColumn))) return 'cards'
            // on a phone any listing that can be is cards (narrowCards.ts)
            if (this.narrow && this.narrowAsCards) return 'cards'
            return 'table'
        }
        return raw as ResolvedGridLayout
    }

    /**
     * The height the listing box is given so it fills the window, or undefined while it has not
     * been worked out yet.
     *
     * The box declared `max-height: calc(100dvh - 12rem)` and nothing else, so it was CAPPED but
     * never STRETCHED: with no definite height anywhere above it (every wrapper between the page
     * and here is auto-height), the box was as tall as its content, and its content was a grid
     * sitting at the 400px every vaadin-grid defaults to. The table stopped a third of the way
     * down a 900px window with the space below it empty, and scrolled INSIDE those 400px as soon
     * as a page of rows did not fit — which on most screens it did.
     *
     * It is MEASURED rather than guessed (the 12rem above is a guess) because what sits above and
     * below a listing differs per screen: a page header, a welcome banner, a breadcrumb, the
     * shell's own gap. And it is measured only while the fill is NOT applied — see
     * {@link scheduleMeasure} — so a measurement can never be taken of a layout that the previous
     * measurement produced. That is the whole discipline here: measure the natural layout, apply,
     * and do not look again until something outside changes.
     */
    @state()
    private fillHeightPx?: number

    /** Cleared on anything that can move the box: a resize, a new component, a re-render of one. */
    private pendingMeasure = true

    /** How many times the measured height has been trimmed since the last measurement. */
    private corrections = 0

    /** The box's top at the previous measurement attempt — see the refusal branch of measureFill. */
    private lastMeasuredTop?: number

    /** Consecutive refusals on a layout that was still moving. Bounded so a box that never settles
     *  still resolves rather than re-rendering for ever. */
    private unsettledRefusals = 0

    private windowResizeListener = () => this.scheduleMeasure()

    private scheduleMeasure() {
        this.pendingMeasure = true
        this.corrections = 0
        // The fill is NOT dropped here any more. It used to be, so the next render would lay the
        // box out naturally for measureFill to read — but that natural layout is a frame the user
        // sees: on the way into a detail view the listing visibly collapsed to its unfilled height
        // and then vanished, shrinking a table that was about to be replaced anyway. measureFill
        // lifts the fill and puts it back within a single task instead, so the same natural layout
        // is measured and none of it is ever painted.
        this.requestUpdate()
    }

    private measureFill() {
        if (!this.pendingMeasure) return
        const box = (this.renderRoot as ParentNode)?.querySelector?.('[data-crud-box]') as HTMLElement | null
        if (!box) return
        // A listing inside an overlay is bounded by the overlay, not by the window.
        if (this.closest?.('mateu-dialog, mateu-drawer')) { this.pendingMeasure = false; return }
        // A list embedded in a record is as tall as its rows: it shares the page with the header above
        // it and the other lists of its tab, and filling the window pushed its pager, and the next
        // list, off the screen.
        if (this.growsWithRows() || this.isPhoneCards()) { this.pendingMeasure = false; this.fillHeightPx = undefined; return }
        // Measure the NATURAL layout without ever showing it.
        //
        // The rule this component is built on stands: a filled box must not be measured, or its
        // own height feeds back into the calculation. What changed is how the fill gets out of the
        // way. Dropping it through a render — which is what scheduleMeasure used to do — makes the
        // unfilled layout a painted frame, and that frame is the listing visibly shrinking. Lifting
        // the inline height, reading, and putting it straight back happens inside one task: the
        // read below forces the synchronous layout we need, and the browser paints only whatever
        // the render after this decides.
        const applied = box.style.height
        const capped = box.style.maxHeight
        if (applied) box.style.height = ''
        const top = box.getBoundingClientRect().top
        const available = Math.round(
            window.innerHeight - top - this.measureBottomInset(box) - MateuTableCrud.BOTTOM_GUTTER_PX)
        if (applied) box.style.height = applied
        if (capped) box.style.maxHeight = capped

        // Has the box stopped moving? The first measurement has nothing to compare against and is
        // taken at face value — otherwise the listing would not fill until a frame later, which is
        // the very flicker this component exists to avoid.
        const firstMeasurement = this.lastMeasuredTop == undefined
        const stillMoving = !firstMeasurement
            && Math.abs(top - (this.lastMeasuredTop as number)) >= 2

        if (available >= MateuTableCrud.MIN_FILL_PX) {
            // A height computed while the box is still moving is a height for a layout that is on
            // its way somewhere else.
            //
            // Entering a detail view is the case that shows it: the listing is still mounted, the
            // incoming layout pushes its top down, and the arithmetic yields a SMALLER available —
            // smaller but still above the minimum, so it used to be applied. The grid shrank by
            // that difference and was replaced a frame later. Measured on a 900px viewport it was
            // 48px: not a collapse any more, which the previous pass fixed, but a visible jump on
            // a table about to disappear.
            //
            // The refusal branch below already refused to obey an unsettled layout. This is the
            // same rule on the other side of the fork: wait for the box to stop, bounded exactly
            // the same way so a box that never settles still resolves.
            if (stillMoving && this.retryMeasure(top)) return
            this.pendingMeasure = false
            this.unsettledRefusals = 0
            this.lastMeasuredTop = top
            this.fillHeightPx = available
            return
        }

        // A refusal, and two very different things wear that face.
        //
        // The window can be too short to host a filled box at all, and then the height has to GO:
        // this method is the only thing that can clear it, and leaving a tall one in place pushed
        // the pager off the bottom of a short window — which is what e2e's listing-fills-window
        // caught the first time this was touched.
        //
        // Or the box can be somewhere it is not going to stay. On the way into a detail view the
        // listing is measured while the incoming layout is still arriving, its top transiently far
        // down the page, and the same arithmetic refuses. Clearing there is what made the listing
        // visibly collapse before being replaced — the bug this whole branch exists to stop.
        //
        // What actually differs is the TOP: a short window's is still, a transition's is moving.
        // So a refusal on a layout that has not settled is retried rather than obeyed, bounded so
        // a box that never settles still resolves instead of re-rendering for ever.
        // Unsettled here covers one case more than above: a FIRST measurement has nothing to
        // compare against, so it cannot claim the box is still, and a refusal on it is retried
        // rather than obeyed. The apply branch takes the opposite view of the same fact — with no
        // reason to doubt the box, a height is better applied now than a frame from now.
        const settled = !firstMeasurement && !stillMoving
        if (!settled && this.retryMeasure(top)) return
        this.lastMeasuredTop = top
        this.pendingMeasure = false
        this.unsettledRefusals = 0
        this.fillHeightPx = undefined
    }

    /**
     * Puts the measurement off one render, and says whether it did.
     *
     * <p>Both forks of {@link measureFill} defer for the same reason — a box mid-transition is on
     * its way somewhere else, so neither the height it suggests nor the refusal it produces is
     * worth acting on — and they differ only in when they consider that true. Bounded, so a box
     * that never settles resolves instead of re-rendering for ever: when the budget is spent this
     * returns false and the caller does what it was going to do anyway.
     */
    private retryMeasure(top: number): boolean {
        if (this.unsettledRefusals >= MateuTableCrud.MAX_UNSETTLED_REFUSALS) return false
        this.lastMeasuredTop = top
        this.unsettledRefusals++
        this.requestUpdate()
        return true
    }

    /**
     * The natural layout is not always the filled one. Growing the box can bring the window's own
     * scrollbar in, which narrows the page, which can rewrap a heading above the listing and push
     * the box a line further down — so a height measured before the fill can be a few pixels too
     * generous once applied. One trim of exactly the overflow settles it.
     *
     * Only trims (never grows), only a SLIVER, and only a few times per measurement: a page that
     * genuinely scrolls — a long form under the listing — is not this, and must not have the
     * listing eaten away to hide it.
     */
    private trimOverflow() {
        if (this.fillHeightPx == undefined || this.pendingMeasure) return
        if (this.corrections >= MateuTableCrud.MAX_CORRECTIONS) return
        const overflow = document.documentElement.scrollHeight - window.innerHeight
        if (overflow <= 1 || overflow > MateuTableCrud.MAX_SLIVER_PX) return
        this.corrections++
        this.fillHeightPx = Math.max(MateuTableCrud.MIN_FILL_PX, this.fillHeightPx - overflow)
    }

    /**
     * Everything that has to fit UNDER the box: its ancestors' padding and border, plus the
     * siblings that follow it and, in a flex or grid parent, the gap before each of them. In the
     * vaadin page shell that gap is the whole story — the listing is followed by an empty box, and
     * its 24px were exactly the sliver that made the window scroll for nothing.
     */
    private measureBottomInset(box: HTMLElement): number {
        let node: HTMLElement | null = box
        let inset = 0
        // Everything is counted against the box's OWN bottom edge (measured with the fill lifted,
        // so this is its natural height). A "following sibling" only sits UNDER the box if it starts
        // at or after that edge — see the guard in the loop below.
        const boxBottom = box.getBoundingClientRect().bottom
        for (let hops = 0; node && hops < 20; hops++) {
            inset += parseFloat(getComputedStyle(node).marginBottom) || 0
            const root = node.getRootNode() as ShadowRoot | Document
            // The FLATTENED tree, not the DOM one: a listing can be slotted into its page, and
            // everything the page wraps the slot in is skipped by `parentElement` alone.
            const parent: HTMLElement | null = (node.assignedSlot as HTMLElement | null)
                ?? node.parentElement
                ?? ((root as ShadowRoot).host as HTMLElement | undefined)
                ?? null
            if (!parent || parent === document.documentElement || parent === document.body) break
            const parentStyle = getComputedStyle(parent)
            inset += (parseFloat(parentStyle.paddingBottom) || 0)
                + (parseFloat(parentStyle.borderBottomWidth) || 0)
            const rowGap = parseFloat(parentStyle.rowGap) || 0
            for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
                const siblingRect = sibling.getBoundingClientRect()
                // Only siblings actually laid out BELOW the box eat into the height available to it.
                //
                // A "following sibling" in the flattened tree is not necessarily below the box on
                // screen: it can sit BESIDE it (a detail pane in a split master-detail row) or, worst
                // of all, it can be the WHOLE incoming view during a route change — the shell mounts
                // the detail as a sibling of the listing's branch, anchored at the top of the
                // viewport, while the outgoing listing is still in the DOM. Counting that as "space
                // below" made the arithmetic refuse a filled box on a tall window (available fell far
                // below the minimum), which cleared the fill and collapsed the grid to its 400px
                // default for the one frame before the listing was replaced — the visible shrink on
                // the way into a detail. A sibling whose top is above the box's bottom is not under
                // it, and must not be subtracted.
                if (siblingRect.top < boxBottom - 1) continue
                const siblingStyle = getComputedStyle(sibling)
                inset += siblingRect.height
                    + (parseFloat(siblingStyle.marginTop) || 0)
                    + (parseFloat(siblingStyle.marginBottom) || 0)
                    + rowGap
            }
            node = parent
        }
        return Math.round(inset)
    }

    /** The gap kept under the listing so it does not sit flush against the window edge. */
    private static readonly BOTTOM_GUTTER_PX = 16

    /** What still counts as "the fill overshot" rather than "this page has more content". */
    private static readonly MAX_SLIVER_PX = 64

    private static readonly MAX_CORRECTIONS = 3

    /** Below this the fill is not worth having, and a bad measurement would make the listing tiny. */
    /** How many times a refusal on a moving layout is retried before it is obeyed. */
    private static readonly MAX_UNSETTLED_REFUSALS = 4

    private static readonly MIN_FILL_PX = 320

    /** Whether this listing takes the height of its rows (at most the window's) instead of filling it. */
    growsWithRows(): boolean {
        this._growsWithRows ??= isInsideEmbeddedIsland(this)
        return this._growsWithRows || this.isPiece()
    }

    /** Between other things of its page, and of a size to be drawn whole (pagePiece.ts). */
    private isPiece(): boolean {
        return this.fitsRows() && isPieceOfPage(this)
    }

    private _growsWithRows?: boolean

    /** From this many rows a page is drawn a part at a time (and it is taller than any window). */
    private static readonly MAX_ROWS_DRAWN_WHOLE = 60

    /**
     * Whether the table ends where its rows end, the window's height being only its limit. A frame
     * drawn down to the bottom of the window around three rows reads as a table that failed to load,
     * and leaves the count of rows a screen away from them. A listing that scrolls without end, or a
     * long page of rows, keeps the whole height: it needs one to draw only the rows in view.
     */
    fitsRows(): boolean {
        const metadata = this.component?.metadata as Crud | undefined
        return !metadata?.infiniteScrolling
            && (this.data?.[this.id]?.page?.content?.length ?? 0) <= MateuTableCrud.MAX_ROWS_DRAWN_WHOLE
    }

    /** Cards on a phone go down the page with it: no box that scrolls inside the page's scroll. */
    private isPhoneCards(): boolean {
        return this.narrow && onAPhone() && this.effectiveGridLayout === 'cards'
    }

    private boxStyle(): string {
        const base = 'border: var(--mateu-section-border, none); background: var(--mateu-section-bg, transparent);'
            + ' overflow: hidden; padding: var(--mateu-section-padding, 0); display: flex; flex-direction: column;'
        if (this.isPhoneCards()) return base
        return this.fillHeightPx != undefined
            ? `${base} ${this.fitsRows() ? 'max-height' : 'height'}: ${this.fillHeightPx}px;`
            : this.isPiece() ? base : `${base} max-height: calc(100dvh - 12rem);`
    }

    connectedCallback() {
        super.connectedCallback()
        this._growsWithRows = undefined
        window.addEventListener('resize', this.windowResizeListener)
        this.resizeObserver = new ResizeObserver(entries => {
            const w = entries[0]?.contentRect.width
            if (w && Math.abs(w - this.availableWidthPx) > 10) {
                this.availableWidthPx = w
            }
            if (w) {
                const narrow = w < NARROW_LISTING_PX
                if (narrow !== this.narrow) this.narrow = narrow
            }
        })
        this.resizeObserver.observe(this)
        this.addEventListener(SELECTION_CHANGED_EVENT, this.selectionChangedListener)
        // a saved view applied in the filter bar wrote this route's column prefs
        this.addEventListener('column-prefs-changed', this.columnPrefsChangedListener)
        this.addEventListener('grid-layout-snapshot', this.gridLayoutSnapshotListener)
        this.addEventListener('grid-layout-apply', this.gridLayoutApplyListener)
        window.addEventListener(URL_CHANGED_EVENT, this.urlChangedListener)
        window.addEventListener('popstate', this._onPopState)
        // a row of this listing opened (by its route, or by the `view` action): remembered for Back
        // and for the record's automatic previous / next (navigation in depth §5–§6)
        this.addEventListener('route-changed', this._onRowRoute)
        this.addEventListener('action-requested', this._onRowAction)
        // a cell that loads after the rows answered "out of date": fetch the rows again (fresh seals)
        this.addEventListener(LISTING_RELOAD_EVENT, this._onReloadRequested)
        registerListing(this)
    }

    columnPrefsChangedListener = () => { this._columnPrefsRevision++ }

    /**
     * A loaded column's cell answered stale (its row changed on the server): the rows of the page
     * on screen are fetched again — the same page, size, sort and selection, the rows kept until
     * the new ones come (a search would go to page 1 and drop the selection).
     */
    private _onReloadRequested = (e: Event) => {
        e.stopPropagation()
        const metadata = (this.component as ClientSideComponent).metadata as Crud
        if (metadata.rowsSource) {
            this._fetchRowsFromRest(metadata, undefined)
            return
        }
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: 'search',
                parameters: { crudId: this.id, _searchState: { ...this.state } },
                background: this.ownLoadingBackground()
            },
            bubbles: true,
            composed: true
        }))
    }

    // the URL moved under this listing: updated() compares it with the one it applied
    urlChangedListener = () => this.requestUpdate()

    // the grid writes the selection into the shared state in place — re-render the toolbar so
    // selection-gated actions (needsSelection) enable and disable with it
    selectionChangedListener = () => this.requestUpdate()

    disconnectedCallback() {
        super.disconnectedCallback()
        this.removeEventListener('column-prefs-changed', this.columnPrefsChangedListener)
        this.removeEventListener('grid-layout-snapshot', this.gridLayoutSnapshotListener)
        this.removeEventListener('grid-layout-apply', this.gridLayoutApplyListener)
        clearTimeout(this.loadingTimer)
        this._moreObserver?.disconnect()
        window.removeEventListener('resize', this.windowResizeListener)
        this.resizeObserver?.disconnect()
        this.removeEventListener(SELECTION_CHANGED_EVENT, this.selectionChangedListener)
        window.removeEventListener(URL_CHANGED_EVENT, this.urlChangedListener)
        window.removeEventListener('popstate', this._onPopState)
        this.removeEventListener('route-changed', this._onRowRoute)
        this.removeEventListener('action-requested', this._onRowAction)
        this.removeEventListener(LISTING_RELOAD_EVENT, this._onReloadRequested)
        unregisterListing(this)
    }

    /**
     * When the rows were last asked for, while the answer has not arrived.
     *
     * A listing that is still fetching used to say "nothing here" — and it says it in the same
     * words it uses for a search that genuinely found nothing, so the reader cannot tell "wait" from
     * "there is nothing". Worse, a re-search CLEARS the rows it is about to replace, so the empty
     * state appears every time somebody types in the filter bar.
     *
     * It is a timestamp rather than a flag because the answer may never come: a failed request
     * shows its error in a toast, which the reader dismisses, and a skeleton left shimmering
     * underneath would be a second lie on top of the first. Past the valve the listing goes back to
     * saying what it actually knows.
     */
    @state()
    private loadingSince?: number

    private static readonly LOADING_VALVE_MS = 15_000

    private loadingTimer?: ReturnType<typeof setTimeout>

    /**
     * Whether a search is coming without the user asking: the enclosing component fires `search` on
     * load. A SEARCH-FIRST listing (HeroSearch, SmartSearchPage — `searchesOnOpening() = false`)
     * has no such trigger, and it used to shimmer a skeleton for 15 s and then say "Nothing here
     * yet." — a wait for nothing, then a claim that is not true (Nielsen #1; UX review W-V-SEARCHFIRST).
     */
    /** No search has run yet and none is coming: the listing invites one instead of claiming "nothing". */
    private get awaitingFirstSearch(): boolean {
        return this.data?.[this.id] == undefined && this.loadingSince == undefined && !listingSearchesOnLoad(this)
    }

    /** The listing has asked for rows and is still waiting for them. */
    private get awaitingRows(): boolean {
        return this.loadingSince != undefined
            && Date.now() - this.loadingSince < MateuTableCrud.LOADING_VALVE_MS
    }

    private beginLoading() {
        this.loadingSince = Date.now()
        clearTimeout(this.loadingTimer)
        // Nothing else would re-render at the deadline, and a stale skeleton is what this exists
        // to avoid.
        this.loadingTimer = setTimeout(() => this.requestUpdate(), MateuTableCrud.LOADING_VALVE_MS)
    }

    private endLoading() {
        this.loadingSince = undefined
        clearTimeout(this.loadingTimer)
    }

    /**
     * `background` for this listing's own read: true when the listing will draw its skeleton for
     * it (no rows on screen), so the page veil does not spin on top of it (localRequests). Left
     * undefined otherwise — the action's declared flag and the page indicator decide as before.
     */
    private ownLoadingBackground(): true | undefined {
        const rows = (this.data?.[this.id] as any)?.page?.content as unknown[] | undefined
        return isListingOwnLoad('search', !!rows?.length) || undefined
    }

    search = (e?: Event) => this._runSearch(e)

    private get conditionFilters(): ConditionFilter[] | undefined {
        return ((this.component as ClientSideComponent | undefined)?.metadata as Crud | undefined)?.filters as ConditionFilter[] | undefined
    }

    /**
     * Clears the search and every filter the user set, then searches again — defined only while there
     * is something to clear, so an empty listing that has it is a search with no hits and one that
     * has not is an empty store.
     */
    get clearConditions(): (() => void) | undefined {
        return !this.awaitingFirstSearch && hasConditions(this.conditionFilters, this.state) ? this._clearConditions : undefined
    }

    private _clearConditions = () => {
        const fieldIds = conditionKeysOf(this.conditionFilters)
        this.state = { ...this.state, ...Object.fromEntries(fieldIds.map(id => [id, undefined])) }
        // the enclosing component keeps its own copy of the conditions, unless two listings share it
        if (!sharesThePageWithAnotherListing(this)) {
            this.dispatchEvent(new CustomEvent('filter-reset-requested', { detail: { fieldIds }, bubbles: true, composed: true }))
        }
        this._runSearch()
        // the button that had the focus is gone with the empty state
        this.focusRows()
    }

    /** The filter bar's search (Enter, a chip, Apply, a toggle): page 0, the URL, the rows. */
    private _runSearch(e?: Event) {
        this.beginLoading()
        const metadata = (this.component as ClientSideComponent).metadata as Crud
        this._pageAsked = 0
        this.state = { ...this.state, size: this._pageSizeOf(metadata), page: 0, crud_selected_items: [] }
        // the selection was just reset: selection-gated toolbar buttons (here and in the page header)
        this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
        // the filter bar says how this search goes into the history: `replace` (a default view
        // applied on opening — the page the user opened, not a step), or a `burst` (several picks
        // in one multi-select panel — one entry for the run)
        const detail = (e as CustomEvent | undefined)?.detail as { history?: string, burst?: string } | undefined
        const write = this._urlWrite
        if (detail?.history === 'replace') this._urlWrite = 'replace'
        this._burst = detail?.burst
        try {
            this._syncStateToUrl(metadata)
        } finally {
            this._urlWrite = write
            this._burst = undefined
        }
        // This is what the filter bar calls — Enter on the search box, a chip added or removed,
        // Apply on a range. A listing reading an external endpoint has no server `search` action to
        // dispatch to (a definition-only page has no view model at all), so the request went nowhere
        // and the screen simply did not react. The rows come from the endpoint, exactly as they do
        // on the first load and on every page change.
        if (metadata.rowsSource) {
            this._fetchRowsFromRest(metadata, undefined)
            return
        }
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: 'search',
                parameters: { crudId: this.id, _searchState: { ...this.state } },
                background: this.ownLoadingBackground()
            },
            bubbles: true,
            composed: true
        }))
    }

    private _filterIds(metadata: Crud): Set<string> {
        // range filters keep their bounds in <fieldId>_from / <fieldId>_to state keys (the
        // entity-shaped filters object has no room for two values), so those are the keys that
        // must survive URL sync
        return new Set([
            'searchText',
            // the framework's id-set filter (?ids=A,B): on every listing, declared by none
            IDS_PARAM,
            // a read-only filter is the listing's scope (fixed by the route path), not a condition:
            // it is already in the URL's path and must not be echoed into the query string
            ...(metadata.filters ?? []).filter(f => !(f as { readOnly?: boolean }).readOnly).flatMap(f =>
                f.stereotype === 'dateRange' || f.stereotype === 'numberRange'
                    ? [`${f.fieldId}_from`, `${f.fieldId}_to`]
                    : [f.fieldId])
        ])
    }

    /** This listing's query keys (bare; prefixed in the URL when another listing owns the bare ones). */
    private _ownKeys(metadata: Crud): string[] {
        return [...this._filterIds(metadata), 'page', 'sort', 'size']
    }

    /** Path + this listing's own params: what it compares to tell its URL moved (not another listing's). */
    private _ownUrl(metadata: Crud): string {
        const prefix = listingUrlPrefix(this, this.id)
        const own = ownQueryText(window.location.search, prefix, this._ownKeys(metadata))
        return own ? `${window.location.pathname}?${own}` : window.location.pathname
    }

    private _syncStateToUrl(metadata: Crud) {
        const filterIds = this._filterIds(metadata)
        const prefix = listingUrlPrefix(this, this.id)
        const values: Record<string, string> = {}

        filterIds.forEach(id => {
            const value = this.state[id]
            if (value !== undefined && value !== null && value !== '') {
                values[id] = String(value)
            }
        })

        const page = this.state.page as number | undefined
        // (rows that load as one scrolls are read from the first: there is no page to come back to)
        if (page && page > 0 && !metadata.infiniteScrolling) values.page = String(page)

        // the size only when it is not the listing's default: a link at the default stays clean
        const size = pageSizeUrlParam(this.state.size, metadata.pageSize)
        if (size !== null) values.size = size

        const sort = this.state.sort as Array<{fieldId: string, direction: string}> | undefined
        if (sort && sort.length > 0) {
            const sortStr = sort
                .filter(s => s.fieldId && s.direction)
                .map(s => `${s.fieldId}:${s.direction}`)
                .join(',')
            if (sortStr) values.sort = sortStr
        }

        // a link may say ?q= for the search text; once the listing owns the URL it writes searchText
        const base = new URLSearchParams(window.location.search)
        if (prefix === '') base.delete(SEARCH_ALIAS)
        const search = withOwnParams(base.toString(), prefix, this._ownKeys(metadata), values)
        const newUrl = search ? `${window.location.pathname}?${search}` : window.location.pathname
        const here = window.location.pathname + window.location.search
        if (here !== newUrl) {
            // A page, a sort, a filter or a search the user asked for is a history entry: Back
            // returns to the previous one (the listing re-reads the URL — see updated()), as the
            // filters doc promises. Re-stating what the URL already asked for, on a load, is not;
            // nor is the next pick of a run of multi-select toggles (one entry for the run).
            // The entry says it is the listing's: mateu-ui leaves a Back between two of them to
            // the listing (which re-searches) instead of rebuilding the whole screen.
            const entry = { ...(history.state ?? {}), [LISTING_ENTRY]: true }
            const folds = this._burst !== undefined && this._burst === this._lastBurst && this._lastWrittenUrl === here
            if (this._urlWrite === 'replace' || folds) history.replaceState(entry, '', newUrl)
            else history.pushState(entry, '', newUrl)
            this._lastWrittenUrl = window.location.pathname + window.location.search
            // the shell follows the address bar (mateu-ui._lastUrl)
            announceUrlChange()
        }
        this._lastBurst = this._burst
        this._appliedUrl = this._ownUrl(metadata)
    }

    /** The run of toggles the current search belongs to (a multi-select panel), if any. */
    private _burst: string | undefined = undefined
    private _lastBurst: string | undefined = undefined
    /** The URL this listing's last history write left: a toggle run only folds into its own entry. */
    private _lastWrittenUrl: string | undefined = undefined

    /** How the next URL write goes: `push` for the user's own changes, `replace` while (re)loading. */
    private _urlWrite: 'push' | 'replace' = 'push'

    /** Back/forward between two states of THIS listing (same path, other query): re-read the URL. */
    private _onPopState = () => this.requestUpdate()

    /** Whether this listing was opened by a URL that names a page (`initialPage` then repeats it). */
    private _openedAtLinkedPage = false

    /** The URL (path + query) whose filters this listing last applied or wrote. */
    private _appliedUrl: string | undefined = undefined

    /** The URL's params, with the ?q= alias read as the search text it stands for. */
    private _urlParams(): URLSearchParams {
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Crud | undefined
        const prefix = listingUrlPrefix(this, this.id)
        const params = ownParams(window.location.search, prefix,
            metadata ? this._ownKeys(metadata) : [SEARCH_PARAM, IDS_PARAM, 'page', 'sort'])
        const all = new URLSearchParams(window.location.search)
        if (prefix === '' && all.has(SEARCH_ALIAS) && !params.has(SEARCH_PARAM)) {
            params.set(SEARCH_PARAM, all.get(SEARCH_ALIAS) ?? '')
        }
        return params
    }

    private _initStateFromUrl(metadata: Crud, base: Record<string, any>): Record<string, any> {
        const params = this._urlParams()
        const filterIds = this._filterIds(metadata)
        const result = { ...base }

        params.forEach((value, key) => {
            if (filterIds.has(key)) {
                result[key] = value
            }
        })

        const pageParam = params.get('page')
        if (pageParam !== null) {
            const page = parseInt(pageParam, 10)
            if (!isNaN(page) && page > 0) {
                result.page = page
            }
        }

        // a size the URL names (all digits, clamped): the user's, over the declared default
        const sizeParam = params.get('size')
        if (sizeParam !== null && /^\d+$/.test(sizeParam) && Number(sizeParam) > 0) {
            result.size = effectivePageSize({ url: sizeParam, declared: metadata.pageSize })
            this._sizePicked = true
        }

        const sortParam = params.get('sort')
        if (sortParam) {
            const sort = sortParam.split(',')
                .map(s => {
                    const [fieldId, raw] = s.split(':')
                    // a typed or shared link may say asc/desc: the server knows only the two
                    // words, and an unknown direction answered "Something went wrong"
                    const direction = sortDirectionOf(raw)
                    return fieldId && direction ? {fieldId, direction} : null
                })
                .filter(Boolean)
            if (sort.length > 0) {
                result.sort = sort
            }
        }

        return result
    }

    notify = (message: string) => {
        showToast({ text: message, position: 'bottomEnd', variant: 'error', duration: 3000 }, this)
    }

    pageChanged(e: CustomEvent) {
        this._pageAsked = e.detail.page
        this.state = { ...this.state, page: e.detail.page }
        this.handleSearchRequested(undefined)
    }

    /** The user picked a page size in the pager: it wins over the declared default (page 0). */
    pageSizeChanged = (e: CustomEvent) => {
        const size = Number(e.detail?.size)
        if (!(size > 0)) return
        this._sizePicked = true
        this._pageAsked = 0
        this.state = { ...this.state, size, page: 0 }
        this.handleSearchRequested(undefined)
    }

    /** The sizes the pager's picker offers (the standard ones + the declared default + the current). */
    pageSizeOptions(): number[] {
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Crud | undefined
        return pageSizeOptions(metadata?.pageSize, this.currentPageSize())
    }

    /** The size this listing asks for now (listingControls.effectivePageSize). */
    currentPageSize(): number {
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Crud | undefined
        return effectivePageSize(this._pageSizeInputs(metadata))
    }

    /** What listingControls.effectivePageSize weighs: the pick, the URL, the declaration, the answer. */
    private _pageSizeInputs(metadata: Crud | undefined) {
        return {
            asked: this.state?.size,
            url: this._urlParams().get('size'),
            declared: metadata?.pageSize,
            served: (this.data?.[this.id] as { page?: { pageSize?: number } } | undefined)?.page?.pageSize,
        }
    }

    /** The user chose this listing's size (the picker, the URL): an external-REST listing pages by it. */
    private _sizePicked = false

    /**
     * The page size every search of this listing asks for. The pager numbers its pages with the
     * size the listing was served at, so a request for "page 2" without a size is a request for a
     * different page: the server falls back to ITS default (often 20), answers rows 20–39 under a
     * pager that now reads "Page 2 of 3". The state lost `size` whenever the parent re-bound it
     * with a fresh server state (a listing re-entered from the menu keeps this element and its
     * init key), so it is taken from the listing's declaration first and never left out.
     */
    private _pageSizeOf(metadata: Crud | undefined): number | undefined {
        // the user's pick (state) > the URL's size > the declared default > the served size > 10
        // (listingControls.ts, corpus listing-controls.json); nothing at all says: the server's
        const inputs = this._pageSizeInputs(metadata)
        return Object.values(inputs).some(v => v != null && v !== '') ? effectivePageSize(inputs) : undefined
    }

    handleSearchRequested = (callback: (() => void) | undefined) => {
        const metadata = (this.component as ClientSideComponent).metadata as Crud
        this.state = { ...this.state, size: this._pageSizeOf(metadata),
            // more rows under the ones on screen: those keep their boxes checked
            ...(metadata.infiniteScrolling && Number(this.state.page) > 0 ? {} : { crud_selected_items: [] }) }
        // the selection was just reset: selection-gated toolbar buttons (here and in the page header)
        this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
        this._syncStateToUrl(metadata)
        // @RestListing: fetch the rows CLIENT-SIDE from the external endpoint instead of dispatching
        // the server `search` action — the listing surface of consuming non-Mateu endpoints.
        if (metadata.rowsSource) {
            this._fetchRowsFromRest(metadata, callback)
            return
        }
        if (!metadata.infiniteScrolling && this.data?.[this.id]?.page) {
            this.data[this.id].page.content = []
        }
        this.beginLoading()
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: 'search',
                parameters: { crudId: this.id, _searchState: { ...this.state } },
                callback,
                background: this.ownLoadingBackground()
            },
            bubbles: true,
            composed: true
        }))
    }

    /**
     * Fetch the listing's rows from its external REST endpoint and shape them into the page the
     * renderer expects (one object per row keyed by column id). There are two modes, and the SOURCE
     * decides which by whether it declares a `totalPath`:
     *
     * - without it, the endpoint is assumed to answer the whole collection (a static mirror, say),
     *   so the free-text search, the declared filters and the paging are applied here over the
     *   fetched rows — a listing reading somebody else's endpoint has no `CrudStore.find` to ask,
     *   and without this its filter bar would be decoration;
     * - with it, the endpoint searched, filtered and paged already: its url carries the conditions
     *   through `${state.…}` interpolation, and the total it reports is what the pager needs, since
     *   a page of rows cannot say how many rows matched.
     */
    private _restFetchTurn = 0

    private _fetchRowsFromRest = (metadata: Crud, callback: (() => void) | undefined) => {
        // The visible columns, plus whatever the rowRoute needs to identify the record — an id
        // column nobody wants to see is still the thing a detail route is addressed by — and the
        // fields a column reads BESIDE its own (a primary cell's caption and leading picture, a
        // tooltip): not columns, so a row mapped to the columns alone dropped them.
        const columnIds = [
            ...new Set([
                ...this.cols.map(c => c.id).filter(Boolean),
                ...this.cols.flatMap(c => [c.captionPath, c.leadingPath, c.tooltipPath, c.labelPath]).filter((f): f is string => !!f),
                // the row fields a column that loads after the rows reads (its source's `${row.x}`,
                // a batch's row key): not columns either, and the cell cannot be asked for without them
                ...this.cols.flatMap(c => rowFieldsReadBy(c.load)),
                ...rowRouteFields(metadata.rowRoute),
                // whether the row opens at all (a group of a tree answers `viewable: false`)
                ...(metadata.rowRoute || this.effectiveGridLayout === 'tree' ? ['viewable'] : []),
            ]),
        ]
        const src = metadata.rowsSource!
        // the route scope this fetch read its url with (see _refetchOnceTheRouteIsKnown)
        const routeParams = (this.data as Record<string, unknown> | undefined)?.['_routeParams']
        this._fetchedRouteParams = JSON.stringify(routeParams ?? null)
        // a source that reads `${route.x}` asked before the page's data (and its route scope) is
        // here would call a url with a hole in it: it waits for the route scope instead
        if (routeParams == null && readsRouteScope(src)) {
            callback?.()
            return
        }
        // Proxy mode routes the fetch through the Mateu server (no CORS, secrets injected
        // server-side) via the reserved __restfetch__ action; direct otherwise. Both end in the same
        // shape.
        // A source that declares where the total lives is saying the SERVER searched, filtered and
        // paged — its url carries the conditions. Re-applying them here would be wrong twice over:
        // the filters would run against one page instead of the collection, and slicing an already
        // sliced page would empty every page after the first.
        // A source answered from its SAMPLE (sample mode) cannot honour `${state.page}` & co: the
        // whole sample is the collection, so it is searched, filtered, sorted and paged HERE —
        // whatever totalPath it declares — and it is never proxied (there may be no server at all).
        const sampled = isSampled(src)
        const serverPaged = totalPathOf(src) != null && !sampled
        // A tree keeps each row's next level under `children` (the source's field map may point it
        // at another response field) — not a column, so it is carried through the projection.
        const childrenId = this.effectiveGridLayout === 'tree' ? 'children' : undefined
        // the proxied leg's answer, as JSON — through the platform's interceptor for a catalogue
        // source (offline sync answers it from the device's copy, restInterceptor.ts)
        const proxiedJson = (): Promise<unknown> => new Promise((resolve, reject) => {
            this.dispatchEvent(new CustomEvent('action-requested', {
                detail: {
                    actionId: '__restfetch__',
                    parameters: { _sourceKind: 'rows', _sourceId: this.id },
                    // a failure the server reports (_restfetchError) is a failure, not an empty page
                    callback: (uiIncrement: any) => {
                        const failure = proxiedFailureOf(uiIncrement)
                        if (failure) reject(failure)
                        else resolve(uiIncrement?.appData?.['_restfetch'])
                    },
                    callbackonly: true
                },
                bubbles: true,
                composed: true
            }))
        })
        const pagePromise: Promise<{ rows: Record<string, unknown>[]; total: number | null }> = viaProxy(src)
            ? (src.ref
                ? interceptRestSource(proxiedCallOf(src, 'GET', this.state as Record<string, unknown>), proxiedJson)
                : proxiedJson()).then((json) => pageOf(json, src, columnIds, childrenId))
            : serverPaged
                ? fetchExternalPage(src, columnIds, templateResolver(this.state, this.data), fetch, childrenId)
                : fetchExternalRows(src, columnIds, templateResolver(this.state, this.data), fetch, childrenId)
                    .then((rows) => ({ rows, total: null }))
        // The latest fetch is the only one wanted: a slower answer to an EARLIER search (the
        // broader "ma" answering after "madrid") used to replace the rows of the one the search
        // box still describes. An infinite listing's page fetches (a callback each) are all wanted.
        const turn = ++this._restFetchTurn
        const supersededFetch = () => !callback && turn !== this._restFetchTurn
        pagePromise
            .then(({ rows: fetched, total }) => {
                if (supersededFetch()) return
                // A grid tells its rows apart by `_rowNumber` — the identity the SERVER stamps on the
                // rows it produces. Rows fetched from an external endpoint never had one, so every
                // row's id was `undefined`, the grid read them all as the SAME row, and selecting one
                // showed all twenty as selected (the selection itself was right; what lied was the
                // screen). Prefer the identifier column, which is stable across pages; fall back to
                // the position, which is at least unique within the page.
                const identifier = this.cols.find(c => c.identifier)?.id
                const rows = fetched.map((row, index) => ({
                    ...row,
                    _rowNumber: identifier != null && row[identifier] != null
                        ? String(row[identifier])
                        : `_row:${index}`,
                }))
                const page = Number((this.state as any)?.page ?? 0)
                // The server's total is only trusted when the server actually paged; otherwise the
                // count has to come from what survived filtering here.
                const serverAnswered = serverPaged && total != null
                const filtered = serverAnswered
                    ? rows
                    : sortExternalRows(filterExternalRows(rows, columnIds, metadata.filters, this.state),
                        (this.state as { sort?: { fieldId?: string; direction?: string }[] } | undefined)?.sort)
                // the user's size (picker / URL), else the declared one, else every row on one page
                const picked = Number(this.state?.size)
                const size = this._sizePicked && picked > 0 ? picked
                    : metadata.pageSize && metadata.pageSize > 0 ? metadata.pageSize : (filtered.length || 1)
                const content = serverAnswered ? filtered : filtered.slice(page * size, page * size + size)
                const totalElements = serverAnswered ? (total as number) : filtered.length
                const listing = { page: { totalElements, pageSize: size, pageNumber: page, content } }
                this._restRows = { key: MateuTableCrud._initKeyOf(this.component), listing }
                this.data = { ...this.data, [this.id]: listing }
                this.requestUpdate()
                callback?.()
            })
            .catch((e) => {
                console.warn('mateu: external rows fetch failed', e)
                // (the failure of a search the user has already replaced is not news)
                if (supersededFetch()) return
                // The user is told — a 404/401 on the FIRST load left an empty grid and nothing
                // else, indistinguishable from a listing with no rows. What the service said wins.
                showToast({ text: restFailureText(e), variant: 'error', position: 'bottomEnd', duration: restFailureDuration(e) }, this)
                callback?.()
            })
    }

    fetchMoreElements = (e: CustomEvent) => {
        const {params, callback} = e.detail
        this.state = { ...this.state, size: params.pageSize, page: params.page }
        this.handleSearchRequested(callback)
    }

    private _moreObserver: IntersectionObserver | undefined
    private _moreAsked = false

    /** The next page of a list or of cards that loads as one scrolls (a table asks for it itself). */
    private askForMoreRows = () => {
        const page = (this.data?.[this.id] as { page?: { content?: unknown[], totalElements?: number } } | undefined)?.page
        const loaded = page?.content?.length ?? 0
        const pageSize = this.currentPageSize()
        if (this._moreAsked || !(pageSize > 0) || loaded === 0 || loaded >= (page?.totalElements ?? 0)) return
        this._moreAsked = true
        this.fetchMoreElements(new CustomEvent('fetch-more-elements', { detail: {
            params: { page: Math.floor(loaded / pageSize), pageSize },
            callback: () => { this._moreAsked = false },
        } }))
    }

    /** The end of the rows comes into view: watched anew after each page, for a window taller than one. */
    private watchEndOfRows = (end: Element | undefined) => {
        this._moreObserver?.disconnect()
        this._moreAsked = false
        if (!end || typeof IntersectionObserver === 'undefined') return
        this._moreObserver = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) this.askForMoreRows()
        })
        this._moreObserver.observe(end)
    }

    /** Cards have no headers to press: the order is picked from a list. */
    private renderCardOrder(columns: GridColumn[]) {
        const choices = sortChoices(columns, c => this.evalLabel(c.label ?? c.id ?? ''))
        if (!choices.length) return nothing
        const now = (this.state as { sort?: { fieldId: string, direction: string }[] }).sort?.[0]
        const value = now ? `${now.fieldId}:${now.direction}` : ''
        return html`
            <label class="crud-card-order" style="flex: none; display: flex; gap: var(--lumo-space-s, .5rem); align-items: center; font-size: var(--lumo-font-size-s);">
                ${chromeText('sortBy')}
                <select style="font: inherit; min-height: var(--lumo-size-m, 2.25rem); border-radius: var(--lumo-border-radius-m, 6px); border: 1px solid var(--lumo-contrast-30pct, #ccc); background: var(--lumo-base-color, #fff); color: inherit; padding-inline: .5rem;"
                        .value="${live(value)}"
                        @change="${(e: Event) => {
                            const choice = choices.find(c => c.value === (e.target as HTMLSelectElement).value)
                            this.state = { ...this.state, sort: choice ? [{ fieldId: choice.fieldId, direction: choice.direction }] : [] }
                            this.handleSearchRequested(undefined)
                        }}">
                    <option value="" ?selected="${!value}">—</option>
                    ${choices.map(c => html`<option value="${c.value}" ?selected="${c.value === value}">${c.label}</option>`)}
                </select>
            </label>`
    }

    directionChanged = (e: CustomEvent) => {
        const sort = e.detail.path !== undefined
            ? sortAfterChange(e.detail.grid, e.detail.path, e.detail.direction)
            : sortOfGrid(e.detail.grid)
        // a sorter re-set from the state (a fresh grid after a search) is not a new sort
        if (sameSort(sort, (this.state as { sort?: unknown }).sort)) return
        this.state = { ...this.state, sort }
        this.handleSearchRequested(undefined)
    }

    private _initializedForKey: string | undefined = undefined

    // What "a different listing" means for the one-time init below. The component id alone cannot
    // say it: the server names EVERY listing that does not declare an id "crud" (CrudlMapper), so
    // two YAML-authored screens — People and Planets — arrive under the same id, and navigating
    // from one to the other looked like the same listing re-rendering. The external source is
    // what actually distinguishes them, and it is exactly what the init has to act on, so it is
    // part of the key.
    private static _initKeyOf(component: ClientSideComponent | undefined): string | undefined {
        if (!component) return undefined
        const src = (component.metadata as Crud)?.rowsSource
        return `${component.id}|${src ? (src.ref ?? src.url ?? '') : ''}`
    }

    // Rows fetched CLIENT-SIDE from an external source are kept here as well as in `data`, because
    // `data` is a property the PARENT owns: after a navigation the shell re-renders and pushes its
    // own (empty) data down, and it does so both before AND after the fetch resolves — so rows that
    // no server response will ever bring back were being wiped, depending on which render landed
    // last. That is what made a listing show up empty some of the time. They are re-applied only
    // while the key still matches, so the previous screen's rows never surface under this one.
    private _restRows: { key: string | undefined; listing: any } | undefined = undefined

    /** The rows and the state the selection was last reconciled with (see keepSelectionOnScreen). */
    private _selectionRows: unknown = undefined
    private _selectionState: unknown = undefined

    /**
     * New rows (or a state re-bound by the component around): the selection keeps only the rows
     * still on screen (selectionGate's selectionStillOnScreen). A search the listing runs itself
     * starts with no selection, but a refresh in place — a delete and its Undo answer the
     * listing-changed event, which runs the search on the component around this listing — kept the
     * old one, and the grid, which tells rows apart by position, showed the row that moved into a
     * deleted one's place as selected (with Delete still enabled), and the restored row selected
     * again after the Undo.
     */
    private keepSelectionOnScreen() {
        const rows = (this.data?.[this.id] as { page?: { content?: Record<string, unknown>[] } } | undefined)?.page?.content
        if (!Array.isArray(rows)) return
        if (rows === this._selectionRows && this.state === this._selectionState) return
        this._selectionRows = rows
        this._selectionState = this.state
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Crud | undefined
        // infinite scrolling keeps the rows it fetched before: a selection may be on any of them
        if (metadata?.infiniteScrolling) return
        const idField = (this.state?.idFieldForRow as string | undefined) ?? this.identifierFieldName ?? 'id'
        const keys = [...new Set([`${this.id}_selected_items`, 'crud_selected_items'])]
        let changed = false
        const next = { ...this.state }
        keys.forEach(key => {
            if (!hasSelection(this.state?.[key])) return
            const kept = selectionStillOnScreen(this.state[key], rows, idField)
            if (sameSelection(kept, this.state[key])) return
            // also in the state it was given, which the component around shares: that one handed the
            // gone rows back on its next render, and the two went on for ever (a frozen page)
            this.state[key] = next[key] = kept
            changed = true
        })
        if (!changed) return
        this.state = next
        this._selectionState = next
        // selection-gated toolbar buttons (here and in the page header) follow it
        this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
    }

    protected willUpdate(_changedProperties: PropertyValues) {
        super.willUpdate(_changedProperties)
        if (_changedProperties.has("data") || _changedProperties.has("state")) this.keepSelectionOnScreen()
        if (_changedProperties.has("state")) this._keepRestPaging(_changedProperties.get("state") as Record<string, unknown> | undefined)
        if (!_changedProperties.has("data")) return
        if (this.data?.[this.id] != undefined) return
        const kept = this._restRows
        if (!kept || kept.key !== MateuTableCrud._initKeyOf(this.component)) return
        this.data = { ...this.data, [this.id]: kept.listing }
    }

    /**
     * A listing fed by an external endpoint pages HERE: its page, size and sort live only in its own
     * state (no server answer carries them). A page around it that draws again hands it the page's
     * state, which has none of them — the page the user went to was lost, and the rows fetched for
     * it were cut as page 1 ("Page 1 of 3" after ›, a YAML page with a part that loads later). What
     * the page's state does say still wins.
     */
    private _pageAsked: number | undefined

    private _keepRestPaging(previous: Record<string, unknown> | undefined) {
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Crud | undefined
        if (!metadata?.rowsSource || previous === this.state) return
        const kept: Record<string, unknown> = {}
        for (const key of ['page', 'size', 'sort'] as const) {
            if (previous?.[key] !== undefined && (this.state ?? {})[key] === undefined) kept[key] = previous[key]
        }
        // the page the user asked for, when the page around drew again in the same turn (before
        // this listing had drawn the page it was asked for)
        if ((this.state ?? {}).page === undefined && this._pageAsked !== undefined) kept.page = this._pageAsked
        if (Object.keys(kept).length) this.state = { ...(this.state ?? {}), ...kept }
    }

    /** The listing as it is on screen, for remembering an opening (collectionOpening). */
    private _snapshot(): ListingSnapshot | undefined {
        const metadata = this.component?.metadata as Crud | undefined
        const listing = this.data?.[this.id] as { page?: { content?: Record<string, unknown>[], pageNumber?: number, pageSize?: number, totalElements?: number } } | undefined
        const rows = listing?.page?.content
        if (!metadata || !Array.isArray(rows) || rows.length === 0) return undefined
        const idField = (this.state?.idFieldForRow as string | undefined) ?? this.identifierFieldName ?? 'id'
        const total = Number(listing?.page?.totalElements)
        return {
            rows, idField,
            // what a row is called: its identifier column, else the column that opens it
            labelField: (this.cols.find(c => c.identifier) ?? this.cols.find(c => c.actionId === 'view'))?.id,
            rowRoute: metadata.rowRoute ?? undefined,
            state: this.state, data: this.data,
            current: currentRoute(this),
            page: Number(listing?.page?.pageNumber ?? this.state?.page ?? 0) || 0,
            size: Number(listing?.page?.pageSize ?? this._pageSizeOf(metadata) ?? rows.length) || rows.length,
            total: Number.isFinite(total) ? total : null,
        }
    }

    /** A `route-changed` from inside: the route of one of the rows means that row was opened. */
    private _onRowRoute = (e: Event) => {
        const route = (e as CustomEvent).detail?.route as string | undefined
        const snapshot = route ? this._snapshot() : undefined
        if (!snapshot || !route) return
        const row = rowOfRoute(snapshot, route)
        if (row) this._rememberOpening(snapshot, String(row[snapshot.idField]), route)
    }

    /** The `view` action with a row (a CRUD / Navigable listing): the record's route comes later. */
    private _onRowAction = (e: Event) => {
        const detail = (e as CustomEvent).detail as { actionId?: string, parameters?: Record<string, unknown> } | undefined
        if (detail?.actionId !== 'view' || !detail.parameters) return
        const snapshot = this._snapshot()
        const id = snapshot ? detail.parameters[snapshot.idField] : undefined
        if (snapshot && id !== undefined && id !== null) this._rememberOpening(snapshot, String(id), undefined)
    }

    private _rememberOpening(snapshot: ListingSnapshot, openedId: string, recordRoute: string | undefined) {
        const page = rememberedPageOf(snapshot)
        if (!page) return
        const key = collectionKeyOf(this.id)
        rememberOpening(key, page, openedId, scrollerOf(this).scrollTop, recordRoute)
        registerPageLoader(key, this._pageLoader(snapshot))
    }

    /**
     * How to ask this listing's own search for another page once the user has left it for a record:
     * its REST source fetched again with the page in the state (a source read straight from the
     * browser), or the server `search` it last sent, for that page. A proxied source has neither.
     */
    private _pageLoader(snapshot: ListingSnapshot): PageLoader | undefined {
        const metadata = this.component?.metadata as Crud | undefined
        if (!metadata) return undefined
        const shape = { idField: snapshot.idField, labelField: snapshot.labelField, rowRoute: snapshot.rowRoute,
            state: snapshot.state, data: snapshot.data, current: snapshot.current }
        const asPage = (rows: Record<string, unknown>[], total: number | null) => {
            const fetched = fetchedPageOf(rows, shape, total)
            if (!fetched) throw new Error('rows without an id')
            return fetched
        }
        const src = metadata.rowsSource
        if (src) {
            if (viaProxy(src)) return undefined
            const columnIds = [...new Set([...this.cols.map(c => c.id).filter(Boolean),
                ...rowRouteFields(metadata.rowRoute), snapshot.idField, ...(snapshot.labelField ? [snapshot.labelField] : [])])]
            const serverPaged = totalPathOf(src) != null && !isSampled(src)
            const size = snapshot.size
            const filters = metadata.filters
            const base = { ...(snapshot.state ?? {}) }
            const data = snapshot.data
            return async (page: number, searchText?: string) => {
                const state = { ...base, page, size, ...(searchText !== undefined ? { searchText } : {}) }
                if (serverPaged) {
                    const { rows, total } = await fetchExternalPage(src, columnIds, templateResolver(state, data), fetch, undefined)
                    return asPage(rows, total)
                }
                const all = await fetchExternalRows(src, columnIds, templateResolver(state, data), fetch, undefined)
                const sorted = sortExternalRows(filterExternalRows(all, columnIds, filters, state),
                    (state as { sort?: { fieldId?: string; direction?: string }[] }).sort)
                return asPage(sorted.slice(page * size, page * size + size), sorted.length)
            }
        }
        const request = listingSearchOf(this.id) ?? listingSearchOf(pageSearchKey())
        if (!request) return undefined
        const crudId = this.id
        return async (page: number, searchText?: string) => {
            const { rows, total } = await searchPage(crudId, request, page, searchText)
            return asPage(rows, total)
        }
    }

    /** The `data._routeParams` (JSON) the last REST fetch interpolated its url with (or waited for). */
    private _fetchedRouteParams: string | undefined = undefined

    /**
     * A listing reading `${route.x}` drawn from a cached structure (Back to a page visited before)
     * fetched its rows before the page's data — and the route scope in it — had arrived: the url
     * came out without the parameter (`/api/customers//orders`) and the listing stayed empty. Once
     * the route scope arrives, the rows are fetched again, once. The same when the route scope a
     * source reads CHANGES under the same element (another record of a level, same layout).
     */
    private _refetchOnceTheRouteIsKnown() {
        const metadata = this.component?.metadata as Crud | undefined
        if (!metadata?.rowsSource || this._fetchedRouteParams === undefined) return
        const now = (this.data as Record<string, unknown> | undefined)?.['_routeParams']
        if (!now || typeof now !== 'object' || Object.keys(now).length === 0) return
        // the same listing, another route: the level switcher swapped ACME's orders for Globex's on
        // the very same element (same layout, same component) — its rows are another customer's
        if (this._fetchedRouteParams !== 'null'
            && (!readsRouteScope(metadata.rowsSource) || this._fetchedRouteParams === JSON.stringify(now))) return
        const write = this._urlWrite
        this._urlWrite = 'replace'
        try {
            this.handleSearchRequested(undefined)
        } finally {
            this._urlWrite = write
        }
    }

    /** The row to show as the one the user left from (Back on this listing): see _restoreOpening. */
    @state()
    lastOpenedRowId: string | undefined = undefined

    /**
     * Back on this listing, its rows on screen: the page scrolls back to where it was and the row the
     * user opened gets the focus and a mark — once (collectionMemory.takeRestore).
     */
    private _restoreOpening() {
        const rows = (this.data?.[this.id] as { page?: { content?: unknown[] } } | undefined)?.page?.content
        if (!Array.isArray(rows) || rows.length === 0) return
        const key = collectionKeyOf(this.id)
        if (!hasRestore(key)) return
        const restore = takeRestore(key)
        if (!restore) return
        this.lastOpenedRowId = restore.openedId
        // the tree layout focuses a row it is told was opened (openedRowFocus)
        if (restore.openedId !== undefined) rememberOpenedRow(this.treeFocusScope, restore.openedId)
        const scroller = scrollerOf(this)
        let tries = 0
        const apply = () => {
            if (restore.scrollTop !== undefined) scroller.scrollTop = restore.scrollTop
            const found = restore.openedId === undefined || focusOpenedRow(this.renderRoot, restore.openedId)
            // the rows may still be on their way into the grid: a few frames more
            if (!found && ++tries < 12) requestAnimationFrame(apply)
        }
        void this.updateComplete.then(() => requestAnimationFrame(apply))
    }

    protected updated(_changedProperties: PropertyValues) {
        super.updated(_changedProperties);
        // Back on this listing: the row the user opened, once its rows are here (navigation in depth §5)
        if (_changedProperties.has('data')) {
            this._refetchOnceTheRouteIsKnown?.()
            this._restoreOpening?.()
        }
        // A new listing is measured afresh, and the old fill height must not survive it: a short
        // listing's box used to stay short on a page with room for twice as much, because
        // measureFill returned early while a height was set. It no longer returns early — it lifts
        // the height for the duration of the read instead — so a new component re-measures, and it
        // does so without the unfilled layout ever reaching the screen.
        //
        // Still nothing is measured on this pass: the new component's own render has not happened
        // yet, so the box below is the outgoing one.
        const componentChanged = _changedProperties.has("component")
        // (optional: some suites drive updated() over a bare object)
        this.fitToolbar?.(componentChanged || _changedProperties.has('availableWidthPx'))
        if (componentChanged) {
            this.scheduleMeasure()
        } else {
            this.measureFill()
            this.trimOverflow()
        }
        // A routed listing renders before its rows exist: the search is dispatched by the trigger
        // on the component around it, so the only thing this element sees is that nobody has
        // answered for its id yet.
        if (this.data?.[this.id] != undefined) this.endLoading()
        else if (this.loadingSince == undefined && this._initializedForKey != undefined
            && !this.awaitingRows && listingSearchesOnLoad(this)) this.beginLoading()
        // Not only when the component changed: the same listing reached again with another query
        // can come back as the very same component object (an unchanged parent binds nothing new).
        // Its OWN params only: another listing on the page writing its keys is not "the URL moved".
        const loc = (globalThis as { window?: { location?: Location } }).window?.location
        const crud = this.component?.metadata as Crud | undefined
        const queryMoved = !!loc && !!crud && this._appliedUrl !== undefined
            && this._ownUrl(crud) !== this._appliedUrl
            && loc.pathname === this._appliedUrl.split('?')[0]
        if (_changedProperties.has("component") || queryMoved) {
            const initKey = MateuTableCrud._initKeyOf(this.component)
            const metadata = this.component?.metadata as Crud
            const location = (globalThis as { window?: { location?: Location } }).window?.location
            const urlNow = location && metadata ? this._ownUrl(metadata) : undefined
            // The same listing reached again with another query — the assistant opening it with
            // ?status=Cancelled or ?ids=A,B while it was already on screen, a link, back/forward:
            // the URL now asks for different filters than the ones this listing applied, so it
            // starts over from the URL exactly as a cold load would (filters it no longer names
            // are dropped, not kept). The listing's own writes to the URL never get here: they
            // record what they wrote in _appliedUrl.
            // Only a change of QUERY on the same path counts: a listing embedded in a page whose
            // path moves (a record's tabs) keeps its filters, as it always did.
            const urlChanged = !!location && initKey === this._initializedForKey && this._appliedUrl !== undefined
                && urlNow !== this._appliedUrl
                && location.pathname === this._appliedUrl.split('?')[0]
            if (urlChanged) {
                const cleared: Record<string, any> = { ...this.state }
                // undefined, not deleted: the component around merges this state over its own
                // (`{...state, ..._searchState}`), and only a key that is there overwrites a stale
                // filter it still holds — JSON drops it on the way out
                this._filterIds(metadata).forEach(id => { cleared[id] = undefined })
                this.state = cleared
            }
            if (initKey !== this._initializedForKey || urlChanged) {
                this._initializedForKey = initKey
                this._appliedUrl = urlNow
                // The server reads `initialPage` off the link too: a listing (re)opened at ?page=2 says
                // 2, which is the LINK's page, not the listing's own. Taken as the default, Back from
                // there to the listing without ?page put page 2 again, over the first page's entry.
                if (!urlChanged) this._openedAtLinkedPage = this._urlParams().has('page')
                const defaultPage = !this._openedAtLinkedPage && metadata.initialPage > 0 ? metadata.initialPage : 0
                this.state = this._initStateFromUrl(metadata, {
                    ...this.state,
                    size: metadata.pageSize,
                    page: defaultPage,
                    sort: []
                })
                // The default (starred) saved view of a listing opened with nothing in the URL: its
                // conditions go into THIS opening search, which then stands in for the OnLoad one.
                // The filter bar used to apply it a tick later, as a second search racing the
                // unfiltered opening one — whichever answer arrived last won, so the chip showed
                // the view's filter over every row.
                if (!urlChanged) this.state = this._withDefaultView(metadata, this.state)
                // it starts over: the page asked for before is not this opening's (_keepRestPaging)
                this._pageAsked = this.state.page
                // views kept on the SERVER are not known yet on the first opening: once they arrive,
                // a default view still applies if nothing was set meanwhile (one more search)
                if (!urlChanged && location && !location.search && !savedViewsLoaded(location.pathname)) {
                    const opened = this._initializedForKey
                    void loadSavedViews(location.pathname).then(() => {
                        if (this._initializedForKey !== opened || !this.isConnected) return
                        const before = this.state
                        const after = this._withDefaultView(metadata, before)
                        if (after === before) return
                        this.state = after
                        this.handleSearchRequested(undefined)
                    })
                }
                const urlHasNonDefault = this.state.page !== defaultPage
                    || (this.state.sort?.length > 0)
                    || (this.state.size != null && this.state.size !== defaultPageSize(metadata.pageSize))
                    || [...this._filterIds(metadata)].some(id => this.state[id] != null)
                // An external-REST listing (@RestListing) fetches its rows CLIENT-SIDE on mount —
                // there is no server OnLoad trigger for declarative listings.
                if (urlHasNonDefault || metadata.rowsSource || urlChanged) {
                    // the URL already says this: a rewrite (normalising it) is not a new entry
                    this._urlWrite = 'replace'
                    try {
                        this.handleSearchRequested(undefined)
                    } finally {
                        this._urlWrite = 'push'
                    }
                }
            } else {
                // A re-render pushed a fresh server state (the search response's own state), which
                // does not carry the applied filters — so the bar would show no chip even though
                // the server still filtered, because it read them off the URL. Put back any filter
                // the pushed state dropped, from the URL, which _syncStateToUrl keeps as the source
                // of truth. Only MISSING values are restored, so in-progress input is never clobbered
                // and a cleared filter (gone from the URL too) stays cleared.
                const restored = this._restoreUrlFiltersIfMissing(metadata, this.state)
                if (restored !== this.state) this.state = restored
            }
        }
    }

    /**
     * {@code base} with the conditions of this route's default saved view, when the URL carries no
     * params at all (they always win) and nothing is set yet. Only the keys that are filters of this
     * listing are taken. Returns {@code base} unchanged when there is no default view to apply.
     */
    private _withDefaultView(metadata: Crud, base: Record<string, any>): Record<string, any> {
        const location = (globalThis as { window?: { location?: Location } }).window?.location
        if (!location || location.search) return base
        const view = defaultView(location.pathname)
        if (!view) return base
        const filterIds = this._filterIds(metadata)
        if ([...filterIds].some(id => base[id] != null && base[id] !== '')) return base
        const values: Record<string, any> = Object.fromEntries(Object.entries(view.values ?? {})
            .filter(([key, value]) => filterIds.has(key) && value != null && value !== ''))
        // and its layout: sort, page size, columns (columns are prefs of the route, written here)
        const columnIds = (metadata.columns ?? []).map(c => (c.metadata as GridColumn)?.id).filter(Boolean) as string[]
        const layout = layoutOf(reconcileView(view, [...filterIds], columnIds.length ? columnIds : undefined).values)
        if (layout.sort?.length) values.sort = layout.sort.map(s => ({ ...s, field: s.fieldId }))
        if (layout.pageSize) values.size = layout.pageSize
        if (layout.columnOrder?.length || layout.hiddenColumns?.length) {
            writeColumnPrefs(location.pathname, { order: layout.columnOrder ?? [], hidden: layout.hiddenColumns ?? [] })
            this._columnPrefsRevision++
        }
        return Object.keys(values).length ? { ...base, ...values } : base
    }

    /**
     * Re-applies to {@code base} only those URL filter values it is missing (undefined/null/empty),
     * so a server re-render that dropped them shows as an applied filter again — without overwriting
     * anything the state already carries. Returns {@code base} unchanged (same reference) when there
     * is nothing to restore, so it never forces a needless render.
     */
    private _restoreUrlFiltersIfMissing(metadata: Crud, base: Record<string, any>): Record<string, any> {
        const params = this._urlParams()
        const filterIds = this._filterIds(metadata)
        let result = base
        params.forEach((value, key) => {
            if (!filterIds.has(key)) return
            const current = result[key]
            if (current === undefined || current === null || current === '') {
                if (result === base) result = { ...base }
                result[key] = value
            }
        })
        return result
    }

    evalLabel = (raw: string) => interpolate(raw, this.state, this.data)

    /**
     * The toolbar's actions fit the header row: after a render, one more goes into "More ▾" while
     * the action cluster runs past the row's right edge (it never wraps: nowrap). A new listing or
     * a new width starts again from everything inline.
     */
    private fitToolbar(restart: boolean) {
        if (restart && this.toolbarFit.reset()) { this.requestUpdate(); return }
        const cluster = this.renderRoot.querySelector('.crud-actions') as HTMLElement | null
        const row = cluster?.parentElement
        if (!cluster || !row || this.toolbarShown <= 1) return
        const overflowing = barOverflows(cluster.getBoundingClientRect(), row.getBoundingClientRect(), [])
        if (this.toolbarFit.shrink(overflowing, this.toolbarShown)) this.requestUpdate()
    }

    /** What this listing's toolbar buttons' expressions see: its state and its selected rows. */
    toolbarScope = (): ActionScope =>
        actionScopeOf({ state: this.state, data: this.data, appState: this.appState, appData: this.appData }, this.id)

    /** Empties this listing's row selection (the bulk bar's "Clear selection"). */
    clearSelection = () => {
        this.state = withSelectionCleared(this.state, [...new Set([`${this.id}_selected_items`, 'crud_selected_items'])])
        this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
    }

    /** Puts the focus on the rows (the bulk bar is gone once the selection is cleared). */
    focusRows = () => {
        const deep = (root: ParentNode): HTMLElement | null => {
            for (const el of Array.from(root.querySelectorAll('*'))) {
                if (el.localName === 'vaadin-grid' || el.localName === 'table') return el as HTMLElement
                const inner = (el as HTMLElement).shadowRoot ? deep((el as HTMLElement).shadowRoot!) : null
                if (inner) return inner
            }
            return null
        }
        void this.updateComplete.then(() => deep(this.renderRoot as ParentNode)?.focus())
    }

    handleToolbarButtonClick = (button: Button, confirmed = false, event?: Event) => {
        // A toolbar button carrying a route NAVIGATES on the client (a "New" that goes to a create
        // page, say) instead of running a server action — the same door a rowRoute opens. The
        // `${state.x}` template is resolved against the listing state; a still-unresolved one is left
        // off so we never navigate to a literal placeholder.
        const route = button.route ? interpolate(button.route, this.state, this.data) : undefined
        if (route && !route.includes('${')) {
            leaveToRoute(this, route)
            return
        }
        if (button.actionId === 'import') {
            this.showImportDialog = true
            return
        }
        // Carry the current row selection up with the action. The crud tracks selection in its own
        // state, which the enclosing mateu-component (where the action's rowsSelectedRequired gate,
        // a bulk restAction and the componentState sent to the server all live) otherwise never
        // sees — so a "Delete selected" would report "select some rows" over a real selection.
        const origin = pressedControl(event)
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: button.actionId,
                parameters: { crud_selected_items: this.state['crud_selected_items'] ?? [] },
                ...(confirmed ? { _confirmed: true } : {}),
                ...(origin ? { _originElement: origin } : {}),
            },
            bubbles: true,
            composed: true
        }))
    }

    /** Whether this toolbar button's action requires selected rows and none are selected. */
    needsSelection = (button: Button): boolean => {
        if (hasSelection(this.state?.['crud_selected_items'])) return false
        // the guard the server put ON the button (every @ListToolbarButton carries it)
        if (button.rowsSelectedRequired) return true
        // older servers: look the advertised action up by the button's actionId
        type Walked = { tagName?: string, parentElement?: Walked | null, getRootNode?: () => { host?: Walked },
            component?: { actions?: Array<{ id?: string, rowsSelectedRequired?: boolean }> } }
        let node: Walked | null | undefined = this as unknown as Walked
        while (node) {
            const actions = node.tagName === 'MATEU-COMPONENT' ? node.component?.actions : undefined
            const action = Array.isArray(actions) ? actions.find(a => a?.id === button.actionId) : undefined
            if (action) return requiresSelection(button, [action])
            node = node.parentElement ?? node.getRootNode?.()?.host ?? null
        }
        return false
    }

    // The upload's answer is the file id, whichever way the file went up: vaadin-upload's
    // upload-success event carries it as detail.xhr.responseText, the dialog's own fetch hands
    // the same shape (see uploadImportFile). A JSON body ("id" or {fileId}) is read too.
    handleImportUploadSuccess = (e: CustomEvent) => {
        const fileId = importFileIdOf(e.detail?.xhr?.responseText)
        this.showImportDialog = false
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: 'process-import',
                parameters: { fileId }
            },
            bubbles: true,
            composed: true
        }))
    }



    render(): TemplateResult {


        // One crud header toolbar button. Renderers with their own design system
        // provide it through the renderToolbarButton hook; the Vaadin default stays here.
        const scope = this.toolbarScope()
        const press = (button: Button, event?: Event) =>
            runActionItem(button, scope, confirmed => this.handleToolbarButtonClick(button, confirmed, event))
        const renderToolbarButton = (shown: Button): TemplateResult | typeof nothing => {
            // An action that needs selected rows (a bulk Delete) is DISABLED while nothing is
            // selected, instead of answering the click with an error toast — prevent the error
            // rather than report it (Nielsen #5). The server-side gate stays as the backstop.
            // Its enabledWhen / visibleWhen (selection, state…) are the shared action-tree rules.
            const own = actionState(shown, scope)
            if (!own.visible) return nothing
            const button = this.needsSelection(shown) || !own.enabled ? { ...shown, disabled: true } : shown
            // a toolbar group (a ButtonGroup) is the renderer's dropdown or split button
            if (isButtonGroup(button)) {
                return stampButton(button, renderComponent(this, toolbarGroupComponent(button, "listing"), this.baseUrl,
                    this.state ?? {}, this.data ?? {}, this.appState, this.appData))
            }
            const custom = componentRenderer.get()?.renderToolbarButton?.(
                button, this.evalLabel(button.label), (e?: Event) => press(shown, e), { reason: own.reason })
            if (custom) {
                return stampButton(button, custom)
            }
            // The DS-neutral fallback carries the theme BOTH as an attribute (for a design system
            // that reads it) and as classes, because a plain <button> has no theme mechanism of
            // its own — a red bulk action would otherwise render like any other button here.
            return stampButton(button, html`
                <button class="crud-btn ${neutralButtonClass(button)}"
                        data-action-id="${button.id || button.actionId}"
                        theme="${buttonTheme(button) || nothing}"
                        ?disabled="${button.disabled}"
                        aria-description="${own.reason ?? nothing}"
                        title="${own.reason ?? nothing}"
                        @click="${(e: Event) => press(shown, e)}"
                >${this.evalLabel(button.label)}</button>
            `)
        }


        if (!this.component) {
            return html`no component`
        }
        // the component with the user's column prefs applied (hidden dropped, order rearranged);
        // identical to this.component when there are no prefs for this scope
        const component = this.effectiveComponent as ClientSideComponent
        const metadata = component.metadata as Crud
        metadata.serverSideOrdering = true

        // a ROUTED listing shows its toolbar in the PAGE header (title + actions on one
        // line) — when a mateu-page ancestor carries a toolbar, the crud's copy stands down;
        // a standalone crud mediator (AutoCrud, no page wrapper) keeps rendering its own
        const pageShowsToolbar = (() => {
            let node: Node | null = this
            while (node) {
                const el = node as any
                if (el.tagName === 'MATEU-PAGE') {
                    return ((el.component?.metadata?.toolbar?.length ?? 0) > 0)
                }
                node = el.parentElement ?? ((el.getRootNode?.() instanceof ShadowRoot) ? (el.getRootNode() as ShadowRoot).host : null)
            }
            return false
        })()
        // a listing asking for a bulk bar (§4) draws the actions that need a selection in it, above
        // the rows, instead of in the toolbar (its own, or the page header's — mateu-page drops them)
        const { toolbar: ownToolbar, bulk: bulkActions } = splitForBulkBar(metadata?.toolbar, metadata?.bulkBar)
        const toolbar = pageShowsToolbar ? [] : ownToolbar
        const bulkBarHtml = bulkActions.length ? html`<div style="flex-shrink: 0; padding-inline: var(--mateu-edge-header-gutter, 0px); box-sizing: border-box;">
            <mateu-bulk-bar
                .buttons="${bulkActions}"
                .scope="${scope}"
                .evalLabel="${this.evalLabel}"
                .press="${(button: Button, confirmed: boolean, _from: HTMLElement, event?: Event) => this.handleToolbarButtonClick(button, confirmed, event)}"
                .clear="${this.clearSelection}"
                .returnFocus="${this.focusRows}"
            ></mateu-bulk-bar></div>` : nothing
        // Back reads as a chevron before the title (see toolbarButtonKinds); cancel stays a button.
        const navButtons = toolbar.filter(b => isNavButton(b.actionId) && !isBackButton(b.actionId))
        const backButtons = toolbar.filter(b => isBackButton(b.actionId))
        const actionButtons = toolbar.filter(b => !isNavButton(b.actionId))
        const hasDivider = navButtons.length > 0 && actionButtons.length > 0
        // a listing that IS the page (a collection level of a dataset path) draws the server's
        // trail above its title, like a page header does
        const trailCrumbs = this.pageTrail(metadata)
        const hasHeader = !!metadata?.title || !!metadata?.subtitle || toolbar.length > 0 || trailCrumbs.length > 0


        const gridLayout = this.effectiveGridLayout
        const allCols = this.cols
        // the list's item columns: the compact set (identifier, priority 1–2), else the first
        // columns — the same fallback as the master/detail rail; with no @Priority the list used
        // to draw blank items
        const compact = railColumns(allCols)
        // The search result envelope: page + (optionally) whole-set aggregates and per-group
        // summaries — the table layouts pick those up for totals/group rows.
        const listing = this.data[this.id] as ListingData | undefined
        const rows: any[] = (listing?.page?.content as any[]) ?? []
        const emptyMsg = this.awaitingFirstSearch
            ? chromeText('searchToStart')
            : listingEmptyMessage(this.data, this.state, this.id, this.component?.id)
                // else the one the listing declares (rows fetched by the client carry none)
                ?? (interpolate((metadata as { emptyStateMessage?: string } | undefined)?.emptyStateMessage,
                    this.state, this.data) || undefined)
        const clearConditions = this.clearConditions
        const emptyBlock = () => clearConditions ? noMatchesTemplate(emptyMsg, clearConditions) : emptyStateTemplate(emptyMsg)

        const formatListValue = (col: GridColumn, item: any) => {
            const val = lookupCellValue(item, col, item[col.id])
            if (val === null || val === undefined) return html``
            if (col.dataType === 'status') {
                const status = toStatus(val, col.tones, col.valueLabels)!
                const theme = getThemeForBadgetType(status.type)
                return html`<span theme="badge pill ${theme}">${status.message}</span>`
            }
            if (col.dataType === 'bool') return html`${val ? '✓' : '✗'}`
            // an Amount in its own locale/currency, a number declared money in the UI's
            if (col.dataType === 'money' || col.stereotype === 'money') return html`${val === '' ? '' : formatMoneyValue(val)}`
            if (typeof val === 'object') return html`${val.label ?? val.name ?? val.message ?? ''}`
            return html`${plainCellText(val, col)}`
        }

        // A listing that declares a rowRoute opens a row by its route in EVERY layout (the table
        // does it in mateu-table): the list and card layouts used to run `view` regardless.
        const openByRoute = (item: unknown): boolean => {
            const target = rowOpenTargetOf(metadata.rowRoute ? { kind: 'route', template: metadata.rowRoute } : undefined,
                item, this.state, this.data)
            if (target?.kind !== 'route') return false
            // a row opened by its route leaves the screen: unsaved changes ask first (N-8)
            leaveToRoute(this, target.route)
            return true
        }

        // Which row is the open one: the one the server says (`_selectedId` — a collection-detail
        // page's selection), the split pane's, or — a listing whose rows open by ROUTE — the row
        // whose route is the page on screen (a YAML collection-detail page: the route IS the
        // selection).
        const selectedRowId = (idField: string | undefined): string | undefined => {
            const declared = this.state._selectedId ?? this.appState?._splitDetailId
            if (declared !== undefined && declared !== null) return String(declared)
            if (!metadata.rowRoute || !idField) return undefined
            const path = (globalThis as { location?: Location }).location?.pathname ?? ''
            const onScreen = (items: any[]): any => {
                for (const item of items ?? []) {
                    const target = rowOpenTargetOf({ kind: 'route', template: metadata.rowRoute! }, item, this.state, this.data)
                    if (target?.kind === 'route' && path.replace(/\/+$/, '').endsWith('/' + target.route.replace(/^\/+|\/+$/g, ''))) return item
                    const inner = Array.isArray(item?.children) ? onScreen(item.children) : undefined
                    if (inner) return inner
                }
                return undefined
            }
            const found = onScreen(rows)
            return found && found[idField] !== undefined ? String(found[idField]) : undefined
        }

        // Opens a row of the list or the tree: by its route when the listing declares one, else the
        // `view` action carrying the row (marked open at once, like the server will). A row that
        // does not open (`viewable: false` — a group of a tree) does nothing.
        const openRow = (item: any) => {
            if (!rowOpens(item)) return
            const idField = this.identifierFieldName ?? 'id'
            if (item[idField] !== undefined) rememberOpenedRow(this.treeFocusScope, String(item[idField]))
            if (openByRoute(item)) return
            if (item[idField] !== undefined) {
                this.state = { ...this.state, _selectedId: String(item[idField]) }
            }
            this.dispatchEvent(new CustomEvent('action-requested', { detail: { actionId: 'view', parameters: item }, bubbles: true, composed: true }))
        }

        // the rows a bulk button acts on, where they are not a table's: a box beside each row (the
        // table has its own). Not inside it: the row is a button, and a control in another is not read
        const picking = !!metadata.rowsSelectionEnabled
        const picked = (this.state?.['crud_selected_items'] ?? []) as unknown[]
        const rowPicker = (item: unknown, title: unknown) => html`
            <input type="checkbox" class="crud-row-picker" aria-label="${String(title ?? '')}" .checked="${live(picked.includes(item))}"
                @click="${(e: MouseEvent) => { this.pickingRange = e.shiftKey }}"
                @change="${() => {
                    const now = (this.state?.['crud_selected_items'] ?? []) as unknown[]
                    this.state['crud_selected_items'] = pickedWith(rows, now, item, this.pickingRange ? this.pickedLast : undefined)
                    this.pickedLast = item
                    this.state = { ...this.state }
                    this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
                }}">`
        const withPicker = (item: unknown, title: unknown, row: TemplateResult) =>
            picking ? html`<div class="crud-pick-row">${rowPicker(item, title)}${row}</div>` : row

        const renderTwoLineList = () => {
            const idField = this.identifierFieldName ?? 'id'
            const selectedId = selectedRowId(idField)
            const idCol = compact.find(c => c.identifier) ?? compact[0]
            const isActionButtonCol = (c: GridColumn) =>
                c.dataType === 'action' || c.dataType === 'actionGroup' || c.dataType === 'menu' || c.stereotype === 'button'
            const secCols = compact.filter(c => c !== idCol && !isActionButtonCol(c))
            const actionCols = allCols.filter(c => isActionButtonCol(c))

            const dispatchListRowAction = (e: Event, actionId: string, item: any) => {
                e.stopPropagation()
                ;(e.currentTarget as Element).dispatchEvent(new CustomEvent('action-requested', {
                    detail: { actionId, parameters: { _clickedRow: item } },
                    bubbles: true,
                    composed: true
                }))
            }

            const renderListActionButtons = (item: any) => {
                const buttons: TemplateResult[] = []
                for (const col of actionCols) {
                    const val = item[col.id]
                    if (col.dataType === 'action') {
                        const action = val?.methodNameInCrud ? val
                            : (item as any).action?.methodNameInCrud ? (item as any).action
                            : { methodNameInCrud: col.id, label: col.label, icon: null, disabled: false }
                        buttons.push(html`
                            <button class="crud-btn" theme="tertiary small" title="${action.label || nothing}"
                                @click="${(e: Event) => dispatchListRowAction(e, 'action-on-row-' + action.methodNameInCrud, item)}">
                                ${action.icon ? icon(action.icon) : nothing}
                                ${action.label ?? nothing}
                            </button>`)
                    } else if (col.dataType === 'actionGroup' || col.dataType === 'menu') {
                        const actions: any[] = val?.actions ?? []
                        const nested = actions.some(a => a?.children?.length || a?.section || a?.separatorBefore)
                        if (nested) {
                            // a row's ⋮ is a menu button over the same action tree as any toolbar's
                            buttons.push(html`<span @click="${(e: Event) => e.stopPropagation()}">${actionMenuTemplate({
                                label: chromeText('rowActions'), trigger: 'kebab', items: actions.map(columnActionNode),
                                scope: { selection: [] }, testId: 'row-actions',
                                pick: (node, confirmed, from) => from.dispatchEvent(new CustomEvent('action-requested', {
                                    detail: { actionId: 'action-on-row-' + node.actionId, parameters: { _clickedRow: item },
                                        ...(confirmed ? { _confirmed: true } : {}) },
                                    bubbles: true, composed: true,
                                })),
                            })}</span>`)
                        } else actions.forEach(action => buttons.push(html`
                            <button class="crud-btn" theme="tertiary small" title="${action.disabledReason || action.label || nothing}"
                                ?disabled="${!!action.disabled}"
                                @click="${(e: Event) => { e.stopPropagation(); const el = e.currentTarget as Element
                                    runActionItem(columnActionNode(action), {}, confirmed => el.dispatchEvent(new CustomEvent('action-requested', {
                                        detail: { actionId: 'action-on-row-' + action.methodNameInCrud, parameters: { _clickedRow: item },
                                            ...(confirmed ? { _confirmed: true } : {}) }, bubbles: true, composed: true }))) }}">
                                ${action.icon ? icon(action.icon) : nothing}
                                ${action.label ?? nothing}
                            </button>`))
                    }
                }
                return buttons.length ? html`
                    <div style="display: flex; flex-wrap: wrap; gap: var(--lumo-space-xs); margin-top: var(--lumo-space-xs);">
                        ${buttons}
                    </div>` : nothing
            }

            return html`
                <div class="m-listbox" style="width: 100%;">
                    ${rows.length === 0 ? html`<div class="m-item" disabled>${emptyBlock()}</div>` : nothing}
                    ${rows.map(item => withPicker(item, idCol ? rowCellText(item, idCol) : '', html`
                        <div role="button" tabindex="0" class="m-item"
                            data-mateu-row-id="${idField && item[idField] != null ? String(item[idField]) : nothing}"
                            ?data-last-opened="${idField && this.lastOpenedRowId !== undefined && String(item[idField]) === this.lastOpenedRowId}"
                            ?selected="${idField && selectedId !== undefined && String(item[idField]) === String(selectedId)}"
                            aria-current="${idField && selectedId !== undefined && String(item[idField]) === String(selectedId) ? 'true' : nothing}"
                            @click="${() => openRow(item)}" @keydown="${onActivate(() => openRow(item))}"
                            style="cursor: pointer;"
                        >
                            <div style="font-weight: 600;">${idCol ? rowCellText(item, idCol) ?? '' : ''}</div>
                            <div style="font-size: var(--lumo-font-size-s); color: var(--lumo-secondary-text-color); display: flex; flex-wrap: wrap; gap: var(--lumo-space-xs); align-items: center;">
                                ${secCols.map(c => c.label
                                    ? html`<span>${c.label}: ${formatListValue(c, item)}</span>`
                                    : html`<span>${formatListValue(c, item)}</span>`)}
                            </div>
                            ${renderListActionButtons(item)}
                        </div>
                    `))}
                </div>`
        }

        const handleCardClick = (dispatcher: HTMLElement, actionId: string, item: any) => {
            if (actionId === 'view' && openByRoute(item)) return
            const idField = this.identifierFieldName
            if (idField && item[idField] !== undefined) {
                this.state = { ...this.state, _selectedId: String(item[idField]) }
            }
            dispatcher.dispatchEvent(new CustomEvent('action-requested', {
                detail: {
                    actionId: actionId,
                    parameters: item
                },
                bubbles: true,
                composed: true
            }))
        }

        const renderCards = () => {
            const idField = this.identifierFieldName
            const selectedId = this.state._selectedId ?? this.appState?._splitDetailId
            const isNavCol = (c: GridColumn) => !!c.actionId
            const isActionButtonCol = (c: GridColumn) =>
                c.dataType === 'action' || c.dataType === 'actionGroup' || c.dataType === 'menu' || c.stereotype === 'button'
            // the card shows the first columns as data rows, but STATUS badges and row
            // ACTIONS always make the cut — they carry the row's state and its operations
            // (they used to be silently dropped when declared beyond the sixth column)
            // multi-line rows (@Line): a card has no lines — it shows the columns line by line, so
            // the "first six" are the line-1 ones and the secondary lines come after them
            const multiLine = isMultiLine(allCols)
            const { first: firstLineCols, extra: extraLineCols } = splitLines(allCols)
            // a multi-line row: the card's main fields are line 1's; lines 2+ are its «Label: value» pairs
            const cardCols = multiLine ? [...firstLineCols, ...extraLineCols.flat().filter(c => isActionButtonCol(c))] : byLine(allCols)
            const pairCols = multiLine ? extraLineCols.flat().filter(c => !isActionButtonCol(c)) : []
            const visibleCols = [
                ...cardCols.slice(0, 6),
                ...cardCols.slice(6).filter(c => isActionButtonCol(c) || c.dataType === 'status'),
            ]
            const imageCols = visibleCols.filter(c => c.stereotype === 'image')
            const titleCol = visibleCols.find(c => c.identifier) ?? visibleCols[0]
            const selectCol = visibleCols.find(c => c.id === 'select' && c.dataType === 'action')
            const isSelector = !!selectCol
            const dataCols = visibleCols.filter(c => c !== titleCol && !imageCols.includes(c) && !isNavCol(c) && !isActionButtonCol(c))
            const actionCols = visibleCols.filter(c => isActionButtonCol(c) && !(isSelector && c === selectCol))

            const dispatchRowAction = (e: Event, actionId: string, item: any) => {
                e.stopPropagation()
                ;(e.currentTarget as Element).dispatchEvent(new CustomEvent('action-requested', {
                    detail: { actionId, parameters: { _clickedRow: item } },
                    bubbles: true,
                    composed: true
                }))
            }

            const renderCardActionButtons = (item: any) => {
                const buttons: TemplateResult[] = []
                for (const col of actionCols) {
                    const val = item[col.id]
                    if (col.dataType === 'action') {
                        const action = val?.methodNameInCrud ? val
                            : (item as any).action?.methodNameInCrud ? (item as any).action
                            : { methodNameInCrud: col.id, label: col.label, icon: null, disabled: false }
                        buttons.push(html`
                            <button class="crud-btn" theme="tertiary" title="${action.label || nothing}"
                                @click="${(e: Event) => dispatchRowAction(e, 'action-on-row-' + action.methodNameInCrud, item)}">
                                ${action.icon ? icon(action.icon) : nothing}
                                ${action.label ?? nothing}
                            </button>`)
                    } else if (col.dataType === 'actionGroup' || col.dataType === 'menu') {
                        const actions: any[] = val?.actions ?? []
                        actions.forEach(action => buttons.push(html`
                            <button class="crud-btn" theme="tertiary" title="${action.label || nothing}"
                                @click="${(e: Event) => dispatchRowAction(e, 'action-on-row-' + action.methodNameInCrud, item)}">
                                ${action.icon ? icon(action.icon) : nothing}
                                ${action.label ?? nothing}
                            </button>`))
                    }
                }
                return buttons.length ? html`
                    <div style="display: flex; flex-wrap: wrap; gap: var(--lumo-space-xs); padding-top: var(--lumo-space-s); border-top: 1px solid var(--lumo-contrast-10pct);">
                        ${buttons}
                    </div>` : nothing
            }

            // cards nobody asked for (a table drawn as cards on a phone) open on a tap only where
            // the table's rows do; declared cards answer every tap, as they did
            const asTable = (metadata.gridLayout ?? 'auto') === 'auto' && metadata.crudlType !== 'card' && this.isPhoneCards()
                && !isMultiLine(allCols)
            const opens = !asTable || isSelector || !!metadata.rowRoute || allCols.some(isNavCol)
            const onCard = (item: unknown) => (e: Event) => isSelector
                ? dispatchRowAction(e, 'action-on-row-select', item)
                : handleCardClick(e.target as HTMLElement, 'view', item)

            return html`
                <div style="flex: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--lumo-space-m); padding: var(--lumo-space-s) 0;">
                    ${rows.length === 0 ? html`<div style="grid-column: 1 / -1;">${emptyBlock()}</div>` : nothing}
                    ${rows.map(item => withPicker(item, titleCol ? rowCellText(item, titleCol) : '', html`
                        <div role="${opens ? 'button' : nothing}" tabindex="${opens ? 0 : nothing}" class="crud-card"
                            data-mateu-row-id="${idField && item[idField] != null ? String(item[idField]) : nothing}"
                            ?data-last-opened="${idField && this.lastOpenedRowId !== undefined && String(item[idField]) === this.lastOpenedRowId}"
                            ?data-selected="${idField && selectedId !== undefined && String(item[idField]) === String(selectedId)}"
                            style="cursor: ${opens ? 'pointer' : 'default'};"
                            @click="${opens ? onCard(item) : nothing}" @keydown="${opens ? onActivate(onCard(item)) : nothing}"
                        >
                            ${imageCols.length ? cardImage(item[imageCols[0].id], titleCol ? String(item[titleCol.id] ?? '') : '') : nothing}
                            ${titleCol ? html`<div class="crud-card-title">${rowCellText(item, titleCol) ?? ''}</div>` : nothing}
                            <div class="crud-card-pairs" style="display: grid; grid-template-columns: fit-content(50%) minmax(0, 1fr); gap: var(--lumo-space-xs) var(--lumo-space-s); padding: var(--lumo-space-s) 0; font-size: var(--lumo-font-size-s);">
                                ${dataCols.map(col => html`
                                    <div style="display: contents;">
                                        <span style="color: var(--lumo-secondary-text-color); min-width: 80px;">${col.label}</span>
                                        <span>${formatListValue(col, item)}</span>
                                    </div>
                                `)}
                            </div>
                            ${pairCols.length ? html`<div class="crud-card-lines" style="display: flex; flex-direction: column; gap: 2px; padding-bottom: var(--lumo-space-s); font-size: var(--lumo-font-size-s); color: var(--lumo-secondary-text-color);">
                                ${rowLines(pairCols, item, c => c, c => this.evalLabel(c.label ?? c.id ?? '')).map(line => html`
                                    <div style="display: flex; flex-wrap: wrap; column-gap: 1.25em;">
                                        ${line.map(pair => html`<span title="${linePairTitle(pair)}" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;">${pair.label}: ${pair.text}</span>`)}
                                    </div>`)}
                            </div>` : nothing}
                            ${renderCardActionButtons(item)}
                        </div>
                    `))}
                </div>`
        }

        const renderMasterDetail = () => {
            const railCols = railColumns(allCols)
            const idCol = railCols.find(c => c.identifier) ?? railCols[0]
            const secCols = railCols.filter(c => c !== idCol)
            return html`
                <!-- the list beside the detail where there is room; on a phone the detail wraps BELOW
                     the list, which then takes the whole line (its tiny grow only matters alone) -->
                <div class="m-master-detail" style="display: flex; flex-wrap: wrap; height: 100%; min-height: 400px; gap: 0;">
                    <div style="flex: 1 0 260px; max-width: 100%; border-right: 1px solid var(--lumo-contrast-20pct); overflow-y: auto;">
                        <div class="m-listbox" style="width: 100%;">
                            ${rows.length === 0 ? html`<div class="m-item" disabled>${emptyBlock()}</div>` : nothing}
                            ${rows.map(item => html`
                                <div role="button" tabindex="0" class="m-item"
                                    ?selected="${this.selectedItem === item}"
                                    @click="${() => { this.selectedItem = item }}" @keydown="${onActivate(() => { this.selectedItem = item })}"
                                    style="cursor: pointer;"
                                >
                                    <div style="font-weight: 600;">${idCol ? rowCellText(item, idCol) ?? '' : ''}</div>
                                    <div style="font-size: var(--lumo-font-size-s); color: var(--lumo-secondary-text-color); display: flex; flex-wrap: wrap; gap: var(--lumo-space-xs); align-items: center;">
                                        ${secCols.map(c => html`${formatListValue(c, item)} `)}
                                    </div>
                                </div>
                            `)}
                        </div>
                    </div>
                    <div style="flex: 1000 1 20rem; min-width: min(20rem, 100%); padding: var(--lumo-space-m); overflow-y: auto;">
                        ${this.selectedItem ? html`
                            <div class="m-formlayout">
                                ${allCols.map(col => html`
                                    <label style="display: flex; flex-direction: column; gap: .1rem; font-size: var(--lumo-font-size-s, .875rem);">
                                        <span style="color: var(--lumo-secondary-text-color, #667);">${col.label}</span>
                                        <span>${String(this.selectedItem[col.id] ?? '')}</span>
                                    </label>
                                `)}
                            </div>
                        ` : html`
                            <p style="color: var(--lumo-secondary-text-color);">${chromeText('selectRowForDetails')}</p>
                        `}
                    </div>
                </div>`
        }

        // Hierarchical tree grid — the same dataset contract as every listing (rows), each row with
        // its optional `children`. The first column is the tree column. A treegrid (WAI-ARIA): one
        // tab stop (roving), Up/Down move, Right expands / goes in, Left collapses / goes out,
        // Enter or a click opens the row (`view` with the row, or its rowRoute); a group that does
        // not open (`viewable: false`) only expands and collapses. Groups start expanded.
        const renderTree = () => {
            const idField = this.identifierFieldName ?? 'id'
            const selectedId = selectedRowId(idField)
            const treeCol = allCols[0]
            const restCols = allCols.slice(1)
            const collapsed = new Set(this.treeCollapsed)
            // the open node is never hidden in a collapsed group
            ancestorKeysOf(rows as TreeRow[], idField, selectedId).forEach(k => collapsed.delete(k))
            const nodes = visibleNodes(rows as TreeRow[], idField, collapsed)
            // a table tree (headed) keeps a View cell per row for whoever looks for it; a navigation
            // tree (headless — e.g. a collection-detail page's collection) is its own link
            const headed = allCols.some((c: any) => !!c.label)
            const viewCell = headed && (!!treeCol?.actionId || !!metadata.rowRoute)
            const domFocus = (key: string) => this.updateComplete.then(() => {
                const row = this.renderRoot.querySelector(`tr[data-tree-key="${CSS.escape(key)}"]`) as HTMLElement | null
                row?.focus()
            })
            const focusRow = (key: string) => {
                this.treeFocusKey = key
                domFocus(key)
            }
            // the page was painted again after a row opened: the keyboard goes back to that row
            const reopened = nodes.length ? takeOpenedRow(this.treeFocusScope) : undefined
            const reopenedKey = reopened === undefined ? undefined : nodes.find(n => String(n.row[idField]) === reopened)?.key
            if (reopenedKey) domFocus(reopenedKey)
            const focusKey = reopenedKey ?? (nodes.some(n => n.key === this.treeFocusKey) ? this.treeFocusKey
                : (nodes.find(n => idField && selectedId !== undefined && String(n.row[idField]) === selectedId) ?? nodes[0])?.key)
            const toggle = (key: string, expand: boolean) => {
                const next = new Set(this.treeCollapsed)
                if (expand) next.delete(key); else next.add(key)
                this.treeCollapsed = next
            }
            const onKey = (e: KeyboardEvent, key: string) => {
                const effect = treeKeyEffect(nodes, key, e.key)
                if (effect.kind === 'none') return
                e.preventDefault()
                e.stopPropagation()
                if (effect.kind === 'focus') focusRow(effect.key)
                else if (effect.kind === 'expand') toggle(effect.key, true)
                else if (effect.kind === 'collapse') toggle(effect.key, false)
                else if (effect.kind === 'open') {
                    const node = nodes.find(n => n.key === effect.key)
                    if (node) openRow(node.row)
                }
            }
            const renderTreeRow = (node: typeof nodes[number]) => {
                const item = node.row as any
                const selected = idField && selectedId !== undefined && String(item[idField]) === selectedId
                return html`
                <tr role="row" class="${selected ? 'selected' : ''}" data-tree-key="${node.key}"
                    aria-level="${node.level}" aria-selected="${selected ? 'true' : 'false'}"
                    aria-expanded="${node.hasChildren ? String(node.expanded) : nothing}"
                    tabindex="${node.key === focusKey ? 0 : -1}"
                    style="cursor: ${rowOpens(item) ? 'pointer' : 'default'};"
                    @focus="${() => { this.treeFocusKey = node.key }}"
                    @keydown="${(e: KeyboardEvent) => onKey(e, node.key)}"
                    @click="${(e: Event) => { e.stopPropagation(); this.treeFocusKey = node.key; if (rowOpens(item)) openRow(item); else if (node.hasChildren) toggle(node.key, !node.expanded) }}">
                    ${treeCol ? html`<td role="gridcell" style="padding-left: ${(node.level - 1) * 1.2 + 0.4}rem;">
                        ${node.hasChildren ? html`<button class="crud-tree-toggle" tabindex="-1" aria-hidden="true"
                            @click="${(e: Event) => { e.stopPropagation(); toggle(node.key, !node.expanded) }}">${node.expanded ? '▾' : '▸'}</button>`
                            : html`<span class="crud-tree-toggle" aria-hidden="true"></span>`}
                        ${rowCellText(item, treeCol) ?? ''}</td>` : nothing}
                    ${restCols.map((c: any) => c.id === 'select'
                        ? html`<td role="gridcell"><button class="crud-btn small" @click="${(e: Event) => { e.stopPropagation(); this.dispatchEvent(new CustomEvent('action-requested', { detail: { actionId: 'action-on-row-select', parameters: { _clickedRow: item } }, bubbles: true, composed: true })) }}">${chromeText('select')}</button></td>`
                        : html`<td role="gridcell">${rowCellText(item, c) ?? ''}</td>`)}
                    ${viewCell ? html`<td role="gridcell" style="text-align: end;">${rowOpens(item) ? html`<button class="crud-btn small" tabindex="-1" @click="${(e: Event) => { e.stopPropagation(); openRow(item) }}">${chromeText('view')}</button>` : nothing}</td>` : nothing}
                </tr>`
            }
            return html`
                <table class="crud-table crud-tree" role="treegrid" aria-label="${metadata.title || metadata.subtitle || nothing}">
                    ${headed ? html`<thead><tr role="row">
                        ${treeCol ? html`<th role="columnheader">${treeCol.label ?? nothing}</th>` : nothing}
                        ${restCols.map((c: any) => html`<th role="columnheader">${c.label ?? nothing}</th>`)}
                        ${viewCell ? html`<th role="columnheader"></th>` : nothing}
                    </tr></thead>` : nothing}
                    <tbody>
                        ${nodes.length === 0 ? html`<tr><td colspan="99" style="padding: 1.5rem; text-align: center; color: var(--lumo-secondary-text-color, #888);">${emptyBlock()}</td></tr>` : nothing}
                        ${nodes.map(renderTreeRow)}
                    </tbody>
                </table>`
        }

        // A renderer can claim all crud grid layouts (list/cards/masterDetail/tree, not just
        // table) for itself, so they render with its own design system instead of the shared
        // Vaadin-flavoured templates below. See ComponentRenderer.rendersCrudLayouts.
        const rendererOwnsLayouts = componentRenderer.get()?.rendersCrudLayouts?.() === true

        // The tree layout: a renderer may override just this one with its own DS treegrid (Vaadin
        // renders a real vaadin-grid-tree-column); otherwise the shared DS-neutral renderTree() runs.
        const treeContent = () => {
            const r = componentRenderer.get()
            if (r?.renderTreeComponent) {
                const idField = this.identifierFieldName ?? 'id'
                return r.renderTreeComponent(this, {
                    rows,
                    columns: allCols.map(c => ({ id: c.id, label: c.label })),
                    idField,
                    navigable: !!allCols[0]?.actionId || !!metadata.rowRoute,
                    selectedId: selectedRowId(idField),
                    open: openRow,
                    label: metadata.title || metadata.subtitle,
                    focusScope: this.treeFocusScope,
                })
            }
            return renderTree()
        }

        // "Loading" and "empty" are different facts and must not share a screen. Waiting wins:
        // the rows may still turn up, and until the server has said otherwise the listing does not
        // know that there are none.
        // A search-first listing's pre-search content (the Redwood smart filter search `dashboard`
        // slot) stands in for the results until the first answer arrives.
        const contentHtml = showsPreSearch(metadata, listing) ? html`
            <div class="crud-pre-search" style="width: 100%; box-sizing: border-box; padding-block: var(--lumo-space-s, .5rem);">
                ${metadata.preSearch!.map(child => renderComponent(this, child, this.baseUrl, this.state, this.data, this.appState, this.appData))}
            </div>
        ` : rows.length === 0 && this.awaitingRows ? html`
            <div role="status" aria-live="polite" aria-busy="true"
                 style="padding: var(--lumo-space-m, 1rem); width: 100%; box-sizing: border-box;">
                <span style="position: absolute; width: 1px; height: 1px; overflow: hidden;
                             clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap;"
                >${chromeText('loading')}</span>
                <mateu-skeleton variant="grid" count="6"></mateu-skeleton>
            </div>
        ` : html`
            ${metadata.infiniteScrolling ? html`
                <div style="flex: none;">${chromeTextf('itemsFound', { count: this.data[this.id]?.page?.totalElements ?? 0 })}</div>
            ` : nothing}
            ${!rendererOwnsLayouts && gridLayout === 'cards' && this.narrow && onAPhone() ? this.renderCardOrder(allCols) : nothing}
            ${!rendererOwnsLayouts && gridLayout === 'list' ? renderTwoLineList()
            : !rendererOwnsLayouts && gridLayout === 'cards' ? (metadata.contentHeight ? html`
                <div class="m-scroll" style="width: 100%; height: ${metadata.contentHeight};">
                    ${renderCards()}
                </div>
            ` : renderCards())
            : !rendererOwnsLayouts && gridLayout === 'masterDetail' ? renderMasterDetail()
            : !rendererOwnsLayouts && gridLayout === 'tree' ? treeContent()
            : componentRenderer.get()?.renderTableComponent(this, this.awaitingFirstSearch
                ? { ...component, metadata: { ...(component.metadata as object), emptyStateMessage: chromeText('searchToStart') } } as unknown as ClientSideComponent
                : component, this.baseUrl, this.state, this.data, this.appState, this.appData)}
            ${metadata.infiniteScrolling && !rendererOwnsLayouts && (gridLayout === 'list' || gridLayout === 'cards')
                && rows.length > 0 && rows.length < (listing?.page?.totalElements ?? 0) ? keyed(rows.length, html`
                <div class="crud-more" ${ref(this.watchEndOfRows)}>
                    <button type="button" class="crud-btn" @click="${this.askForMoreRows}">${chromeText('showMore')}</button>
                </div>`) : nothing}
            <slot></slot>
        `

        // The always-visible summary band (@Summary): part of the search answer, so it follows the
        // filters; above the grid, or below it with summaryPosition "bottom".
        const summaryHtml = this.renderSummaryBand(listing)
        const summaryAtBottom = metadata.summaryPosition === 'bottom'

        // No pager when there is nothing to page: a listing that shows ALL its rows (allRowsVisible)
        // and holds them all on this one page — a list embedded in a record, a dataset navigated whole, like a collection-detail
        // page's collection.
        const onePage = (metadata.allRowsVisible || this.growsWithRows()) && (listing?.page?.pageNumber ?? 0) === 0
            && (listing?.page?.totalElements ?? 0) <= rows.length
        const paginationHtml = metadata.infiniteScrolling || onePage ? nothing : componentRenderer.get()?.renderPagination(this, this.component)
        const importDialog = this.showImportDialog ? html`
            <div role="button" tabindex="0" class="crud-modal-backdrop" @click="${(e: Event) => { if (e.target === e.currentTarget) this.showImportDialog = false }}" @keydown="${onActivate((e: Event) => { if (e.target === e.currentTarget) this.showImportDialog = false })}">
                <div class="crud-modal">
                    <h3 style="margin: 0 0 .75rem;">${chromeText('import')}</h3>
                    <input type="file" @change="${(e: Event) => {
                        const file = (e.target as HTMLInputElement).files?.[0]
                        if (file) {
                            const fd = new FormData(); fd.append('file', file)
                            fetch('/upload', { method: 'POST', body: fd })
                                .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text() })
                                // the same detail vaadin-upload's upload-success event carries
                                .then(responseText => this.handleImportUploadSuccess(
                                    new CustomEvent('upload-success', { detail: { xhr: { responseText } } })))
                                .catch(() => this.notify('Import failed'))
                        }
                    }}">
                    <div style="display: flex; justify-content: flex-end; margin-top: 1rem;">
                        <button class="crud-btn" @click="${() => { this.showImportDialog = false }}">${chromeText('cancel')}</button>
                    </div>
                </div>
            </div>
        ` : nothing

        if (this.standalone) {
            return html`
                ${importDialog}
                <style>
                    /* Scoped to the listing area: a grid field inside a FORM must keep sizing
                       itself, so the fill is expressed here and never on the table component. */
                    [data-crud-area] > * { flex: ${this.fitsRows() ? '0 1 auto' : '1 1 auto'}; min-height: 0; }
                    [data-crud-area] mateu-table { display: flex; flex-direction: column; }
                    [data-crud-area] vaadin-grid:not([all-rows-visible]) { height: 100%; min-height: 0; }
                </style>
                <div data-crud-box style="${this.boxStyle()} width: 100%; box-sizing: border-box;">
                    <div style="flex-shrink: 0; ${EDGE_GUTTER}">
                        <mateu-content-header
                            .metadata="${metadata}"
                            .baseUrl="${this.baseUrl}"
                            .state="${this.state}"
                            .data="${this.data}"
                            .appState="${this.appState}"
                            .appData="${this.appData}"
                        ></mateu-content-header>
                    </div>
                    <div style="${FILTER_ROW_STYLE} padding-inline: var(--mateu-edge-header-gutter, 0px); box-sizing: border-box;">
                        <div style="flex: 1; min-width: 0;">${componentRenderer.get()?.renderFilterBar(this, this.component, this.baseUrl, this.state, this.data, this.appState, this.appData, true)}</div>
                        ${this.renderGridLayoutSwitcher()}
                        ${this.renderColumnChooser()}
                    </div>
                    ${summaryAtBottom ? nothing : summaryHtml}
                    ${bulkBarHtml}
                    <div data-crud-area style="flex: ${this.fitsRows() ? '0 1 auto' : '1'}; overflow-y: auto; min-height: 0; display: flex; flex-direction: column;">${contentHtml}</div>
                    ${summaryAtBottom ? summaryHtml : nothing}
                    <div style="flex-shrink: 0; ${EDGE_GUTTER}">${paginationHtml}</div>
                </div>
            `
        }
        return html`
            ${importDialog}
            ${hasHeader ? html`
                    <div style="display: flex; flex-wrap: wrap; gap: var(--lumo-space-m, 1rem); width: 100%; box-sizing: border-box; align-items: flex-end; padding-bottom: var(--lumo-space-m, 1rem); ${EDGE_GUTTER}">
                        ${backButtons.map(button => html`
                            <button class="back-chevron"
                                    data-action-id="${button.id || button.actionId}"
                                    title="${this.evalLabel(button.label)}"
                                    aria-label="${this.evalLabel(button.label)}"
                                    @click="${(e: Event) => this.handleToolbarButtonClick(button, false, e)}">
                                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                                    <path d="M15 5 L8 12 L15 19" fill="none" stroke="currentColor"
                                          stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                            </button>`)}
                        <!-- the title block keeps a readable width (like the form header's): on a
                             phone the actions wrap below it instead of squeezing it to "Laun…" -->
                        <div style="flex: 1 1 0; min-width: min(16rem, 100% - 3rem);">
                            ${this.renderTrail(trailCrumbs)}
                            ${metadata?.title ? html`
                                <h2 style="margin: 0; font-size: var(--mateu-page-title-size, var(--lumo-font-size-xl, 1.375rem)); font-weight: 600; color: var(--lumo-header-text-color); overflow-wrap: anywhere;">${this.evalLabel(metadata.title)}</h2>
                            ` : nothing}
                            ${metadata?.subtitle ? html`
                                <span style="display: block; color: var(--lumo-secondary-text-color); font-size: var(--lumo-font-size-s); margin-top: var(--lumo-space-xs);">${this.evalLabel(metadata.subtitle)}</span>
                            ` : nothing}
                        </div>
                        ${navButtons.map(button => renderToolbarButton(button))}
                        ${hasDivider ? html`<span class="toolbar-divider"></span>` : nothing}
                        ${(() => {
                            const { inline, overflow } = this.toolbarFit.split(actionButtons, scope)
                            this.toolbarShown = inline.length + overflow.length
                            return html`<div class="crud-actions" style="display: inline-flex; flex-wrap: nowrap; align-items: center; gap: var(--lumo-space-s, .5rem);">
                                ${inline.map(button => renderToolbarButton(button))}
                                ${overflow.length ? actionMenuTemplate({
                                    label: chromeText('more'), trigger: 'more', items: overflow, scope, testId: 'listing-more',
                                    pick: (node, confirmed) => this.handleToolbarButtonClick(node as Button, confirmed),
                                }) : nothing}
                            </div>`
                        })()}
                        <slot></slot>
                    </div>
                ` : nothing}
                <style>
                    /* Scoped to the listing area: a grid field inside a FORM must keep sizing
                       itself, so the fill is expressed here and never on the table component. */
                    [data-crud-area] > * { flex: ${this.fitsRows() ? '0 1 auto' : '1 1 auto'}; min-height: 0; }
                    [data-crud-area] mateu-table { display: flex; flex-direction: column; }
                    [data-crud-area] vaadin-grid:not([all-rows-visible]) { height: 100%; min-height: 0; }
                </style>
            <div data-crud-box style="${this.boxStyle()}">
                <div style="${FILTER_ROW_STYLE} padding-inline: var(--mateu-edge-header-gutter, 0px); box-sizing: border-box;">
                    <div style="flex: 1; min-width: 0;">${componentRenderer.get()?.renderFilterBar(this, this.component, this.baseUrl, this.state, this.data, this.appState, this.appData)}</div>
                    ${this.renderGridLayoutSwitcher()}
                    ${this.renderColumnChooser()}
                </div>
                ${summaryAtBottom ? nothing : summaryHtml}
                    ${bulkBarHtml}
                    <div data-crud-area style="flex: ${this.fitsRows() ? '0 1 auto' : '1'}; overflow-y: auto; min-height: 0; display: flex; flex-direction: column;">${contentHtml}</div>
                ${summaryAtBottom ? summaryHtml : nothing}
                <div style="flex-shrink: 0; ${EDGE_GUTTER}">${paginationHtml}</div>
            </div>
        `
    }

    protected createRenderRoot(): HTMLElement | DocumentFragment {
        return componentRenderer.mustUseShadowRoot() ? super.createRenderRoot() : this
    }

    /**
     * The summary band of the last search answer (`ListingData.summary`, wave 1 §3): one line per key
     * (`EUR  Amount 12.50 · Invoice 2`), muted and compact, always visible. A labelled group named
     * "Summary"; NOT a live region (it changes with every search). No summary → nothing.
     */
    private renderSummaryBand(listing: ListingData | undefined) {
        const lines = summaryRows(listing?.summary)
        if (lines.length === 0) return nothing
        return html`
            <div class="mateu-summary-band" role="group" aria-label="${chromeText('listingSummary')}"
                 style="flex-shrink: 0; display: flex; flex-direction: column; gap: var(--lumo-space-xs, .25rem); box-sizing: border-box;
                        margin-block: var(--lumo-space-xs, .25rem); padding: var(--lumo-space-xs, .25rem) var(--lumo-space-m, 1rem);
                        border-radius: var(--lumo-border-radius-m, .5rem); background: var(--lumo-contrast-5pct, rgba(0, 0, 0, .04));
                        font-size: var(--lumo-font-size-s, .875rem); color: var(--lumo-secondary-text-color, #5f6b7a);">
                ${lines.map(line => html`
                    <div class="mateu-summary-line" title="${summaryRowText(line)}"
                         style="display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 1.25em; row-gap: 0;">
                        ${line.label ? html`<span class="mateu-summary-line-label" style="font-weight: 600; color: var(--lumo-body-text-color, inherit);">${line.label}</span>` : nothing}
                        ${line.values.map(v => html`
                            <span class="mateu-summary-value" style="white-space: nowrap;">
                                <span>${v.label}</span>
                                <span style="font-variant-numeric: tabular-nums; font-weight: 500; color: ${v.tone ? toneTextColor(v.tone) : 'var(--lumo-body-text-color, inherit)'};">${v.text}</span>
                            </span>`)}
                    </div>`)}
            </div>`
    }

    /**
     * The server's trail (`_trail`, navigation in depth) when this listing is the page itself: not
     * one embedded in a form or a page (whose header draws the trail), a dialog, a drawer or a
     * micro frontend.
     */
    private pageTrail(metadata: Crud | undefined): Crumb[] {
        const trail = trailOf(this.data)
        if (!trail || !metadata || isInsideMicroFrontend(this) || isInsideEmbeddedIsland(this)) return []
        let node: Node | null = this
        while (node) {
            const tag = (node as HTMLElement).tagName
            if (tag === 'MATEU-PAGE' || tag === 'MATEU-FORM' || tag === 'MATEU-DIALOG' || tag === 'MATEU-DRAWER') return []
            const el = node as HTMLElement
            node = el.parentElement ?? ((el.getRootNode?.() instanceof ShadowRoot) ? (el.getRootNode() as ShadowRoot).host : null)
        }
        return shellRouteTrail(trail, pathOfPage(metadata), { title: this.evalLabel(metadata.title ?? '') })
    }

    private renderTrail(crumbs: Crumb[]) {
        if (crumbs.length === 0) return nothing
        const go = (route: string): boolean => {
            if (!dirtyGuard.confirmLeave(() => go(route))) return false
            if (navigateLikeMenu(route)) return true
            navigateToRoute(this, route)
            return true
        }
        const trail = trailOf(this.data)
        const switchable = trail ? switchableLevels(trail) : []
        // the level switcher after a record crumb (navigation in depth §7), like mateu-content-header's
        const switcher = (crumb: Crumb) => crumb.level === undefined || !trail || !switchable.includes(crumb.level)
            ? nothing
            : html`<mateu-level-switcher .trail="${trail}" .level="${crumb.level}" .label="${crumb.text}"
                .navigate="${(route: string) => go(route)}"></mateu-level-switcher>`
        return html`<nav class="breadcrumbs-bar" aria-label="${chromeText('breadcrumb')}">
            ${crumbs.map((crumb, index) => html`
                ${index > 0 ? html`<span class="breadcrumb-sep" aria-hidden="true">›</span>` : nothing}
                ${crumb.route
                    ? html`<button class="breadcrumb-link" @click="${() => go(crumb.route!)}">${crumb.text}</button>`
                    : html`<span class="breadcrumb-current" aria-current="${index === crumbs.length - 1 ? 'page' : nothing}">${crumb.text}</span>`}${switcher(crumb)}
            `)}
        </nav>`
    }

    static styles = css`
        .breadcrumbs-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: var(--lumo-space-xs, .25rem) var(--lumo-space-s, .5rem);
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #6b7280);
            padding-bottom: var(--lumo-space-xs, .25rem);
        }
        .breadcrumb-sep { color: var(--lumo-tertiary-text-color, #9ca3af); }
        .breadcrumb-current { color: var(--lumo-body-text-color, inherit); }
        .breadcrumb-link {
            border: none;
            background: transparent;
            cursor: pointer;
            font: inherit;
            color: var(--lumo-primary-text-color, #1676f3);
            padding: 0;
        }

        ${badge}
        /* DS-neutral crud widgets (replace vaadin-button/card/grid/list-box/form-layout/dialog). */
        /* The way back: a chevron before the title, not a button competing with the actions.
           Same shape as the header's — see mateu-content-header. */
        .back-chevron {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
            width: 2rem;
            height: 2rem;
            padding: 0;
            margin-inline-start: -0.35rem;
            border: none;
            border-radius: 50%;
            background: transparent;
            color: var(--lumo-secondary-text-color, #5a6270);
            cursor: pointer;
        }
        .back-chevron svg { width: 1.25rem; height: 1.25rem; }
        .back-chevron:hover { background: var(--lumo-contrast-5pct, rgba(0,0,0,.05)); color: inherit; }
        .back-chevron:focus-visible { outline: 2px solid var(--lumo-primary-color, #2563eb); outline-offset: 2px; }

        .crud-btn {
            font: inherit; font-weight: 500;
            padding: .4rem .9rem; border-radius: var(--lumo-border-radius-m, 6px);
            border: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.2));
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a); cursor: pointer;
        }
        .crud-btn:hover { background: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        .crud-btn.small, .crud-btn[theme~="small"] { padding: .2rem .55rem; font-size: var(--lumo-font-size-s, .875rem); }
        .crud-btn[theme~="tertiary"] { border-color: transparent; background: transparent; color: var(--lumo-primary-text-color, #1676f3); }
        .crud-btn[theme~="primary"] { border-color: transparent; background: var(--lumo-primary-color, #1676f3); color: var(--lumo-primary-contrast-color, #fff); }
        /* A destructive bulk action must READ destructive — same treatment as the page header's
           toolbar (mateu-content-header .mtb), so the two toolbars of a crud agree. */
        .crud-btn.danger { color: var(--lumo-error-text-color, #c0392b); border-color: var(--lumo-error-color-50pct, rgba(192,57,43,.5)); }
        .crud-btn.danger:hover { background: var(--lumo-error-color-10pct, rgba(192,57,43,.1)); }
        .crud-btn.danger.primary { background: var(--lumo-error-color, #c0392b); color: #fff; border-color: transparent; }

        /* as tall as its rows: the area around it scrolls. Shrunk to it, the rows ran over what follows */
        .m-listbox { display: flex; flex-direction: column; flex: none; }
        /* a row that opens something looks like one: its own edge, and an answer to the pointer */
        .m-item { padding: .625rem .75rem; border-block-end: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); }
        .m-item:hover:not([disabled]):not([selected]) { background: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        .m-item:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: -2px; }
        .m-item[disabled] { border: 0; }
        .m-item[selected], .m-item[data-selected] { background: var(--lumo-primary-color-10pct, rgba(26,115,232,.12)); box-shadow: inset 3px 0 0 var(--lumo-primary-color, #1676f3); }
        .m-formlayout { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr)); gap: var(--lumo-space-m, 1rem); }

        .crud-card {
            display: flex; flex-direction: column;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            border-radius: var(--lumo-border-radius-l, 12px);
            padding: .8rem 1rem; background: var(--lumo-base-color, #fff);
            transition: box-shadow .15s, transform .15s;
        }
        .crud-card:hover { box-shadow: var(--lumo-box-shadow-s, 0 2px 8px rgba(0,0,0,.12)); }
        .crud-card[data-selected] { border-color: var(--lumo-primary-color, #1676f3); }
        /* the row the user opened before coming Back (navigation in depth §5) */
        .m-item[data-last-opened], .crud-card[data-last-opened] {
            box-shadow: inset 3px 0 0 var(--lumo-primary-color, #1676f3);
            background: var(--lumo-primary-color-5pct, rgba(26,115,232,.06));
        }
        .crud-more { flex: none; display: flex; justify-content: center; padding: .75rem; }
        .crud-pick-row { display: flex; align-items: flex-start; gap: .25rem; min-width: 0; }
        .crud-pick-row > :last-child { flex: 1; min-width: 0; }
        .crud-row-picker { width: 1.125rem; height: 1.125rem; margin: .85rem .25rem 0; flex: none; accent-color: var(--lumo-primary-color, #1676f3); cursor: pointer; }
        .crud-card-title { font-weight: 600; }

        .crud-table { border-collapse: collapse; width: 100%; font-size: var(--lumo-font-size-s, .875rem); }
        .crud-table th { text-align: left; padding: .45rem .6rem; border-bottom: 2px solid var(--lumo-contrast-20pct, rgba(0,0,0,.2)); font-weight: 600; color: var(--lumo-secondary-text-color, #556); white-space: nowrap; }
        .crud-table td { padding: .4rem .6rem; border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)); }
        .crud-table tbody tr:hover { background: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        .crud-table tr.selected { background: var(--lumo-primary-color-10pct, rgba(26,115,232,.12)); }
        .crud-tree tr:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: -2px; }
        .crud-tree-toggle { display: inline-block; width: 1.2rem; border: 0; background: none; padding: 0; cursor: pointer; color: inherit; font: inherit; }

        .crud-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.35); padding: 1rem; }
        .crud-modal { background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a); border-radius: var(--lumo-border-radius-l, 12px); box-shadow: var(--lumo-box-shadow-xl, 0 12px 40px rgba(0,0,0,.3)); padding: 1.2rem; max-width: min(90vw, 28rem); }
        vaadin-card[clickable] {
            transition: box-shadow 0.15s, transform 0.15s;
        }
        vaadin-card[clickable]:hover {
            box-shadow: var(--lumo-box-shadow-m);
            transform: translateY(-2px);
        }
        vaadin-card[clickable]:active {
            box-shadow: none;
            transform: translateY(0);
        }
        vaadin-card[data-selected] {
            outline: 2px solid var(--lumo-primary-color);
            outline-offset: -2px;
        }
    
        ${activatableFocusStyles}
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-table-crud': MateuTableCrud
    }
}
