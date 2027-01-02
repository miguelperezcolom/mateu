import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from 'lit/decorators.js';
import PlanningResource from "@mateu/shared/apiClients/dtos/componentmetadata/PlanningResource";
import PlanningBlock from "@mateu/shared/apiClients/dtos/componentmetadata/PlanningBlock";
import { icon } from "@infra/ui/renderers/neutralIcon.ts";
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { nudged, pendingChanged, type PendingChange } from '@infra/ui/planningNudge.ts'
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts'
import { inkOn } from '@infra/ui/inkOn.ts'
import { uiLocale } from '@infra/ui/uiLocale.ts'
import { planningAxis, stacked, type PlanningAxis } from '@infra/ui/planningAxis.ts'

interface DragState {
    blockId: string
    duration: number            // columns
    grabOffset: number          // columns between the block start and the grabbed one
    originResourceId: string
    originStartIdx: number
    targetResourceId: string
    targetStartIdx: number
    moved: boolean              // pointer moved beyond the click threshold
}

/** Dragging one EDGE of a block (resizeActionId): the other edge stays put. */
interface ResizeState {
    blockId: string
    resourceId: string
    edge: 'start' | 'end'
    startIdx: number
    endIdx: number
    originStartIdx: number
    originEndIdx: number
}

/** Dragging across EMPTY cells of a resource (rangeSelectActionId): a new stay, an OOO period. */
interface RangeState {
    resourceId: string
    anchorIdx: number
    currentIdx: number
}

export { nudged, pendingChanged, type PendingChange }

/** The days of a range selection, whatever direction the pointer went (pure; tested). */
export const rangeOf = (anchorIdx: number, currentIdx: number): { startIdx: number, endIdx: number } =>
    ({ startIdx: Math.min(anchorIdx, currentIdx), endIdx: Math.max(anchorIdx, currentIdx) })

/** A resized block's new days: the dragged edge moves, never past the other one (pure; tested). */
export const resizedDays = (edge: 'start' | 'end', originStartIdx: number, originEndIdx: number, day: number) =>
    edge === 'start'
        ? { startIdx: Math.min(day, originEndIdx), endIdx: originEndIdx }
        : { startIdx: originStartIdx, endIdx: Math.max(day, originStartIdx) }

/**
 * Dependency-free planning board / tape chart: rows = resources (with optional group swimlane
 * captions), columns = days — or, with `slotMinutes`, pieces of the hours of a day (planningAxis.ts) —,
 * colored blocks spanning date ranges. Clicking a block dispatches the
 * standard action-requested event with the board's selectActionId; dragging a block to another
 * row/day dispatches moveActionId with the new resource and dates (Escape cancels the drag).
 * DS-neutral (Lumo vars with fallbacks), dark-mode aware.
 */
@customElement('mateu-planning-board')
export class MateuPlanningBoard extends LitElement {

    @property({ type: Array })
    resources: PlanningResource[] = []

    @property({ type: Array })
    blocks: PlanningBlock[] = []

    @property()
    from: string | undefined

    @property()
    to: string | undefined

    /** the minutes of a column: the board goes by hours, from dayStart to dayEnd */
    @property({ type: Number })
    slotMinutes: number | undefined

    @property()
    dayStart: string | undefined

    @property()
    dayEnd: string | undefined

    @property()
    moveActionId: string | undefined

    @property()
    selectActionId: string | undefined

    /** headers of the attribute columns next to each resource (values in resource.attributes) */
    @property({ type: Array })
    attributeColumns: string[] = []

    /** drag a block's edge → {_blockId, _resourceId, _start, _end} */
    @property()
    resizeActionId: string | undefined

    /** double click on a block → {_blockId} */
    @property()
    openActionId: string | undefined

    /** drag across empty cells of a resource → {_resourceId, _start, _end} */
    @property()
    rangeSelectActionId: string | undefined

    @state()
    private resize: ResizeState | null = null

    @state()
    private range: RangeState | null = null

    @state()
    private drag: DragState | null = null

