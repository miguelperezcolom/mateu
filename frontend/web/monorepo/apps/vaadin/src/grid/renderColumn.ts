import { numericCommitValue } from '@components/fieldValue'
import { datePickerI18n } from "../fields/dateLocale.ts";
import { appRouteHref, isExternalRoute, leaveToRoute, rowRouteOf } from '@infra/ui/rowRoute.ts'
import { safeHref } from '@infra/ui/safeNavigate.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import GridGroupColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridGroupColumn.ts";
import { html, LitElement, nothing } from "lit";
import { interpolate } from "@infra/ui/interpolation.ts";
import { sortDirectionOf } from "@infra/ui/gridSort.ts";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent.ts";
import { ComponentMetadataType } from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import { columnBodyRenderer, columnFooterRenderer, columnHeaderRenderer } from "@vaadin/grid/lit";
// renderGroup emits <vaadin-grid-column-group>: register it here, next to its only producer (left
// unregistered, the grid laid out the extra header row with an EMPTY group header)
import '@vaadin/grid/vaadin-grid-column-group.js';
import { groupLabelColumnId, groupRowCellText, isGroupRow } from "@infra/ui/listingGroups.ts";
import type { GridItemModel } from "@vaadin/grid/src/vaadin-grid";
import type { GridColumn as VaadinGridColumn } from "@vaadin/grid/vaadin-grid-column";
import { renderStatusCell } from "@infra/ui/renderers/columnRenderers/statusColumnRenderer.ts";
import { cellIcon, cellTone, valueKey } from "@infra/ui/toneRules.ts";
import { renderValueIcon, withCellTone } from "@infra/ui/renderers/columnRenderers/tonedCell.ts";
import { renderPrimaryCell } from "@infra/ui/renderers/columnRenderers/primaryColumnRenderer.ts";
import { renderBooleanCell } from "@infra/ui/renderers/columnRenderers/booleanColumnRenderer.ts";
import { lookupCellValue } from "@infra/ui/lookupLabel.ts";
import { renderBarCell } from "@infra/ui/renderers/columnRenderers/barColumnRenderer.ts";
import { renderMoneyCell } from "@infra/ui/renderers/columnRenderers/moneyColumnRenderer.ts";
import { renderLinkCell } from "@infra/ui/renderers/columnRenderers/linkColumnRenderer.ts";
import { renderIconCell } from "@infra/ui/renderers/columnRenderers/iconColumnRenderer.ts";
import { renderHtmlCell } from "@infra/ui/renderers/columnRenderers/htmlColumnRenderer.ts";
import { renderImageCell } from "@infra/ui/renderers/columnRenderers/imageColumnRenderer.ts";
import {
    renderActionCell,
    renderButtonCell,
    renderMenuCell
} from "./menuColumnRenderer.ts";
import { renderComponentCell } from "@infra/ui/renderers/columnRenderers/componentColumnRenderer.ts";
import { uuidAwareText } from "@infra/ui/uuidCell.ts";
import { renderDeferredCell } from "@infra/ui/renderers/columnRenderers/deferredCellRenderer.ts";
import type { CellView } from "@infra/ui/deferredColumns.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import "@vaadin/text-field";
import "@vaadin/number-field";
import "@vaadin/integer-field";
import "@vaadin/checkbox";
import "@vaadin/date-picker";
import "@vaadin/time-picker";
import "@vaadin/date-time-picker";
import "@vaadin/combo-box";
import { columnAlign } from "@infra/ui/columnAlign.ts";
import { plainCellText } from "@infra/ui/renderers/columnRenderers/plainCellText.ts";
import { isCellEdit, noteEditStart } from "./inlineCellCommit.ts";
import { editorColumnWidth } from "@infra/ui/columnSizing.ts";
import { editorWidthRem, rowKey } from "@infra/ui/gridRows.ts";

/** What each cell editor held when it got the focus (Escape puts it back). */
const editStartValues = new WeakMap<object, unknown>()

// Per-row cache of lookup labels, keyed by the row object itself so the synthetic "<col>-label"
// keys never end up on the row that round-trips to the server (the Java row class has no such
// property). Stored in a WeakMap so entries are collected with their rows.
const lookupLabelCache = new WeakMap<object, Record<string, string>>()

