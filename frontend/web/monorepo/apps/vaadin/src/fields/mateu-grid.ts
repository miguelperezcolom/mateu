import {customElement, property, state} from "lit/decorators.js";
import { readOnlyGridLayout, fitColumnToWidth, freezeRowEditorButton } from '@infra/ui/foldoutGeometry.ts'
import { css, html, nothing, PropertyValues, TemplateResult } from "lit";
import '@vaadin/horizontal-layout'
import '@vaadin/vertical-layout'
import '@vaadin/form-layout'
import '@vaadin/app-layout'
import '@vaadin/app-layout/vaadin-drawer-toggle'
import '@vaadin/tabs'
import '@vaadin/tabs/vaadin-tab'
import "@vaadin/menu-bar"
import '@vaadin/button'
import './mateu-field'
import { modifiersMatch } from '@components/shortcuts'
import MetadataDrivenElement from "@infra/ui/MetadataDrivenElement";
import FormField from "@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts";
import { renderColumnOrGroup, renderEditableCell } from "../grid/renderColumn.ts";
import { type AggregatableColumn, buildAggregateFooters, totalsOfRows } from "@infra/ui/listingGroups.ts";
import { isBlankRow, rowColumnsOf, rowKey, rowsStacked } from "@infra/ui/gridRows.ts";
import { formatNumberCell } from "@infra/ui/columnAlign.ts";
import { valueLabel } from "@infra/ui/renderers/columnRenderers/valueLabel.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import {GridActiveItemChangedEvent, GridItemToggleEvent, GridSelectedItemsChangedEvent} from "@vaadin/grid/all-imports";
import { badge } from "@infra/ui/badgeStyles.ts";
import {ifDefined} from "lit/directives/if-defined.js";
import {columnBodyRenderer, gridRowDetailsRenderer} from "@vaadin/grid/lit";
import { detailIndicatorColumn } from "../grid/detailIndicatorColumn.ts";
import '@vaadin/icon';
import '@vaadin/icons';
import {dialogRenderer} from "@vaadin/dialog/lit";
import {nanoid} from "nanoid";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types"
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { emptyGridText } from '@infra/ui/emptyGridText.ts'
import { humanizeFieldId } from '@infra/ui/humanize.ts'
import '@infra/ui/mateu-bulk-bar.ts'
import { actionScopeOf } from '@infra/ui/actionBar.ts'
import { pressButton } from '@infra/ui/renderers/buttonRenderer.ts'
import { interpolate } from '@infra/ui/interpolation.ts'
import { SELECTION_CHANGED_EVENT } from '@infra/ui/selectionGate.ts'
import type Button from '@mateu/shared/apiClients/dtos/componentmetadata/Button.ts'

/** A grid field with a bulk bar (`bulkActions`) selects rows — read-only too (§4). */
export const gridHasBulkBar = (field: { bulkActions?: unknown[] } | undefined): boolean =>
    Array.isArray(field?.bulkActions) && field!.bulkActions!.length > 0

/** The columns of a grid as one flat list, the ones under a group heading included. */
const leafColumns = (columns: unknown[] | undefined): AggregatableColumn[] =>
    (columns ?? []).flatMap((c: any) => {
        const m = c?.metadata ?? c
        if (m?.type === 'GridGroupColumn') return leafColumns(m.columns)
        return m?.id ? [m as AggregatableColumn] : []
    })

/**
 * The grid's name for assistive technology: its label, or — when the label is hidden (a grid opening
 * a section or tab named like it drops its own label, the server's RepeatedGridLabel) — its
 * humanized field id, which is what the hidden label said.
 */
export const gridAccessibleName = (field: { label?: string | null, fieldId?: string } | undefined): string | undefined => {
    const label = typeof field?.label === 'string' ? field.label.trim() : ''
    if (label && label !== 'null') return label
    return field?.fieldId ? humanizeFieldId(field.fieldId) : undefined
}

/** The active element, crossing shadow-DOM boundaries. */
const deepActiveElement = (): Element | null => {
    let el: Element | null = document.activeElement
    while (el?.shadowRoot?.activeElement) {
        el = el.shadowRoot.activeElement
    }
    return el
}

