/**
 * What the page-wide connectivity banner says while an app that works OFFLINE has no connection —
 * "Offline — data from 2 h ago · Not synced", "Connect once to download the data" — instead of the
 * plain "No connection — changes you make now will not be saved" (which would be untrue: they are
 * kept). Set by the offline machinery (webOffline.ts, loaded lazily), read by the eager banner
 * (mateu-connectivity-banner.ts): this tiny module is all they share.
 */
let text: string | null = null
const listeners = new Set<() => void>()

/** The banner's text now (null: the banner's own). */
export const offlineBannerText = (): string | null => text

export const setOfflineBannerText = (next: string | null): void => {
    if (next === text) return
    text = next
    for (const l of [...listeners]) l()
}

export const onOfflineBannerText = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}
