import { isInsideEmbeddedIsland } from '@infra/ui/embeddedIsland.ts'
import {customElement, property, state} from "lit/decorators.js";
import {css, html, LitElement, nothing, TemplateResult} from "lit";
import { interpolate } from './interpolation'
import { IDS_PARAM, idsChip } from './idSetFilter'
// side-effect element registrations kept from the previous incarnation of this bar — other
// templates may rely on this module having registered them
import Crud from "@mateu/shared/apiClients/dtos/componentmetadata/Crud";
import FormField from "@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts";
import { badge } from "@infra/ui/badgeStyles.ts";
import {
    SavedView,
    activeView,
    deleteView,
    listSavedViews,
    onSavedViewsChange,
    layoutOf,
    layoutValuesOf,
    reconcileView,
    renameView,
    saveView,
    setDefaultView,
} from "../savedViewsStore.ts";
import { clearColumnPrefs, readColumnPrefs, writeColumnPrefs } from "../columnPrefsStore.ts";
import { ListenerSlot } from '@infra/ui/connectionScope.ts'
import { parseMoneyText } from '@infra/ui/moneyFormat.ts'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { notify } from '@application/Notifier.ts'
import { announce } from '@infra/a11y/announcer.ts'
import { icon } from '@infra/ui/renderers/neutralIcon.ts'
import { mayTakeFocusOnItsOwn } from '@infra/a11y/initialFocus.ts'
import { splitQuickFilters } from '@infra/ui/listingControls.ts'

/**
 * Smart-search filter bar, after the Redwood Smart Search pattern: ONE search field hosting both
 * the free-text keyword search and the structured filters. Focusing the field opens a panel
 * listing the crud's filters (each with a type-specific widget: option list for selects, Yes/No
 * for booleans, an input for text/number); every applied condition becomes a chip in the bar with
 * its own remove button; Enter commits the typed text as a keyword chip. Chips add/remove re-run
 * the search.
 *
 * The wire contract with the host crud is unchanged: `value-changed` {fieldId, value} per applied
 * condition, `search-requested` to run the search, `filter-reset-requested` {fieldIds} on clear
 * all. Styled with Lumo CSS vars (with fallbacks) so every design system that shares this bar
 * themes it through its own var overrides.
 */
/** The number typed in `input`, as sent ('' when blank); undefined, and marked, when it is not one.
    Text inputs: a number one drops the comma as it is typed, and 12,5 searched for 125. */
const typedNumber = (input: HTMLInputElement): string | undefined => {
    const number = input.value.trim() === '' ? '' : parseMoneyText(input.value)
    input.setAttribute('aria-invalid', String(number === null))
    return number === null ? undefined : String(number)
}

@customElement('mateu-filter-bar')
export class MateuFilterBar extends LitElement {

    @property()
    metadata: Crud | undefined

    @property()
    baseUrl = ''

    @state()
    state: Record<string, any> = {}

    @state()
    data: Record<string, any> = {}

    @property()
    appState: Record<string, any> = {}

    @property()
    appData: Record<string, any> = {}

    // Kept for API compatibility with the two crud layout variants: the smart bar already IS a
    // single search field, so both variants render the same thing.
    @property({ type: Boolean })
    searchOnly = false

    @state()
    private panelOpened = false

    @state()
    private viewsOpened = false

    @state()
    private activeFilter: FormField | undefined

    // the saved view being renamed (its row shows an input instead of its name)
    @state()
    private renaming: string | undefined

    // Uncommitted free text (committed text lives in state.searchText, shown as a chip)
    @state()
    private draftText = ''

    // The document-level outside-click listener of whichever panel is open (filters or saved views):
    // one slot, so opening one panel replaces the other's listener instead of leaking it.
    private outsideClick = new ListenerSlot()

    // saved views kept on the server arrive later (and change on every edit): repaint then
    private stopViewsWatch?: () => void

    connectedCallback() {
        super.connectedCallback();
        this.stopViewsWatch = onSavedViewsChange(scope => { if (scope === this.viewsScope) this.requestUpdate() })
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.detachOutsideClick()
        this.stopViewsWatch?.()
        this.stopViewsWatch = undefined
    }

    // The filters the user can set. A read-only one is the listing's SCOPE — fixed by the route it
    // is mounted at (a record master's :id) — so it is shown, but never offered or removed.
    private get filters(): FormField[] {
        return ((this.metadata?.filters ?? []) as unknown as FormField[]).filter(f => !f.readOnly)
    }

    /** The QUICK filters (mainFilter): inline fields above the grid, never in the panel or the chips. */
    private get quickFilters(): FormField[] {
        return splitQuickFilters(this.filters).inline
    }

    /** The filters the "Filter by" panel offers (and the chips show): every one but the quick ones. */
    private get panelFilters(): FormField[] {
        return splitQuickFilters(this.filters).panel
    }

    private get scopeFilters(): FormField[] {
        return ((this.metadata?.filters ?? []) as unknown as FormField[]).filter(f => f.readOnly)
    }

    // ── panel open/close ─────────────────────────────────────────────────────

    private detachOutsideClick() {
        this.outsideClick.clear()
    }

    private attachOutsideClick(handler: (e: Event) => void) {
        document.addEventListener('mousedown', handler, { signal: this.outsideClick.replace() })
    }

    private openPanel = () => {
        if (this.panelOpened || this.panelFilters.length === 0) return
        this.panelOpened = true
        this.panelSession++
        this.attachOutsideClick((e: Event) => {
            if (!e.composedPath().includes(this)) this.closePanel()
        })
    }

    private closePanel = () => {
        this.detachOutsideClick()
        this.panelOpened = false
        this.activeFilter = undefined
    }

