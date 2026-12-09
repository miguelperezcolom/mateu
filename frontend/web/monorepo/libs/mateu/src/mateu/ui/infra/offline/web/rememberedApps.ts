/**
 * Which apps this browser knows work offline (offline-sync.md §10.1): plain metadata in localStorage
 * (base url → the app's root route and class — never a record value), so a page opened with no
 * network can answer its very first load from the device. No imports: every web renderer's EAGER
 * bundle reads it (libs/mateu offlineHook.ts, the React renderers' offline boot).
 */

/** Where the app's app-level actions go (its root route and class). */
export interface OfflineApp {
    route: string
    serverSideType: string | null
}

/** localStorage: base url → the app that said it works offline (plain metadata, no record value). */
export const REMEMBERED_KEY = 'mateu.offline.web.apps'

const storage = (): Storage | null => {
    try {
        return globalThis.localStorage ?? null
    } catch {
        return null
    }
}

export const rememberedOfflineApps = (): Record<string, OfflineApp> => {
    try {
        const parsed = JSON.parse(storage()?.getItem(REMEMBERED_KEY) ?? '{}') as unknown
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, OfflineApp> : {}
    } catch {
        return {}
    }
}

/** The app at `baseUrl` works offline (or, with null, no longer does). */
export const rememberOfflineApp = (baseUrl: string, app: OfflineApp | null): void => {
    const all = rememberedOfflineApps()
    if (app) all[baseUrl] = { route: app.route ?? '', serverSideType: app.serverSideType ?? null }
    else delete all[baseUrl]
    try {
        storage()?.setItem(REMEMBERED_KEY, JSON.stringify(all))
    } catch {
        // blocked storage: the next open learns it again from the server
    }
}

/** The app of an answer whose App shell declares offline data (`AppDto.offline: true`), else null. */
export const offlineAppOf = (increment: unknown): OfflineApp | null => {
    for (const f of ((increment as { fragments?: unknown[] } | null)?.fragments ?? []) as Record<string, unknown>[]) {
        const meta = (f?.['component'] as Record<string, unknown> | null | undefined)?.['metadata'] as Record<string, unknown> | undefined
        if (meta?.['type'] === 'App' && meta['offline'] === true) {
            return {
                route: typeof meta['rootRoute'] === 'string' ? meta['rootRoute'] as string : '',
                serverSideType: (meta['serverSideType'] as string | null | undefined) ?? null,
            }
        }
    }
    return null
}