    /** a move/resize prepared by keyboard or by the tool row's buttons (no dragging) */
    @state()
    private pending: PendingChange | null = null

    /** the block whose tool row is shown (the focused one) */
    @state()
    private activeBlockId: string | null = null

    static styles = [activatableFocusStyles, css`
        :host {
            display: block;
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .block:focus-visible {
            outline: 2px solid var(--lumo-primary-color, #1a73e8);
            outline-offset: 2px;
        }
        .tools {
            display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; margin-bottom: .35rem;
        }
        .tools button {
            font: inherit; min-width: 2rem; min-height: 2rem; cursor: pointer;
            border: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.15)); border-radius: var(--lumo-border-radius-m, 6px);
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
        }
        .tools button.apply { background: var(--lumo-primary-color, #1a73e8); color: var(--lumo-primary-contrast-color, #fff); }
        .tools .pending { color: var(--lumo-secondary-text-color, #666); margin: 0 .35rem; }
        .sr-only {
            position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
            overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0;
        }
        .frame {
            display: grid;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));
            border-radius: var(--lumo-border-radius-l, 12px);
            overflow-x: auto;
        }
        /* the frame scrolls sideways at phone width: it takes the focus so a keyboard user can
           scroll it too (WCAG 2.1.1, W-V-SCROLLREGION) */
        .frame:focus-visible {
            outline: 2px solid var(--lumo-primary-color);
            outline-offset: 2px;
        }
        .corner, .label, .group, .day-head {
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            box-sizing: border-box;
        }
        .corner, .label, .group {
            position: sticky;
            left: 0;
            z-index: 3;
            background: var(--lumo-base-color, #fff);
        }
        .corner, .day-head {
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #666);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .corner {
            padding: .45rem .75rem;
            background: var(--lumo-base-color, #fff);
        }
        .day-head {
            text-align: center;
            padding: .3rem .1rem;
            border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            white-space: nowrap;
            overflow: hidden;
            font-weight: 400;
            line-height: 1.15;
        }
        .day-head.hour { text-align: start; padding-inline-start: .25rem; font-size: .9em; } /* design-token-ok: relative to the board head */
        .day-head.hour .num { font-weight: 400; }
        .day-head .dow {
            display: block;
            font-size: .7em;
            text-transform: uppercase;
            color: var(--lumo-secondary-text-color, #5f6b7a);
        }
        .day-head .num {
            font-weight: 600;
        }
        .day-head.weekend {
            background: var(--lumo-contrast-10pct, rgba(0,0,0,.06));
        }
        .day-head.today .num {
            color: var(--lumo-primary-text-color, var(--lumo-primary-color, #1a73e8));
        }
        .group {
            grid-column: 1 / -1;
            padding: .3rem .75rem;
            font-weight: 600;
            font-size: .8em;
            text-transform: uppercase;
            letter-spacing: .04em;
            color: var(--lumo-secondary-text-color, #666);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .label {
            padding: .55rem .75rem;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            border-right: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
        }
        .lane {
            grid-column: 2 / -1;
            position: relative;
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            min-height: 2.2rem;
            box-sizing: border-box;
        }
        .cells {
            position: absolute;
            inset: 0;
            display: grid;
            grid-auto-flow: column;
            grid-auto-columns: 1fr;
        }
        .cell {
            border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.05));
        }
        .cell.weekend {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .today-line {
            position: absolute;
            top: 0;
            bottom: 0;
            width: 2px;
            background: var(--lumo-error-color, #e11d48);
            opacity: .45;
            pointer-events: none;
        }
        .block {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            height: 1.5rem;
            line-height: 1.5rem;
            border-radius: .5rem;
            background: var(--mateu-planning-block, var(--lumo-primary-color, #1a73e8));
            color: var(--mateu-planning-block-ink, var(--lumo-primary-contrast-color, #fff));
            padding: 0 .5rem;
            box-sizing: border-box;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 4px;
            user-select: none;
            -webkit-user-select: none;
            touch-action: none;
        }
        .block.clickable {
            cursor: pointer;
        }
        .block.draggable {
            cursor: grab;
        }
        .block.dragging {
            opacity: .35;
            cursor: grabbing;
        }
        .label { display: flex; align-items: center; gap: .5rem; }
        .label .res-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; display: inline-flex; align-items: center; gap: .3rem; }
        .label .attr, .corner .attr {
            flex: 0 0 4rem; overflow: hidden; text-overflow: ellipsis; color: var(--lumo-secondary-text-color, #666);
            font-size: .85em;
        }
        .corner { display: flex; align-items: center; gap: .5rem; }
        .corner .res-name { flex: 1 1 auto; }
        .block vaadin-icon, .label vaadin-icon { width: .9rem; height: .9rem; vertical-align: -2px; margin-right: .2rem; }
        .handle {
            position: absolute; top: 0; bottom: 0; width: 6px; cursor: ew-resize; z-index: 1;
        }
        .handle.start { left: 0; }
        .handle.end { right: 0; }
        .handle:hover { background: rgba(255,255,255,.35); }
        .cells.selectable { cursor: crosshair; }
        .range {
            position: absolute; top: 15%; bottom: 15%;
            background: var(--lumo-primary-color-10pct, rgba(26,115,232,.12));
            border: 1px solid var(--lumo-primary-color-50pct, rgba(26,115,232,.5));
            border-radius: .35rem; pointer-events: none; z-index: 1;
        }
        .ghost {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            height: 1.5rem;
            border-radius: .5rem;
            border: 2px dashed var(--lumo-primary-color, #1a73e8);
            background: var(--lumo-primary-color-10pct, rgba(26,115,232,.12));
            box-sizing: border-box;
            pointer-events: none;
            z-index: 2;
        }
    `]