    // ── applying/removing conditions ─────────────────────────────────────────

    /** Counts panel openings: the toggles of one opening are one run (one history entry). */
    private panelSession = 0

    private requestSearch(history?: 'replace') {
        this.closePanel()
        this.dispatchEvent(new CustomEvent('search-requested', {
            detail: history ? { history } : {},
            bubbles: true,
            composed: true
        }))
    }

    private emitValueChanged(fieldId: string, value: unknown) {
        // local echo so the chips update immediately; the host mirrors it into the crud state
        this.state = { ...this.state, [fieldId]: value }
        this.dispatchEvent(new CustomEvent('value-changed', {
            detail: { value, fieldId },
            bubbles: true,
            composed: true
        }))
    }

    private applyFilter(fieldId: string, value: unknown) {
        this.emitValueChanged(fieldId, value)
        this.requestSearch()
    }

    private removeChip(fieldId: string) {
        const field = this.filters.find(f => f.fieldId === fieldId)
        if (field && this.isRangeFilter(field)) {
            // a range condition lives in two state keys — the chip clears both
            this.emitValueChanged(`${fieldId}_from`, undefined)
            this.emitValueChanged(`${fieldId}_to`, undefined)
        } else {
            this.emitValueChanged(fieldId, fieldId === 'searchText' ? '' : undefined)
        }
        this.requestSearch()
    }

    private commitText(input: HTMLInputElement) {
        this.emitValueChanged('searchText', input.value)
        this.draftText = ''
        input.value = ''
        this.requestSearch()
    }

    private clearAllFilters = () => {
        const fieldIds = this.filters.flatMap(filter =>
            this.isRangeFilter(filter)
                ? [`${filter.fieldId}_from`, `${filter.fieldId}_to`]
                : [filter.fieldId])
        // the id set (?ids=…) is a condition like any other: «Clear filters» clears it too
        fieldIds.push(IDS_PARAM)
        const cleared: Record<string, any> = { searchText: undefined }
        fieldIds.forEach(id => { cleared[id] = undefined })
        this.state = { ...this.state, ...cleared }
        this.dispatchEvent(new CustomEvent('filter-reset-requested', {
            detail: { fieldIds },
            bubbles: true,
            composed: true
        }))
        this.requestSearch()
    }

    // ── saved views ──────────────────────────────────────────────────────────
    // Named snapshots of the whole condition set (keyword + filters), persisted client-side per
    // route (savedViewsStore). Applying one replaces the current conditions and re-searches. The
    // scope's default view is applied by the LISTING (mateu-table-crud), inside its opening search:
    // applied here a tick later it was a second search racing the first.

    private get viewsScope(): string {
        return window.location.pathname
    }

    /** Every state key belonging to the bar: searchText + each filter (ranges → both bounds). */
    private allFilterKeys(): string[] {
        return ['searchText', ...this.filters.flatMap(filter =>
            this.isRangeFilter(filter)
                ? [`${filter.fieldId}_from`, `${filter.fieldId}_to`]
                : [filter.fieldId])]
    }

    /** The current condition set, only the keys that are actually set. */
    private snapshotValues(): Record<string, unknown> {
        const values: Record<string, unknown> = {}
        if (this.state.searchText) values.searchText = this.state.searchText
        this.filters.forEach(field => {
            if (!this.isSet(field)) return
            if (this.isRangeFilter(field)) {
                const from = this.rangeBound(field, 'from')
                const to = this.rangeBound(field, 'to')
                if (from) values[`${field.fieldId}_from`] = from
                if (to) values[`${field.fieldId}_to`] = to
            } else if (this.isMultiFilter(field)) {
                values[field.fieldId] = this.multiValues(field)
            } else {
                values[field.fieldId] = this.state[field.fieldId]
            }
        })
        // the listing's layout too: its sort, its columns (order + hidden), its page size and the
        // result view the user chose (the listing answers that one, synchronously: it owns it)
        const prefs = readColumnPrefs(this.viewsScope)
        const gridLayout: { active?: string, default?: string } = {}
        this.dispatchEvent(new CustomEvent('grid-layout-snapshot', { detail: gridLayout, bubbles: true, composed: true }))
        Object.assign(values, layoutValuesOf({
            sort: this.state.sort as Array<{ fieldId: string, direction: string }> | undefined,
            columnOrder: prefs?.order,
            hiddenColumns: prefs?.hidden,
            pageSize: this.state.size as number | undefined,
            gridLayout: gridLayout.active,
        }, this.metadata?.pageSize, gridLayout.default))
        return values
    }

    /** The ids of the listing's columns (a saved sort or column of another one is dropped). */
    private get columnIds(): string[] {
        return ((this.metadata?.columns ?? []) as Array<{ metadata?: { id?: string } }>)
            .map(column => column?.metadata?.id).filter((id): id is string => !!id)
    }

