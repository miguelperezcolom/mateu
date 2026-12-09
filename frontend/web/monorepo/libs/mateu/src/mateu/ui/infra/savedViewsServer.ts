// The server leg of saved listing views (AppDto.savedViewsOnServer): each change goes to the app's
// `_saved-views-*` app-level actions, which answer the listing's views. The server checks
// everything (owner = the signed-in caller, names, values, bounds); a refusal is shown as it came.
import type App from '@mateu/shared/apiClients/dtos/componentmetadata/App.ts'
import { mateuApiClient } from '@infra/http/AxiosMateuApiClient.ts'
import { notify } from '@application/Notifier.ts'
import { configureSavedViewsServer, savedViewsOf, type SavedViewsServer } from '@infra/savedViewsStore.ts'

export { savedViewsOf }

let configuredFor: string | undefined

/** Points the saved views store at the app's server — or back at the browser — once per app. */
export function syncSavedViews(app: App, baseUrl: string, host: HTMLElement) {
    const key = app.savedViewsOnServer ? `${baseUrl}|${app.serverSideType ?? ''}` : undefined
    if (key === configuredFor) return
    configuredFor = key
    if (!key) {
        configureSavedViewsServer(undefined)
        return
    }
    const call: SavedViewsServer = async (action, parameters) => {
        const increment = await mateuApiClient.runAction(baseUrl, app.rootRoute ?? '', '', '_saved-views-' + action,
            'saved-views', undefined, app.serverSideType, {}, parameters, host, true)
        try {
            return savedViewsOf(increment)
        } catch (e) {
            if (action !== 'list') notify({ text: (e as Error).message, variant: 'error', duration: 0 }, host)
            throw e
        }
    }
    configureSavedViewsServer(call)
}