const cachedLabel = (row: object, columnId: string): string | undefined =>
    lookupLabelCache.get(row)?.[columnId]

const cacheLabel = (row: object, columnId: string, label: string) => {
    let byCol = lookupLabelCache.get(row)
    if (!byCol) { byCol = {}; lookupLabelCache.set(row, byCol) }
    byCol[columnId] = label
}

// Coerce a raw editor string to the type the backing Java field expects, so the row array posted
// back doesn't carry strings where a number is expected (blank → null; non-numeric → null). The
// rule lives in libs/mateu and is shared with the form fields, which had their own copy of it and
// got it wrong — an empty integer field committed NaN and hung the page.
const toNumber = (raw: any, integer = false): number | null => numericCommitValue(raw, integer)

// Inline-editing cell: an input bound to the row value. On commit it mutates the row and either
// persists it (a listing: `update-row`) or re-emits the whole grid array as a value-changed so
// mateu-component updates state[fieldId] (a form grid). The editor is picked from the column's
// editorType (derived server-side from the field's real Java type); unknown types fall back to a
// text field.
//
// vaadin-grid RECYCLES these editors for other rows (a search, a page, a sort): every editor
// therefore commits on its USER event (`change`) only — never on a value notification, which also
// fires when the grid binds the next row's value, and used to reach the PREVIOUS row's listener —
// and only for the row the edit started on and a value that differs from that row's own
// (inlineCellCommit.ts).
/** The grid a cell is drawn in, as the cell reads it (mateu-grid in a form, a listing's table). */
type CellHost = LitElement & {
    field?: { fieldId?: string }
    data?: { rowErrors?: Record<string, { cells?: Record<string, Record<string, string>> }> }
    state?: ComponentState
    rowFocused?: (row: Record<string, unknown>) => void
    moveDown?: (row: Record<string, unknown>, column: string) => void
}
/** A cell editor as the keys read it. */
type CellEditor = HTMLElement & { value?: unknown, opened?: boolean }

