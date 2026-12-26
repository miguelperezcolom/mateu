/**
 * {@link DeferredColumns} wired for the web renderers: direct cells through the same choke point as
 * every external REST read (`fetchExternalJson`: the catalogue, sample mode, mocks, auth headers,
 * position-aware url encoding), proxied ones through `__restfetch__` from the listing's element
 * (silent: a background, local request — no page veil).
 */
import type GridColumn from '../../../shared/apiClients/dtos/componentmetadata/GridColumn'
import type RestDataSource from '../../../shared/apiClients/dtos/componentmetadata/RestDataSource'
import { fetchExternalJson } from '../http/externalOptions'
import { resolveRestSource } from '../http/restSourceCatalogue'
import { templateResolver } from './interpolation'
import { batchTemplateOf, pageLoadSlots, type LoadDto, type LoadSource } from './deferredParts.ts'
import { DeferredColumns, type LoadedColumnDef } from './deferredColumns.ts'

/** The columns of a listing that load after the rows. */
export const loadedColumnsOf = (columns: readonly (GridColumn | undefined | null)[]): LoadedColumnDef[] =>
    columns.filter((c): c is GridColumn & { load: LoadDto } => !!c?.load)
        .map((c) => ({ id: c.id, load: c.load }))

export interface WebColumnLoadsHost {
    /** The element proxied calls are dispatched from (the listing). */
    element: HTMLElement
    listingId: string
    columns: LoadedColumnDef[]
    state: () => Record<string, unknown>
    data: () => Record<string, unknown>
    onChange: () => void
    reloadRows: () => void
    /** The row's id (its identifier column, else its number on the page). */
    rowIdOf?: (row: Record<string, unknown>, index: number) => string
    fetchImpl?: typeof fetch
}

export function webColumnLoads(host: WebColumnLoadsHost): DeferredColumns {
    const resolverFor = (row: Record<string, unknown> | null) =>
        templateResolver(host.state() as never, host.data() as never, row ? { row } : undefined)
    return new DeferredColumns({
        listingId: host.listingId,
        columns: host.columns,
        resolve: (source) => resolveRestSource(source as RestDataSource) as LoadSource,
        render: (template, row) => {
            const r = resolverFor(row)
            return (r.url ?? r)(template) ?? template
        },
        state: host.state,
        direct: (source, row, ids) => {
            const resolver = resolverFor(row)
            const declared = ids === null ? source
                : { ...source, ref: undefined, url: batchTemplateOf(source.url ?? '', ids, (t) => (resolver.url ?? resolver)(t) ?? t) }
            return fetchExternalJson(declared as RestDataSource, resolver, host.fetchImpl ?? fetch)
        },
        proxied: (parameters) => new Promise((resolve) => {
            host.element.dispatchEvent(new CustomEvent('action-requested', {
                detail: {
                    actionId: '__restfetch__',
                    parameters,
                    callback: (uiIncrement: { appData?: Record<string, unknown> } | undefined) =>
                        resolve({ http: 200, appData: uiIncrement?.appData ?? null }),
                    callbackonly: true,
                    background: true,
                },
                bubbles: true,
                composed: true,
            }))
        }),
        onChange: host.onChange,
        reloadRows: host.reloadRows,
        rowIdOf: host.rowIdOf ?? ((row, index) => String(row?.['_rowNumber'] ?? index)),
        schedule: (run) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => run()) : queueMicrotask(run)),
        // the page's slots, shared with its parts: two of the browser's connections stay free
        slots: pageLoadSlots(),
    })
}