/** Whether `node` is `ancestor` or nested within it, crossing shadow-DOM boundaries. */
const containsDeep = (ancestor: Element, node: Element | null): boolean => {
    let cur: Node | null = node
    while (cur) {
        if (cur === ancestor) return true
        cur = (cur as Element).assignedSlot
            ?? cur.parentNode
            ?? ((cur as ShadowRoot).host ?? null)
    }
    return false
}

@customElement('mateu-grid')
export class MateuGrid extends MetadataDrivenElement {

    @property()
    field: FormField | undefined

    @property()
    state: ComponentState = {}

    @property()
    data: ComponentData = {}

    @property()
    appState: ComponentState = {}

    @property()
    appData: ComponentData = {}

    @property()
    selectedItems: any[] | undefined

    @state()
    detailsOpenedItems: any[] = []

    // Row the pointer is currently over, used to paint a hover highlight on clickable grids.
    // Vaadin sets pointer-events:none on the shadow rows/cells, so a CSS ::part(row):hover never
    // matches; instead we track the hovered row in JS and tag its cells with a part name.
    private hoveredItem: unknown = null

    private onGridHoverMove = (e: MouseEvent) => {
        const grid = e.currentTarget as unknown as {
            getEventContext: (ev: Event) => { item?: unknown }, generateCellPartNames: () => void }
        const item = grid.getEventContext(e)?.item ?? null
        if (item !== this.hoveredItem) {
            this.hoveredItem = item
            // generateCellPartNames() re-runs cellPartNameGenerator; requestContentUpdate() does not.
            grid.generateCellPartNames()
        }
    }

    private onGridHoverLeave = (e: MouseEvent) => {
        if (this.hoveredItem !== null) {
            this.hoveredItem = null
            ;(e.currentTarget as unknown as { generateCellPartNames: () => void }).generateCellPartNames()
        }
    }

    // Tags every cell of the hovered row with the "hovered-cell" part so CSS can highlight it.
    private hoverCellPartNameGenerator = (_column: unknown, model: { item?: unknown }) =>
        model?.item != null && model.item === this.hoveredItem ? 'hovered-cell' : ''

    /** This grid's own width, for a grid edited in its cells: too narrow for them, rows stack. */
    @state()
    private width = 0

    private resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(entries => {
        const width = Math.round(entries[0]?.contentRect.width ?? 0)
        if (width !== this.width) this.width = width
    })

    /** The row whose cell has the focus (move up / move down act on it). */
    @state()
    private focusedRow: Record<string, unknown> | null = null

    /** "+" was pressed with this many rows: the first cell of the row it adds takes the focus. */
    private focusAfterAdd: number | null = null

    connectedCallback() {
        super.connectedCallback()
        document.addEventListener('keydown', this._onRowKey)
        this.resizeObserver?.observe(this)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        document.removeEventListener('keydown', this._onRowKey)
        this.resizeObserver?.disconnect()
    }

    /** A cell of `row` took the focus (renderEditableCell). */
    rowFocused = (row: Record<string, unknown>) => {
        this.focusedRow = row
    }