export const renderEditableCell = (
    item: any,
    column: GridColumn,
    container: LitElement,
    state: ComponentState,
    options: { label?: boolean } = {},
) => {
    const host = container as CellHost
    const gridFieldId = host?.field?.fieldId
    const key = rowKey(item, 0)
    // a refused form action: the first rule of this column the row breaks (gridRows.ts)
    const error: string | undefined = gridFieldId
        ? host?.data?.rowErrors?.[gridFieldId]?.cells?.[key]?.[column.id]
        : undefined
    const startEdit = (e: Event) => {
        noteEditStart(e.currentTarget, item)
        if (e.type === 'focusin') {
            editStartValues.set(e.currentTarget as object, (e.currentTarget as CellEditor).value)
            host?.rowFocused?.(item)
        }
    }
    // Enter commits and goes down the column (a new row after the last one), Escape puts back what the
    // cell held when it got the focus — while no overlay of the editor (a combo's list, a calendar) is
    // open, which has these keys for itself. Form grids only: a listing commits each cell as it goes.
    const keys = (e: KeyboardEvent) => {
        startEdit(e)
        const editor = e.currentTarget as CellEditor
        if (!gridFieldId || editor.opened) return
        if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault()
            e.stopPropagation()
            editor.dispatchEvent(new Event('change', { bubbles: true }))
            host?.moveDown?.(item, column.id)
        } else if (e.key === 'Escape' && editStartValues.has(editor)) {
            const before = editStartValues.get(editor)
            if (editor.value !== before) {
                e.stopPropagation()
                editor.value = before
            }
        }
    }
    const commit = (e: Event, value: any) => {
        if (!isCellEdit(e.currentTarget, item, column.id, value)) {
            return
        }
        item[column.id] = value
        if (!gridFieldId) {
            // Not a form grid but a listing (crud) grid: persist the edited row right away via the
            // crud's update-row action instead of accumulating edits in the form state. The cell
            // that changed travels too: the server applies only THAT cell over the stored record.
            container.dispatchEvent(new CustomEvent('action-requested', {
                detail: { actionId: 'update-row', parameters: { _editedRow: { ...item }, _editedField: column.id } },
                bubbles: true,
                composed: true,
            }))
            return
        }
        // The renderer closure may be cached with a stale state (e.g. from before a server-side
        // row append replaced it): read the LIVE state from the grid element at commit time, or
        // the dispatched array would resurrect the old rows (even wipe them all).
        const liveState = ((container as any)?.state ?? state) as any
        const arr = liveState[gridFieldId]
        container.dispatchEvent(new CustomEvent('value-changed', {
            detail: { fieldId: gridFieldId, value: Array.isArray(arr) ? [...arr] : arr },
            bubbles: true,
            composed: true,
        }))
    }
    // the value an editor reports, read off the editor itself (a checkbox's `change` comes from its
    // slotted native input, so e.target is not the editor)
    const valueOf = (e: Event) => (e.currentTarget as any).value
    const v = item[column.id]
    const s = v == null ? '' : String(v)
    // An in-cell editor has no visible label of its own: name it after its column, or a screen
    // reader announces a bare "edit text" (WCAG 4.1.2 / 1.3.1 — 12 unnamed inputs on one listing).
    // Stacked (a row as a form, on a narrow screen) it shows its label.
    const name = column.label ?? column.id
    const label = options.label ? name : undefined
    // what is typed lines up with the header and the read-only cells, as numbers and amounts do
    const theme = !options.label && columnAlign(column.align, column.dataType, column.stereotype) === 'end' ? 'small align-end' : 'small'
    switch (column.editorType) {
        case 'boolean':
            return html`<vaadin-checkbox accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} ?checked=${!!v} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, !!(e.currentTarget as HTMLInputElement).checked)}></vaadin-checkbox>`
        case 'integer':
            return html`<vaadin-integer-field accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} theme="${theme}" style="width:100%;" .value=${s} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, toNumber(valueOf(e), true))}></vaadin-integer-field>`
        case 'number':
            return html`<vaadin-number-field accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} theme="${theme}" style="width:100%;" .value=${s} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, toNumber(valueOf(e)))}></vaadin-number-field>`
        case 'date':
            return html`<vaadin-date-picker accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} theme="small" style="width:100%;" .i18n=${datePickerI18n()} .value=${s} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, valueOf(e))}></vaadin-date-picker>`
        case 'time':
            return html`<vaadin-time-picker accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} theme="small" style="width:100%;" .value=${s} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, valueOf(e))}></vaadin-time-picker>`
        case 'datetime':
            return html`<vaadin-date-time-picker accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} theme="small" style="width:100%;" .i18n=${datePickerI18n()} .value=${s} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, valueOf(e))}></vaadin-date-time-picker>`
        case 'select':
            return html`<vaadin-combo-box accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''}
                theme="small" style="width:100%;"
                .items=${(column.editorOptions ?? []).map(o => ({ label: o.label, value: String(o.value) }))}
                item-label-path="label" item-value-path="value"
                .value=${s}
                @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys}
                @change=${(e: Event) => commit(e, valueOf(e))}></vaadin-combo-box>`
        case 'lookup': {
            // Remote search-as-you-type: the combo box's dataProvider dispatches the per-column
            // search action (search-<gridField>-<column>, handled by SearchFieldActionRunner) and
            // feeds the returned options back to the combo box.
            const searchActionId = `search-${gridFieldId}-${column.id}`
            const dataKey = `${gridFieldId}-${column.id}`
            const opts = column.editorOptions ?? []
            const selected = opts.find(o => String(o.value) === s)
                ?? (s ? { value: s, label: cachedLabel(item, column.id) ?? s } : undefined)
            const dataProvider = (params: any, callback: any) => {
                container.dispatchEvent(new CustomEvent('action-requested', {
                    detail: {
                        actionId: searchActionId,
                        parameters: { searchText: params.filter, size: params.pageSize, page: params.page },
                        callback: (uiIncrement: any) => {
                            const data = uiIncrement?.fragments?.[0]?.data?.[dataKey]
                            callback((data?.content ?? []) as any[], (data?.totalElements ?? 0) as number)
                        },
                        callbackonly: true,
                    },
                    bubbles: true,
                    composed: true,
                }))
            }
            return html`<vaadin-combo-box accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''}
                theme="small" style="width:100%;"
                item-label-path="label" item-id-path="value"
                .dataProvider=${dataProvider}
                .selectedItem=${selected}
                @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys}
                @change=${(e: Event) => {
                    // `change` is the user's pick; selected-item-changed also fires when the grid
                    // binds another row's item into a recycled combo
                    const it = (e.currentTarget as any).selectedItem
                    const nv = it ? it.value : null
                    if (it && isCellEdit(e.currentTarget, item, column.id, nv)) cacheLabel(item, column.id, it.label)
                    commit(e, nv)
                }}></vaadin-combo-box>`
        }
        default:
            return html`<vaadin-text-field accessible-name="${name}" label="${label ?? nothing}" data-row-key="${key}" data-col="${column.id}" ?invalid=${!!error} .errorMessage=${error ?? ''} theme="${theme}" style="width:100%;" .value=${s} @focusin=${startEdit} @pointerdown=${startEdit} @keydown=${keys} @change=${(e: Event) => commit(e, valueOf(e))}></vaadin-text-field>`
    }
}