    private applyView(view: SavedView) {
        // clear everything first (one reset event), then set the view's values, then search
        const fieldIds = this.allFilterKeys()
        const cleared: Record<string, any> = {}
        fieldIds.forEach(id => { cleared[id] = undefined })
        this.state = { ...this.state, ...cleared }
        this.dispatchEvent(new CustomEvent('filter-reset-requested', {
            detail: { fieldIds },
            bubbles: true,
            composed: true
        }))
        // a filter renamed or removed since the view was saved: dropped, and the user is told
        const { values, dropped } = reconcileView(view, fieldIds, this.columnIds.length ? this.columnIds : undefined)
        const layout = layoutOf(values)
        Object.entries(values).filter(([key]) => !key.startsWith('_'))
            .forEach(([key, value]) => this.emitValueChanged(key, value))
        // the view's layout replaces the current one (none saved = the listing's default)
        // only what changes (a view without a layout on a listing at its defaults touches nothing)
        const sort = (layout.sort ?? []).map(s => ({ ...s, field: s.fieldId }))
        const currentSort = (this.state.sort ?? []) as unknown[]
        const size = layout.pageSize ?? this.metadata?.pageSize
        let laidOut = false
        if (sort.length || currentSort.length) { this.emitValueChanged('sort', sort); laidOut = true }
        if (size && size !== this.state.size) { this.emitValueChanged('size', size); laidOut = true }
        if (laidOut) this.emitValueChanged('page', 0)
        if (layout.columnOrder?.length || layout.hiddenColumns?.length) {
            writeColumnPrefs(this.viewsScope, { order: layout.columnOrder ?? [], hidden: layout.hiddenColumns ?? [] })
        } else {
            clearColumnPrefs(this.viewsScope)
        }
        this.dispatchEvent(new CustomEvent('column-prefs-changed', { bubbles: true, composed: true }))
        // the view's result view (none saved = the listing's default); the listing ignores one it
        // does not offer
        this.dispatchEvent(new CustomEvent('grid-layout-apply', { detail: { gridLayout: layout.gridLayout }, bubbles: true, composed: true }))
        if (dropped.length) {
            const stale = chromeTextf('savedViewStale', { name: view.name, fields: dropped.join(', ') })
            notify({ text: stale, variant: 'warning', duration: 6000 }, this)
            announce(stale)
        }
        this.viewsOpened = false
        this.detachOutsideClick()
        this.requestSearch()
    }

    private saveCurrentView(input: HTMLInputElement) {
        const name = input.value.trim()
        if (!name) return
        saveView(this.viewsScope, { name, values: this.snapshotValues() })
        input.value = ''
        // closed, so the button shows the view's name right away: that is where the user goes back to it
        this.viewsOpened = false
        this.detachOutsideClick()
        const saved = chromeTextf('viewSaved', { name })
        notify({ text: saved, variant: 'success', duration: 3000 }, this)
        announce(saved)
        this.requestUpdate()
    }

    /** The search box took (or declined) its one chance to take the focus. */
    private autoFocusSettled = false

    protected updated(changed: Map<PropertyKey, unknown>) {
        // a filter just chosen: what is typed next is its value, not text for the search box
        if (changed.has('activeFilter') && this.activeFilter) {
            this.renderRoot.querySelector<HTMLInputElement>('.panel-input-row input')?.focus()
        }
        // autoFocusOnSearchText: focused by code, never the `autofocus` attribute — that one fires
        // on a fresh page load (taking the first Tab away from the skip link) and never after an
        // in-app navigation, where it would help. infra/a11y/initialFocus.ts decides.
        if (this.autoFocusSettled || !this.metadata?.autoFocusOnSearchText) return
        const input = this.renderRoot?.querySelector?.('#searchText') as HTMLInputElement | null
        if (!input) return
        this.autoFocusSettled = true
        // two frames: after the page's own route focus (mateu-ux moves it to the new heading in
        // the next frame), so the search box is where the user lands
        requestAnimationFrame(() => requestAnimationFrame(() => {
            if (input.isConnected && mayTakeFocusOnItsOwn()) input.focus({ preventScroll: true })
        }))
    }

    // ── filter typing helpers ────────────────────────────────────────────────

    private isBooleanFilter(field: FormField): boolean {
        // every server emits dataType 'bool' today; 'boolean' was what the .NET port sent before
        // it aligned (and what an older or hand-written server may still send) — accept both
        return field.dataType === 'boolean' || field.dataType === 'bool'
            || field.stereotype === 'checkbox' || field.stereotype === 'toggle'
    }

    private isNumericFilter(field: FormField): boolean {
        return ['integer', 'decimal', 'number', 'money'].includes(field.dataType ?? '')
    }

    private isRangeFilter(field: FormField): boolean {
        return field.stereotype === 'dateRange' || field.stereotype === 'numberRange'
    }

    private isMultiFilter(field: FormField): boolean {
        return field.stereotype === 'multiSelect'
    }

    private hasOptions(field: FormField): boolean {
        return (field.options?.length ?? 0) > 0
    }

    // multi-select values are an array on a live client and a comma-joined string after a URL
    // restore — normalize both
    private multiValues(field: FormField): string[] {
        const value = this.state[field.fieldId]
        if (Array.isArray(value)) return value.map(String)
        if (typeof value === 'string' && value !== '') return value.split(',').map(v => v.trim()).filter(v => v)
        return []
    }

    private rangeBound(field: FormField, bound: 'from' | 'to'): string {
        const value = this.state[`${field.fieldId}_${bound}`]
        return value === undefined || value === null ? '' : String(value)
    }

    private isSet(field: FormField): boolean {
        if (this.isRangeFilter(field)) {
            return this.rangeBound(field, 'from') !== '' || this.rangeBound(field, 'to') !== ''
        }
        if (this.isMultiFilter(field)) {
            return this.multiValues(field).length > 0
        }
        const value = this.state[field.fieldId]
        return value !== undefined && value !== null && value !== '' && !Number.isNaN(value)
    }

    private getFilterDisplayValue(field: FormField, value: any): string {
        if (field.options?.length) {
            const option = field.options.find(o => o.value === String(value))
            if (option) return option.label ?? option.value
        }
        if (typeof value === 'boolean') return value ? chromeText('yes') : chromeText('no')
        // a boolean read back from the URL (reload, deep link) is the text "true"/"false"
        if (this.isBooleanFilter(field) && (value === 'true' || value === 'false')) {
            return value === 'true' ? chromeText('yes') : chromeText('no')
        }
        return String(value)
    }

