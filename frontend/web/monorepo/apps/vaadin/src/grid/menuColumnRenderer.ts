import { lookupCellValue } from '@infra/ui/lookupLabel.ts'
import { html, nothing } from "lit";
import type { GridItemModel } from "@vaadin/grid/src/vaadin-grid";
import type { GridColumn as VaadinGridColumn } from '@vaadin/grid/vaadin-grid-column';
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts";
import { uuidAwareText } from "@infra/ui/uuidCell.ts";
import { plainCellText } from "@infra/ui/renderers/columnRenderers/plainCellText.ts";
import '@vaadin/icon';
import '@vaadin/icons';
import { safeHref } from '@infra/ui/safeNavigate.ts'
import { ifDefined } from 'lit/directives/if-defined.js'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import '@vaadin/tooltip';
import { columnActionNode, runActionItem } from '@infra/ui/actionBar.ts'
import type { ActionNode } from '@infra/ui/actionTree.ts'
import { renderVaadinActionMenu } from '../renderers/actionMenu'

type XColumn = VaadinGridColumn & { xcolumn?: GridColumn }
type RowTarget = EventTarget & { row: unknown }
type ActionTarget = EventTarget & { action: ActionItem }
interface ActionItem {
    methodNameInCrud: string
    label: string
    icon: string
    disabled: boolean
    disabledReason?: string
    confirm?: string
    count?: number | null
    populated?: boolean
    children?: ActionItem[]
}

const clicked = (e: CustomEvent) => {
    const obj = {
        _clickedRow: (e.target as RowTarget).row
    };
    const action: ActionItem = (e.target as ActionTarget).action
    e.target?.dispatchEvent(new CustomEvent('action-requested', {
        detail: {
            actionId: 'action-on-row-' + action.methodNameInCrud,
            parameters: obj
        },
        bubbles: true,
        composed: true
    }))
}

export const createItem = (a: any) => {
    const item = document.createElement('vaadin-context-menu-item');
    const icon = document.createElement('vaadin-icon');

    icon.style.color = 'var(--lumo-secondary-text-color)';
    icon.style.marginInlineEnd = 'var(--lumo-space-s)';
    icon.style.padding = 'var(--lumo-space-xs)';

    icon.setAttribute('icon', a.icon);
    item.appendChild(icon);
    if (a.label) {
        item.appendChild(document.createTextNode(a.label));
    }
    item.disabled = a.disabled
    return item;
}

/** A row action runs from the cell: enabled, its `confirm` answered, then `action-on-row-<method>` with the row. */
const runRowAction = (from: HTMLElement, row: unknown, node: ActionNode, confirmed: boolean) =>
    from.dispatchEvent(new CustomEvent('action-requested', {
        detail: {
            actionId: 'action-on-row-' + node.actionId,
            parameters: { _clickedRow: row },
            ...(confirmed ? { _confirmed: true } : {}),
        },
        bubbles: true,
        composed: true
    }))

export const renderMenuCell = (item: any,
                                 _model: GridItemModel<any>,
                                 column: VaadinGridColumn
) => {
    // A group of one is not a menu: a single action is drawn as its button, so "Open" reads as
    // Open rather than hiding behind "···" (Redwood already draws a group's actions as buttons).
    const group = item[column.path!]?.actions
    if (group?.length == 1 && !group[0]?.children?.length) {
        const action: ActionItem = group[0]
        const iconOnly = action.icon && !action.label
        const reason = action.disabled ? action.disabledReason : undefined
        const node = columnActionNode(action)
        return html`
         <vaadin-button theme="tertiary${iconOnly ? ' icon' : ''}" title="${node.label || nothing}" ?disabled=${action.disabled}
                        style="${node.populated ? 'font-weight: 600' : nothing}"
                        aria-description="${reason ?? nothing}"
                        @click="${(e: Event) => { const el = e.currentTarget as HTMLElement
                            runActionItem(columnActionNode(action), {}, confirmed => runRowAction(el, item, columnActionNode(action), confirmed)) }}"
                        .row="${item}" .action="${action}" data-testid="action-${column.path}">
             ${action.icon ? html`<vaadin-icon icon="${action.icon}"></vaadin-icon>` : nothing}
             ${action.label ? node.label : nothing}
             ${reason ? html`<vaadin-tooltip slot="tooltip" text="${reason}"></vaadin-tooltip>` : nothing}
         </vaadin-button>
    `
    }
    if (!group || group.length == 0) {
        return html``
    }
    // a row's ⋮: a menu button over the action tree (sections, separators, submenus, a disabled
    // item's reason, a confirm) — the same drawing as any toolbar's menu
    return renderVaadinActionMenu({
        label: chromeText('rowActions'),
        trigger: 'kebab',
        items: group.map(columnActionNode),
        scope: { selection: [] },
        testId: `menubar-${column.path}`,
        pick: (node, confirmed, from) => runRowAction(from, item, node, confirmed),
    })
}

export const renderActionCell = (item: any,
                               _model: GridItemModel<any>,
                               _column: VaadinGridColumn
) => {
    if (_column.path == 'select') {
        const action = {
            actionId: _column.path,
            icon: '',
            label: chromeText('select'),
            disabled: false,
            methodNameInCrud: 'select'
        } as ActionItem
        return html`
         <vaadin-button theme="tertiary" title="${chromeText('select')}" @click="${clicked}" .row="${item}" .action="${action}">
             Select
         </vaadin-button>
    `
    }
    // A row-level action column may carry null for rows the action does not apply to
    // (e.g. a cancelled row without its "Cancel" action): render an empty cell, and never
    // throw — an exception here aborts the whole row binding and leaves the row blank.
    const action: ActionItem = _column.path && item[_column.path]?.methodNameInCrud
        ? item[_column.path]
        : (item as any).action
    if (!action) {
        return html``
    }
    const iconOnly = action.icon && !action.label
    const node = columnActionNode(action)
    return html`
         <vaadin-button theme="tertiary${iconOnly ? ' icon' : ''}" title="${node.label || nothing}" @click="${clicked}" .row="${item}" .action="${action}"
                        style="${node.populated ? 'font-weight: 600' : nothing}">
             ${action.icon ? html`<vaadin-icon icon="${action.icon}"></vaadin-icon>` : nothing}
             ${action.label ? node.label : nothing}
         </vaadin-button>
    `
}


const handleButtonColumnClick = (vaadinColumn: VaadinGridColumn,column: GridColumn, item: any) => {
    vaadinColumn.dispatchEvent(new CustomEvent('action-requested', {
        detail: {
            actionId: column.actionId,
            parameters: item
        },
        bubbles: true,
        composed: true
    }))
}

export const renderButtonCell = (item: any,
                                 _model: GridItemModel<any>,
                                 vaadinColumn: VaadinGridColumn,
                                 _type: string,
                                 _stereotype: string,
                                 _column: GridColumn
) => {
    const column = (vaadinColumn as XColumn).xcolumn ?? _column
    if (column.actionId) {
        // A label read off the row is a value like any other cell's: a date in the UI's locale, a UUID
        // abbreviated.
        const label = column.text || uuidAwareText(plainCellText(lookupCellValue(item, column, item[vaadinColumn.path!]), column))
        return html`
            <vaadin-button class="cell-link" theme="tertiary" title="${label}" @click="${(_e: any) => handleButtonColumnClick(vaadinColumn, column, item)}" .row="${item}">
                ${label}
            </vaadin-button>
        `
    }
    const href = item[vaadinColumn.path!]
    return html`<a href="${ifDefined(safeHref(href))}">${column.text || href}</a>`;
}
