/**
 * Core Web Vitals (LCP, INP, CLS) plus TTFB and FCP, from `PerformanceObserver` entries — a small
 * collector of our own instead of the `web-vitals` package (design/rum.md §8: no dependency in four
 * lockfiles, no attribution, unit-testable). A PURE reducer: feed it entries, ask it for the values.
 * Definitions follow web-vitals':
 *
 *  - TTFB: `responseStart` of the navigation entry (minus `activationStart` for a prerender);
 *  - FCP: the `first-contentful-paint` paint entry;
 *  - LCP: the last `largest-contentful-paint` entry before the first input or the page going hidden;
 *  - CLS: the largest SESSION WINDOW of `layout-shift`s without recent input — shifts less than 1 s
 *    apart, at most 5 s per window;
 *  - INP: the worst interaction latency, ignoring one per 50 interactions (≈ p98), from `event` /
 *    `first-input` entries that carry an `interactionId` (several entries of one interaction count
 *    once, by their longest duration).
 *
 * Every value in ms, CLS unitless. Nothing here names an element or reads the DOM.
 */

export type VitalName = 'TTFB' | 'FCP' | 'LCP' | 'CLS' | 'INP'

export interface EntryLike {
    entryType: string
    name?: string
    startTime: number
    duration?: number
    value?: number
    hadRecentInput?: boolean
    interactionId?: number
    responseStart?: number
    activationStart?: number
    renderTime?: number
    loadTime?: number
}

export interface VitalsCollector {
    /** Feeds entries of one type, as a PerformanceObserver hands them over. */
    add(entries: readonly EntryLike[]): void
    /** A user input happened: LCP stops being updated. */
    input(): void
    /** The page went hidden: LCP stops being updated. */
    hidden(): void
    /** The values known so far. */
    values(): Partial<Record<VitalName, number>>
}

const MAX_CANDIDATES = 10

export const createVitalsCollector = (): VitalsCollector => {
    let ttfb: number | undefined
    let fcp: number | undefined
    let lcp: number | undefined
    let lcpFinal = false
    // CLS
    let clsMax = 0
    let clsSeen = false
    let windowValue = 0
    let windowFirst = -Infinity
    let windowLast = -Infinity
    // INP
    const latencyById = new Map<number, number>()
    let interactions = 0
    let longest: { id: number, latency: number }[] = []

    const addInteraction = (id: number, latency: number) => {
        const known = latencyById.get(id)
        if (known === undefined) {
            interactions++
            latencyById.set(id, latency)
        } else if (latency > known) {
            latencyById.set(id, latency)
        } else {
            return
        }
        // keep only the longest few: memory stays flat whatever the page lives
        longest = longest.filter((c) => c.id !== id)
        longest.push({ id, latency: latencyById.get(id)! })
        longest.sort((a, b) => b.latency - a.latency)
        if (longest.length > MAX_CANDIDATES) {
            // forgotten: a late entry of a dropped (short) interaction could count it twice, which
            // only nudges the p98 index — the price of a map that never grows
            for (const dropped of longest.splice(MAX_CANDIDATES)) latencyById.delete(dropped.id)
        }
    }

    const add = (entries: readonly EntryLike[]) => {
        for (const e of entries) {
            switch (e.entryType) {
                case 'navigation': {
                    if (typeof e.responseStart === 'number' && e.responseStart > 0) {
                        ttfb = Math.max(0, e.responseStart - (e.activationStart ?? 0))
                    }
                    break
                }
                case 'paint': {
                    if (e.name === 'first-contentful-paint') fcp = Math.max(0, e.startTime)
                    break
                }
                case 'largest-contentful-paint': {
                    if (lcpFinal) break
                    const at = e.renderTime || e.loadTime || e.startTime
                    lcp = Math.max(0, at)
                    break
                }
                case 'layout-shift': {
                    if (e.hadRecentInput || typeof e.value !== 'number') break
                    clsSeen = true
                    if (e.startTime - windowLast < 1000 && e.startTime - windowFirst < 5000) {
                        windowValue += e.value
                    } else {
                        windowValue = e.value
                        windowFirst = e.startTime
                    }
                    windowLast = e.startTime
                    clsMax = Math.max(clsMax, windowValue)
                    break
                }
                case 'event':
                case 'first-input': {
                    if (e.interactionId && e.interactionId > 0 && typeof e.duration === 'number') {
                        addInteraction(e.interactionId, e.duration)
                    }
                    break
                }
                default:
                    break
            }
        }
    }

    const values = (): Partial<Record<VitalName, number>> => {
        const out: Partial<Record<VitalName, number>> = {}
        if (ttfb !== undefined) out.TTFB = ttfb
        if (fcp !== undefined) out.FCP = fcp
        if (lcp !== undefined) out.LCP = lcp
        if (clsSeen) out.CLS = clsMax
        if (longest.length) {
            const index = Math.min(longest.length - 1, Math.floor(interactions / 50))
            out.INP = longest[index].latency
        }
        return out
    }

    return {
        add,
        input: () => { if (lcp !== undefined) lcpFinal = true },
        hidden: () => { lcpFinal = true },
        values,
    }
}

/** The entry types the collector reads, with the observe() options each needs. */
export const VITAL_OBSERVATIONS: { type: string, options: Record<string, unknown> }[] = [
    { type: 'navigation', options: { buffered: true } },
    { type: 'paint', options: { buffered: true } },
    { type: 'largest-contentful-paint', options: { buffered: true } },
    { type: 'layout-shift', options: { buffered: true } },
    { type: 'event', options: { buffered: true, durationThreshold: 40 } },
    { type: 'first-input', options: { buffered: true } },
]