    /** The columns: explicit from/to, or what the blocks need. */
    private window(): PlanningAxis | undefined { return planningAxis(this, this.blocks) }

    /** What the actions are told of a block put between these two positions. */
    private between(axis: PlanningAxis, startIdx: number, endIdx: number) {
        return { _start: axis.startAt(startIdx), _end: axis.endAt(endIdx) }
    }

    // --- drag & drop ------------------------------------------------------------------------

    private dragStartX = 0
    private dragStartY = 0
    private laneRects: { resourceId: string, rect: DOMRect }[] = []

    private onBlockPointerDown(e: PointerEvent, block: PlanningBlock, startIdx: number) {
        if (!this.moveActionId && !this.selectActionId) {
            return
        }
        e.preventDefault()
        const target = e.currentTarget as HTMLElement
        target.setPointerCapture(e.pointerId)
        this.dragStartX = e.clientX
        this.dragStartY = e.clientY
        const win = this.window()
        if (!win) {
            return
        }
        const length = win.endOf(block.end!) - startIdx + 1
        const duration = win.byHours ? length : Math.max(1, length)
        this.laneRects = [...this.renderRoot.querySelectorAll<HTMLElement>('.lane[data-resource-id]')]
            .map(lane => ({ resourceId: lane.dataset.resourceId!, rect: lane.getBoundingClientRect() }))
        const grabbed = this.dayAt(block.resourceId!, e.clientX) ?? startIdx
        this.drag = {
            blockId: block.id!,
            duration,
            grabOffset: grabbed - startIdx,
            originResourceId: block.resourceId!,
            originStartIdx: startIdx,
            targetResourceId: block.resourceId!,
            targetStartIdx: startIdx,
            moved: false
        }
        window.addEventListener('keydown', this.onDragKeydown)
    }

    private dayAt(resourceId: string, clientX: number): number | null {
        const lane = this.laneRects.find(l => l.resourceId === resourceId)
        const win = this.window()
        if (!lane || !win || lane.rect.width === 0) {
            return null
        }
        const idx = Math.floor((clientX - lane.rect.left) / lane.rect.width * win.count)
        return Math.max(0, Math.min(win.count - 1, idx))
    }

