import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { emptyStateTemplate } from "@infra/ui/renderers/emptyStateRenderer.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Grid from "@mateu/shared/apiClients/dtos/componentmetadata/Grid";
import { GridDataProviderCallback, GridDataProviderParams } from "@vaadin/grid";
import { html, LitElement, nothing } from "lit";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn";
import { columnBodyRenderer } from "@vaadin/grid/lit";
import { columnRenderer, renderColumnOrGroup } from "./renderColumn.ts";
import { gridThemeOf } from "./gridTheme.ts";
import { isAppCompact } from "@infra/ui/density.ts";
import type { GridItemModel } from "@vaadin/grid/src/vaadin-grid";
import type { GridColumn as VaadinGridColumn } from "@vaadin/grid/vaadin-grid-column";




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
                     .itemHasChildrenPath="${'children'}" .dataProvider="${dataProvider}"
                     .size="${metadata.page?.content?.length ?? 0}"
                     slot="${component.slot??nothing}"
                     all-rows-visible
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
`:html`
            <vaadin-grid-tree-column path="${mateuColumn.id}"
                                header="${col?.label ?? nothing}"
                                ?auto-width="${col?.autoWidth}"
                                flex-grow="${col?.flexGrow ?? nothing}"
                                width="${col?.width ?? nothing}"
            ></vaadin-grid-tree-column>
`})}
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