// A header wraps BETWEEN words, never inside one ("Descrip tion"): a read-only grid sizes each
// column to its header's longest word (foldoutGeometry.readOnlyColumnWidth) and scrolls sideways
// when they do not fit, so nothing needs to break a word.
export const HEADER_TEXT_STYLE = 'white-space:normal;overflow-wrap:normal;word-break:normal;hyphens:manual;'

const headerRenderer = (label: string) =>
    columnHeaderRenderer(() => html`<span title="${label}" style="${HEADER_TEXT_STYLE}">${label}</span>`, [label])

// Totals row pinned at the bottom of the grid: the vaadin-grid-column footer shows the
// column's formatted aggregate (or the "Total" label on the first column). No footer text →
// no directive, so grids without aggregates keep their footer-less markup.
const aggregateFooter = (footerText: string | undefined) =>
    footerText !== undefined
        ? columnFooterRenderer(() => html`<span style="font-weight: 600; white-space: nowrap;">${footerText}</span>`, [footerText])
        : nothing

/**
 * A header sort the USER asked for, re-dispatched as `sort-direction-changed` for the listing.
 *
 * <p>Listened on the grid's `sorter-changed` and filtered by `fromSorterClick`: the column's own
 * `direction-changed` also fires when the direction is set programmatically — which is how a fresh
 * grid (one is built after every search) gets the listing's current sort back — and treating that
 * as a new sort answered every search with another one, a request loop.
 */
export const sorterChanged = (event: CustomEvent) => {
    if (!event.detail?.fromSorterClick) return
    const sorter = event.target as { path?: string; direction?: string | null }
    event.currentTarget?.dispatchEvent(new CustomEvent('sort-direction-changed', {
        detail: {
            grid: event.currentTarget,
            path: sorter.path,
            direction: sorter.direction ?? null
        },
        bubbles: true,
        composed: true
    }))
}


export const renderGroup = (group: GridGroupColumn,
                            container: LitElement,
                            baseUrl: string | undefined,
                            state: ComponentState,
                            data: ComponentData,
                            appState: ComponentState,
                            appData: ComponentData,
                            footers?: Record<string, string>) => {
    const groupLabel = interpolate(group.label, state, data)
    return html`
<vaadin-grid-column-group header="${groupLabel}">
    ${group.columns.map(column => renderColumn(column.metadata as GridColumn,
            container,
    baseUrl,
    state,
    data,
    appState,
    appData,
    footers?.[(column.metadata as GridColumn)?.id]))}
</vaadin-grid-column-group>
`
}

export const renderColumnOrGroup = (columnOrGroup: ClientSideComponent,
                                    container: LitElement,
                                    baseUrl: string | undefined,
                                    state: ComponentState,
                                    data: ComponentData,
                                    appState: ComponentState,
                                    appData: ComponentData,
                                    footers?: Record<string, string>) => {
    if (ComponentMetadataType.GridGroupColumn == columnOrGroup.metadata?.type) {
        return renderGroup(columnOrGroup.metadata as GridGroupColumn,
            container,
            baseUrl,
            state,
            data,
        appState,
        appData,
        footers)
    } else {
        return renderColumn(columnOrGroup.metadata as GridColumn,
            container,
            baseUrl,
            state,
            data,
        appState,
        appData,
        footers?.[(columnOrGroup.metadata as GridColumn)?.id])
    }
}

