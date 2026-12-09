import type RestDataSource from '@mateu/shared/apiClients/dtos/componentmetadata/RestDataSource'
import { resolveRestSource } from './restSourceCatalogue.ts'

/**
 * Whether a REST source's request reads the `route` scope (`${route.customerId}` in its url,
 * headers or body — its catalogue entry when it names one by `ref`). Such a request cannot be made
 * before the view's data — and the route scope in it — has arrived: a screen drawn first from the
 * cached structure (Back to a page seen before) would call `/api/customers//orders`.
 */
export const readsRouteScope = (source: RestDataSource | undefined): boolean => {
    if (!source) return false
    let resolved: unknown = source
    try {
        resolved = resolveRestSource(source)
    } catch {
        // an unknown ref: the request itself reports it
    }
    return /\$\{[^}]*(?<![\w.$])route\./.test(JSON.stringify(resolved ?? {}))
}
