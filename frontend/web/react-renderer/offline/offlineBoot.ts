import { useEffect, useState } from 'react'
import type { MateuSession } from '@rn/core/MateuSession'
import { connectivity } from '@rn/core/connectivity'
import { classifyFailure } from '@rn/core/requestPolicy'
import { offlineAppOf, rememberedOfflineApps, type OfflineApp } from '@infra/offline/web/rememberedApps.ts'

/**
 * Offline operation on the React renderers (Primer, SAP, Salesforce — offline-sync.md §10.1), the
 * part in the EAGER bundle: small, and it imports nothing of the offline machinery.
 *
 * The React Native core already sends every screen request through `session.offline`
 * (MateuViewController.viaOffline: the server first, a covered request answered on the device when it
 * cannot be reached). What the browser has to add is that OfflineSession — over SQLite in
 * WebAssembly, WebCrypto, the leader tab (libs/mateu offline/web) — and the boot load: this module
 * starts it LAZILY (webOfflineSession.ts, a chunk of its own) the first time either
 *  - the app shell says it has offline data (`AppDto.offline`), or
 *  - this browser remembers the app at this base url works offline (a page opened with no network
 *    must answer its very first load from the device).
 * An app that never declared offline data pays one localStorage read.
 */

type Json = Record<string, unknown>

/** What the boot load asks of the bound copy (the shell kept per route, the last one as a fallback). */
export interface BootAnswerer {
  observe(request: Json, increment: unknown): Promise<unknown>
  answer(request: Json): Promise<unknown | null>
}

const started = new WeakMap<MateuSession, Promise<BootAnswerer | null>>()
const listeners = new Set<(session: MateuSession) => void>()

/** Starts offline operation of `session` for `app` (or the app this browser remembers); null = online only. */
export function startOffline(session: MateuSession, app: OfflineApp | null): Promise<BootAnswerer | null> {
  let running = started.get(session)
  if (!running) {
    running = import('./webOfflineSession')
      .then((m) => m.bindWebOffline(session, app))
      .then((bound) => {
        if (bound) for (const l of [...listeners]) l(session)
        else started.delete(session)
        return bound
      }, (e: unknown) => {
        console.warn('[Mateu] offline: could not start — the app works online only', (e as Error)?.name ?? '')
        started.delete(session)
        return null
      })
    started.set(session, running)
  }
  return running
}

/** Whether `session` works offline now (re-renders when it starts). */
export function useOfflineBound(session: MateuSession): boolean {
  const [bound, setBound] = useState(() => !!session.offline)
  useEffect(() => {
    setBound(!!session.offline)
    const listener = (s: MateuSession) => { if (s === session) setBound(true) }
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [session])
  return bound
}

const shellRequest = (route: string): Json => ({
  route: route ?? '', consumedRoute: '_empty', actionId: '', serverSideType: null, initiatorComponentId: 'ux_main', componentState: {}, parameters: {},
})

/**
 * The boot load (the fresh load of the URL: an App shell, or a screen) through the offline copy —
 * React Native's bootLoadThroughOffline for the browser. The server first; an answer whose shell
 * declares offline data starts offline operation (in the background: the answer is not held back)
 * and is kept; with no server, the shell kept on this browser answers.
 */
export async function bootLoad(session: MateuSession, route: string, appState: Json): Promise<unknown> {
  if (session.api.local) return session.api.initialLoad(route, appState)
  // a page opened with no network: the browser knows before any request fails
  if (typeof navigator !== 'undefined' && navigator.onLine === false) connectivity.notePlatform(false)
  const remembered = rememberedOfflineApps()[session.api.baseUrl]
  const bound = remembered ? await startOffline(session, remembered) : await started.get(session) ?? null
  const request = shellRequest(route)
  if (bound && !connectivity.isOnline) {
    const local = await bound.answer(request)
    if (local) return local
  }
  let increment: unknown
  try {
    increment = await session.api.initialLoad(route, appState)
  } catch (e) {
    const kind = classifyFailure(e, connectivity.isOnline).kind
    if (bound && (kind === 'offline' || kind === 'timeout')) {
      const local = await bound.answer(request)
      if (local) return local
    }
    throw e
  }
  if (bound) return bound.observe(request, increment).catch(() => increment)
  const app = offlineAppOf(increment)
  if (app) void startOffline(session, app).then((b) => b?.observe(request, increment))
  return increment
}
