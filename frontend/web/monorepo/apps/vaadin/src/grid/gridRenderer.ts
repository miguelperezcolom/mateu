import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { emptyStateTemplate } from "@infra/ui/renderers/emptyStateRenderer.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Grid from "@mateu/shared/apiClients/dtos/componentmetadata/Grid";
import { GridDataProviderCallback, GridDataProviderParams } from "@vaadin/grid";
import type { Grid as VaadinGrid } from "@vaadin/grid";
import "@vaadin/grid/vaadin-grid-tree-toggle.js";
import { html, LitElement, nothing } from "lit";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn";
import { columnBodyRenderer } from "@vaadin/grid/lit";
import { columnRenderer, renderColumnOrGroup } from "./renderColumn.ts";
import { treeKeys } from "./treeKeys.ts";
import { keyTreeRows, openNewBranches, TREE_KEY, type ExpandableGrid } from "./treeExpansion.ts";
import { ref } from "lit/directives/ref.js";
import { gridThemeOf } from "./gridTheme.ts";
import { isAppCompact } from "@infra/ui/density.ts";
import type { GridItemModel } from "@vaadin/grid/src/vaadin-grid";
import type { GridColumn as VaadinGridColumn } from "@vaadin/grid/vaadin-grid-column";

type TreeRow = Record<string, unknown> & { children?: unknown[] }

/** Rows with an `id` each are told apart by it; the others by the key keyTreeRows gives them. */
const treeRowIdPath = (rows: Record<string, unknown>[]): string | undefined => {
    if (!rows.length) return undefined
    return rows.every(row => row.id !== undefined && row.id !== null) ? 'id' : TREE_KEY
}

/** Opens or closes a row of a tree from the caret drawn by hand (a tree column whose text is an action). */
const toggleTreeRow = (e: CustomEvent<{ value: boolean }>, item: unknown) => {
    const grid = (e.target as HTMLElement).closest('vaadin-grid') as VaadinGrid | null
    if (!grid) return
    if (e.detail.value) grid.expandItem(item as never)
    else grid.collapseItem(item as never)
}

export const renderGrid = (
                            container: LitElement,
                            component: ClientSideComponent,

                           baseUrl: string | undefined,
                           state: ComponentState,
                           data: ComponentData,
                            appState: ComponentState,
                            appData: ComponentData) => {
    const metadata = component.metadata as Grid
    // the wire's look flags → Lumo grid variants (they reached the wire but the grid had no theme)
    const theme = gridThemeOf(metadata, isAppCompact()) || nothing




    if (metadata.tree) {
        const treeRows = keyTreeRows(metadata.page?.content)
        const dataProvider = async (
            params: GridDataProviderParams<any>,
            callback: GridDataProviderCallback<any>
        ) => {
            // The requested page and the full length of the corresponding
            // hierarchy level is requested from the data service
            /*
            const { people, hierarchyLevelSize } = await getPeople({
                count: params.pageSize,
                startIndex: params.page * params.pageSize,
                managerId: params.parentItem ? params.parentItem.id : null,
            });
             */
            // a tree without rows (no page, or rows that are not a list) is an empty grid, never
            // an exception inside vaadin-grid's data request
            const level = params.parentItem ? params.parentItem.children : metadata.page?.content
            const items = Array.isArray(level) ? level : []

            callback(items, items.length);
        }

        return html`
        <vaadin-grid style="${component.style}" class="${component.cssClasses}"
                     theme="${theme}"
                     .itemIdPath="${treeRowIdPath(treeRows)}"
                     ${ref(grid => {
                         if (grid && metadata.expanded) openNewBranches(grid as ExpandableGrid, treeRows)
                     })}
                     .itemHasChildrenPath="${'children'}" .dataProvider="${dataProvider}"
                     .size="${metadata.page?.content?.length ?? 0}"
                     slot="${component.slot??nothing}"
                     all-rows-visible
                     @keydown="${treeKeys}"
        >
            ${metadata.content.map((mateuColumn, index) => {
            const col = mateuColumn.metadata as GridColumn
            return index > 0?html`
            <vaadin-grid-column path="${mateuColumn.id}"
                                header="${col?.label ?? nothing}"
                                ?auto-width="${col?.autoWidth}"
                                flex-grow="${col?.flexGrow ?? nothing}"
                                width="${col?.width ?? nothing}"
                                .column="${mateuColumn.metadata}"
                                ${columnBodyRenderer(
                    (item: any,
                     model: GridItemModel<any>,
                     column: VaadinGridColumn) => columnRenderer(item,
                            model,
                            column,
                            col,
                            container,
                            baseUrl,
                            state,
                            data,
                    appState,
                    appData),
                    []
            )}></vaadin-grid-column>
`:(col?.actionId ? html`
            <vaadin-grid-column path="${mateuColumn.id}"
                                header="${col?.label ?? nothing}"
                                ?auto-width="${col?.autoWidth}"
                                flex-grow="${col?.flexGrow ?? nothing}"
                                width="${col?.width ?? nothing}"
                                .column="${mateuColumn.metadata}"
                                ${columnBodyRenderer((item: TreeRow, model: GridItemModel<TreeRow>, column: VaadinGridColumn) => html`
                <vaadin-grid-tree-toggle .leaf="${!item.children?.length}" .level="${model.level ?? 0}" .expanded="${!!model.expanded}"
                    @expanded-changed="${(e: CustomEvent<{ value: boolean }>) => toggleTreeRow(e, item)}">
                    ${columnRenderer(item, model, column, col, container, baseUrl, state, data, appState, appData)}
                </vaadin-grid-tree-toggle>`, [])}></vaadin-grid-column>
` : html`
            <vaadin-grid-tree-column path="${mateuColumn.id}"
                                header="${col?.label ?? nothing}"
                                ?auto-width="${col?.autoWidth}"
                                flex-grow="${col?.flexGrow ?? nothing}"
                                width="${col?.width ?? nothing}"
            ></vaadin-grid-tree-column>
`)})}
            <span slot="empty-state">${emptyStateTemplate()}</span>
        </vaadin-grid>
    `
    }

    let items = metadata.page?.content
    if (component.id && state && state[component.id]) {
        items = state[component.id]
    }
    if (!items) {
        items = []
    }
    return html`
        <vaadin-grid 
                style="${component.style}" 
                class="${component.cssClasses}" 
                theme="${theme}"
                .items="${items}"
                all-rows-visible
        >
            ${metadata?.content?.map(column => renderColumnOrGroup(column, container, baseUrl, state, data, appState, appData))}
        </vaadin-grid>
    `

}
