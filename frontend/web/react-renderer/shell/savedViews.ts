// Saved listing views kept on the server (AppDto.savedViewsOnServer) in the React renderers: the
// shared store (@infra/savedViewsStore, the same one the Vaadin renderer uses) is pointed at the
// app's `_saved-views-*` actions through this session's api client. The server checks everything.
import { useEffect } from 'react'
import type { MateuSession } from '@rn/core/MateuSession'
import { configureSavedViewsServer, savedViewsOf, type SavedViewsServer } from '@infra/savedViewsStore.ts'

type Dict = Record<string, unknown>

/** The call to the server, for an app whose views live there (undefined: the browser keeps them). */
export function savedViewsServerFor(session: MateuSession, app: Dict): SavedViewsServer | undefined {
  if (app['savedViewsOnServer'] !== true) return undefined
  const root = String(app['rootRoute'] ?? '').replace(/^\/+/, '')
  return async (action, parameters) => {
    const increment = await session.api.runAction({
      route: root ? '/' + root : '',
      consumedRoute: '',
      actionId: '_saved-views-' + action,
      serverSideType: (app['serverSideType'] as string | undefined) ?? null,
      initiatorComponentId: 'saved-views',
      componentState: {},
      appState: session.appState,
      parameters,
      background: true,
    } as never)
    try {
      return savedViewsOf(increment as never)
    } catch (e) {
      if (action !== 'list') session.notify(null, (e as Error).message, 'error' as never)
      throw e
    }
  }
}

/** Points the shared saved views store at this app's server while the shell is on screen. */
export function useSavedViewsServer(session: MateuSession, app: Dict) {
  const onServer = app['savedViewsOnServer'] === true
  useEffect(() => {
    configureSavedViewsServer(savedViewsServerFor(session, app))
    return () => configureSavedViewsServer(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, onServer, app['serverSideType'], app['rootRoute']])
}
