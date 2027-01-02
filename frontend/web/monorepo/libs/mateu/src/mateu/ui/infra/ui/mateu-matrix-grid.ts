import { icon } from '@infra/ui/renderers/neutralIcon.ts'
import { css, html, LitElement, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { live } from 'lit/directives/live.js'
import type MatrixGrid from '@mateu/shared/apiClients/dtos/componentmetadata/MatrixGrid'
import type { MatrixCell, MatrixRow } from '@mateu/shared/apiClients/dtos/componentmetadata/MatrixGrid'
import {
    acceptValue, cellKey, drawnNumber, editorOf, emptySelection, isEditableCell, pasteAnchor, pasteEdits, rowsMatchingFilter, selectClick, selectDrag,
    selectExtend, selectedCount, selectionActionParameters, selectionBarItems, selectionConfirmationMessage, selectionEntries,
    selectionFromEntries, selectToggle, toneByRules, withEdit,
} from './matrixModel'
import type { CellRef, MatrixEdits, MatrixSelection, SelectionBarAction, SelectionEntry, SelectionShape } from './matrixModel'
import { openConfirmDialog } from './confirmDialog'
import { confirmationDialogTexts } from './confirmationTexts'
import type Action from '@mateu/shared/apiClients/dtos/componentmetadata/Action'
import { chromeText, chromeTextf } from './chromeTexts'
import { uiLocale } from './moneyFormat.ts'
import {
    browserStorage, cellActionParameters, drawnEdits, editsByLayer, hasWindow, layerEditsKey, layeredGrid, layersOf,
    readLayerChoice, refOfRow, selectionOfRows, selectionOnDrawnRows, toggleLayer, visibleLayers, settledEdits, windowParameters,
    writeLayerChoice,
} from './matrixLayers'
import type { LayerRef, LayerEdits, WindowDirection } from './matrixLayers'
import { departureOf, lastDeparture } from './echo'
import { refusingGrids } from './matrixRefused'
import type { RefusingGrid } from './matrixRefused'

/**
 * A MATRIX of values (`MatrixGrid` on the wire): rows — metrics or types, grouped in collapsible
 * sections and nested in sub-rows — by columns, typically dates (an availability grid, a month ×
 * day strip, a spreadsheet). A column group (the month) spans its columns; a tone fills a column or
 * a cell and a MARK rings it; a link cell runs `cellActionId`; an editable cell is edited in place
 * (Enter/F2/double click/typing, Enter commits and moves down to the next editable cell, Tab right, Escape cancels) and
 * commits through `editActionId` — or, in `batch` mode, into the host state `<gridId>_edits`.
 * Cells can be selected (`selection`), the selection is written into the host state as
 * `<gridId>_selection` (a seed: never dirty) and the "Selection" bar runs actions on it.
 * With `layers` the user picks the layers shown (a toggle per layer in the toolbar, remembered per
 * grid): the grid drawn is `layeredGrid`'s, whose rows map back to (row, layer); `windowActionId`
 * draws « / » that page the date window.
 * The rules (gestures, editors, paste, tone rules, row filter, layers) are `matrixModel.ts` and
 * `matrixLayers.ts`; this element only draws and wires them. Design-system neutral (Lumo variables with fallbacks).
 */

export type MatrixLine =
    | { kind: 'section', id: string, title: string, header?: string | null, collapsed: boolean }
    | { kind: 'row', row: MatrixRow, sectionId: string, indented: boolean, depth: number, hasChildren: boolean, expanded: boolean }

export interface MatrixLineOptions {
    /** Rows folded by their toggle (ids). */
    collapsedRows?: ReadonlySet<string>
    /** When set (a row filter is typed), only these rows are drawn, unfolded. */
    keep?: ReadonlySet<string> | null
}

/** The lines to paint, given which sections and rows are folded (pure: tested without a DOM). */
export const matrixLinesOf = (grid: MatrixGrid, collapsed: ReadonlySet<string>, options: MatrixLineOptions = {}): MatrixLine[] => {
    const lines: MatrixLine[] = []
    const keep = options.keep ?? null
    const folded = options.collapsedRows ?? new Set<string>()
    for (const section of grid.sections ?? []) {
        const titled = !!section.title
        const rows = section.rows ?? []
        if (keep && !rows.some((r) => keep.has(r.id))) continue
        const isCollapsed = titled && !keep && collapsed.has(section.id)
        if (titled) lines.push({ kind: 'section', id: section.id, title: section.title!, header: section.header, collapsed: isCollapsed })
        if (isCollapsed) continue
        const visit = (row: MatrixRow, depth: number) => {
            if (keep && !keep.has(row.id)) return
            const hasChildren = !!row.children?.length
            const expanded = hasChildren && (!!keep || !folded.has(row.id))
            lines.push({ kind: 'row', row, sectionId: section.id, indented: titled, depth, hasChildren, expanded })
            if (expanded) for (const child of row.children!) visit(child, depth + 1)
        }
        for (const row of rows) visit(row, 0)
    }
    return lines
}

/** The sections that start collapsed. */
export const initiallyCollapsed = (grid: MatrixGrid): Set<string> =>
    new Set((grid.sections ?? []).filter((s) => s.title && s.collapsed).map((s) => s.id))

/** The rows (with children) that start folded. */
export const initiallyCollapsedRows = (grid: MatrixGrid): Set<string> => {
    const out = new Set<string>()
    const visit = (row: MatrixRow) => { if (row.collapsed && row.children?.length) out.add(row.id); (row.children ?? []).forEach(visit) }
    for (const s of grid.sections ?? []) (s.rows ?? []).forEach(visit)
    return out
}

/** The column groups as spans: [{ label, span }] — empty when no column declares a group. */
export const columnGroupsOf = (grid: MatrixGrid): { label: string, span: number }[] => {
    const columns = grid.columns ?? []
    if (!columns.some((c) => c.group)) return []
    const out: { label: string, span: number }[] = []
    for (const c of columns) {
        const label = c.group ?? ''
        const last = out[out.length - 1]
        if (last && last.label === label) last.span++
        else out.push({ label, span: 1 })
    }
    return out
}

const TONES = new Set(['info', 'success', 'warning', 'danger', 'neutral'])
/** The tone of a cell: its own, else its column's (unknown tones ignored). */
export const toneOf = (cellTone?: string | null, columnTone?: string | null): string =>
    (cellTone && TONES.has(cellTone) ? cellTone : columnTone && TONES.has(columnTone) ? columnTone : '')

const ICONS: Record<string, string> = {
    star: '★', lock: '🔒', unlock: '🔓', check: '✓', ok: '✓', warning: '⚠', alert: '⚠', info: 'ⓘ', flag: '⚑',
    close: '✕', cross: '✕', x: '✕', dot: '•', circle: '●', heart: '♥', bolt: '⚡', clock: '⏱',
}
/** A cell icon token as drawn: a glyph of the shared set (`vaadin:lock` is `lock`), else the token itself. */
export const iconGlyph = (token?: string | null): string =>
    (token ? ICONS[token.toLowerCase().replace(/^vaadin:/, '')] ?? token : '')

/** An icon token drawn: the grid's own glyphs first, then the design system's icon of that name. */
const drawnIcon = (token: string) => {
    const glyph = iconGlyph(token)
    return glyph === token && /^[a-z][a-z0-9]*[:-][a-z0-9-]+$/i.test(token) ? icon(token) : glyph
}

/** The accessible name of a data cell (the drawing contract). */
export const cellName = (rowLabel: string, columnLabel: string, value: string, tooltip?: string | null, changed = false): string =>
    `${rowLabel}, ${columnLabel}: ${value}${tooltip ? `, ${tooltip}` : ''}${changed ? `, ${chromeText('matrixChanged')}` : ''}`

/**
 * The height of the scroller: the room left in the window under the grid's top, so a long matrix uses
 * the page instead of a fixed box. A grid that starts too low to get a useful height that way (a
 * second grid, one far down a form) takes a page-sized box to scroll to.
 */
export const scrollerHeight = (top: number, below: number, viewport: number, min = 320): number => {
    const room = Math.floor(viewport - top - below)
    return room >= min ? room : Math.max(min, Math.min(576, Math.floor(viewport - below - 96)))
}

/** A heading of several words keeps a readable width instead of one word per line. */
const isLongHeading = (label: string): boolean => label.length > 12

/** From this many columns on the grid is a calendar: it spans the page and its days are drawn tight. */
const DENSE_COLUMNS = 13

/** "M 17" over a calendar is drawn as M above 17: all the headings that way, or none. */
export const stacksHeadings = (labels: string[]): boolean =>
    labels.length >= DENSE_COLUMNS && labels.every((l) => l.length <= 12 && /^\S+ \S+$/.test(l))

/** What a cell's edit is compared with when its value was sent since the grid was drawn: nothing typed equals it. */
const UNKNOWN = '\u0000'

interface Editing {
    rowId: string, columnIndex: number, draft: string, invalid: boolean, typed: boolean
    /** The value the cell showed when the editor opened. */
    opened: string
    /** Something was typed in the editor. */
    touched?: boolean
    /** The focus is elsewhere, with a refused value still in the editor. */
    left?: boolean
    /** What is typed is no number yet ("-", "1e"): the input gives an empty value for it, which is not an emptied cell. */
    unreadable?: boolean
}

@customElement('mateu-matrix-grid')
export class MateuMatrixGrid extends LitElement implements RefusingGrid {

    @property({ attribute: false }) grid: MatrixGrid | undefined
    /** The client-side component id: names the host state keys `<id>_selection` / `<id>_edits`. */
    @property({ attribute: false }) gridId: string | undefined
    /** The HOST's state (batch edits and selection live there). */
    @property({ attribute: false }) state: Record<string, unknown> | undefined
    @state() collapsed = new Set<string>()
    @state() collapsedRows = new Set<string>()
    @state() editing: Editing | undefined
    @state() selection: MatrixSelection = emptySelection()
    @state() focusCell: CellRef | undefined
    @state() filterText = ''
    /** Batch edits when no host state is bound (a grid outside a mateu-component). */
    @state() localEdits: MatrixEdits = {}
    /** The layers shown (ids, declared order); empty when the grid has no layers. */
    @state() visibleLayerIds: string[] = []
    /** Per-layer batch edits when no host state is bound, by state key. */
    @state() localLayerEdits: Record<string, LayerEdits> = {}
    /** The grid as drawn for the layers shown, and its rows mapped back to (row, layer). */
    private drawn: MatrixGrid | undefined
    private refs: Record<string, LayerRef> = {}
    private seenGrid: MatrixGrid | undefined
    /** The last request that had left when this grid came, and the edits sent since then (by state key): their cells
     *  may hold on the server something else than the grid shows, so typing the shown value again is an edit too. */
    private drawnAt = 0
    private sentSince: Record<string, LayerEdits> = {}
    private dragFrom: CellRef | undefined
    private shape: SelectionShape = { rows: [], columns: [] }
    private visibleRows: MatrixRow[] = []
    private focusAfterRender = false
    private readonly stopDrag = () => this.endDrag()
    private readonly fit = () => { this.fitHeight(); this.hideCut() }

    /**
     * A column half under the fixed ones shows the end of its figures: a 12 read as a 2. The scroll
     * comes to rest at a column's edge (scroll-snap), except at the very end; while a column is cut,
     * its figures are not drawn at all.
     */
    private readonly hideCut = () => {
        const scroller = this.renderRoot?.querySelector?.('.scroller') as HTMLElement | null
        if (!scroller) return
        const fixed = Array.from(scroller.querySelectorAll<HTMLElement>('thead .corner, thead .attr'))
            .filter(h => getComputedStyle(h).position === 'sticky')
        if (!fixed.length) return
        const rtl = getComputedStyle(scroller).direction === 'rtl'
        const edge = rtl ? Math.min(...fixed.map(h => h.getBoundingClientRect().left)) : Math.max(...fixed.map(h => h.getBoundingClientRect().right))
        const from = scroller.getBoundingClientRect()
        scroller.style.scrollPaddingInlineStart = `${Math.max(0, Math.round(rtl ? from.right - edge : edge - from.left))}px`
        const cut = Array.from(scroller.querySelectorAll<HTMLElement>('thead th.col')).findIndex((h) => {
            const { left, right } = h.getBoundingClientRect()
            return left < edge - 1 && right > edge + 1
        })
        // an attribute and not a class: the class of a cell is the template's
        scroller.querySelectorAll('[data-cut]').forEach(cell => cell.removeAttribute('data-cut'))
        if (cut < 0) return
        scroller.querySelectorAll('thead th.col')[cut]?.setAttribute('data-cut', '')
        scroller.querySelectorAll(`td[data-c="${cut}"]`).forEach(cell => cell.setAttribute('data-cut', ''))
    }
    private resizes: ResizeObserver | undefined

    connectedCallback() {
        super.connectedCallback()
        refusingGrids.add(this)
        window.addEventListener('pointerup', this.stopDrag)
        window.addEventListener('resize', this.fit)
        if (typeof ResizeObserver !== 'undefined') {
            this.resizes = new ResizeObserver(this.fit)
            this.resizes.observe(this)
        }
    }

    disconnectedCallback() {
        refusingGrids.delete(this)
        window.removeEventListener('pointerup', this.stopDrag)
        window.removeEventListener('resize', this.fit)
        this.resizes?.disconnect()
        super.disconnectedCallback()
    }

    /** Where the scroller starts on the page with everything scrolled to the top. */
    private pageTop(scroller: Element): number {
        let top = scroller.getBoundingClientRect().top + window.scrollY
        let node: Node | null = this.assignedSlot ?? this.parentNode
        while (node) {
            if (node instanceof Element && node !== document.scrollingElement && node.scrollTop) top += node.scrollTop
            node = node instanceof ShadowRoot ? node.host : (node instanceof Element ? node.assignedSlot : null) ?? node.parentNode
        }
        return top
    }

    private fitHeight() {
        const scroller = this.renderRoot?.querySelector('.scroller') as HTMLElement | null
        if (!scroller) return
        const legend = this.renderRoot.querySelector('.legend') as HTMLElement | null
        // the Selection bar keeps its place reserved, so picking cells never moves the grid
        const below = 24 + (legend ? legend.offsetHeight + 8 : 0) + (this.selecting ? 48 : 0)
        const next = `${scrollerHeight(this.pageTop(scroller), below, window.innerHeight)}px`
        if (scroller.style.maxHeight !== next) scroller.style.maxHeight = next
    }

    willUpdate(changed: Map<string, unknown>) {
        // a NEW grid from the server keeps what the user folded and selected; the first one takes its defaults
        const first = changed.has('grid') && this.grid && !this.seenGrid
        if (changed.has('grid') && this.grid) {
            // the user's choice outlives a new grid from the server (a paged window): only ids it still declares
            const layers = layersOf(this.grid)
            this.visibleLayerIds = visibleLayers(layers, first ? readLayerChoice(browserStorage(), this.gridId ?? 'matrix') : this.visibleLayerIds)
        }
        if ((changed.has('grid') || changed.has('visibleLayerIds')) && this.grid) {
            const view = layeredGrid(this.grid, this.visibleLayerIds)
            this.drawn = view.grid
            this.refs = view.refs
        }
        if (first && this.grid) {
            this.collapsed = initiallyCollapsed(this.grid)
            this.collapsedRows = initiallyCollapsedRows(this.drawn ?? this.grid)
            const stored = this.state?.[this.key('selection')]
            if (stored) this.selection = selectionFromEntries(this.layered ? selectionOnDrawnRows(this.refs, stored) : stored)
        }
        if (changed.has('grid')) {
            this.seenGrid = this.grid
            this.drawnAt = lastDeparture()
            this.sentSince = {}
            // what is being typed goes on, if its cell is still there (the answer to a save, a refresh)
            if (this.editing && !this.stillEditable(this.editing, changed.get('grid') as MatrixGrid | undefined)) this.editing = undefined
        }
        this.toggleAttribute('has-attributes', !!this.grid?.attributeColumns?.length)
        this.toggleAttribute('selecting', this.selecting)
        this.toggleAttribute('dense', (this.grid?.columns?.length ?? 0) >= DENSE_COLUMNS)
    }

    // ── state keys ───────────────────────────────────────────────────────────────────────────

    private key(suffix: 'selection' | 'edits') { return `${this.gridId ?? 'matrix'}_${suffix}` }
    private get mode() { return this.grid?.selection ?? 'none' }
    private get selecting() { const m = this.mode; return m === 'cell' || m === 'range' || m === 'rowRange' }
    private get batch() { return this.grid?.editMode === 'batch' }
    /** Whether the grid is drawn by layers (it declares some). */
    private get layered() { return Object.keys(this.refs).length > 0 }

    private stateValue(key: string): unknown {
        return this.state ? this.state[key] : this.localLayerEdits[key]
    }

    private get edits(): MatrixEdits {
        if (!this.batch) return {}
        if (this.layered) return drawnEdits(this.refs, (k) => this.stateValue(k), this.gridId ?? 'matrix')
        if (!this.state) return this.localEdits
        const e = this.state[this.key('edits')]
        return e && typeof e === 'object' ? e as MatrixEdits : {}
    }

    private drawnRow(rowId: string): MatrixRow | undefined {
        const find = (rows: MatrixRow[]): MatrixRow | undefined => {
            for (const row of rows) {
                const found = row.id === rowId ? row : find(row.children ?? [])
                if (found) return found
            }
            return undefined
        }
        return find((this.drawn?.sections ?? []).flatMap((s) => s.rows ?? []))
    }

    private stillEditable(editing: Editing, before: MatrixGrid | undefined): boolean {
        const column = this.grid?.columns?.[editing.columnIndex]
        if (!column || column.id !== before?.columns?.[editing.columnIndex]?.id || (!this.batch && !this.grid?.editActionId)) return false
        const row = this.drawnRow(editing.rowId)
        return !!row && isEditableCell([row], this.grid!.columns!, 0, editing.columnIndex)
    }

    /** A grid drawn again: the edits it now shows have nothing left to save (not a change of the user's: a seed). */
    private settleEdits() {
        if (!this.batch) return
        const gridId = this.gridId ?? 'matrix'
        const plain = this.key('edits')
        const stateOf = (key: string) => (!this.state && key === plain ? this.localEdits : this.stateValue(key))
        for (const [key, value] of Object.entries(settledEdits(this.grid!, gridId, stateOf))) {
            if (!this.state && key === plain) this.localEdits = value
            else if (!this.state) this.localLayerEdits = { ...this.localLayerEdits, [key]: value }
            this.dispatchEvent(new CustomEvent('value-changed', {
                detail: { fieldId: key, value, seed: true, replace: true },
                bubbles: true,
                composed: true,
            }))
        }
    }

    /** The value an edit of the cell is compared with: the one shown, unless another one was sent since it was drawn. */
    private originalOf(row: MatrixRow, columnIndex: number): string {
        const ref = refOfRow(this.refs, row.id)
        const key = ref.layerId ? layerEditsKey(this.gridId ?? 'matrix', ref.layerId) : this.key('edits')
        const pending = this.stateValue(key)
        if (departureOf(pending) > this.drawnAt) {
            const sent = { ...this.sentSince[key] }
            for (const [rowId, columns] of Object.entries(pending as LayerEdits)) sent[rowId] = { ...sent[rowId], ...columns }
            this.sentSince[key] = sent
        }
        const columnId = this.grid!.columns![columnIndex].id
        return columnId in (this.sentSince[key]?.[ref.rowId] ?? {}) ? UNKNOWN : row.cells?.[columnIndex]?.value ?? ''
    }

    private writeEdits(next: MatrixEdits) {
        if (this.layered) {
            // each layer's edits travel under a key of their own: <gridId>_edits_<layerId>
            const current = drawnEdits(this.refs, (k) => this.stateValue(k), this.gridId ?? 'matrix')
            const before = editsByLayer(this.refs, current)
            for (const [layerId, edits] of Object.entries(editsByLayer(this.refs, next))) {
                if (JSON.stringify(edits) === JSON.stringify(before[layerId])) continue
                const key = layerEditsKey(this.gridId ?? 'matrix', layerId)
                // edits of rows not drawn now (filtered out) stay as they were
                const stored = this.stateValue(key)
                const merged = { ...(stored && typeof stored === 'object' ? stored as LayerEdits : {}) }
                for (const rowId of Object.keys(before[layerId] ?? {})) delete merged[rowId]
                Object.assign(merged, edits)
                if (!this.state) this.localLayerEdits = { ...this.localLayerEdits, [key]: merged }
                this.dispatchEvent(new CustomEvent('value-changed', {
                    detail: { fieldId: key, value: merged },
                    bubbles: true,
                    composed: true,
                }))
            }
            return
        }
        if (!this.state) this.localEdits = next
        this.dispatchEvent(new CustomEvent('value-changed', {
            detail: { fieldId: this.key('edits'), value: next },
            bubbles: true,
            composed: true,
        }))
    }

    // ── layers and window ────────────────────────────────────────────────────────────────────

    private toggleLayerShown(layerId: string) {
        const next = toggleLayer(layersOf(this.grid), this.visibleLayerIds, layerId)
        if (next === this.visibleLayerIds || this.holdsRefusedValue()) return
        this.visibleLayerIds = next
        this.editing = undefined
        writeLayerChoice(browserStorage(), this.gridId ?? 'matrix', next)
    }

    private page(direction: WindowDirection) {
        if (this.grid?.windowActionId) this.runAction(this.grid.windowActionId, windowParameters(this.grid, direction))
    }

    // ── selection ────────────────────────────────────────────────────────────────────────────

    private setSelection(next: MatrixSelection, notify = true) {
        this.selection = next
        if (notify) this.publishSelection()
    }

    private publishSelection() {
        const entries = this.entries()
        this.dispatchEvent(new CustomEvent('value-changed', {
            detail: { fieldId: this.key('selection'), value: entries, seed: true, replace: true },
            bubbles: true,
            composed: true,
        }))
        // it does not hold the page: held, the second press of a double click was lost and no cell opened
        if (this.grid?.selectionActionId) this.runAction(this.grid.selectionActionId, { _selection: entries }, true)
    }

    /** The selection over the rows drawn. */
    private drawnEntries(): SelectionEntry[] { return selectionEntries(this.shape, this.selection) }

    /** The selection as it travels: real row ids (a layered grid's sub-rows merge into their row). */
    private entries(): SelectionEntry[] {
        const drawn = this.drawnEntries()
        return this.layered ? selectionOfRows(this.refs, drawn) : drawn
    }

    private endDrag() {
        if (!this.dragFrom) return
        this.dragFrom = undefined
        this.publishSelection()
    }

    private onPointerDown(e: PointerEvent, cell: CellRef) {
        if (!this.selecting || e.button > 0) return
        if (e.shiftKey) this.setSelection(selectExtend(this.shape, this.mode, this.selection, cell))
        else if (e.ctrlKey || e.metaKey) this.setSelection(selectToggle(this.shape, this.mode, this.selection, cell))
        else {
            this.dragFrom = cell
            this.selection = selectClick(this.shape, this.mode, this.selection, cell)
        }
    }

    private onPointerEnter(cell: CellRef) {
        if (!this.dragFrom) return
        this.selection = selectDrag(this.shape, this.mode, this.selection, this.dragFrom, cell)
    }

    private clearSelection() { this.setSelection(emptySelection()) }

    // ── actions ──────────────────────────────────────────────────────────────────────────────

    private runAction(actionId: string, parameters: Record<string, unknown>, background?: boolean) {
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId, parameters, ...(background ? { background } : {}) },
            bubbles: true,
            composed: true,
        }))
    }

    private dispatch(actionId: string, rowId: string, columnIndex: number, value: string) {
        const column = this.grid?.columns?.[columnIndex]
        this.runAction(actionId, cellActionParameters(this.refs, rowId, column?.id, value))
    }

    // ── folding ──────────────────────────────────────────────────────────────────────────────

    private toggle(id: string) {
        const next = new Set(this.collapsed)
        if (next.has(id)) next.delete(id); else next.add(id)
        this.collapsed = next
    }

    private toggleRow(id: string) {
        const next = new Set(this.collapsedRows)
        if (next.has(id)) next.delete(id); else next.add(id)
        this.collapsedRows = next
    }

    // ── editing ──────────────────────────────────────────────────────────────────────────────

    private canEdit(rowIndex: number, columnIndex: number) {
        const grid = this.grid!
        if (!grid.editActionId && !this.batch) return false
        return isEditableCell(this.visibleRows, grid.columns ?? [], rowIndex, columnIndex)
    }

    private displayed(row: MatrixRow, columnIndex: number, edits = this.edits): string {
        const column = this.grid?.columns?.[columnIndex]
        const edited = column ? edits[row.id]?.[column.id] : undefined
        return edited ?? row.cells?.[columnIndex]?.value ?? ''
    }

    private startEdit(row: MatrixRow, columnIndex: number, typed?: string) {
        if (this.holdsRefusedValue()) return
        const shown = this.displayed(row, columnIndex)
        const editor = editorOf(row, this.grid!.columns![columnIndex])
        // a number written with more than its digits («120.00 €») is not text to correct: the editor opens empty
        const readable = acceptValue({ type: editor?.type }, shown).ok
        this.editing = { rowId: row.id, columnIndex, draft: typed ?? (readable ? shown : ''), invalid: false, typed: typed !== undefined, opened: shown }
    }

    /** Batch mode: whether the open editor has a value its cell refuses; it says why and takes the focus back. */
    holdsRefusedValue(): boolean {
        const editing = this.editing
        const row = editing && this.batch ? this.drawnRow(editing.rowId) : undefined
        if (!editing || !row || this.unchanged(editing, editing.draft)) return false
        if (!editing.unreadable && acceptValue(editorOf(row, this.grid!.columns![editing.columnIndex]), editing.draft).ok) return false
        // folded or filtered out meanwhile: its row comes back
        if (!this.visibleRows.some((r) => r.id === row.id)) {
            this.filterText = ''
            this.collapsed = new Set()
            this.collapsedRows = new Set()
        }
        this.editing = { ...editing, invalid: true, left: false }
        return true
    }

    /** Whether the editor still has the value it opened with (one a number input cannot show reads as empty). */
    private unchanged(editing: Editing, raw: string): boolean {
        return !editing.unreadable && (raw === editing.opened || (raw === '' && !editing.touched))
    }

    refusedCell(): string {
        const { rowId, columnIndex } = this.editing!
        const column = this.grid!.columns![columnIndex]
        return `${this.drawnRow(rowId)?.label ?? ''}, ${column.label ?? column.id}: ${this.refusal()}`
    }

    /** Why the open editor refuses its value. */
    private refusal(): string {
        const { rowId, columnIndex, draft, unreadable } = this.editing!
        const row = this.drawnRow(rowId)
        const { type, min, max } = (row && editorOf(row, this.grid!.columns![columnIndex])) ?? {}
        const readable = !unreadable && acceptValue({ type }, draft).ok
        const reason = !readable ? chromeText(type === 'integer' ? 'matrixInvalidInteger' : 'matrixInvalidValue')
            : min != null && max != null ? chromeTextf('matrixInvalidRange', { min, max })
            : min != null ? chromeTextf('matrixInvalidMin', { min })
            : max != null ? chromeTextf('matrixInvalidMax', { max }) : chromeText('matrixInvalidValue')
        return `${reason}. ${chromeText('matrixInvalidDiscard')}`
    }

    /** Commits the open editor; false (editor kept open, aria-invalid) when the editor refuses the value. */
    private commit(row: MatrixRow, columnIndex: number, raw: string): boolean {
        if (!this.editing) return true
        // opened and left as it was: nothing to save nor to refuse, whatever the stored value is
        if (this.unchanged(this.editing, raw)) { this.editing = undefined; return true }
        const grid = this.grid!
        const column = grid.columns![columnIndex]
        const accepted = this.editing.unreadable ? { ok: false, value: '' } : acceptValue(editorOf(row, column), raw)
        if (!accepted.ok) { this.editing = { ...this.editing, draft: raw, invalid: true }; return false }
        this.editing = undefined
        const original = row.cells?.[columnIndex]?.value ?? ''
        if (this.batch) {
            const next = withEdit(this.edits, row.id, column.id, accepted.value, this.originalOf(row, columnIndex))
            if (JSON.stringify(next) !== JSON.stringify(this.edits)) this.writeEdits(next)
        } else if (accepted.value !== original && grid.editActionId) {
            this.dispatch(grid.editActionId, row.id, columnIndex, accepted.value)
        }
        return true
    }

    private onEditorKey(e: KeyboardEvent, row: MatrixRow, rowIndex: number, columnIndex: number) {
        const input = e.target as HTMLInputElement
        if (e.key === 'Enter') {
            e.preventDefault()
            if (this.commit(row, columnIndex, input.value)) this.moveFocus(this.nextEditableRow(rowIndex, columnIndex), columnIndex)
        } else if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault()
            if (this.commit(row, columnIndex, input.value)) this.moveFocus(rowIndex, columnIndex + 1)
        } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            this.editing = undefined
            this.moveFocus(rowIndex, columnIndex)
        }
        e.stopPropagation()
    }

    private onEditorBlur(row: MatrixRow, columnIndex: number, input: HTMLInputElement) {
        if (!this.editing || this.editing.rowId !== row.id || this.editing.columnIndex !== columnIndex) return
        if (this.commit(row, columnIndex, input.value)) return
        // A refused value left behind: cell by cell it is cancelled. In a batch it stays, with its message, and the
        // page's Save waits for it — cancelled, the save would go without it and say it went well. Escape cancels it.
        this.editing = this.batch ? { ...this.editing, left: true } : undefined
    }

    private onPaste(e: ClipboardEvent) {
        if (!this.batch || this.editing) return
        const text = e.clipboardData?.getData('text/plain') ?? (e.clipboardData as unknown as { getData?: (t: string) => string })?.getData?.('text') ?? ''
        if (!text) return
        const anchor = pasteAnchor(this.drawnEntries(), this.focusCell)
        if (!anchor) return
        e.preventDefault()
        const columns = this.grid!.columns ?? []
        const next = pasteEdits(this.visibleRows, columns, anchor, text, this.edits,
            (r, c) => this.originalOf(this.visibleRows[r], c))
        if (JSON.stringify(next) !== JSON.stringify(this.edits)) this.writeEdits(next)
    }

    // ── keyboard ─────────────────────────────────────────────────────────────────────────────

    private moveFocus(rowIndex: number, columnIndex: number) {
        const columns = this.grid?.columns ?? []
        const r = Math.max(0, Math.min(rowIndex, this.visibleRows.length - 1))
        const c = Math.max(0, Math.min(columnIndex, columns.length - 1))
        const row = this.visibleRows[r], column = columns[c]
        if (!row || !column) return
        this.focusCell = { rowId: row.id, columnId: column.id }
        this.focusAfterRender = true
    }

    /** The next row whose cell in this column can be edited (a layer only read is passed over); the same row when there is none. */
    private nextEditableRow(rowIndex: number, columnIndex: number): number {
        for (let r = rowIndex + 1; r < this.visibleRows.length; r++) if (this.canEdit(r, columnIndex)) return r
        return rowIndex
    }

    private onCellKey(e: KeyboardEvent, row: MatrixRow, rowIndex: number, columnIndex: number) {
        const grid = this.grid!
        const column = grid.columns![columnIndex]
        const ref = { rowId: row.id, columnId: column.id }
        const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
        const move = moves[e.key]
        if (move) {
            e.preventDefault()
            const r = Math.max(0, Math.min(rowIndex + move[0], this.visibleRows.length - 1))
            const c = Math.max(0, Math.min(columnIndex + move[1], grid.columns!.length - 1))
            this.moveFocus(r, c)
            if (e.shiftKey && this.selecting && this.focusCell) this.setSelection(selectExtend(this.shape, this.mode, this.selection, this.focusCell))
            return
        }
        if (e.key === ' ' && this.selecting) {
            e.preventDefault()
            this.setSelection((e.ctrlKey || e.metaKey ? selectToggle : selectClick)(this.shape, this.mode, this.selection, ref))
            return
        }
        if (e.key === 'Escape' && this.selecting && this.selection.cells.size) {
            e.preventDefault()
            this.clearSelection()
            return
        }
        const editable = this.canEdit(rowIndex, columnIndex)
        if ((e.key === 'Enter' || e.key === 'F2') && editable) {
            e.preventDefault()
            this.startEdit(row, columnIndex)
            return
        }
        if (e.key === 'Enter' && row.cells?.[columnIndex]?.link && grid.cellActionId) {
            e.preventDefault()
            this.dispatch(grid.cellActionId, row.id, columnIndex, row.cells[columnIndex].value ?? '')
            return
        }
        // typing on a focused editable cell starts the edit with that character
        if (editable && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const type = editorOf(row, column)?.type
            if ((type === 'integer' || type === 'number') && !/\d/.test(e.key)) {
                // A number input cannot be given a lone sign or separator, only have it typed: the editor opens empty
                // and focused before this key is, and the browser types it there. Nothing else starts a number.
                if (!/[-+.,]/.test(e.key)) return
                this.startEdit(row, columnIndex, '')
                this.performUpdate()
                return
            }
            e.preventDefault()
            this.startEdit(row, columnIndex, e.key)
        }
    }

    updated(changed: Map<string, unknown>) {
        if (changed.has('grid') && this.grid) this.settleEdits()
        this.fit()
        const input = this.renderRoot.querySelector('td.editing input') as HTMLInputElement | null
        if (input && !this.editing?.left) {
            if (this.shadowRoot?.activeElement !== input) input.focus()
            // a cell that has just opened its editor: the old value is selected, so typing replaces it
            // (a spreadsheet's edit — "4" then "25" is 25, not 425); one opened by typing keeps the caret
            // after the typed character; later renders leave the caret alone
            if (changed.has('editing') && changed.get('editing') === undefined) {
                try { if (this.editing?.typed) input.setSelectionRange(input.value.length, input.value.length); else input.select() } catch { /* number inputs have no caret API */ }
            }
            return
        }
        if (this.focusAfterRender && this.focusCell) {
            this.focusAfterRender = false
            const r = this.visibleRows.findIndex((row) => row.id === this.focusCell!.rowId)
            const c = (this.grid?.columns ?? []).findIndex((col) => col.id === this.focusCell!.columnId)
            const td = this.renderRoot.querySelector(`td[data-r="${r}"][data-c="${c}"]`) as HTMLElement | null
            td?.focus()
        }
    }

    // ── drawing ──────────────────────────────────────────────────────────────────────────────

    private renderEditor(row: MatrixRow, rowIndex: number, columnIndex: number, name: string, tone: string, mark: string) {
        const grid = this.grid!
        const column = grid.columns![columnIndex]
        const editor = editorOf(row, column)
        const numeric = editor?.type === 'integer' || editor?.type === 'number'
        // a phone's number pads have no minus sign: only where none can be needed
        const keypad = numeric && (editor?.min ?? -1) >= 0 ? (editor?.type === 'integer' ? 'numeric' : 'decimal') : undefined
        const editing = this.editing!
        return html`<td class="cell ${tone} ${mark} editing" role="gridcell" aria-label="${name}" data-r="${rowIndex}" data-c="${columnIndex}">
            <!-- text, not a number input: a browser drops what it does not take as it is typed, so 12,5 became 125 -->
            <input type="text" inputmode="${keypad ?? nothing}" aria-label="${name}" .value="${live(editing.draft)}"
                aria-invalid="${editing.invalid ? 'true' : 'false'}"
                title="${editing.invalid ? this.refusal() : nothing}"
                aria-describedby="${editing.invalid ? 'refusal' : nothing}"
                @focus="${() => { if (this.editing?.left) this.editing = { ...this.editing, left: false } }}"
                @input="${(e: Event) => { this.editing = { ...this.editing!, draft: (e.target as HTMLInputElement).value, touched: true, unreadable: !!(e.target as HTMLInputElement).validity?.badInput, invalid: false } }}"
                @keydown="${(e: KeyboardEvent) => this.onEditorKey(e, row, rowIndex, columnIndex)}"
                @blur="${(e: Event) => this.onEditorBlur(row, columnIndex, e.target as HTMLInputElement)}" /></td>`
    }

    private renderCell(row: MatrixRow, rowIndex: number, columnIndex: number, firstFocusable: CellRef | undefined, edits: MatrixEdits) {
        const grid = this.grid!
        const cell: MatrixCell = row.cells?.[columnIndex] ?? {}
        const column = grid.columns![columnIndex]
        const ref = { rowId: row.id, columnId: column.id }
        const key = cellKey(row.id, column.id)
        const isEditing = this.editing && this.editing.rowId === row.id && this.editing.columnIndex === columnIndex
        const changed = !!edits[row.id] && column.id in edits[row.id]
        const value = cell.disabled ? '' : (isEditing ? this.editing!.draft : this.displayed(row, columnIndex, edits))
        const ruleTone = cell.disabled ? '' : toneByRules(grid.toneRules, value, refOfRow(this.refs, row.id).rowId, column.id, '')
        const tone = toneOf(ruleTone || cell.tone, column.tone)
        const mark = !cell.disabled && cell.mark && TONES.has(cell.mark) ? `mark-${cell.mark}` : ''
        const drawn = isEditing ? value : drawnNumber(value, editorOf(row, column), uiLocale())
        const name = cellName(row.label ?? '', column.label ?? column.id, drawn, cell.tooltip, changed)
        if (isEditing) return this.renderEditor(row, rowIndex, columnIndex, name, tone, mark)
        const editable = !cell.disabled && this.canEdit(rowIndex, columnIndex)
        const past = !!(cell.past || column.past)
        const selected = this.selection.cells.has(key)
        const focused = this.focusCell ? this.focusCell.rowId === row.id && this.focusCell.columnId === column.id
            : firstFocusable?.rowId === row.id && firstFocusable.columnId === column.id
        // with selection on, every cell is reachable (roving tab stop); without it Tab stops at the editable
        // cells, and the arrows also reach the others of a grid that is edited
        const edited = !!grid.editActionId || this.batch
        const tabindex = this.selecting ? (focused ? '0' : '-1') : (editable ? '0' : edited ? '-1' : nothing)
        const classes = ['cell', tone, mark, editable ? 'editable' : '', past ? 'past' : '', cell.disabled ? 'disabled' : '',
            selected ? 'selected' : '', changed ? 'changed' : '', cell.icon && !value ? 'icon-only' : ''].filter(Boolean).join(' ')
        const icon = !cell.disabled && cell.icon ? html`<span class="icon" aria-hidden="true">${drawnIcon(cell.icon)}</span>` : nothing
        const content = cell.link && grid.cellActionId && !cell.disabled
            ? html`<button class="link" type="button" tabindex="${this.selecting ? '-1' : nothing}" aria-label="${name}"
                @click="${() => this.dispatch(grid.cellActionId!, row.id, columnIndex, cell.value ?? '')}">${icon}${drawn}</button>`
            : html`${icon}<span class="value">${drawn}</span>`
        return html`<td class="${classes}" role="gridcell" data-r="${rowIndex}" data-c="${columnIndex}"
            tabindex="${tabindex}"
            aria-label="${name}"
            aria-selected="${this.selecting ? (selected ? 'true' : 'false') : nothing}"
            aria-disabled="${cell.disabled ? 'true' : nothing}"
            aria-readonly="${grid.editActionId || this.batch ? (editable ? 'false' : 'true') : nothing}"
            title="${cell.tooltip ?? nothing}"
            @focusin="${() => { this.focusCell = ref }}"
            @pointerdown="${(e: PointerEvent) => this.onPointerDown(e, ref)}"
            @pointerenter="${() => this.onPointerEnter(ref)}"
            @dblclick="${editable ? () => this.startEdit(row, columnIndex) : nothing}"
            @keydown="${(e: KeyboardEvent) => this.onCellKey(e, row, rowIndex, columnIndex)}">${content}</td>`
    }

    /** A row's heading: a layer sub-row names its row once (on the first) and its layer on each. */
    private rowLabel(row: MatrixRow) {
        if (!row.layerLabel) return row.label
        return row.layerFirst
            ? html`<span class="row-name">${row.rowLabel}</span> <span class="layer-label">${row.layerLabel}</span>`
            : html`<span class="layer-label">${row.layerLabel}</span>`
    }

    /** The layer toggles and the « / » of the date window, over the grid. */
    private renderToolbar() {
        const grid = this.grid!
        const layers = layersOf(grid)
        const window = hasWindow(grid)
        if (layers.length < 2 && !window) return nothing
        return html`<div class="toolbar">
            ${layers.length >= 2 ? html`<div class="layers" role="group" aria-label="${chromeText('matrixLayers')}">
                <span class="toolbar-label" aria-hidden="true">${chromeText('matrixLayers')}</span>
                ${layers.map((l) => {
                    const on = this.visibleLayerIds.includes(l.id)
                    const last = on && this.visibleLayerIds.length === 1
                    return html`<button type="button" class="layer-toggle ${on ? 'on' : ''}" aria-pressed="${on ? 'true' : 'false'}"
                        aria-disabled="${last ? 'true' : nothing}" data-layer="${l.id}"
                        @click="${() => this.toggleLayerShown(l.id)}">${on ? html`<span class="check" aria-hidden="true">✓</span>` : nothing}${l.label || l.id}</button>`
                })}
            </div>` : nothing}
            ${window ? html`<div class="window" role="group" aria-label="${grid.windowLabel ?? chromeText('matrixGrid')}">
                <button type="button" class="window-prev" aria-label="${chromeText('matrixPreviousWindow')}" title="${chromeText('matrixPreviousWindow')}"
                    @click="${() => this.page('previous')}">«</button>
                ${grid.windowLabel ? html`<span class="window-label" aria-live="polite">${grid.windowLabel}</span>` : nothing}
                <button type="button" class="window-next" aria-label="${chromeText('matrixNextWindow')}" title="${chromeText('matrixNextWindow')}"
                    @click="${() => this.page('next')}">»</button>
            </div>` : nothing}
        </div>`
    }

    private renderSelectionBar() {
        if (!this.selecting) return nothing
        const entries = this.entries()
        const count = selectedCount(entries)
        if (!count) return nothing
        return html`<div class="selection-bar" role="toolbar" aria-label="${chromeText('matrixSelection')}">
            <span class="count">${chromeTextf('matrixSelectedCount', { count })}</span>
            ${selectionBarItems(this.grid?.selectionActions as SelectionBarAction[] | undefined).map((item) => item.kind === 'action'
                ? html`<button type="button" class="bar-action"
                    @click="${() => this.runSelectionAction(item.action, entries)}">${this.barLabel(item.action)}</button>`
                : this.renderBarGroup(item.label, item.actions, entries))}
            <button type="button" class="bar-clear" @click="${() => this.clearSelection()}">${chromeText('matrixClearSelection')}</button>
        </div>`
    }

    private barLabel(a: SelectionBarAction) {
        return html`${a.icon ? html`<span class="icon" aria-hidden="true">${drawnIcon(a.icon)}</span>` : nothing}${a.label ?? a.actionId}`
    }

    /** The open menu of the selection bar (a group of actions), by its label. */
    @state() private openBarGroup: string | null = null

    /** Actions that share a group: one menu button named by it (WAI-ARIA menu button). */
    private renderBarGroup(label: string, actions: SelectionBarAction[], entries: SelectionEntry[]) {
        const open = this.openBarGroup === label
        const close = (focusButton: boolean) => {
            this.openBarGroup = null
            if (focusButton) void this.updateComplete.then(() =>
                this.renderRoot.querySelector<HTMLElement>(`.bar-group[data-group="${CSS.escape(label)}"] > button`)?.focus())
        }
        const onMenuKey = (e: KeyboardEvent) => {
            const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="menuitem"]')]
            const at = items.indexOf(e.target as HTMLElement)
            if (e.key === 'Escape') { e.preventDefault(); close(true) }
            else if (e.key === 'ArrowDown') { e.preventDefault(); items[(at + 1) % items.length]?.focus() }
            else if (e.key === 'ArrowUp') { e.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus() }
            else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus() }
            else if (e.key === 'End') { e.preventDefault(); items[items.length - 1]?.focus() }
        }
        return html`<span class="bar-group" data-group="${label}"
            @focusout="${(e: FocusEvent) => { if (open && !(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) close(false) }}">
            <button type="button" class="bar-action" aria-haspopup="menu" aria-expanded="${open ? 'true' : 'false'}"
                @click="${() => {
                    this.openBarGroup = open ? null : label
                    if (!open) void this.updateComplete.then(() =>
                        this.renderRoot.querySelector<HTMLElement>(`.bar-group[data-group="${CSS.escape(label)}"] [role="menuitem"]`)?.focus())
                }}"
                @keydown="${(e: KeyboardEvent) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); (e.currentTarget as HTMLElement).click() } }}"
                >${label}<span class="caret" aria-hidden="true">▾</span></button>
            ${open ? html`<div class="bar-menu" role="menu" aria-label="${label}" @keydown="${onMenuKey}">
                ${actions.map((a) => html`<button type="button" role="menuitem" tabindex="-1"
                    @click="${() => { close(true); this.runSelectionAction(a, entries) }}">${this.barLabel(a)}</button>`)}
            </div>` : nothing}
        </span>`
    }

    /** Runs a selection action: its parameters with the selection, after its question if it asks one. */
    private runSelectionAction(a: SelectionBarAction, entries: SelectionEntry[]) {
        const run = () => this.runAction(a.actionId, selectionActionParameters(a, entries))
        if (!a.confirmation) { run(); return }
        const message = selectionConfirmationMessage(a.confirmation.message, selectedCount(entries))
        const action = {
            id: a.actionId,
            confirmationRequired: true,
            confirmationTexts: { ...a.confirmation, message },
        } as unknown as Action
        openConfirmDialog(confirmationDialogTexts(action, { label: a.label ?? undefined, count: selectedCount(entries) }), run)
    }

    private renderLegend() {
        const legend = this.grid?.legend ?? []
        if (!legend.length) return nothing
        return html`<ul class="legend" aria-label="${chromeText('matrixLegend')}">
            ${legend.map((item) => {
                const tone = item.tone && TONES.has(item.tone) ? item.tone : 'neutral'
                return html`<li><span class="swatch ${item.kind === 'mark' ? `ring mark-${tone}` : tone}" aria-hidden="true"></span>${item.label ?? ''}</li>`
            })}
        </ul>`
    }

    render() {
        const grid = this.grid
        if (!grid) return nothing
        const columns = grid.columns ?? []
        const attributeColumns = grid.attributeColumns ?? []
        const groups = columnGroupsOf(grid)
        const drawn = this.drawn ?? grid
        const allRows = (drawn.sections ?? []).flatMap((s) => s.rows ?? [])
        const keep = grid.rowFilter && this.filterText.trim() ? rowsMatchingFilter(allRows, this.filterText) : null
        const lines = matrixLinesOf(drawn, this.collapsed, { collapsedRows: this.collapsedRows, keep })
        const rowLines = lines.filter((l): l is Extract<MatrixLine, { kind: 'row' }> => l.kind === 'row')
        this.visibleRows = rowLines.map((l) => l.row)
        const disabled = new Set<string>()
        for (const row of this.visibleRows) columns.forEach((c, i) => { if (row.cells?.[i]?.disabled) disabled.add(cellKey(row.id, c.id)) })
        this.shape = { rows: this.visibleRows.map((r) => r.id), columns: columns.map((c) => c.id), disabled }
        const firstFocusable = this.visibleRows.length && columns.length ? { rowId: this.visibleRows[0].id, columnId: columns[0].id } : undefined
        const stacked = stacksHeadings(columns.map((c) => c.label ?? c.id))
        const heading = (label: string) => stacked
            ? label.split(' ').map((word, i) => html`${i ? ' ' : nothing}<span class="stacked">${word}</span>`)
            : label
        const addColumn = grid.addColumnActionId
            ? html`<th class="add-column" role="columnheader" rowspan="${groups.length ? 2 : nothing}"><button type="button" class="add"
                    aria-label="${grid.addColumnLabel ?? chromeText('matrixAddColumn')}" title="${grid.addColumnLabel ?? chromeText('matrixAddColumn')}"
                    @click="${() => this.runAction(grid.addColumnActionId!, {})}">+</button></th>`
            : nothing
        const extraCells = (cls: string) => html`${attributeColumns.map((_, i) => html`<td class="${cls} attr" style="left: calc(12rem + ${i * 8}rem)"></td>`)}`
        const totalAfterHead = columns.length + (grid.addColumnActionId ? 1 : 0)
        const rowIndexOf = new Map(rowLines.map((l, i) => [l, i]))
        // read once: it goes over every row of every layer shown
        const edits = this.edits
        return html`
            ${this.renderToolbar()}
            ${grid.rowFilter ? html`<div class="filter"><input type="text" class="row-filter"
                aria-label="${chromeText('matrixFilterRows')}" placeholder="${chromeText('matrixFilterRows')}"
                .value="${this.filterText}" @input="${(e: Event) => { this.filterText = (e.target as HTMLInputElement).value }}" /></div>` : nothing}
            <div class="scroller" @scroll="${this.hideCut}">
                <table role="grid" aria-label="${grid.rowHeaderLabel ?? chromeText('matrixGrid')}"
                    aria-multiselectable="${this.selecting ? 'true' : nothing}"
                    @paste="${(e: ClipboardEvent) => this.onPaste(e)}">
                    <thead>
                        ${groups.length ? html`<tr role="row">
                            <th class="corner" role="columnheader" rowspan="2">${grid.rowHeaderLabel ?? ''}</th>
                            ${attributeColumns.map((a, i) => html`<th class="attr" role="columnheader" rowspan="2" style="left: calc(12rem + ${i * 8}rem)">${a.label ?? a.id}</th>`)}
                            ${groups.map((g) => html`<th class="group" colspan="${g.span}">${g.label}</th>`)}
                            ${addColumn}
                        </tr>` : nothing}
                        <tr role="row">
                            ${groups.length ? nothing : html`<th class="corner" role="columnheader">${grid.rowHeaderLabel ?? ''}</th>`}
                            ${groups.length ? nothing : attributeColumns.map((a, i) => html`<th class="attr" role="columnheader" style="left: calc(12rem + ${i * 8}rem)">${a.label ?? a.id}</th>`)}
                            ${columns.map((c) => html`<th class="col ${toneOf(null, c.tone)} ${c.past ? 'past' : ''} ${isLongHeading(c.label ?? c.id) ? 'long' : ''}" role="columnheader" scope="col">${heading(c.label ?? c.id)}</th>`)}
                            ${groups.length ? nothing : addColumn}
                        </tr>
                    </thead>
                    <tbody>
                        ${lines.map((line) => line.kind === 'section'
                            ? html`<tr class="section" role="row"><th scope="rowgroup" class="rowhead" role="rowheader">
                                    <button type="button" class="toggle" aria-expanded="${line.collapsed ? 'false' : 'true'}"
                                            @click="${() => this.toggle(line.id)}"><span class="chevron" aria-hidden="true">${line.collapsed ? '▸' : '▾'}</span>${line.title}</button>${line.header ? html`<span class="section-header">${line.header}</span>` : nothing}
                                </th>${extraCells('cell section-cell')}${Array.from({ length: totalAfterHead }, () => html`<td class="cell section-cell"></td>`)}</tr>`
                            : html`<tr class="${[line.row.emphasis ? 'emphasis' : '', line.depth > 0 ? 'child' : ''].filter(Boolean).join(' ')}" role="row">
                                    <th scope="row" role="rowheader" class="rowhead ${line.indented ? 'indented' : ''} ${line.row.layerLabel ? 'layer-row' : ''} ${line.row.layerLabel && !line.row.layerFirst ? 'layer-next' : ''}"
                                        aria-label="${line.row.layerLabel ? line.row.label ?? nothing : nothing}"
                                        style="padding-inline-start: calc(${line.indented ? 1.6 : 0.6}rem + ${line.depth * 1.2}rem)">${line.hasChildren
                                        ? html`<button type="button" class="toggle row-toggle" aria-expanded="${line.expanded ? 'true' : 'false'}"
                                                @click="${() => this.toggleRow(line.row.id)}"><span class="chevron" aria-hidden="true">${line.expanded ? '▾' : '▸'}</span>${this.rowLabel(line.row)}</button>`
                                        : this.rowLabel(line.row)}</th>
                                    ${attributeColumns.map((a, i) => html`<td class="attr" role="gridcell" style="left: calc(12rem + ${i * 8}rem)">${line.row.attributes?.[a.id] ?? ''}</td>`)}
                                    ${columns.map((_, i) => this.renderCell(line.row, rowIndexOf.get(line)!, i, firstFocusable, edits))}
                                    ${grid.addColumnActionId ? html`<td class="cell add-cell"></td>` : nothing}
                                </tr>`)}
                    </tbody>
                </table>
            </div>
            <div class="refusal-place">${this.editing?.invalid ? html`<div id="refusal" class="refusal" role="alert">${this.refusal()}</div>` : nothing}</div>
            ${this.renderSelectionBar()}
            ${this.renderLegend()}
        `
    }

    static styles = css`
        :host { display: block; max-width: 100%; }
        /* --mateu-compact (1 in the compact density, app-wide or @Compact) tightens cells and rows */
        :host { --_pad-block: calc(0.4rem - 0.25rem * var(--mateu-compact, 0)); --_pad-inline: calc(0.6rem - 0.3rem * var(--mateu-compact, 0));
            --_col-min: calc(5.7rem - 3.45rem * var(--mateu-compact, 0));
            --_info: light-dark(#d5e8f8, #1d3f5e); --_success: light-dark(#d3edda, #1c4a2b); /* design-token-ok: fills whose contrast is tested in both themes */
            --_warning: light-dark(#f7d98b, #6b4a00); --_danger: light-dark(#c62f2b, #cc3a35); --_on-danger: #fff; } /* design-token-ok: as above */
        .scroller { overflow: auto; box-sizing: border-box; width: fit-content; max-width: 100%; max-height: 36rem; border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); border-radius: var(--lumo-border-radius-m, 6px); }
        /* a calendar: its days share the page, down to what their figures need; compact rows are 24px high */
        :host([dense]) { --_col-min: calc(2.25rem - 0.25rem * var(--mateu-compact, 0)); --_pad-inline: calc(0.4rem - 0.1rem * var(--mateu-compact, 0)); }
        :host([dense]) .scroller, :host([dense]) table { width: 100%; }
        table { border-collapse: separate; border-spacing: 0; font-size: var(--lumo-font-size-s, 0.875rem); color: var(--lumo-body-text-color, #1a1a1a); }
        th, td { padding: var(--_pad-block) var(--_pad-inline); border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); white-space: nowrap; background-color: var(--lumo-base-color, #fff); }
        td, th.rowhead { line-height: calc(1.55em - 0.2em * var(--mateu-compact, 0)); }
        /* the whole head sticks: its two rows keep their own heights whatever the density or wrapping */
        thead { position: sticky; top: 0; z-index: 3; }
        thead th { font-weight: 600; text-align: end; }
        thead th.group { text-align: start; }
        /* a heading may break at its spaces, so a day column is as wide as its figures */
        thead th.col { white-space: normal; vertical-align: bottom; line-height: 1.2; }
        thead th.col .stacked { display: block; }
        thead th.col.long { min-width: 6rem; }
        th.corner, th.rowhead { position: sticky; left: 0; z-index: 1; text-align: start; min-width: 8rem; }
        :host([has-attributes]) th.corner, :host([has-attributes]) th.rowhead { width: 12rem; min-width: 12rem; max-width: 12rem; overflow: hidden; text-overflow: ellipsis; box-sizing: border-box; }
        th.corner { z-index: 3; }
        th.attr, td.attr { position: sticky; z-index: 1; width: 8rem; min-width: 8rem; max-width: 8rem; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; text-align: start; }
        thead th.attr { z-index: 3; }
        th.rowhead.indented { font-weight: 500; }
        .section-header { margin-inline-start: 0.75rem; font-weight: 400; color: var(--lumo-secondary-text-color, #555); }
        td.cell, th.col { min-width: var(--_col-min); box-sizing: border-box; }
        td.cell { text-align: end; }
        /* at rest the first column shown is whole (hideCut keeps the scroll-padding) */
        .scroller { scroll-snap-type: x proximity; }
        thead th.col { scroll-snap-align: start; }
        [data-cut]:not(.editing) { color: transparent; }
        [data-cut]:not(.editing) > * { visibility: hidden; }
        /* on a phone the fixed part leaves room for the days: the heading takes two lines, and only it stays */
        @media (max-width: 600px) {
            th.corner, th.rowhead, :host([has-attributes]) th.corner, :host([has-attributes]) th.rowhead { width: 7rem; min-width: 7rem; max-width: 7rem; white-space: normal; overflow-wrap: break-word; }
            th.attr, td.attr { position: static; }
        }
        :host([selecting]) .scroller { user-select: none; -webkit-user-select: none; }
        :host([selecting]) td.editing input { user-select: text; -webkit-user-select: text; }
        tr.emphasis td, tr.emphasis th { font-weight: 700; }
        tr.section th, tr.section td { background-color: var(--lumo-contrast-5pct, #f5f5f5); }
        tr.child th, tr.child td { background-image: linear-gradient(var(--lumo-contrast-5pct, rgba(0,0,0,.04)), var(--lumo-contrast-5pct, rgba(0,0,0,.04))); }
        .toggle { font: inherit; font-weight: 600; background: none; border: 0; padding: 0; cursor: pointer; color: inherit; display: inline-flex; align-items: center; gap: 0.4rem; min-height: 24px;
            /* a 24px target inside a row that is no taller than the others */
            margin-block: calc(-1 * var(--_pad-block)); }
        .row-toggle { font-weight: inherit; }
        .chevron { width: 1em; }
        .link { font: inherit; background: none; border: 0; padding: 0; cursor: pointer; color: var(--lumo-primary-text-color, #0b6bcb); text-decoration: underline; }
        .icon { margin-inline-end: 0.25rem; }
        td.icon-only { text-align: center; }
        td.icon-only .icon { margin-inline-end: 0; }
        td.editable { cursor: text; box-shadow: inset 0 -2px 0 var(--lumo-contrast-20pct, rgba(0,0,0,.2)); }
        /* the editor takes the cell's width: opening it never moves the columns */
        td.editing { padding: 0; }
        td.editing input { width: 100%; min-width: 0; box-sizing: border-box; padding: var(--_pad-block) 0.15rem; border: 0; margin: 0; background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            font: inherit; text-align: end; appearance: textfield; -moz-appearance: textfield; }
        td.editing input::-webkit-inner-spin-button, td.editing input::-webkit-outer-spin-button { appearance: none; margin: 0; }
        td.editing input[aria-invalid="true"] { outline: 2px solid var(--lumo-error-color, #c62828); }
        td.past, th.past { color: var(--lumo-secondary-text-color, rgba(0,0,0,.69)); background-color: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        td.disabled { background-color: var(--lumo-contrast-10pct, rgba(0,0,0,.08)); }
        td.changed .value { font-style: italic; }
        td.changed::after { content: '•'; margin-inline-start: 0.2rem; color: var(--lumo-primary-color, #0b6bcb); }
        td.selected { outline: 2px solid var(--lumo-primary-color, #0b6bcb); outline-offset: -2px;
            background-image: linear-gradient(var(--lumo-primary-color-10pct, rgba(11,107,203,.12)), var(--lumo-primary-color-10pct, rgba(11,107,203,.12))); }
        button:focus-visible, td.cell:focus-visible { outline: 2px solid var(--lumo-primary-color, #0b6bcb); outline-offset: -2px; }
        .info { background-color: var(--_info); }
        .success { background-color: var(--_success); }
        .warning { background-color: var(--_warning); }
        /* the strongest state (closed, below zero): 3:1 against an open cell in light and in dark */
        .danger { background-color: var(--_danger); color: var(--_on-danger); }
        .danger .link { color: inherit; }
        .danger.changed::after { color: inherit; }
        td.danger.selected { outline-color: var(--_on-danger); box-shadow: 0 0 0 1px var(--lumo-primary-color, #0b6bcb); }
        .neutral { background-color: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        /* the MARK: an inset ring over the fill, both visible at once */
        .mark-info { box-shadow: inset 0 0 0 2px var(--lumo-primary-color, rgb(0, 110, 200)); }
        .mark-success { box-shadow: inset 0 0 0 2px var(--lumo-success-color, rgb(30, 140, 60)); }
        .mark-warning { box-shadow: inset 0 0 0 2px var(--lumo-warning-color, rgb(220, 140, 0)); }
        .mark-danger { box-shadow: inset 0 0 0 2px var(--lumo-error-color, rgb(200, 40, 30)); }
        .mark-neutral { box-shadow: inset 0 0 0 2px var(--lumo-contrast-50pct, rgba(0,0,0,.5)); }
        .filter { margin-block-end: 0.5rem; }
        .toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; margin-block-end: 0.5rem; }
        .layers, .window { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
        .toolbar-label { font-weight: 600; margin-inline-end: 0.25rem; }
        .layer-toggle, .window button { font: inherit; cursor: pointer; min-height: 24px; padding: 0.15rem 0.6rem; border-radius: 999px;
            border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.3)); background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a); }
        .layer-toggle .check { margin-inline-end: 0.35em; }
        .layer-toggle.on { background: var(--lumo-primary-color-10pct, rgba(11,107,203,.12)); border-color: var(--lumo-primary-color, #0b6bcb); font-weight: 600; }
        .layer-toggle[aria-disabled="true"] { cursor: default; }
        .window button { border-radius: var(--lumo-border-radius-s, 4px); min-width: 2rem; }
        .window-label { font-weight: 600; padding-inline: 0.25rem; }
        th.rowhead .layer-label { color: var(--lumo-secondary-text-color, rgba(0,0,0,.69)); font-weight: 400; }

        .row-filter { font: inherit; padding: 0.3rem 0.5rem; min-width: 14rem; border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.3)); border-radius: var(--lumo-border-radius-s, 4px); background: var(--lumo-base-color, #fff); color: inherit; }
        /* always in view: it sticks to the bottom of the window while any of the grid is on screen */
        /* over the grid's lower edge: showing it moves nothing, so a button being pressed stays under the pointer */
        .refusal-place { position: sticky; bottom: 0; z-index: 5; height: 0; }
        .refusal { position: absolute; bottom: var(--lumo-space-xs, 4px); inset-inline-start: var(--lumo-space-xs, 4px); max-width: calc(100% - 8px); box-sizing: border-box; padding: 0.3rem 0.6rem; pointer-events: none;
            border-radius: var(--lumo-border-radius-s, 4px); border: 1px solid var(--lumo-error-color, #c62828); background: var(--lumo-base-color, #fff);
            color: var(--lumo-body-text-color, #1a1a1a); font-size: var(--lumo-font-size-s, 0.875rem); }
        .selection-bar { position: sticky; bottom: 0; z-index: 4; box-sizing: border-box; min-height: 2.5rem; margin-block-start: 0.5rem; display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-block-end: 0.5rem; padding: 0.35rem 0.6rem;
            border-radius: var(--lumo-border-radius-m, 6px); 
            background: linear-gradient(var(--lumo-primary-color-10pct, rgba(11,107,203,.1)), var(--lumo-primary-color-10pct, rgba(11,107,203,.1))), var(--lumo-base-color, #fff); }
        .selection-bar .count { font-weight: 600; margin-inline-end: 0.5rem; }
        .bar-group { position: relative; display: inline-flex; }
        .bar-group .caret { margin-inline-start: 0.35rem; }
        .bar-menu { position: absolute; bottom: calc(100% + var(--lumo-space-xs, 4px)); inset-inline-start: 0; z-index: 5; display: flex; flex-direction: column; min-width: 100%;
            padding: 0.25rem; border-radius: var(--lumo-border-radius-m, 6px); background: var(--lumo-base-color, #fff);
            box-shadow: var(--lumo-box-shadow-m, 0 4px 16px rgba(0,0,0,.2)); }
        .selection-bar .bar-menu button { border: none; text-align: start; white-space: nowrap; background: transparent; }
        .selection-bar .bar-menu button:hover, .selection-bar .bar-menu button:focus-visible { background: var(--lumo-primary-color-10pct, rgba(11,107,203,.1)); }
        .selection-bar button, .add { font: inherit; cursor: pointer; padding: 0.2rem 0.6rem; border-radius: var(--lumo-border-radius-s, 4px);
            border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.3)); background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a); }
        th.add-column { text-align: center; }
        .legend { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; list-style: none; padding: 0; margin: 0.5rem 0 0; font-size: var(--lumo-font-size-s, 0.875rem); }
        .legend li { display: inline-flex; align-items: center; gap: 0.4rem; }
        .swatch { display: inline-block; width: 1rem; height: 1rem; border-radius: 3px; border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); }
        .swatch.ring { background: transparent; }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-matrix-grid': MateuMatrixGrid
    }
}
