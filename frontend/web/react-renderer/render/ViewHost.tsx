import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { MateuSession, NavTarget, OverlayOpenerContext } from '@rn/core/MateuSession'
import { MateuViewController, type RenderedView } from '@rn/core/MateuViewController'
import { firstComponentFragment } from '@rn/core/chatStream'
import { useRendererKit } from './RendererKit'
import { setContentController } from '@mr/shell/appLevel'
import { forgetTab, noteTabShows } from '@infra/ui/inTabHistory.ts'
import { splitListOf } from '@infra/ui/splitRecord.ts'
import { tx } from '@mr/i18n/texts'

const ControllerContext = createContext<MateuViewController | null>(null)

/** The controller of the view a component belongs to: fields write state through it, buttons run actions. */
export function useController(): MateuViewController {
  const c = useContext(ControllerContext)
  if (!c) throw new Error('useController must be used inside a ViewHost')
  return c
}

export const ControllerProvider = ControllerContext.Provider

/** An embedded micro frontend's declared chrome (NONE | COMPACT | PAGE): what its page header keeps. */
const ChromeContext = createContext<string | null>(null)
export const useEmbeddedChrome = () => useContext(ChromeContext)

interface Props {
  session: MateuSession
  /** A route to load. */
  target?: NavTarget
  /** An inline ServerSide node to mount (an island, an overlay's content). */
  serverSideNode?: unknown
  /** The navigation context of the view that opened an overlay. */
  opener?: OverlayOpenerContext
  embedded?: boolean
  /** An answer the host already holds (a micro frontend the server resolved): painted without asking. */
  preview?: { increment: unknown; route: string; consumedRoute: string; serverSideType?: string }
  /** A micro frontend's declared chrome: sent as embeddedChrome, and what its page header keeps. */
  chrome?: string | null
  /** The view's controller, once: the shell tells the assistant what is on screen through it. */
  onController?: (controller: MateuViewController) => void
  onNavigate?: (target: NavTarget, replace?: boolean) => void
  /** The view this island is drawn in: its Save posts the islands taking part in it (@rn/core/recordEditing). */
  hostView?: MateuViewController
}

/**
 * Hosts ONE Mateu view: owns its MateuViewController (the React Native renderer's controller, as
 * is) and re-renders on every increment it applies. The web twin of RN's MateuViewHost, without
 * its native concerns (keyboard avoidance, the FAB band, the screen stack).
 */
/**
 * The live controller of each island NODE on screen (the React Native host's rule). A host view
 * re-rendered for its own reasons (a state-only answer bumps its version, remounting its subtree)
 * hands the island the SAME node: the island keeps its controller — its state, its subscriptions —
 * instead of starting again from its initialData. (A listener island that had just heard an event
 * went back to "heard nothing (0)" when its host re-rendered in the same instant; the web's nested
 * mateu-component keeps its state the same way.) A new node (a fresh answer) is a new island.
 */
const islands = new WeakMap<object, { controller: MateuViewController; mounted: boolean; release?: ReturnType<typeof setTimeout> }>()

