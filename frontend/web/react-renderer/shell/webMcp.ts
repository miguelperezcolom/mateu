import { useEffect, useMemo, useRef } from 'react'
import type { MateuSession } from '@rn/core/MateuSession'
import { answerQuery, waitIdle, type AgentQuery } from '@rn/core/agentScreen'
import * as kit from '@infra/ui/webMcp.ts'
import { WebMcpHost, type ModelContext } from './webMcpHost'
import type { MenuItem } from './menu'

type Dict = Record<string, unknown>

/** How long the screen must be quiet before its tools are registered again. */
export const REFRESH_DEBOUNCE_MS = 300

const modelContext = (): ModelContext | undefined => {
  const mc = (typeof document !== 'undefined' ? (document as unknown as { modelContext?: ModelContext }).modelContext : undefined)
  return mc && typeof mc.registerTool === 'function' ? mc : undefined
}

/** The menu entry holding `route` (depth first), or undefined. */
function entryOf(menu: MenuItem[] | undefined, route: string): MenuItem | undefined {
  for (const m of menu ?? []) {
    if (m.submenus?.length) {
      const inner = entryOf(m.submenus, route)
      if (inner) return inner
    } else if (m.route === route) return m
  }
  return undefined
}

let queries = 0

/**
 * WebMCP (`@App(webMcp = true)`, webMcpHost.ts): while the shell is on show and the browser has
 * `document.modelContext`, the page offers its agent the fixed tools and one per action on screen.
 * Calls run through the RN core's agentScreen.ts — the live-push code — and `activate` (a click on
 * a menu entry: the unsaved-changes question included) for navigation.
 */
export function useWebMcp(session: MateuSession, app: Dict, activate: (item: MenuItem) => void) {
  const activateRef = useRef(activate)
  activateRef.current = activate
  const appRef = useRef(app)
  appRef.current = app
  const host = useMemo(() => {
    const registry = session.agentScreen
    const idle = () => waitIdle(() => session.activity.busy, (l) => session.activity.subscribe(l))
    return new WebMcpHost(kit, {
      modelContext,
      peek: () => registry.describe(session.appState),
      frontComponents: () => {
        const view = registry.front().view
        return view ? [{ component: view.rendered?.component }] : []
      },
      query: (event, detail) => {
        registry.noteQuery()
        const query: AgentQuery = { event, requestId: `webmcp-${++queries}`, detail }
        return answerQuery(query, { registry, appState: session.appState, idle })
      },
      navigate: async (route) => {
        const entry = entryOf(appRef.current['menu'] as MenuItem[] | undefined, route)
        if (entry) activateRef.current(entry)
        await idle()
        await new Promise((r) => setTimeout(r, 120))
      },
      noteQuery: () => registry.noteQuery(),
      warn: (what, e) => console.warn('[mateu]', what, e),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])

  useEffect(() => {
    host.sync(app)
  }, [host, app])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => { void host.refresh() }, REFRESH_DEBOUNCE_MS)
    }
    const offActivity = session.activity.subscribe((busy) => { if (!busy) schedule() })
    // Stop on the notice: the tools go until the page is loaded again
    const offStop = session.agent.subscribe(() => { if (session.agent.stoppedByUser) host.stop() })
    window.addEventListener('popstate', schedule)
    schedule()
    return () => {
      clearTimeout(timer)
      offActivity()
      offStop()
      window.removeEventListener('popstate', schedule)
    }
  }, [host, session])

  useEffect(() => () => host.dispose(), [host])
}