export const renderColumn = (mateuColumn: GridColumn,
                             container: LitElement,
                             baseUrl: string | undefined,
                             state: ComponentState,
                             data: ComponentData,
                             appState: ComponentState,
                             appData: ComponentData,
                             footerText?: string) => {
    const colLabel = interpolate(mateuColumn.label, state, data)
    if (mateuColumn.sortable) {
        return html`
                        <vaadin-grid-sort-column
                                path="${mateuColumn.id}"
                                text-align="${columnAlign(mateuColumn.align, mateuColumn.dataType, mateuColumn.stereotype)??nothing}"
                                ?frozen="${mateuColumn.frozen}"
                                ?frozen-to-end="${mateuColumn.frozenToEnd}"
                                ?auto-width="${mateuColumn.autoWidth && !mateuColumn.editable}"
                                flex-grow="${mateuColumn.flexGrow??nothing}"
                                ?resizable="${mateuColumn.resizable}"
                                width="${mateuColumn.width ?? (mateuColumn.editable ? editorColumnWidth(editorWidthRem(mateuColumn.editorType), colLabel) : nothing)}"
                                .direction="${sortDirectionOf(state, mateuColumn.id)}"
                                data-data-type="${mateuColumn.dataType}"
                                data-stereotype="${mateuColumn.stereotype}"
                                .xcolumn="${mateuColumn}"
                                header="${colLabel}"
                                ${aggregateFooter(footerText)}
                                ${columnBodyRenderer(

                                        (item: any,
                                         model: GridItemModel<any>,
                                         column: VaadinGridColumn) => columnRenderer(item,
                                                model,
                                                column,
                                            mateuColumn,
                                                container,
                                                baseUrl,
                                                state,
                                                data,
                                        appState,
                                        appData),
            // la columna puede REUTILIZARSE al navegar entre listados (Lit reconcilia el
            // mismo vaadin-grid-column): sin dependencias el renderer de celda conservaba
            // la clausura del listado anterior (p.ej. el link del actionId=view)
            [mateuColumn, state, data]
        )}
                        ></vaadin-grid-sort-column>
                    `
    } else if (mateuColumn.filterable) {
        return html`
                        <vaadin-grid-filter-column
                                path="${mateuColumn.id}"
                                text-align="${columnAlign(mateuColumn.align, mateuColumn.dataType, mateuColumn.stereotype)??nothing}"
                                ?frozen="${mateuColumn.frozen}"
                                ?frozen-to-end="${mateuColumn.frozenToEnd}"
                                ?auto-width="${mateuColumn.autoWidth && !mateuColumn.editable}"
                                flex-grow="${mateuColumn.flexGrow??nothing}"
                                ?resizable="${mateuColumn.resizable}"
                                width="${mateuColumn.width ?? (mateuColumn.editable ? editorColumnWidth(editorWidthRem(mateuColumn.editorType), colLabel) : nothing)}"
                                data-data-type="${mateuColumn.dataType}"
                                data-stereotype="${mateuColumn.stereotype}"
                                ${headerRenderer(colLabel)}
                                ${aggregateFooter(footerText)}
                                ${columnBodyRenderer(

                                        (item: any,
                                         model: GridItemModel<any>,
                                         column: VaadinGridColumn) => columnRenderer(item,
                                                model,
                                                column,
                                            mateuColumn,
                                                container,
                                                baseUrl,
                                                state,
                                                data,
                                        appState,
                                        appData),
            // la columna puede REUTILIZARSE al navegar entre listados (Lit reconcilia el
            // mismo vaadin-grid-column): sin dependencias el renderer de celda conservaba
            // la clausura del listado anterior (p.ej. el link del actionId=view)
            [mateuColumn, state, data]
        )}
                        ></vaadin-grid-filter-column>
                    `
    } else {
        return html`
                        <vaadin-grid-column
                                path="${mateuColumn.id}"
                                text-align="${columnAlign(mateuColumn.align, mateuColumn.dataType, mateuColumn.stereotype)??nothing}"
                                ?frozen="${mateuColumn.frozen}"
                                ?frozen-to-end="${mateuColumn.frozenToEnd}"
                                ?auto-width="${mateuColumn.autoWidth && !mateuColumn.editable}"
                                flex-grow="${mateuColumn.flexGrow??nothing}"
                                ?resizable="${mateuColumn.resizable}"
                                width="${mateuColumn.width ?? (mateuColumn.editable ? editorColumnWidth(editorWidthRem(mateuColumn.editorType), colLabel) : nothing)}"
                                data-data-type="${mateuColumn.dataType}"
                                data-stereotype="${mateuColumn.stereotype}"
                                .xcolumn="${mateuColumn}"
                                ${headerRenderer(colLabel)}
                                ${aggregateFooter(footerText)}
                                ${columnBodyRenderer(

                                        (item: any,
                                         model: GridItemModel<any>,
                                         column: VaadinGridColumn) => columnRenderer(item,
                                                model,
                                                column,
                                            mateuColumn,
                                                container,
                                                baseUrl,
                                                state,
                                                data,
                                        appState,
                                        appData),
            // la columna puede REUTILIZARSE al navegar entre listados (Lit reconcilia el
            // mismo vaadin-grid-column): sin dependencias el renderer de celda conservaba
            // la clausura del listado anterior (p.ej. el link del actionId=view)
            [mateuColumn, state, data]
        )}
                        ></vaadin-grid-column>
                    `
    }
}