    private onBlockPointerMove(e: PointerEvent) {
        if (!this.drag) {
            return
        }
        if (!this.drag.moved
            && Math.abs(e.clientX - this.dragStartX) < 4
            && Math.abs(e.clientY - this.dragStartY) < 4) {
            return
        }
        if (!this.moveActionId) {
            return // click-only board: never enter drag mode
        }
        const win = this.window()
        if (!win) {
            return
        }
        const lane = this.laneRects.find(l => e.clientY >= l.rect.top && e.clientY <= l.rect.bottom)
            ?? this.laneRects.find(l => l.resourceId === this.drag!.targetResourceId)
        if (!lane) {
            return
        }
        const day = this.dayAt(lane.resourceId, e.clientX)
        if (day == null) {
            return
        }
        const startIdx = Math.max(0, Math.min(win.count - this.drag.duration, day - this.drag.grabOffset))
        this.drag = { ...this.drag, moved: true, targetResourceId: lane.resourceId, targetStartIdx: startIdx }
    }

    private onBlockPointerUp(block: PlanningBlock) {
        const drag = this.drag
        this.endDrag()
        if (!drag) {
            return
        }
        if (!drag.moved) {
            // a plain click
            if (this.selectActionId) {
                this.dispatchEvent(new CustomEvent('action-requested', {
                    detail: { actionId: this.selectActionId, parameters: { _blockId: block.id } },
                    bubbles: true,
                    composed: true
                }))
            }
            return
        }
        if (!this.moveActionId) {
            return
        }
        if (drag.targetResourceId === drag.originResourceId && drag.targetStartIdx === drag.originStartIdx) {
            return // dropped where it started: no-op
        }
        const win = this.window()
        if (!win) {
            return
        }
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: this.moveActionId,
                parameters: {
                    _blockId: drag.blockId,
                    _resourceId: drag.targetResourceId,
                    ...this.between(win, drag.targetStartIdx, drag.targetStartIdx + drag.duration - 1)
                }
            },
            bubbles: true,
            composed: true
        }))
    }

    private onDragKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && (this.drag || this.resize || this.range)) {
            e.stopPropagation()
            this.endDrag()
        }
    }

    private emit(actionId: string, parameters: Record<string, unknown>) {
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId, parameters },
            bubbles: true,
            composed: true
        }))
    }

    private measureLanes() {
        this.laneRects = [...this.renderRoot.querySelectorAll<HTMLElement>('.lane[data-resource-id]')]
            .map(lane => ({ resourceId: lane.dataset.resourceId!, rect: lane.getBoundingClientRect() }))
    }

    // --- resize: drag one edge ---------------------------------------------------------------

    private onHandlePointerDown(e: PointerEvent, block: PlanningBlock, edge: 'start' | 'end', startIdx: number, endIdx: number) {
        if (!this.resizeActionId) return
        e.preventDefault()
        e.stopPropagation()
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        this.measureLanes()
        this.resize = { blockId: block.id!, resourceId: block.resourceId!, edge, startIdx, endIdx, originStartIdx: startIdx, originEndIdx: endIdx }
        window.addEventListener('keydown', this.onDragKeydown)
    }

    private onHandlePointerMove(e: PointerEvent) {
        if (!this.resize) return
        e.stopPropagation()
        const day = this.dayAt(this.resize.resourceId, e.clientX)
        if (day == null) return
        this.resize = { ...this.resize, ...resizedDays(this.resize.edge, this.resize.originStartIdx, this.resize.originEndIdx, day) }
    }

    private onHandlePointerUp(e: PointerEvent) {
        e.stopPropagation()
        const r = this.resize
        this.endDrag()
        const win = this.window()
        if (!r || !win || !this.resizeActionId) return
        if (r.startIdx === r.originStartIdx && r.endIdx === r.originEndIdx) return
        // no optimistic change: the server answers with the board (or rejects with a message)
        this.emit(this.resizeActionId, {
            _blockId: r.blockId,
            _resourceId: r.resourceId,
            ...this.between(win, r.startIdx, r.endIdx),
        })
    }

    // --- range selection on empty cells --------------------------------------------------------

    private onCellsPointerDown(e: PointerEvent, resourceId: string) {
        if (!this.rangeSelectActionId || e.button > 0) return
        e.preventDefault()
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        this.measureLanes()
        const day = this.dayAt(resourceId, e.clientX)
        if (day == null) return
        this.range = { resourceId, anchorIdx: day, currentIdx: day }
        window.addEventListener('keydown', this.onDragKeydown)
    }

    private onCellsPointerMove(e: PointerEvent) {
        if (!this.range) return
        const day = this.dayAt(this.range.resourceId, e.clientX)
        if (day != null && day !== this.range.currentIdx) this.range = { ...this.range, currentIdx: day }
    }

    private onCellsPointerUp() {
        const r = this.range
        this.endDrag()
        const win = this.window()
        if (!r || !win || !this.rangeSelectActionId) return
        const { startIdx, endIdx } = rangeOf(r.anchorIdx, r.currentIdx)
        this.emit(this.rangeSelectActionId, {
            _resourceId: r.resourceId,
            ...this.between(win, startIdx, endIdx),
        })
    }

    // --- without dragging: keyboard and the tool row (WCAG 2.1.1, 2.5.7) ------------------------

    private blockIdx(block: PlanningBlock, win: PlanningAxis) {
        return { startIdx: win.startOf(block.start!), endIdx: win.endOf(block.end!) }
    }

    /** Nudges the active block (starting a pending change on the first nudge). */
    nudge(blockId: string, n: { days?: number, rows?: number, length?: number }) {
        const win = this.window()
        const block = this.blocks.find((b) => b.id === blockId)
        if (!win || !block || !block.start || !block.end) return
        if (n.length ? !this.resizeActionId : !this.moveActionId) return
        const { startIdx, endIdx } = this.blockIdx(block, win)
        const base: PendingChange = this.pending?.blockId === blockId && (this.pending.mode === (n.length ? 'resize' : 'move'))
            ? this.pending
            : { blockId, mode: n.length ? 'resize' : 'move', resourceId: block.resourceId!, startIdx, endIdx,
                originResourceId: block.resourceId!, originStartIdx: startIdx, originEndIdx: endIdx }
        this.pending = nudged(base, n, this.resources.map((r) => r.id!), win.count)
    }

    /** Sends the pending change (the action the drag would send); false when there is none. */
    applyPending(): boolean {
        const p = this.pending
        this.pending = null
        const win = this.window()
        if (!p || !win || !pendingChanged(p)) return false
        const actionId = p.mode === 'resize' ? this.resizeActionId : this.moveActionId
        if (!actionId) return false
        this.emit(actionId, {
            _blockId: p.blockId,
            _resourceId: p.resourceId,
            ...this.between(win, p.startIdx, p.endIdx),
        })
        return true
    }

    cancelPending() { this.pending = null }

    private onBlockKeydown(e: KeyboardEvent, block: PlanningBlock) {
        const id = block.id!
        const arrows: Record<string, { days?: number, rows?: number }> = {
            ArrowLeft: { days: -1 }, ArrowRight: { days: 1 }, ArrowUp: { rows: -1 }, ArrowDown: { rows: 1 },
        }
        if (e.key in arrows) {
            e.preventDefault()
            if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                this.nudge(id, { length: e.key === 'ArrowLeft' ? -1 : 1 })
            } else {
                this.nudge(id, arrows[e.key])
            }
            return
        }
        if (e.key === 'Escape' && this.pending) {
            e.preventDefault()
            e.stopPropagation()
            this.cancelPending()
            return
        }
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            if (this.applyPending()) return
            if (this.selectActionId) this.emit(this.selectActionId, { _blockId: id })
            else if (this.openActionId) this.emit(this.openActionId, { _blockId: id })
        }
    }

    private pendingText(): string {
        const p = this.pending
        const win = this.window()
        if (!p || !win) return ''
        const block = this.blocks.find((b) => b.id === p.blockId)
        const resource = this.resources.find((r) => r.id === p.resourceId)
        return chromeTextf('planningPending', {
            block: block?.label ?? p.blockId, resource: resource?.label ?? p.resourceId, start: win.text(win.startAt(p.startIdx), uiLocale()), end: win.text(win.endAt(p.endIdx), uiLocale()),
        })
    }

    /** The tool row of the active block: the same nudges as the arrow keys, by single pointer. */
    private renderTools() {
        const id = this.pending?.blockId ?? this.activeBlockId
        if (!id || (!this.moveActionId && !this.resizeActionId)) return nothing
        const button = (label: string, glyph: string, onClick: () => void) => html`
            <button type="button" aria-label="${label}" title="${label}" @click="${onClick}">${glyph}</button>`
        return html`
            <div class="tools" role="toolbar" aria-label="${this.blocks.find((b) => b.id === id)?.label ?? ''}"
                 @focusin="${() => { this.activeBlockId = id }}">
                ${this.moveActionId ? html`
                    ${button(this.slotMinutes ? chromeText('planningBefore') : chromeText('planningEarlier'), '◀', () => this.nudge(id, { days: -1 }))}
                    ${button(this.slotMinutes ? chromeText('planningAfter') : chromeText('planningLater'), '▶', () => this.nudge(id, { days: 1 }))}
                    ${button(chromeText('planningRowUp'), '▲', () => this.nudge(id, { rows: -1 }))}
                    ${button(chromeText('planningRowDown'), '▼', () => this.nudge(id, { rows: 1 }))}` : nothing}
                ${this.resizeActionId ? html`
                    ${button(this.slotMinutes ? chromeText('planningLess') : chromeText('planningShorter'), '−', () => this.nudge(id, { length: -1 }))}
                    ${button(this.slotMinutes ? chromeText('planningMore') : chromeText('planningLonger'), '+', () => this.nudge(id, { length: 1 }))}` : nothing}
                <span class="pending" aria-live="polite">${this.pendingText()}</span>
                ${pendingChanged(this.pending) ? html`
                    <button type="button" class="apply" @click="${() => this.applyPending()}">${chromeText('apply')}</button>
                    <button type="button" @click="${() => this.cancelPending()}">${chromeText('cancel')}</button>` : nothing}
            </div>`
    }

    private endDrag() {
        this.drag = null
        this.resize = null
        this.range = null
        window.removeEventListener('keydown', this.onDragKeydown)
    }

    private clock?: ReturnType<typeof setInterval>

    connectedCallback() {
        super.connectedCallback()
        // by hours the line of this moment moves
        this.clock = setInterval(() => { if (this.slotMinutes) this.requestUpdate() }, 60000)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        clearInterval(this.clock)
        window.removeEventListener('keydown', this.onDragKeydown)
    }

    // --- rendering ---------------------------------------------------------------------------

    render() {
        const win = this.window()
        if (!win || !this.resources.length) {
            return html``
        }
        const nowAt = win.now(new Date())
        const todayIdx = nowAt == null ? -1 : Math.floor(nowAt / win.perDay)
        const rows: unknown[] = []
        let lastGroup: string | undefined = undefined
        this.resources.forEach(resource => {
            if (resource.group && resource.group !== lastGroup) {
                rows.push(html`<div class="group">${resource.group}</div>`)
            }
            lastGroup = resource.group
            rows.push(this.renderRow(resource, win, nowAt))
        })
        return html`
            ${this.renderTools()}
            <span id="planning-keys" class="sr-only">${chromeText('planningKeys')}</span>
            <div class="frame" tabindex="0" role="region" aria-label="${chromeText('planningBoard')}" style="grid-template-columns: minmax(${8 + 4.5 * this.attributeColumns.length}rem, ${12 + 4.5 * this.attributeColumns.length}rem) repeat(${win.count}, minmax(${win.byHours ? Math.max(1, 3.2 * this.slotMinutes! / 60) : 2.2}rem, 1fr));">
                <div class="corner"><span class="res-name">${chromeText('resource')}</span>${this.attributeColumns.map(c => html`<span class="attr">${c}</span>`)}</div>
                ${win.byHours ? this.renderHourHeads(win, todayIdx) : win.days.map((day, i) => html`
                    <div class="day-head ${this.isWeekend(day) ? 'weekend' : ''} ${i === todayIdx ? 'today' : ''}">
                        <span class="dow">${day.toLocaleDateString(uiLocale(), { weekday: 'short' })}</span>
                        <span class="num">${day.getDate()}</span>
                    </div>
                `)}
                ${rows}
            </div>
        `
    }

    /** By hours: a line with the days when there are several, and one with the hours of each. */
    private renderHourHeads(win: PlanningAxis, todayIdx: number) {
        // "6 AM" where the clock has twelve hours, "06:00" where it has twenty-four
        const twelve = new Intl.DateTimeFormat(uiLocale(), { hour: 'numeric' }).resolvedOptions().hour12
        const hour = (minutes: number) => new Date(2000, 0, 1, 0, minutes).toLocaleTimeString(uiLocale(),
            twelve && minutes % 60 === 0 ? { hour: 'numeric' } : { hour: '2-digit', minute: '2-digit' })
        return html`
            ${win.days.length > 1 ? html`${win.days.map((day, i) => html`
                <div class="day-head day ${i === todayIdx ? 'today' : ''}" style="grid-column: span ${win.perDay};">
                    <span class="num">${day.toLocaleDateString(uiLocale(), { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>`)}
                <div class="corner"></div>` : nothing}
            ${win.days.map(() => win.hours.map(each => html`
                <div class="day-head hour" style="grid-column: span ${each.span};"><span class="num">${hour(each.minutes)}</span></div>`))}`
    }

    private isWeekend(day: Date): boolean {
        return day.getDay() === 0 || day.getDay() === 6
    }

    private renderRow(resource: PlanningResource, win: PlanningAxis, nowAt: number | undefined) {
        const pctPerDay = 100 / win.count
        const blocks = this.blocks.filter(b => b.resourceId === resource.id && b.start && b.end)
        const places = blocks.map(block => { const { startIdx, endIdx } = this.blockIdx(block, win); return { start: startIdx, end: endIdx } })
        // by hours, what is at the same time goes one under another
        const { line, lines } = win.byHours ? stacked(places) : { line: [], lines: 1 }
        const ghost = this.drag?.moved && this.drag.targetResourceId === resource.id ? this.drag : null
        const pending = this.pending && pendingChanged(this.pending) && this.pending.resourceId === resource.id ? this.pending : null
        return html`
            <div class="label" title="${resource.label ?? ''}">
                <span class="res-name">${resource.icon ? icon(resource.icon) : nothing}${resource.label}</span>
                ${this.attributeColumns.map((_, i) => html`<span class="attr">${(resource.attributes ?? [])[i] ?? ''}</span>`)}
            </div>
            <div class="lane" data-resource-id="${resource.id}" style="${lines > 1 ? `min-height: ${lines * 1.75 + .5}rem;` : nothing}">
                <div class="cells ${this.rangeSelectActionId ? 'selectable' : ''}"
                     @pointerdown="${(e: PointerEvent) => this.onCellsPointerDown(e, resource.id!)}"
                     @pointermove="${(e: PointerEvent) => this.onCellsPointerMove(e)}"
                     @pointerup="${() => this.onCellsPointerUp()}"
                     @pointercancel="${() => this.endDrag()}">
                    ${win.byHours
                        ? win.days.map(() => win.hours.map(each => html`<div class="cell" style="grid-column: span ${each.span};"></div>`))
                        : win.days.map(day => html`<div class="cell ${this.isWeekend(day) ? 'weekend' : ''}"></div>`)}
                </div>
                ${nowAt != null ? html`<div class="today-line" style="left: ${nowAt * pctPerDay}%;"></div>` : nothing}
                ${blocks.map((block, index) => {
                    const { start: startIdx, end: endIdx } = places[index]
                    if (endIdx <= -1 || startIdx >= win.count) {
                        return nothing
                    }
                    const visibleStart = Math.max(0, startIdx)
                    const visibleEnd = Math.min(win.count - 1, endIdx)
                    const dragging = this.drag?.moved && this.drag.blockId === block.id
                    const resizing = this.resize?.blockId === block.id ? this.resize : null
                    const shownStart = resizing ? Math.max(0, resizing.startIdx) : visibleStart
                    const shownEnd = resizing ? Math.min(win.count - 1, resizing.endIdx) : visibleEnd
                    const tooltip = block.summary
                        ?? `${block.label ?? ''} · ${win.byHours ? `${win.text(block.start!, uiLocale())} → ${win.text(block.end!, uiLocale())}` : `${block.start} → ${block.end}`}${block.status ? ` · ${block.status}` : ''}`
                    return html`
                        <div class="block ${this.selectActionId ? 'clickable' : ''} ${this.moveActionId ? 'draggable' : ''} ${dragging ? 'dragging' : ''}"
                             title="${tooltip}"
                             tabindex="0" role="button"
                             aria-label="${tooltip}"
                             aria-describedby="${this.moveActionId || this.resizeActionId ? 'planning-keys' : nothing}"
                             @keydown="${(e: KeyboardEvent) => this.onBlockKeydown(e, block)}"
                             @focus="${() => { this.activeBlockId = block.id! }}"
                             style="${lines > 1 ? `top: ${line[index] * 1.75 + 1.125}rem; ` : ''}left: ${shownStart * pctPerDay}%; width: ${(shownEnd - shownStart + 1) * pctPerDay}%; ${block.color ? `--mateu-planning-block: ${block.color}; ${inkOn(block.color) ? `--mateu-planning-block-ink: ${inkOn(block.color)};` : ''}` : ''}"
                             @dblclick="${this.openActionId ? () => this.emit(this.openActionId!, { _blockId: block.id }) : nothing}"
                             @pointerdown="${(e: PointerEvent) => this.onBlockPointerDown(e, block, startIdx)}"
                             @pointermove="${(e: PointerEvent) => this.onBlockPointerMove(e)}"
                             @pointerup="${() => this.onBlockPointerUp(block)}"
                             @pointercancel="${() => this.endDrag()}"
                        >${this.resizeActionId ? html`<span class="handle start"
                                @pointerdown="${(e: PointerEvent) => this.onHandlePointerDown(e, block, 'start', startIdx, endIdx)}"
                                @pointermove="${(e: PointerEvent) => this.onHandlePointerMove(e)}"
                                @pointerup="${(e: PointerEvent) => this.onHandlePointerUp(e)}"></span>` : nothing}${block.icon ? icon(block.icon) : nothing}${block.label}${this.resizeActionId ? html`<span class="handle end"
                                @pointerdown="${(e: PointerEvent) => this.onHandlePointerDown(e, block, 'end', startIdx, endIdx)}"
                                @pointermove="${(e: PointerEvent) => this.onHandlePointerMove(e)}"
                                @pointerup="${(e: PointerEvent) => this.onHandlePointerUp(e)}"></span>` : nothing}</div>
                    `
                })}
                ${this.range && this.range.resourceId === resource.id ? (() => {
                    const { startIdx, endIdx } = rangeOf(this.range!.anchorIdx, this.range!.currentIdx)
                    return html`<div class="range" style="left: ${startIdx * pctPerDay}%; width: ${(endIdx - startIdx + 1) * pctPerDay}%;"></div>`
                })() : nothing}
                ${pending ? html`
                    <div class="ghost pending-ghost"
                         style="left: ${pending.startIdx * pctPerDay}%; width: ${(pending.endIdx - pending.startIdx + 1) * pctPerDay}%;"></div>
                ` : nothing}
                ${ghost ? html`
                    <div class="ghost"
                         style="left: ${ghost.targetStartIdx * pctPerDay}%; width: ${Math.min(ghost.duration, win.count - ghost.targetStartIdx) * pctPerDay}%;"></div>
                ` : nothing}
            </div>
        `
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-planning-board": MateuPlanningBoard
    }
}
