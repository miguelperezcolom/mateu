/**
 * What the web's offline UI (the header's sync indicator, the Sync panel, the offline line) reads:
 * the running session of the page and a few page facts. One per page — the web app shell shows one
 * app at a time; the last session started wins. Set by webOffline.ts, read by the elements.
 */
import type { OfflineSession } from '../offlineSession.ts'
import { offlineTexts, type OfflineTexts } from '../offlineTexts.ts'

export interface OfflineUi {
    session: OfflineSession
    /** the connection is known to be up (connectivity.ts) */
    online(): boolean
    /** subscribes to connectivity changes; returns the unsubscriber */
    onConnectivity(listener: (online: boolean) => void): () => void
    /** Sync now (relayed to the leader tab when this one is not it) */
    syncNow(): Promise<void>
    /** the page's language (texts) */
    locale(): string | undefined
    /** a line the Sync panel shows first (changes kept that nobody can be named for) */
    notice?: () => string | null
    /** opens the edit form of a record (the Sync panel's Edit of a refused change) */
    openRoute?(route: string): void
}

let current: OfflineUi | null = null
const listeners = new Set<(ui: OfflineUi | null) => void>()

export const offlineUi = {
    get: (): OfflineUi | null => current,
    set(ui: OfflineUi | null): void {
        current = ui
        for (const l of [...listeners]) l(ui)
    },
    subscribe(listener: (ui: OfflineUi | null) => void): () => void {
        listeners.add(listener)
        listener(current)
        return () => listeners.delete(listener)
    },
    texts: (): OfflineTexts => offlineTexts(current?.locale() ?? pageLocale()),
}

/** The page's language: the server's `<html lang>` (AppDto.locale), else the browser's. */
export const pageLocale = (): string | undefined => {
    try {
        return document.documentElement.lang || navigator.language || undefined
    } catch {
        return undefined
    }
}

/** Opens the Sync panel (the indicator's click). */
export const OPEN_SYNC_PANEL = 'mateu-open-sync-panel'
export const openSyncPanel = (from?: HTMLElement): void => {
    window.dispatchEvent(new CustomEvent(OPEN_SYNC_PANEL, { detail: { from } }))
}