const cellContent = (item: any,
                                                   model: GridItemModel<any>,
                                                   vaadinColumn: VaadinGridColumn,
                               column: GridColumn,
                                                                container: LitElement,
                                                                baseUrl: string | undefined,
                                                                state: ComponentState,
                                                                data: ComponentData,
                               appState: ComponentState,
                               appData: ComponentData) => {
    const type = vaadinColumn.dataset.dataType??''
    const stereotype = vaadinColumn.dataset.stereotype??''
    if (isGroupRow(item)) {
        // Group marker row (interleaved by mateu-table when the crud metadata carries groupBy):
        // the label column shows the group value + (count) in bold, aggregated columns show that
        // group's formatted aggregate, everything else stays empty. Checked BEFORE the editable
        // branch so marker rows are never editable; the row tint comes from the
        // cellPartNameGenerator's 'mateu-group-row' part in mateu-table.
        const meta = (container as any)?.metadata
        type LeafMeta = { id?: string, label?: string, line?: number } | undefined
        type ColumnNode = { metadata?: LeafMeta & { type?: string, columns?: ColumnNode[] } }
        const leafColumns: LeafMeta[] = ((meta?.columns ?? []) as ColumnNode[]).flatMap((c) =>
            c?.metadata?.type === ComponentMetadataType.GridGroupColumn
                ? (c.metadata.columns ?? []).map((cc) => cc?.metadata)
                : [c?.metadata])
        // the grid's own columns: a multi-line listing draws only its line-1 columns here
        const drawn = leafColumns.filter((c) => !(Number(c?.line) > 1))
        const columnIds: (string | undefined)[] = drawn.map((c) => c?.id)
        const labelColumnId = groupLabelColumnId(item.__mateuGroupBy, columnIds)
        const groupColumnLabel = leafColumns.find((c) => c?.id === item.__mateuGroupBy)?.label
        const text = groupRowCellText(item, column, labelColumnId,
            groupColumnLabel ? interpolate(groupColumnLabel, state, data) : undefined)
        // @GroupAction buttons ride on the LAST column of the group header row, right-aligned, so
        // they line up with the child rows' own action column. Groups may hide individual actions
        // via GroupSummary.hiddenActions (GroupActionVisibility on the listing). The clicked
        // group's value travels as the _groupValue action parameter.
        const hidden: string[] = item.__mateuGroup.hiddenActions ?? []
        const groupActions = column.id === columnIds[columnIds.length - 1]
            ? (meta?.groupActions ?? []).filter((action: any) => !hidden.includes(action.actionId ?? action.id))
            : []
        if (groupActions.length) {
            return html`<span style="display: flex; align-items: center; justify-content: flex-end; gap: var(--lumo-space-s); overflow: hidden;">
                ${text ? html`<span style="font-weight: 600;">${text}</span>` : nothing}
                ${groupActions.map((action: any) => html`
                    <vaadin-button theme="tertiary small" style="flex-shrink: 0;"
                        @click="${(e: Event) => {
                            e.stopPropagation();
                            (e.currentTarget as Element).dispatchEvent(new CustomEvent('action-requested', {
                                detail: {
                                    actionId: 'action-on-row-' + (action.actionId ?? action.id),
                                    parameters: { _groupValue: item.__mateuGroup.value }
                                },
                                bubbles: true,
                                composed: true
                            }))
                        }}">${action.label ?? action.caption ?? ''}</vaadin-button>
                `)}
            </span>`
        }
        return html`<span title="${text}" style="font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block;">${text}</span>`
    }
    if (column.editable) {
        return renderEditableCell(item, column, container, state)
    }
    if ('status' == type) {
        // a @ToneWhen rule that holds re-tones the badge (the value's own tone otherwise)
        const key = valueKey(item?.[vaadinColumn.path!])
        const ruled = column.toneWhen?.length && key !== null ? cellTone(column, item) : null
        return renderStatusCell(item, model, vaadinColumn, ruled ? { ...(column.tones ?? {}), [key!]: ruled } : column.tones, column.valueLabels)
    }
    // an icon by value (@IconCell): the icon in its tone, its label as name + tooltip
    const valueIcon = cellIcon(column, item)
    if (valueIcon) {
        return renderValueIcon(valueIcon)
    }
    if ('primary' == stereotype) {
        return renderPrimaryCell(item, column, vaadinColumn)
    }
    // a Bar: a block on a track at its offset (a trace's waterfall, a share, a progress)
    if ('bar' == type) {
        return renderBarCell(item[vaadinColumn.path!])
    }
    if ('bool' == type) {
        return renderBooleanCell(item, model, vaadinColumn)
    }
    if ('money' == type || 'money' == stereotype) {
        return renderMoneyCell(item, model, vaadinColumn, type, stereotype)
    }
    if ('link' == type || 'link' == stereotype) {
        return renderLinkCell(item, model, vaadinColumn, type, stereotype, column)
    }
    if ('icon' == type || 'icon' == stereotype) {
        return renderIconCell(item, model, vaadinColumn, type, stereotype)
    }
    if ('html' == stereotype) {
        return renderHtmlCell(item, model, vaadinColumn, type, stereotype)
    }
    if ('image' == stereotype) {
        return renderImageCell(item, model, vaadinColumn, type, stereotype, column)
    }
    if ('menu' == type) {
        return renderMenuCell(item, model, vaadinColumn)
    }
    if ('component' == type) {
        return renderComponentCell(item, model, vaadinColumn, container, baseUrl, state, data, appState, appData)
    }
    if ('action' == type) {
        return renderActionCell(item, model, vaadinColumn)
    }
    if ('actionGroup' == type) {
        return renderMenuCell(item, model, vaadinColumn)
    }
    if ('button' == stereotype || column.actionId) {
        return renderButtonCell(item, model, vaadinColumn, type, stereotype, column)
    }
    // an enum column reads as its labels ("In house"); the row keeps the raw value
    // a date / date-time / time column reads in the UI's locale, like the date fields ("5/11/2026")
    // a free-form map (a row record's Map<String, String>) reads as its entries, not "[object Object]"
    // a @Lookup column draws the row's label (labelPath), the id stays the value
    const raw = lookupCellValue(item, column, item[vaadinColumn.path!])
    const cellValue = plainCellText(raw, column)
    // A listing that declares a rowRoute makes its IDENTIFIER column the way in, as a real anchor.
    // The row itself is clickable too, but a click target you cannot see is not an affordance: this
    // is the visible one, and being an <a> it also focuses with the keyboard, opens in a new tab and
    // shows where it goes — none of which a click handler on a row can offer.
    const rowRoute = (container as any)?.metadata?.rowRoute
    if (column.identifier && rowRoute) {
        const route = rowRouteOf(rowRoute, item, state, data)
        // a route that is a whole URL leaves the app: a plain new-tab link (refused schemes get none)
        const external = !!route && isExternalRoute(route)
        const externalHref = external ? safeHref(route) : undefined
        if (external && externalHref) {
            return html`<a href="${externalHref}" target="_blank" rel="noopener noreferrer" title="${cellValue}"
                @click="${(e: MouseEvent) => e.stopPropagation()}"
                style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; color: var(--lumo-primary-text-color); text-decoration: none; cursor: pointer;"
            >${uuidAwareText(cellValue)}</a>`
        }
        if (route && !external) {
            // under the app's mount (a non-root app's link must not drop it)
            const href = appRouteHref(container, route)
            return html`<a href="${href}" title="${cellValue}"
                @click="${(e: MouseEvent) => {
                    // Let the browser have the gestures that mean "somewhere else": a modified click
                    // and a middle click are the user asking for a new tab, and the href is real.
                    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
                    e.preventDefault()
                    // it leaves the screen: unsaved changes ask first (N-8)
                    leaveToRoute(container, route)
                }}"
                style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; color: var(--lumo-primary-text-color); text-decoration: none; cursor: pointer;"
                @mouseover="${(e: MouseEvent) => { (e.currentTarget as HTMLElement).style.textDecoration = 'underline' }}"
                @mouseout="${(e: MouseEvent) => { (e.currentTarget as HTMLElement).style.textDecoration = 'none' }}"
            >${uuidAwareText(cellValue)}</a>`
        }
    }
    return html`<span title="${cellValue}" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block;">${uuidAwareText(cellValue)}</span>`
}
/**
 * A cell. The first link column of a row the offline session marked (`_mateuNotSynced`: a record
 * changed on this device and not yet accepted by the server — offline-sync.md §7) also carries the
 * "Not synced" mark.
 */
