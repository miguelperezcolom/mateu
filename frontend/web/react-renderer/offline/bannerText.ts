/**
 * What the connectivity strip says while there is no connection, when the app works offline ("Offline
 * — data from 2 h ago · Not synced") — set by the offline line (views/shell/offline/SyncUi.tsx),
 * read by useConnectivityStatus. Null: the strip's own words. No imports: it is in the eager bundle.
 */
let text: string | null = null
const listeners = new Set<(text: string | null) => void>()

export const offlineBannerText = (): string | null => text

export function setOfflineBannerText(next: string | null): void {
  if (next === text) return
  text = next
  for (const l of [...listeners]) l(text)
}

export function subscribeOfflineBannerText(listener: (text: string | null) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * What the strip shows: nothing while an app that works offline has not said its words yet (within
 * the grace), else its words, else the plain text. Pure, for the test.
 */
export function connectivityShown(online: boolean, restored: boolean, offlineText: string | null, waitingForOfflineText: boolean): 'offline' | 'restored' | null {
  if (!online) return offlineText === null && waitingForOfflineText ? null : 'offline'
  return restored ? 'restored' : null
}