    /** Human display of the field's whole condition, whatever its kind (chip text). */
    private conditionDisplay(field: FormField): string {
        if (this.isRangeFilter(field)) {
            const from = this.rangeBound(field, 'from')
            const to = this.rangeBound(field, 'to')
            if (from && to) return `${from} – ${to}`
            return from ? `≥ ${from}` : `≤ ${to}`
        }
        if (this.isMultiFilter(field)) {
            return this.multiValues(field).map(v => this.getFilterDisplayValue(field, v)).join(', ')
        }
        return this.getFilterDisplayValue(field, this.state[field.fieldId])
    }

    private labelOf(field: FormField): string {
        return interpolate(field.label, this.state, this.data) || field.fieldId
    }

    // ── rendering ────────────────────────────────────────────────────────────

    // panel rows preventDefault on mousedown so the search input keeps focus (and the
    // document-level outside-click handler never sees a click that would close the panel)
    private keepFocus = (e: Event) => e.preventDefault()

    private panelRow(label: unknown, onPick: () => void, cssClass = 'panel-row'): TemplateResult {
        return html`
            <div class="${cssClass}" @mousedown="${this.keepFocus}" @click="${onPick}">${label}</div>`
    }

    /** Two bound inputs; Apply (or Enter) commits both ends to <fieldId>_from/_to and searches. */
    private renderRangeWidget(field: FormField): TemplateResult {
        const inputType = field.stereotype === 'numberRange'
            ? 'text'
            : field.dataType === 'dateTime' ? 'datetime-local'
            : field.dataType === 'time' ? 'time'
            : 'date'
        const apply = (origin: HTMLElement) => {
            const row = origin.closest('.panel-input-row') as HTMLElement
            const [from, to] = ['from', 'to'].map(end => {
                const input = row.querySelector('input.range-' + end) as HTMLInputElement
                return inputType === 'text' ? typedNumber(input) : input.value
            })
            if (from === undefined || to === undefined) return
            this.emitValueChanged(`${field.fieldId}_from`, from === '' ? undefined : from)
            this.emitValueChanged(`${field.fieldId}_to`, to === '' ? undefined : to)
            this.requestSearch()
        }
        const onKeydown = (e: KeyboardEvent) => {
            if (e.key === 'Enter') apply(e.target as HTMLElement)
            if (e.key === 'Escape') this.closePanel()
        }
        return html`
            <div class="panel-input-row">
                <input class="range-from" type="${inputType}" inputmode="${inputType === 'text' ? 'decimal' : nothing}" placeholder="${chromeText('rangeFrom')}"
                       .value="${this.rangeBound(field, 'from')}"
                       @mousedown="${(e: Event) => e.stopPropagation()}"
                       @keydown="${onKeydown}"/>
                <span class="range-separator" aria-hidden="true">–</span>
                <input class="range-to" type="${inputType}" inputmode="${inputType === 'text' ? 'decimal' : nothing}" placeholder="${chromeText('rangeTo')}"
                       .value="${this.rangeBound(field, 'to')}"
                       @mousedown="${(e: Event) => e.stopPropagation()}"
                       @keydown="${onKeydown}"/>
                <button class="apply-button"
                        @mousedown="${this.keepFocus}"
                        @click="${(e: Event) => apply(e.target as HTMLElement)}">${chromeText('apply')}</button>
            </div>`
    }

    /** Checkable option rows; every toggle re-runs the search but keeps the panel open. */
    private renderMultiWidget(field: FormField): TemplateResult {
        const selected = this.multiValues(field)
        const toggle = (value: string) => {
            const next = selected.includes(value)
                ? selected.filter(v => v !== value)
                : [...selected, value]
            this.emitValueChanged(field.fieldId, next.length > 0 ? next : undefined)
            // search right away but keep the panel open so several values can be picked in a row —
            // one history entry for the whole run (the listing folds the next picks into it)
            this.dispatchEvent(new CustomEvent('search-requested', {
                detail: { burst: `${field.fieldId}:${this.panelSession}` },
                bubbles: true,
                composed: true
            }))
        }
        return html`${(field.options ?? []).map(option => this.panelRow(html`
            <span class="multi-check ${selected.includes(option.value) ? 'multi-check--on' : ''}"
                  aria-hidden="true">${selected.includes(option.value) ? '✓' : ''}</span>
            ${option.label ?? option.value}
        `, () => toggle(option.value)))}`
    }

    private renderActiveFilterWidget(field: FormField): TemplateResult {
        if (this.isRangeFilter(field)) {
            return this.renderRangeWidget(field)
        }
        if (this.isMultiFilter(field)) {
            return this.renderMultiWidget(field)
        }
        if (this.hasOptions(field)) {
            return html`${field.options!.map(option =>
                this.panelRow(option.label ?? option.value, () => this.applyFilter(field.fieldId, option.value)))}`
        }
        if (this.isBooleanFilter(field)) {
            return html`
                ${this.panelRow(chromeText('yes'), () => this.applyFilter(field.fieldId, true))}
                ${this.panelRow(chromeText('no'), () => this.applyFilter(field.fieldId, false))}`
        }
        const numeric = this.isNumericFilter(field)
        const apply = (input: HTMLInputElement) => {
            const value = numeric ? typedNumber(input) : input.value
            if (!value) return
            this.applyFilter(field.fieldId, numeric ? Number(value) : value)
        }
        return html`
            <div class="panel-input-row">
                <input type="text" inputmode="${numeric ? 'decimal' : nothing}"
                       placeholder="${field.placeholder || this.labelOf(field)}"
                       @mousedown="${(e: Event) => e.stopPropagation()}"
                       @keydown="${(e: KeyboardEvent) => {
                           if (e.key === 'Enter') apply(e.target as HTMLInputElement)
                           if (e.key === 'Escape') this.closePanel()
                       }}"/>
                <button class="apply-button"
                        @mousedown="${this.keepFocus}"
                        @click="${(e: Event) => apply((e.target as HTMLElement).previousElementSibling as HTMLInputElement)}">${chromeText('apply')}</button>
            </div>`
    }