export const columnRenderer = (item: any,
                               model: GridItemModel<any>,
                               vaadinColumn: VaadinGridColumn,
                               column: GridColumn,
                               container: LitElement,
                               baseUrl: string | undefined,
                               state: ComponentState,
                               data: ComponentData,
                               appState: ComponentState,
                               appData: ComponentData) => {
    // parent-span grouping: the group columns of a row that does not start its group are blank
    // (the row keeps its data, selection, click and editing — an editor is never blanked)
    if (!column.editable && (container as { isSpanBlank?: (row: unknown, id: string) => boolean })?.isSpanBlank?.(item, column.id)) {
        return html`<span class="mateu-span-blank"></span>`
    }
    // a column that loads after the rows (GridColumn.load): its value comes from the listing's
    // deferred cells, and the column's own renderer draws it once it is there
    const deferredHost = container as unknown as {
        deferredCell?: (row: Record<string, unknown>, id: string) => CellView | undefined
        retryDeferredCell?: (row: Record<string, unknown>, id: string) => void
        reloadDeferred?: () => void
    }
    const deferred = !isGroupRow(item) && column.load ? deferredHost.deferredCell?.(item, column.id) : undefined
    if (deferred) {
        return renderDeferredCell(deferred,
            (value) => cellContent({ ...item, [column.id]: value }, model, vaadinColumn, column, container, baseUrl, state, data, appState, appData),
            () => deferredHost.retryDeferredCell?.(item, column.id),
            () => deferredHost.reloadDeferred?.())
    }
    let content = cellContent(item, model, vaadinColumn, column, container, baseUrl, state, data, appState, appData)
    // a cell tone (@ToneWhen on the field, or a value tone on a non-status column) colours its text
    if (!isGroupRow(item) && !column.editable && vaadinColumn.dataset.dataType !== 'status'
        && (column.toneWhen?.length || column.tones) && !cellIcon(column, item)) {
        content = withCellTone(content, cellTone(column, item)) as typeof content
    }
    if (!item?._mateuNotSynced || column.actionId !== 'view') return content
    return html`<span style="display: inline-flex; align-items: center; gap: var(--lumo-space-s, .5rem); max-width: 100%;">${content}<span class="mateu-not-synced" data-testid="not-synced" style="flex-shrink: 0; padding: 0 .4rem; border-radius: var(--lumo-border-radius-s, .25rem); background: var(--mateu-sync-pending-bg, #fff4ce); color: var(--mateu-sync-ink, #1a1a1a); font-size: var(--lumo-font-size-xs, .75rem);">${chromeText('offlineNotSynced')}</span></span>`
}