    /** Asks the server for a new row; its first cell takes the focus once it is there. */
    private addRow() {
        if (this.field?.rowsNotCreatable) return
        this.focusAfterAdd = this.currentItems().length
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.id + '_add' },
            bubbles: true, composed: true
        }))
    }

    /** Moves the focused row one place up or down (the server keeps the order with the form). */
    private moveFocusedRow(direction: 'up' | 'down') {
        const row = this.focusedRow
        if (!row) return
        this.state[this.id + '_selected_items'] = [row]
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.id + (direction === 'up' ? '_move-up' : '_move-down') },
            bubbles: true, composed: true
        }))
    }

    /** The editor of `column` in the row filed under `key`, once it is drawn. */
    private editorOf(key: string, column?: string): HTMLElement | null {
        const selector = `[data-row-key="${CSS.escape(key)}"]` + (column ? `[data-col="${CSS.escape(column)}"]` : '')
        return this.renderRoot.querySelector<HTMLElement>(selector)
    }

    private focusEditor(key: string, column?: string, tries = 4) {
        requestAnimationFrame(() => {
            const editor = this.editorOf(key, column)
            if (editor) {
                editor.focus()
                return
            }
            if (tries > 0) this.focusEditor(key, column, tries - 1)
        })
    }

    /** Enter in a cell: the same column of the next row; after the last one, a new row (unless the
        last one is a row just added and still empty). */
    moveDown = (row: Record<string, unknown>, column: string) => {
        const items = this.currentItems()
        const at = items.indexOf(row)
        if (at >= 0 && at < items.length - 1) {
            const next = items[at + 1]
            const index = at + 1
            ;this.renderRoot.querySelector<HTMLElement & { scrollToIndex?: (i: number) => void }>('vaadin-grid')?.scrollToIndex?.(index)
            this.focusEditor(rowKey(next, index), column)
        } else if (at === items.length - 1 && !isBlankRow(row)) {
            this.addRow()
        }
    }

    protected updated(changed: PropertyValues) {
        super.updated(changed)
        const items = this.currentItems()
        if (this.focusAfterAdd !== null && Array.isArray(items) && items.length > this.focusAfterAdd) {
            this.focusAfterAdd = null
            const index = items.length - 1
            ;this.renderRoot.querySelector<HTMLElement & { scrollToIndex?: (i: number) => void }>('vaadin-grid')?.scrollToIndex?.(index)
            this.focusEditor(rowKey(items[index], index))
        }
    }

    /** The grid's current rows (local collection or fetched remote content). */
    private currentItems(): any[] {
        if (this.field?.remoteCoordinates) return this.data?.[this.id]?.content ?? []
        if (this.field?.fieldId && this.state) return this.state[this.field.fieldId] ?? []
        return []
    }

    /** Select a row (mark it and fire the @OnRowSelected action, exactly like a row click). */
    private selectRow(item: any) {
        if (!item || !this.field?.onItemSelectionActionId) return
        this.selectedItems = [item]
        this.state[this.id + '_selected_items'] = [item]
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: this.field.onItemSelectionActionId,
                parameters: { _clickedRow: item }
            },
            bubbles: true,
            composed: true
        }))
    }

    // @OnRowSelected(shortcut="ctrl+shift") → select row N with the base combo plus a digit
    // (ctrl+shift+1 = first row …). Matches e.code (Digit/Numpad) so it's layout/NumLock independent.
    private _onRowKey = (e: KeyboardEvent) => {
        const base = this.field?.rowSelectionShortcut
        if (!base || !this.field?.onItemSelectionActionId) return
        // The listener is on document, so scope it: ignore the shortcut when this grid is off-screen
        // or when the user is typing into an editable control that lives outside this grid.
        if (!this._isRowShortcutRelevant()) return
        if (!modifiersMatch(base, e)) return
        const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
        if (!m) return
        const items = this.currentItems()
        const idx = parseInt(m[1], 10) - 1
        if (idx >= items.length) return
        e.preventDefault()
        this.selectRow(items[idx])
    }

    /** True when the row-selection shortcut should act: grid is visible and focus isn't in an
        editable control outside this grid (so typing elsewhere doesn't trigger a selection). */
    private _isRowShortcutRelevant(): boolean {
        if (this.offsetParent === null && this.getClientRects().length === 0) return false
        const active = deepActiveElement()
        if (active && active !== document.body && !containsDeep(this, active)) {
            const tag = active.tagName?.toLowerCase() ?? ''
            const isEditable = (active as HTMLElement).isContentEditable
                || /^(input|textarea|select)$/.test(tag)
                || (tag.startsWith('vaadin-') && /(field|combo|picker|area|select)/.test(tag))
            if (isEditable) return false
        }
        return true
    }

    /** The remote rows of this field were asked for (see render): reset when the field changes. */
    private remoteRowsRequested = false

    protected willUpdate(changed: PropertyValues) {
        super.willUpdate(changed)
        if (changed.has('field')) this.remoteRowsRequested = false
    }

    handleButtonClick = (actionId: string) => {
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId,
            },
            bubbles: true,
            composed: true
        }))
    }

    private rangeStartItem?: any;

    handleItemToggle(event: GridItemToggleEvent<any>) {
        const { item, selected, shiftKey } = event.detail;

        // If the anchor point isn't set, set it to the current item
        this.rangeStartItem ??= item;

        if (shiftKey) {

            let items = []
            if (this.field?.fieldId && this.state && this.state[this.field.fieldId]) {
                items = this.state[this.field.fieldId]
            }

            // Calculcate the range of items between the anchor point and
            // the current item
            const [rangeStart, rangeEnd] = [this.rangeStartItem, item]
                .map((i) => items.indexOf(i))
                .sort((a, b) => a - b);
            const rangeItems = items.slice(rangeStart, rangeEnd + 1);

            // Update the selection state of items within the range
            // based on the state of the current item
            const newSelectedItems = new Set(this.selectedItems);
            rangeItems.forEach((rangeItem: any) => {
                if (selected) {
                    newSelectedItems.add(rangeItem);
                } else {
                    newSelectedItems.delete(rangeItem);
                }
            });
            this.selectedItems = [...newSelectedItems]
            this.state[this.id + '_selected_items'] = this.selectedItems
        }

        // Update the anchor point to the current item
        this.rangeStartItem = item;
    }


    render():TemplateResult {
        let items = []
        if (this.field?.fieldId && this.state && this.state[this.field.fieldId]) {
            items = this.state[this.field.fieldId]
        }
        const showDetail = this.state[this.field?.fieldId + '_show_detail'] || (this.state['_show_detail'] && this.state['_show_detail'][this.field!.fieldId])
        if (this.field?.remoteCoordinates) {
            const coords = this.field.remoteCoordinates;
            const filter = ''

            if (this.data[this.id] && ((this.data[this.id].searchSignature || filter) && this.data[this.id].searchSignature != filter)) {
                this.data[this.id] = undefined
                // rows of another search: these are asked for again
                this.remoteRowsRequested = false
            }
            if (this.data[this.id]
                && this.data[this.id].content
                && this.data[this.id].totalElements) {
                items = this.data[this.id].content
            } else if (!this.remoteRowsRequested) {
                // Once per field, not once per render: an answer with no rows (totalElements 0) is
                // an answer, and it used to be asked for again on every render — each answer being
                // one — until the request-loop breaker stopped it (as mateu-field's remote options).
                this.remoteRowsRequested = true
                this.dispatchEvent(new CustomEvent('action-requested', {
                    detail: {
                        actionId: coords.action,
                        parameters: {
                            searchText: filter,
                            fieldId: this.field?.fieldId,
                            size: 200,
                            page: 0,
                            sort: undefined
                        }
                    },
                    bubbles: true,
                    composed: true
                }))
            }
        }

        // Vaadin distinguishes rows (for selection/active item) by item-id-path = "_rowNumber".
        // Nested/read-only grids may arrive without it (the backend only stamps _rowNumber on
        // direct collection fields), which makes every row share the same id, so selecting one
        // selects all. Stamp a per-row index here as a fallback so each row has a distinct id.
        if (Array.isArray(items)) {
            items.forEach((row: any, i: number) => {
                if (row && typeof row === 'object' && row._rowNumber === undefined) {
                    row._rowNumber = i
                }
            })
        }

        // Inline editing: just the grid with editable cells — no detail form / master-detail layout.
        // Where the cells do not fit side by side (a phone), every row is a stacked form.
        if (this.field?.inlineEditing) {
            if (!this.field.readOnly && rowsStacked(this.width, rowColumnsOf(this.field))) return this.renderStackedRows(items)
            return this.renderMaster(items)
        }

        if (this.field?.formPosition && this.field?.formPosition.startsWith('modal')) {
            const grid = this;
            return html`

                ${this.renderMaster(items)}

                <vaadin-dialog
                        .opened="${showDetail}"
                        @closed="${() => {
                            grid.dispatchEvent(new CustomEvent('action-requested', {
                                detail: {
                                    actionId: grid.field?.fieldId + '_cancel'
                                },
                                bubbles: true,
                                composed: true
                            }))
                        }}"
                        ${dialogRenderer(() => {
                            return html`
                            <mateu-event-interceptor .target="${grid}">
                                <div id="container" style="${this.field?.formStyle??'display: contents;'}">
                                    <mateu-component id="${this.field?.fieldId}-container"></mateu-component>
                                </div>
                            </mateu-event-interceptor>
                            `}, [() => nanoid()])}
                ></vaadin-dialog>
                
            `

        } else {
            // Master + inline detail editor. A plain flex layout instead of vaadin-master-detail-layout:
            // that component renders the slotted detail as an off-screen overlay in the current Vaadin
            // version (the detail form never became visible), so the row's "Edit" appeared to do nothing.
            // Column by default (detail below the grid); row when @DetailPosition is left/right — and
            // column again where the two do not fit side by side (a phone, a drawer: the container
            // query in the styles, so it is the grid's own width that counts).
            const side = this.field?.formPosition
            const horizontal = side === 'left' || side === 'right'
            // The detail container must stay in the DOM even when hidden (applyFragment targets it by
            // id), so we toggle visibility rather than presence.
            return html`
            <div class="master-detail">
              <div class="panes ${horizontal ? `side ${side}` : ''}" style="${showDetail && this.field?.minHeightWhenDetailVisible ? 'min-height: ' + this.field?.minHeightWhenDetailVisible + ';' : ''}">
                <div class="master">
                    ${this.renderMaster(items)}
                </div>
                <div class="detail" style="${showDetail ? '' : 'display: none;'}${this.field?.formStyle ?? ''}">
                    <div id="container">
                        <mateu-component id="${this.field?.fieldId}-container"></mateu-component>
                    </div>
                </div>
              </div>
            </div>`
        }

    }

    public renderMaster(items: any) {
        const selectedItems = this.selectedItems || []
        // read-only (a record's view page): a plain table — all rows, columns fit, cells wrap
        const layout = readOnlyGridLayout(this.field?.readOnly, items?.length ?? 0)
        // some column without a width of its own takes what the fixed ones leave
        const leftover = !!this.field?.columns?.some(column => !(column?.metadata as { width?: string } | undefined)?.width)
        const columns = this.field?.readOnly ? (this.field?.columns ?? []).map(column => fitColumnToWidth(column, items ?? [], leftover)) : this.field?.columns?.map(freezeRowEditorButton)
        // the rows are all here (they travel in the form's state), so the totals follow an edited cell
        const metas = leafColumns(this.field?.columns)
        const totals = totalsOfRows(metas, items)
        const footers = totals ? buildAggregateFooters(metas, { aggregates: totals }, undefined) : undefined

        return html`<vaadin-vertical-layout style="width: 100%;">
            <!-- The field label is rendered by the surrounding mateu-field wrapper; rendering it
                 here too would duplicate it (e.g. "Guests / Guests"). -->
            ${gridHasBulkBar(this.field) ? this.renderBulkBar() : nothing}
            <vaadin-grid
                    ?clickable="${!!this.field?.onItemSelectionActionId}"
                    .cellPartNameGenerator="${ifDefined(this.field?.onItemSelectionActionId ? this.hoverCellPartNameGenerator : undefined)}"
                    @mousemove="${ifDefined(this.field?.onItemSelectionActionId ? this.onGridHoverMove : undefined)}"
                    @mouseleave="${ifDefined(this.field?.onItemSelectionActionId ? this.onGridHoverLeave : undefined)}"
                    style="${this.field?.onItemSelectionActionId ? 'cursor: pointer;' : ''}${this.field?.style ?? ''}"
                    class="${this.field?.cssClasses}"
                    theme="${ifDefined(layout.theme)}"
                    .accessibleName="${gridAccessibleName(this.field)}"
                    .items="${items}"
                    .selectedItems="${selectedItems}"
                    item-id-path="${this.field?.itemIdPath}"
                    @selected-items-changed="${(e: GridSelectedItemsChangedEvent<any>) => {
                        const before = this.state[this.id + '_selected_items']
                        this.selectedItems = e.detail.value;
                        this.state[this.id + '_selected_items'] = this.selectedItems
                        // the bulk bar (and any selection-gated button) follows the selection
                        if ((before?.length ?? 0) !== (this.selectedItems?.length ?? 0) || before !== this.selectedItems) {
                            this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
                        }
                    }}"
                    @item-toggle="${this.handleItemToggle}"
                    @click="${ifDefined(this.field?.onItemSelectionActionId ? (e: MouseEvent) => {
            // A click on an in-row control (the "Edit" button, an action/link cell, a checkbox…)
            // must NOT also fire row selection: clicking Edit dispatches `<field>_select` (opens the
            // detail editor) AND, without this guard, `<field>_selected` — whose response rebuilds
            // the state with the pre-click `_show_detail=false`, immediately closing the editor. So
            // the row only appeared selected. Skip selection when the click originates from a control.
            if (e.composedPath().some((el) => el instanceof HTMLElement &&
                (el.localName === 'vaadin-button' || el.localName === 'button' || el.localName === 'a' ||
                 el.localName === 'vaadin-checkbox' || el.getAttribute?.('role') === 'button'))) return
            // Row-click selection: Vaadin's active-item is not reliably set by a click on a
            // read-only grid, so resolve the clicked row from the grid event context instead.
            const grid = e.currentTarget as unknown as { getEventContext: (ev: Event) => { item?: unknown } }
            const item = grid.getEventContext(e)?.item
            // selectRow carries the row so the handler can read it via HttpRequest.getClickedRow(...).
            if (item) this.selectRow(item)
        } : undefined)}"
                    @active-item-changed="${ifDefined((this.field?.detailPath && !this.field?.useButtonForDetail)?(event: GridActiveItemChangedEvent<any>) => {
            if (this.field?.detailPath) {
                const row = event.detail.value
                if (row) {
                    this.detailsOpenedItems = [row]
                } else {
                    this.detailsOpenedItems = []
                }
            }
        }:undefined)}"
                    .detailsOpenedItems="${this.detailsOpenedItems}"
                    ${ifDefined(this.field?.detailPath?gridRowDetailsRenderer<any>((item) => html`${renderComponent(
            this,
            item[this.field?.detailPath!],
            this.baseUrl,
            this.state,
            this.data,
            this.appState,
            this.appData
        )}`):undefined)}
                    ?all-rows-visible=${layout.allRowsVisible}
            >
                <span slot="empty-state">${emptyGridText(this.field?.label)}</span>
                ${((this.field?.readOnly || this.field?.inlineEditing) && !gridHasBulkBar(this.field))?nothing:html`
                    <vaadin-grid-selection-column drag-select></vaadin-grid-selection-column>
                `}
                ${this.field?.detailPath && !this.field?.useButtonForDetail ? detailIndicatorColumn() : nothing}
                ${columns?.map((column: any) =>
            renderColumnOrGroup(column, this, this.baseUrl, this.state, this.data, this.appState, this.appData, footers))}

                ${(this.field?.inlineEditing && !this.field?.readOnly && !this.field?.rowsNotDeletable)?html`
                    <vaadin-grid-column width="3.5rem" flex-grow="0" frozen-to-end
                            ${columnBodyRenderer<any>((row) => html`
                                <vaadin-button theme="tertiary icon error" title="${chromeText('removeRow')}" aria-label="${chromeText('removeRow')}"
                                    @click="${() => {
                                        this.state[this.id + '_selected_items'] = [row]
                                        this.dispatchEvent(new CustomEvent('action-requested', {
                                            detail: { actionId: this.id + '_remove' },
                                            bubbles: true, composed: true
                                        }))
                                    }}">
                                    <vaadin-icon icon="vaadin:trash"></vaadin-icon>
                                </vaadin-button>`, [])}
                    ></vaadin-grid-column>
                `:nothing}

                ${this.field?.useButtonForDetail?html`
                    <!-- frozen to the end like the per-row editor button before it: frozen-to-end columns
                         must close the row, and a wide grid keeps both in view -->
                    <vaadin-grid-column
                            width="44px"
                            flex-grow="0"
                            frozen-to-end
                            ${columnBodyRenderer<any>(
            (person, { detailsOpened }) => html`
              <vaadin-button
                theme="tertiary icon"
                title="${detailsOpened ? chromeText('collapse') : chromeText('expand')}"
                aria-label="${chromeText('toggleDetails')}"
                aria-expanded="${detailsOpened ? 'true' : 'false'}"
                @click="${() => {
                this.detailsOpenedItems = this.detailsOpenedItems.length?
                    (this.detailsOpenedItems[0]._rowNumber == person._rowNumber?[]:[person]):[person]
            }}"
              >
                <vaadin-icon
                  .icon="${detailsOpened ? 'lumo:angle-down' : 'lumo:angle-right'}"
                ></vaadin-icon>
              </vaadin-button>
            `,
            []
        )}
                    ></vaadin-grid-column>
                `:nothing}

            </vaadin-grid>
            ${(this.field?.readOnly)?nothing:
              this.field?.inlineEditing?html`
                    <vaadin-horizontal-layout theme="spacing">
                        <!-- Inline mode: rows are removed with the per-row trash button; up and down
                             move the row being edited. -->
                        ${this.renderRowsToolbar()}
                    </vaadin-horizontal-layout>
                `:html`
                    <vaadin-horizontal-layout theme="wrap">
                        ${this.field?.rowsNotCreatable?nothing:html`<vaadin-button theme="tertiary" @click="${() => this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.id + '_add' },
            bubbles: true, composed: true
        }))}"><vaadin-icon icon="vaadin:plus" slot="prefix"></vaadin-icon>${chromeText('addRow')}</vaadin-button>`}
                        ${this.field?.rowsNotDeletable?nothing:html`<vaadin-button theme="tertiary error" @click="${() => this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.id + '_remove' },
            bubbles: true, composed: true
        }))}"><vaadin-icon icon="vaadin:minus" slot="prefix"></vaadin-icon>${chromeText('removeRow')}</vaadin-button>`}
                        ${!this.rowsMovable ? nothing : html`
                        <vaadin-button theme="tertiary icon" title="${chromeText('moveUp')}" aria-label="${chromeText('moveUp')}" @click="${() => this.dispatchEvent(new CustomEvent('action-requested', {
                            detail: { actionId: this.id + '_move-up' },
                            bubbles: true, composed: true
                        }))}"><vaadin-icon icon="vaadin:arrow-up"></vaadin-icon></vaadin-button>
                        <vaadin-button theme="tertiary icon" title="${chromeText('moveDown')}" aria-label="${chromeText('moveDown')}" @click="${() => this.dispatchEvent(new CustomEvent('action-requested', {
                            detail: { actionId: this.id + '_move-down' },
                            bubbles: true, composed: true
                        }))}"><vaadin-icon icon="vaadin:arrow-down"></vaadin-icon></vaadin-button>`}
                    </vaadin-horizontal-layout>
                `}
        </vaadin-vertical-layout>`;
    }

    private renderRowsToolbar(): TemplateResult {
        return html`${this.field?.rowsNotCreatable?nothing:html`<vaadin-button theme="tertiary" @click="${() => this.addRow()}"><vaadin-icon icon="vaadin:plus" slot="prefix"></vaadin-icon>${chromeText('addRow')}</vaadin-button>`}
            ${!this.rowsMovable ? nothing : html`<vaadin-button theme="tertiary icon" title="${chromeText('moveUp')}" aria-label="${chromeText('moveUp')}" ?disabled="${!this.focusedRow}" @click="${() => this.moveFocusedRow('up')}"><vaadin-icon icon="vaadin:arrow-up"></vaadin-icon></vaadin-button>
            <vaadin-button theme="tertiary icon" title="${chromeText('moveDown')}" aria-label="${chromeText('moveDown')}" ?disabled="${!this.focusedRow}" @click="${() => this.moveFocusedRow('down')}"><vaadin-icon icon="vaadin:arrow-down"></vaadin-icon></vaadin-button>`}`
    }

    /** Fixed rows (none added, none removed) have no order to change: no arrows. */
    private get rowsMovable(): boolean {
        return !(this.field?.rowsNotCreatable && this.field?.rowsNotDeletable)
    }

    /**
     * The rows of a grid edited in its cells where the cells do not fit side by side: each row a
     * stacked form — its number, its fields with their labels, and its remove button.
     */
    private renderStackedRows(items: Record<string, unknown>[]): TemplateResult {
        type Column = GridColumn & { editable?: boolean }
        const columns = ((this.field?.columns ?? []) as { metadata?: Column }[])
            .map(c => (c?.metadata ?? c) as Column).filter(c => c?.id && c.stereotype !== 'button')
        return html`<div class="stacked" role="list" aria-label="${ifDefined(gridAccessibleName(this.field))}">
            ${(items ?? []).length === 0 ? html`<div class="stacked-empty">${emptyGridText(this.field?.label)}</div>` : nothing}
            ${(items ?? []).map((row, index: number) => html`
                <div class="stacked-row" role="listitem">
                    <div class="stacked-head">
                        <span class="stacked-number">${index + 1}</span>
                        ${this.field?.rowsNotDeletable?nothing:html`<vaadin-button theme="tertiary icon error" title="${chromeText('removeRow')}" aria-label="${chromeText('removeRow')}"
                            @click="${() => {
                                this.state[this.id + '_selected_items'] = [row]
                                this.dispatchEvent(new CustomEvent('action-requested', {
                                    detail: { actionId: this.id + '_remove' }, bubbles: true, composed: true
                                }))
                            }}"><vaadin-icon icon="vaadin:trash"></vaadin-icon></vaadin-button>`}
                    </div>
                    ${columns.map(column => column.editable
                        ? renderEditableCell(row, column, this, this.state, { label: true })
                        : html`<div class="stacked-readonly"><span class="stacked-label">${column.label}</span><span>${formatNumberCell(valueLabel(row[column.id], column.valueLabels), column.dataType, document.documentElement.lang) ?? ''}</span></div>`)}
                </div>`)}
            <vaadin-horizontal-layout theme="spacing">${this.renderRowsToolbar()}</vaadin-horizontal-layout>
        </div>`
    }

    /**
     * The grid's bulk bar (design/backoffice-components.md §4): its actions see THIS grid's
     * selection (`<fieldId>_selected_items`), run with the component state (the server reads the
     * selection there) and "Clear selection" empties it and puts the focus back on the grid.
     */
    private renderBulkBar(): TemplateResult {
        const fieldId = this.field?.fieldId ?? this.id
        const scope = actionScopeOf({ state: this.state, data: this.data, appState: this.appState, appData: this.appData }, fieldId)
        return html`<mateu-bulk-bar
                style="width: 100%;"
                .buttons="${this.field?.bulkActions ?? []}"
                .scope="${scope}"
                .evalLabel="${(raw: string) => interpolate(raw, this.state, this.data)}"
                .press="${(button: Button, confirmed: boolean, from: HTMLElement) => pressButton(from, button, confirmed)}"
                .clear="${() => this.clearSelection()}"
                .returnFocus="${() => (this.renderRoot.querySelector('vaadin-grid') as HTMLElement | null)?.focus()}"
        ></mateu-bulk-bar>`
    }

    /** Empties this grid's selection (the bulk bar's "Clear selection"). */
    clearSelection() {
        this.selectedItems = []
        this.state[this.id + '_selected_items'] = []
        this.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { bubbles: true, composed: true }))
    }

    static styles = css`
        /* a number typed in a cell lines up with its header */
        [theme~="align-end"] > input { text-align: end; --_lumo-text-field-overflow-mask-image: none; -webkit-mask-image: none; mask-image: none; }
        ${badge}

        /* Clickable grids (a row-selection action is wired) give visual feedback: the host sets a
           pointer cursor (inline, inherited by the slotted cell content), and the cells of the
           hovered row — tagged "hovered-cell" by cellPartNameGenerator — get a subtle highlight. */
        vaadin-grid[clickable]::part(hovered-cell) {
            background-color: var(--lumo-primary-color-10pct);
            cursor: pointer;
        }

        :host { display: block; width: 100%; }
        .master-detail { container-type: inline-size; width: 100%; }
        .stacked { display: flex; flex-direction: column; gap: var(--lumo-space-s, .5rem); width: 100%; }
        .stacked-row { display: flex; flex-direction: column; gap: var(--lumo-space-xs, .25rem);
            padding: var(--lumo-space-s, .5rem) var(--lumo-space-m, 1rem);
            border: 1px solid var(--lumo-contrast-10pct); border-radius: var(--lumo-border-radius-m, .5rem); }
        .stacked-head { display: flex; align-items: center; justify-content: space-between; }
        .stacked-number { font-weight: 600; color: var(--lumo-secondary-text-color); }
        .stacked-readonly { display: flex; flex-direction: column; font-size: var(--lumo-font-size-s); }
        .stacked-label { color: var(--lumo-secondary-text-color); font-size: var(--lumo-font-size-xs); }
        .stacked-empty { color: var(--lumo-secondary-text-color); }
        .panes { display: flex; flex-direction: column; gap: var(--lumo-space-m, 1rem); width: 100%; }
        .master, .detail { width: 100%; min-width: 0; box-sizing: border-box; }
        .detail { max-width: 100%; }
        .detail #container { padding: 0 0 2rem; background-color: var(--lumo-base-color); }
        @container (min-width: 40rem) {
            .panes.side { flex-direction: row; }
            .panes.side > * { flex: 1; width: auto; }
            .panes.left > .master { order: 2; }
            .detail #container { padding: 0 2rem 2rem; }
        }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-grid': MateuGrid
    }
}


