import React from 'react'
import type { MateuSession } from '@rn/core/MateuSession'
import { useOfflineBound } from '@mr/offline/offlineBoot'

// the offline UI is a chunk of its own: only an app that works offline (AppDto.offline, or one this
// browser remembers) loads it
const SyncIndicator = React.lazy(() => import('./SyncUi').then((m) => ({ default: m.SyncIndicator })))
const OfflineLine = React.lazy(() => import('./SyncUi').then((m) => ({ default: m.OfflineLine })))

/** The sync indicator, where a shell draws its header controls (nothing for an app that does not work offline). */
export function OfflineIndicator({ session }: { session: MateuSession }) {
  if (!useOfflineBound(session)) return null
  return <React.Suspense fallback={null}><SyncIndicator session={session} /></React.Suspense>
}

/** The offline line, under the shell's header (nothing for an app that does not work offline). */
export function OfflineBand({ session }: { session: MateuSession }) {
  if (!useOfflineBound(session)) return null
  return <React.Suspense fallback={null}><OfflineLine session={session} /></React.Suspense>
}
