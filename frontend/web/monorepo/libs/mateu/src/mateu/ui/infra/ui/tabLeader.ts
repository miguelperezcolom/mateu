/**
 * The one-tab election every web feature that must run in ONE tab of the browser uses (the
 * live-updates stream, liveUpdates.ts; the offline sync, offline/web/leader.ts): a heartbeat record
 * in localStorage, a leader silent for longer than STALE_MS is replaced. Pure, no imports.
 */
export const HEARTBEAT_MS = 5_000
export const STALE_MS = 15_000

export interface LeaderRecord { tab: string, at: number }

/** Pure: should `tab` take (or keep) the lead, given the current record and the time? */
export const shouldLead = (record: LeaderRecord | null, tab: string, now: number): boolean =>
    !record || record.tab === tab || now - record.at > STALE_MS