export function ViewHost({ session, target, serverSideNode, opener, embedded, preview, chrome, onController, onNavigate, hostView }: Props) {
  const { ViewBody, PresenceChip } = useRendererKit()
  const islandKey = serverSideNode && typeof serverSideNode === 'object' ? (serverSideNode as object) : null
  const controller = useMemo(() => {
    const kept = islandKey ? islands.get(islandKey) : undefined
    if (kept && kept.controller.session === session) return kept.controller
    const created = new MateuViewController(session)
    if (islandKey) islands.set(islandKey, { controller: created, mounted: false })
    return created
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])
  const [view, setView] = useState<RenderedView>(controller.rendered)

  useEffect(() => {
    const kept = islandKey ? islands.get(islandKey) : undefined
    if (kept?.release) {
      // the same island, remounted in the same commit: it stays alive
      clearTimeout(kept.release)
      kept.release = undefined
    }
    // a list in a tab (an island holding an embedded crud): opening a record writes a history
    // entry, so the browser's Back returns to the tab's list (inTabHistory.ts)
    const tabKey = tabListKeyOf(serverSideNode)
    controller.onRender = (v) => {
      setView({ ...v })
      if (tabKey && v.component && !v.loading) noteTabShows(tabKey, showsCrud(v.component))
    }
    controller.windowless = !!embedded || !!serverSideNode
    controller.embeddedChrome = chrome ?? undefined
    controller.confirmDiscard = () => session.confirmDiscard()
    if (hostView && hostView !== controller) {
      controller.hostView = hostView
      hostView.islandViews.add(controller)
    }
    if (onNavigate) {
      controller.detailOpener = (t) => onNavigate(t)
      controller.stackNavigator = (t, replaceTop) => onNavigate(t, replaceTop)
    }
    if (serverSideNode) {
      if (opener) {
        controller.currentRoute = opener.route
        controller.currentConsumedRoute = opener.consumedRoute
        controller.currentServerSideType = opener.serverSideType
        // a selector picked in a lookup's dialog writes its value into the form that opened it
        controller.openerController = (opener.controller as MateuViewController | undefined) ?? null
      }
      if (kept?.controller === controller && kept.mounted) setView({ ...controller.rendered })
      else {
        controller.mountServerSide(serverSideNode)
        if (kept) kept.mounted = true
      }
    } else if (preview) {
      controller.currentRoute = preview.route
      controller.currentConsumedRoute = preview.consumedRoute
      if (preview.serverSideType) controller.currentServerSideType = preview.serverSideType
      const fragment = firstComponentFragment(preview.increment)
      const increment = (preview.increment as Record<string, unknown> | null) ?? {}
      controller.applyIncrement({ ...increment, fragments: fragment ? [fragment] : [] })
    } else if (target) {
      void controller.navigate(target.route, target.consumedRoute, target.serverSideType)
    }
    onController?.(controller)
    // the screen on view: app-level answers (header actions) apply to it
    const isContent = !!target && !embedded && !serverSideNode
    if (isContent) setContentController(session, controller)
    return () => {
      if (isContent) setContentController(session, null)
      controller.onRender = () => {}
      if (tabKey) forgetTab(tabKey)
      const release = () => {
        controller.hostView?.islandViews.delete(controller)
        session.unsubscribeAll(controller)
        controller.dispose()
      }
      const island = islandKey ? islands.get(islandKey) : undefined
      if (island) {
        // released only if the island does not come straight back (see `islands`)
        island.release = setTimeout(() => {
          islands.delete(islandKey!)
          release()
        }, 0)
        return
      }
      release()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller])

  // a @SplitCrud shows one pane at a time here: a record has a button back to its list. Where the
  // list was on screen before, the browser's Back is the way to the same place of it.
  const split = splitListOf(session.splitLists, controller.currentRoute)
  if (split && !split.record) split.list.seen = true

  const retry = () => {
    if (serverSideNode) controller.mountServerSide(serverSideNode)
    else if (target) void controller.navigate(target.route, target.consumedRoute, target.serverSideType)
  }

  return (
    <ControllerProvider value={controller}>
      <ChromeContext.Provider value={chrome ?? null}>
        {PresenceChip && !!target && !embedded && !serverSideNode && <PresenceChip controller={controller} />}
        {split?.record ? (
          <button type="button" className="mateu-split-back"
            onClick={() => {
              if (split.list.seen) window.history.back()
              else session.openView({ label: '', route: split.route, consumedRoute: split.route, serverSideType: split.list.serverSideType })
            }}>
            <span aria-hidden="true">‹</span> {tx('back')}
          </button>
        ) : null}
        <ViewBody controller={controller} view={view} retry={retry} embedded={embedded || !!serverSideNode} />
      </ChromeContext.Provider>
    </ControllerProvider>
  )
}

/** The key of a list in a tab (an island the server marks as an embedded crud), or ''. */
function tabListKeyOf(node: unknown): string {
  const n = node && typeof node === 'object' ? (node as Record<string, unknown>) : null
  const seed = (n?.['initialData'] as Record<string, unknown> | undefined) ?? {}
  return seed['_embeddedMediator'] === true && typeof n?.['id'] === 'string' ? String(n['id']) : ''
}

/** Whether a component tree holds a crud's listing (the tab shows its list). */
function showsCrud(component: unknown, depth = 0): boolean {
  if (!component || typeof component !== 'object' || depth > 40) return false
  const c = component as { metadata?: { type?: string; content?: unknown }; children?: unknown[] }
  if (c.metadata?.type === 'Crud') return true
  return [...(c.children ?? []), c.metadata?.content].some((x) => showsCrud(x, depth + 1))
}
