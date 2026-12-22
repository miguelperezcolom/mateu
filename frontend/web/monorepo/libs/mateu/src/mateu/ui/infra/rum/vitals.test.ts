import { describe, expect, it } from 'vitest'
import { createVitalsCollector } from './vitals'

/** The Web Vitals reducer, against web-vitals' definitions (design/rum.md §8). */
describe('vitals', () => {
    it('LCP stops at the first input', () => {
        const v = createVitalsCollector()
        v.add([{ entryType: 'largest-contentful-paint', startTime: 900, renderTime: 900 }])
        v.input()
        v.add([{ entryType: 'largest-contentful-paint', startTime: 3000, renderTime: 3000 }])
        expect(v.values().LCP).toBe(900)
    })

    it('LCP stops when the page is hidden; an input before any LCP does not freeze it', () => {
        const v = createVitalsCollector()
        v.input()
        v.add([{ entryType: 'largest-contentful-paint', startTime: 1200, loadTime: 1100 }])
        expect(v.values().LCP).toBe(1100)
        v.hidden()
        v.add([{ entryType: 'largest-contentful-paint', startTime: 4000 }])
        expect(v.values().LCP).toBe(1100)
    })

    it('CLS is the largest session window, without shifts after input', () => {
        const v = createVitalsCollector()
        v.add([
            { entryType: 'layout-shift', startTime: 0, value: 0.1 },
            { entryType: 'layout-shift', startTime: 500, value: 0.1 },      // same window: 0.2
            { entryType: 'layout-shift', startTime: 2000, value: 0.05 },    // gap > 1 s: new window
            { entryType: 'layout-shift', startTime: 2100, value: 0.5, hadRecentInput: true },
        ])
        expect(v.values().CLS).toBeCloseTo(0.2)
        // a window longer than 5 s is cut
        const w = createVitalsCollector()
        const shifts = Array.from({ length: 12 }, (_, i) => ({ entryType: 'layout-shift', startTime: i * 900, value: 0.01 }))
        w.add(shifts)
        expect(w.values().CLS).toBeCloseTo(0.06)
    })

    it('no layout shift at all is CLS 0 only once one was observed', () => {
        const v = createVitalsCollector()
        expect(v.values().CLS).toBeUndefined()
    })

    it('INP is the worst interaction, entries of one interaction counted once, p98 past 50 interactions', () => {
        const v = createVitalsCollector()
        v.add([
            { entryType: 'event', startTime: 1, duration: 120, interactionId: 1 },
            { entryType: 'event', startTime: 1, duration: 200, interactionId: 1 },
            { entryType: 'event', startTime: 5, duration: 80, interactionId: 2 },
            { entryType: 'event', startTime: 9, duration: 999 },            // no interaction id
        ])
        expect(v.values().INP).toBe(200)
        const many = createVitalsCollector()
        many.add(Array.from({ length: 120 }, (_, i) => ({ entryType: 'event', startTime: i, duration: i === 0 ? 900 : i === 1 ? 700 : 40 + (i % 5), interactionId: i + 1 })))
        // 120 interactions → ignore the worst 2 → the third worst
        expect(many.values().INP).toBe(44)
    })

    it('TTFB from the navigation entry (minus a prerender activation), FCP from the paint entry', () => {
        const v = createVitalsCollector()
        v.add([{ entryType: 'navigation', startTime: 0, responseStart: 300, activationStart: 100 }])
        v.add([{ entryType: 'paint', name: 'first-paint', startTime: 400 }, { entryType: 'paint', name: 'first-contentful-paint', startTime: 450 }])
        expect(v.values()).toEqual({ TTFB: 200, FCP: 450 })
    })
})