    // ── quick filters (mainFilter) ───────────────────────────────────────────
    // Inline fields above the grid, in declaration order, and ONE Search button after them (the
    // listing's search, page 0). A value is written as it changes (value-changed, like the panel's
    // widgets) and searched by the button — or by Enter in a text field. Rule: listingControls.ts.

    private quickValue(key: string): string {
        const value = this.state[key]
        return value === undefined || value === null ? '' : String(value)
    }

    private quickInputType(field: FormField): string {
        if (field.stereotype === 'numberRange' || this.isNumericFilter(field)) return 'number'
        if (field.dataType === 'date' || field.stereotype === 'dateRange') {
            return field.dataType === 'dateTime' ? 'datetime-local' : 'date'
        }
        if (field.dataType === 'dateTime') return 'datetime-local'
        if (field.dataType === 'time') return 'time'
        return 'text'
    }

    private quickEnter = (e: KeyboardEvent, commit: () => void) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        commit()
        this.requestSearch()
    }

    private renderQuickInput(field: FormField, key: string, placeholder: string, ariaLabel: string): TemplateResult {
        const type = this.quickInputType(field)
        const commit = (input: HTMLInputElement) => {
            const raw = input.value
            const value = raw === '' ? undefined
                : type === 'number' && !this.isRangeFilter(field) ? Number(raw) : raw
            if (this.quickValue(key) !== (value === undefined ? '' : String(value))) this.emitValueChanged(key, value)
        }
        return html`
            <input class="quick-input" type="${type}" data-filter-key="${key}"
                   placeholder="${placeholder}" aria-label="${ariaLabel}"
                   .value="${this.quickValue(key)}"
                   @change="${(e: Event) => commit(e.target as HTMLInputElement)}"
                   @keydown="${(e: KeyboardEvent) => this.quickEnter(e, () => commit(e.target as HTMLInputElement))}"/>`
    }

    private renderQuickSelect(field: FormField, label: string): TemplateResult {
        const multi = this.isMultiFilter(field)
        const current = multi ? (this.multiValues(field)[0] ?? '') : this.quickValue(field.fieldId)
        const options: { value: string, label: string }[] = this.isBooleanFilter(field) && !this.hasOptions(field)
            ? [{ value: 'true', label: chromeText('yes') }, { value: 'false', label: chromeText('no') }]
            : (field.options ?? []).map(option => ({ value: option.value, label: option.label ?? option.value }))
        const pick = (raw: string) => {
            const value = raw === '' ? undefined
                : multi ? [raw]
                : this.isBooleanFilter(field) && !this.hasOptions(field) ? raw === 'true'
                : raw
            this.emitValueChanged(field.fieldId, value)
        }
        return html`
            <select class="quick-input" data-filter-key="${field.fieldId}" aria-label="${label}"
                    @change="${(e: Event) => pick((e.target as HTMLSelectElement).value)}">
                <option value="" ?selected="${current === ''}">${chromeText('anyValue')}</option>
                ${options.map(option => html`
                    <option value="${option.value}" ?selected="${String(current) === option.value}">${option.label}</option>`)}
            </select>`
    }

    private renderQuickField(field: FormField): TemplateResult {
        const label = this.labelOf(field)
        const control = this.isRangeFilter(field)
            ? html`
                <span class="quick-range">
                    ${this.renderQuickInput(field, `${field.fieldId}_from`, chromeText('rangeFrom'), `${label} — ${chromeText('rangeFrom')}`)}
                    <span class="range-separator" aria-hidden="true">–</span>
                    ${this.renderQuickInput(field, `${field.fieldId}_to`, chromeText('rangeTo'), `${label} — ${chromeText('rangeTo')}`)}
                </span>`
            : this.hasOptions(field) || this.isBooleanFilter(field)
                ? this.renderQuickSelect(field, label)
                : this.renderQuickInput(field, field.fieldId, field.placeholder || '', label)
        return html`
            <div class="quick-field" data-quick-filter="${field.fieldId}">
                <span class="quick-label" aria-hidden="true">${label}</span>
                ${control}
            </div>`
    }

    private renderQuickFilters(): TemplateResult | typeof nothing {
        const quick = this.quickFilters
        if (quick.length === 0) return nothing
        return html`
            <div class="quick-filters" role="group" aria-label="${chromeText('quickFilters')}">
                ${quick.map(field => this.renderQuickField(field))}
                <button class="apply-button quick-search" data-testid="quick-filters-search"
                        @click="${() => {
                            // a value typed but not yet committed (no change event yet) counts too
                            this.renderRoot.querySelectorAll<HTMLInputElement>('input.quick-input')
                                .forEach(input => input.dispatchEvent(new Event('change')))
                            this.requestSearch()
                        }}">${chromeText('search')}</button>
            </div>`
    }

    private renderViewsPanel(): TemplateResult | typeof nothing {
        if (!this.viewsOpened) return nothing
        const views = listSavedViews(this.viewsScope)
        const active = activeView(views, this.snapshotValues())
        const anySet = Object.keys(this.snapshotValues()).length > 0
        return html`
            <div class="panel views-panel">
                <div class="panel-caption">${chromeText('savedViews')}</div>
                ${views.length === 0 ? html`
                    <div class="panel-row views-empty">${chromeText('noSavedViews')}</div>` : nothing}
                ${views.map(view => html`
                    <div class="panel-row view-row ${active?.name === view.name ? 'view-row--active' : ''}"
                         aria-current="${active?.name === view.name ? 'true' : 'false'}" @mousedown="${this.keepFocus}">
                        <span class="view-check" aria-hidden="true">${active?.name === view.name ? '✓' : ''}</span>
                        ${this.renaming === view.name ? html`
                            <input class="view-name-input view-rename-input" type="text" .value="${view.name}"
                                   aria-label="${chromeTextf('renameViewNamed', { name: view.name })}"
                                   @keydown="${(e: KeyboardEvent) => {
                                       if (e.key === 'Enter') { renameView(this.viewsScope, view.name, (e.target as HTMLInputElement).value); this.renaming = undefined }
                                       if (e.key === 'Escape') { e.stopPropagation(); this.renaming = undefined }
                                   }}"/>` : html`
                            <span class="view-name" @click="${() => this.applyView(view)}">${view.name}</span>`}
                        <button class="view-rename" title="${chromeTextf('renameViewNamed', { name: view.name })}"
                                aria-label="${chromeTextf('renameViewNamed', { name: view.name })}"
                                @click="${() => { this.renaming = view.name }}">${icon('vaadin:pencil')}</button>
                        <button class="view-star ${view.isDefault ? 'view-star--on' : ''}"
                                title="${view.isDefault ? chromeText('unsetDefaultView') : chromeText('openWithView')}"
                                aria-label="${view.isDefault ? chromeText('unsetDefaultView') : chromeText('openWithView')}"
                                aria-pressed="${view.isDefault ? 'true' : 'false'}"
                                @click="${() => { setDefaultView(this.viewsScope, view.name); this.requestUpdate() }}">${icon(view.isDefault ? 'vaadin:star' : 'vaadin:star-o')}</button>
                        <button class="chip-remove" aria-label="${chromeTextf('deleteViewNamed', { name: view.name })}"
                                @click="${() => { deleteView(this.viewsScope, view.name); this.requestUpdate() }}">${icon('vaadin:close-small')}</button>
                    </div>`)}
                ${anySet ? html`
                    <div class="panel-input-row" @mousedown="${(e: Event) => e.stopPropagation()}">
                        <input class="view-name-input" type="text" placeholder="${chromeText('saveViewAs')}"
                               @keydown="${(e: KeyboardEvent) => {
                                   if (e.key === 'Enter') this.saveCurrentView(e.target as HTMLInputElement)
                                   if (e.key === 'Escape') { this.viewsOpened = false }
                               }}"/>
                        <button class="apply-button"
                                @click="${(e: Event) => this.saveCurrentView((e.target as HTMLElement).previousElementSibling as HTMLInputElement)}">${chromeText('save')}</button>
                    </div>` : html`
                    <div class="panel-row views-empty">${chromeText('applyFiltersToSaveView')}</div>`}
            </div>`
    }

    private renderPanel(): TemplateResult | typeof nothing {
        if (!this.panelOpened || this.panelFilters.length === 0) return nothing
        if (this.activeFilter) {
            const field = this.activeFilter
            return html`
                <div class="panel">
                    <div class="panel-row panel-header"
                         @mousedown="${this.keepFocus}"
                         @click="${() => { this.activeFilter = undefined }}">
                        <span aria-hidden="true">←</span> ${this.labelOf(field)}
                    </div>
                    ${this.renderActiveFilterWidget(field)}
                </div>`
        }
        const anySet = !!this.state.searchText || this.filters.some(field => this.isSet(field))
        return html`
            <div class="panel">
                <div class="panel-caption">${chromeText('filterBy')}</div>
                ${this.panelFilters.map(field => this.panelRow(html`
                    ${this.labelOf(field)}
                    ${this.isSet(field)
                        ? html`<span class="current-value">${this.conditionDisplay(field)}</span>`
                        : nothing}
                `, () => { this.activeFilter = field }))}
                ${anySet ? this.panelRow(chromeText('clearFilters'), this.clearAllFilters, 'panel-row panel-footer') : nothing}
            </div>`
    }

    render(): TemplateResult {
        // the saved view the current conditions are, named on the views button
        const activeNow = activeView(listSavedViews(this.viewsScope), this.snapshotValues())
        const chips: { fieldId: string, label: string, display: string }[] = []
        if (this.state.searchText) {
            chips.push({ fieldId: 'searchText', label: 'Text', display: String(this.state.searchText) })
        }
        // the reserved id set (?ids=A,B): a removable chip like a declared filter's, unless the
        // listing declares a filter of its own under that name (then that one shows it)
        const ids = this.filters.some(field => field.fieldId === IDS_PARAM) ? undefined : idsChip(this.state[IDS_PARAM])
        if (ids) {
            chips.push({ fieldId: IDS_PARAM, label: ids.label, display: ids.display })
        }
        // a quick filter draws no chip: its value is on screen in its own field
        this.panelFilters.forEach(field => {
            if (this.isSet(field)) {
                chips.push({
                    fieldId: field.fieldId,
                    label: this.labelOf(field),
                    display: this.conditionDisplay(field)
                })
            }
        })
        // A listing with nothing to search (its source takes no text) and no filter to set: the bar
        // was still drawn — a search box with no input that took no typing — so draw none at all.
        // Nor for what the page itself fixes in a list embedded in a record: its header says it.
        if (this.metadata?.searchable === false && this.panelFilters.length === 0 && chips.length === 0
            && (!this.scopeFilters.some(field => this.isSet(field)) || isInsideEmbeddedIsland(this))) {
            return html`${this.renderQuickFilters()}<slot></slot>`
        }
        return html`
            ${this.renderQuickFilters()}
            <div class="smart-search">
                <div class="bar"
                     @click="${(e: Event) => {
                         const bar = e.currentTarget as HTMLElement
                         ;(bar.querySelector('input.free-text') as HTMLInputElement)?.focus()
                         this.openPanel()
                     }}">
                    <svg aria-hidden="true" class="magnifier" width="16" height="16" viewBox="0 0 24 24">
                        <path fill="currentColor" d="M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14z"/>
                    </svg>
                    ${this.scopeFilters.filter(field => this.isSet(field)).map(field => html`
                        <span theme="badge pill" class="chip chip-scope" title="${chromeText('fixedByPage')}">
                            <span class="chip-label">${this.labelOf(field)}:</span> ${this.conditionDisplay(field)}
                        </span>`)}
                    ${chips.map(chip => html`
                        <span theme="badge contrast pill" class="chip">
                            <span class="chip-label">${chip.label}:</span> ${chip.display}
                            <button class="chip-remove" aria-label="${chromeTextf('removeFilterNamed', { name: chip.label })}"
                                    @mousedown="${this.keepFocus}"
                                    @click="${(e: Event) => { e.stopPropagation(); this.removeChip(chip.fieldId) }}">${icon('vaadin:close-small')}</button>
                        </span>`)}
                    ${this.metadata?.searchable !== false ? html`
                        <input class="free-text" type="text" id="searchText"
                               placeholder="${chips.length === 0 ? chromeText('search') : ''}"
                               .value="${this.draftText ?? ''}"
                               @input="${(e: Event) => {
                                   this.draftText = (e.target as HTMLInputElement).value
                                   // open on typing (and on the bar click below) rather than on
                                   // focus: autoFocusOnSearchText would pop the panel on page load
                                   this.openPanel()
                               }}"
                               @keydown="${(e: KeyboardEvent) => {
                                   if (e.key === 'Enter') this.commitText(e.target as HTMLInputElement)
                                   if (e.key === 'Escape') this.closePanel()
                               }}"/>
                    ` : nothing}
                    <button class="views-button ${activeNow ? 'views-button--active' : ''}"
                            title="${activeNow ? chromeTextf('savedViewsActive', { name: activeNow.name }) : chromeText('savedViews')}"
                            aria-label="${activeNow ? chromeTextf('savedViewsActive', { name: activeNow.name }) : chromeText('savedViews')}"
                            @mousedown="${this.keepFocus}"
                            @click="${(e: Event) => {
                                e.stopPropagation()
                                this.closePanel()
                                this.viewsOpened = !this.viewsOpened
                                if (this.viewsOpened) {
                                    this.attachOutsideClick((event: Event) => {
                                        if (!event.composedPath().includes(this)) {
                                            this.viewsOpened = false
                                            this.detachOutsideClick()
                                        }
                                    })
                                }
                            }}">
                        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24">
                            <path fill="currentColor" d="M17 3H7a2 2 0 0 0-2 2v16l7-3 7 3V5a2 2 0 0 0-2-2z"/>
                        </svg>
                        ${activeNow ? html`<span class="views-button-name">${activeNow.name}</span>` : nothing}
                    </button>
                </div>
                ${this.renderPanel()}
                ${this.renderViewsPanel()}
            </div>
            <slot></slot>
        `
    }

    static styles = css`
        ${badge}
        :host {
            width: 100%;
        }
        .smart-search {
            position: relative;
            padding: var(--lumo-space-xs, 0.25rem) 0;
        }
        .bar {
            display: flex;
            align-items: center;
            gap: 0.35rem;
            flex-wrap: wrap;
            /* drawn like a text field: follows the renderer's field tokens (Vaadin's outlined look),
               falling back to the grey-filled bar where they are not set */
            background: var(--vaadin-input-field-background, var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.06)));
            border: var(--vaadin-input-field-border-width, 0px) solid var(--vaadin-input-field-border-color, transparent);
            border-radius: var(--lumo-border-radius-m, 0.25rem);
            padding: 0.3rem 0.6rem;
            cursor: text;
        }
        /* the ring is drawn INSIDE the bar: outside it, the listing had to inset the bar to keep it
           from being clipped, and the bar no longer lined up with the table below */
        .bar:focus-within {
            box-shadow: inset 0 0 0 2px var(--lumo-primary-color-50pct, rgba(0, 100, 200, 0.5));
        }
        .magnifier {
            flex: none;
            opacity: 0.6;
            color: var(--lumo-body-text-color, #1a1a1a);
        }
        .chip {
            display: inline-flex;
            align-items: center;
            gap: 0.3rem;
            white-space: nowrap;
        }
        .chip-scope {
            /* the listing's scope: no remove button, and a distinct, quieter look than a condition */
            padding-inline-end: var(--lumo-space-s, 0.5rem);
            background: var(--lumo-primary-color-10pct, #e6efff);
        }
        .chip-label {
            opacity: 0.7;
        }
        .chip-remove {
            border: none;
            background: transparent;
            cursor: pointer;
            font-size: 0.7rem;
            line-height: 1;
            padding: 0.1rem 0.2rem;
            color: inherit;
            opacity: 0.6;
        }
        .chip-remove:hover {
            opacity: 1;
        }
        .free-text {
            flex: 1 1 8rem;
            min-width: 7rem;
            border: none;
            outline: none;
            background: transparent;
            font: inherit;
            font-size: var(--lumo-font-size-m, 1rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            padding: 0.25rem 0;
        }
        .panel {
            position: absolute;
            top: calc(100% + 4px);
            left: 0;
            min-width: 20rem;
            max-width: 100%;
            background: var(--lumo-base-color, #fff);
            border: 1px solid var(--lumo-contrast-20pct, rgba(0, 0, 0, 0.15));
            border-radius: var(--lumo-border-radius-m, 0.25rem);
            box-shadow: var(--lumo-box-shadow-m, 0 6px 16px rgba(0, 0, 0, 0.15));
            z-index: 200;
            overflow: hidden;
            padding: 0.25rem 0;
        }
        .views-panel {
            left: auto;
            right: 0;
        }
        .views-button {
            margin-left: auto;
            flex-shrink: 0;
            border: none;
            background: none;
            cursor: pointer;
            padding: 0.15rem 0.3rem;
            color: var(--lumo-secondary-text-color, #555);
            line-height: 1;
        }
        .views-button--active {
            display: inline-flex;
            align-items: center;
            gap: 0.3rem;
            color: var(--lumo-primary-text-color, #1676f3);
        }
        .views-button-name {
            font-size: var(--lumo-font-size-s, 0.875rem);
            max-width: 12rem;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .view-check {
            display: inline-block;
            width: 1.1em;
            flex-shrink: 0;
            color: var(--lumo-primary-text-color, #1676f3);
        }
        .view-row--active .view-name {
            font-weight: 600;
        }
        .views-button:hover {
            color: var(--lumo-primary-text-color, #1676f3);
        }
        .view-row {
            display: flex;
            align-items: center;
            gap: 0.4rem;
        }
        .view-name {
            flex: 1 1 auto;
            cursor: pointer;
        }
        .view-star, .view-rename {
            border: none;
            background: none;
            cursor: pointer;
            color: var(--lumo-contrast-40pct, #999);
            padding: 0 0.15rem;
        }
        .view-star--on {
            color: var(--lumo-primary-text-color, #1676f3);
        }
        .views-empty {
            color: var(--lumo-secondary-text-color, #777);
            font-size: var(--lumo-font-size-s, 0.875rem);
            cursor: default;
        }
        .view-name-input {
            flex: 1 1 auto;
        }
        .view-rename {
            color: var(--lumo-contrast-40pct, #999);
        }
        .panel-caption {
            padding: 0.35rem 0.75rem;
            font-size: var(--lumo-font-size-xs, 0.75rem);
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6));
        }
        .panel-row {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            padding: 0.45rem 0.75rem;
            cursor: pointer;
            color: var(--lumo-body-text-color, #1a1a1a);
            font-size: var(--lumo-font-size-s, 0.875rem);
        }
        .panel-row:hover {
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, 0.04));
        }
        .panel-header {
            font-weight: 600;
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.08));
        }
        .panel-footer {
            border-top: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.08));
            color: var(--lumo-primary-text-color, rgb(0, 100, 200));
        }
        .current-value {
            margin-left: auto;
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.55));
            font-size: var(--lumo-font-size-xs, 0.8125rem);
        }
        .panel-input-row {
            display: flex;
            gap: 0.5rem;
            padding: 0.5rem 0.75rem;
        }
        .range-separator {
            align-self: center;
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.55));
        }
        .multi-check {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1rem;
            height: 1rem;
            border: 1px solid var(--lumo-contrast-40pct, rgba(0, 0, 0, 0.35));
            border-radius: 3px;
            font-size: 0.7rem;
            line-height: 1;
            flex: none;
        }
        .multi-check--on {
            background: var(--lumo-primary-color, rgb(0, 100, 200));
            border-color: var(--lumo-primary-color, rgb(0, 100, 200));
            color: var(--lumo-primary-contrast-color, #fff);
        }
        .panel-input-row input {
            flex: 1;
            font: inherit;
            font-size: var(--lumo-font-size-s, 0.875rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            background: var(--lumo-base-color, #fff);
            border: 1px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, 0.3));
            border-radius: var(--lumo-border-radius-s, 4px);
            padding: 0.35rem 0.5rem;
            outline: none;
        }
        .quick-filters {
            display: flex;
            flex-wrap: wrap;
            align-items: flex-end;
            gap: var(--lumo-space-s, 0.5rem) var(--lumo-space-m, 1rem);
            padding: var(--lumo-space-xs, 0.25rem) 0;
        }
        .quick-field {
            display: flex;
            flex-direction: column;
            gap: 0.2rem;
            min-width: 0;
        }
        .quick-label {
            font-size: var(--lumo-font-size-s, 0.875rem);
            font-weight: 500;
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.65));
        }
        .quick-range {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
        }
        .quick-input {
            font: inherit;
            font-size: var(--lumo-font-size-m, 1rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            /* drawn like the renderer's text fields (Lumo's filled look, Aura's outlined one) */
            background: var(--vaadin-input-field-background, var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.06)));
            border: var(--vaadin-input-field-border-width, 0px) solid var(--vaadin-input-field-border-color, transparent);
            border-radius: var(--lumo-border-radius-m, 0.25rem);
            min-height: var(--lumo-size-m, 2.25rem);
            padding: 0 0.6rem;
            box-sizing: border-box;
            min-width: 8rem;
            max-width: 16rem;
            outline: none;
        }
        .quick-input:focus-visible {
            box-shadow: 0 0 0 2px var(--lumo-primary-color-50pct, rgba(0, 100, 200, 0.5));
        }
        .quick-search {
            min-height: var(--lumo-size-m, 2.25rem);
            font-weight: 600;
        }
        .apply-button {
            font: inherit;
            font-size: var(--lumo-font-size-s, 0.875rem);
            background: var(--lumo-primary-color, rgb(0, 100, 200));
            color: var(--lumo-primary-contrast-color, #fff);
            border: 1px solid transparent;
            border-radius: var(--lumo-border-radius-s, 4px);
            padding: 0.35rem 0.75rem;
            cursor: pointer;
        }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-filter-bar': MateuFilterBar
    }
}
