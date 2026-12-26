/**
 * One tab of the browser syncs a UI's offline copy (offline-sync.md §10.1): the others would only
 * send the same log twice. The same election the live-updates stream uses (liveUpdates.ts
 * `shouldLead`): a heartbeat record in localStorage, a leader silent for longer than STALE_MS is
 * replaced; the last writer of a tie wins and the other yields.
 */
import { HEARTBEAT_MS, shouldLead, type LeaderRecord } from '@infra/ui/tabLeader.ts'

export interface LeaderPorts {
    key: string
    storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null
    tabId: string
    now?: () => number
    every?: (work: () => void, ms: number) => unknown
    stopEvery?: (handle: unknown) => void
}

export interface Leader {
    /** claims (or keeps) the lead when it may; whether this tab leads now */
    tick(): boolean
    isLeader(): boolean
    /** Calls back when the heartbeat takes the lead over: the tab that had it is gone, and what it did not do is ours now. */
    onLead(listener: () => void): () => void
    /** gives the lead up (the tab is closing) */
    stop(): void
}

export const createLeader = (ports: LeaderPorts): Leader => {
    const now = ports.now ?? Date.now
    const read = (): LeaderRecord | null => {
        try {
            const parsed = JSON.parse(ports.storage?.getItem(ports.key) ?? 'null') as LeaderRecord | null
            return parsed && typeof parsed.tab === 'string' && typeof parsed.at === 'number' ? parsed : null
        } catch {
            return null
        }
    }
    let leading = false
    const tick = (): boolean => {
        if (!ports.storage) {
            leading = true // nothing to coordinate through: every tab on its own
            return leading
        }
        const at = now()
        if (shouldLead(read(), ports.tabId, at)) {
            try {
                ports.storage.setItem(ports.key, JSON.stringify({ tab: ports.tabId, at }))
            } catch { /* blocked: the read below decides */ }
            leading = read()?.tab === ports.tabId
        } else {
            leading = false
        }
        return leading
    }
    const every = ports.every ?? ((work, ms) => setInterval(work, ms))
    const stopEvery = ports.stopEvery ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>))
    const listeners = new Set<() => void>()
    const handle = every(() => {
        const led = leading
        if (tick() && !led) for (const listener of [...listeners]) listener()
    }, HEARTBEAT_MS)
    tick()
    return {
        tick,
        isLeader: () => leading,
        onLead(listener) {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
        },
        stop() {
            stopEvery(handle)
            if (leading && read()?.tab === ports.tabId) {
                try { ports.storage?.removeItem(ports.key) } catch { /* blocked */ }
            }
            leading = false
        },
    }
}
