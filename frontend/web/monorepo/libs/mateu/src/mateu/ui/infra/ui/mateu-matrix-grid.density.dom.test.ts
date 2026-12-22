// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { MateuMatrixGrid, scrollerHeight, stacksHeadings } from './mateu-matrix-grid'

/**
 * A month of days on one screen: columns as narrow as their figures, the density honoured, the height of
 * the window used, a range picked without selecting its text, the Selection bar always in view and a
 * "closed" fill that stands out in light and in dark.
 */
describe('mateu-matrix-grid density, height and tones', () => {
    const css = String((MateuMatrixGrid.styles as unknown as { cssText: string }).cssText)
    const rule = (selector: string) => css.split('}').map((r) => r.split('{')).filter(([s]) => s?.trim().endsWith(selector)).map(([, b]) => b).join(';')
    const grid = (selection?: string) => ({
        columns: [{ id: 'd1', label: 'M 17' }, { id: 'd2', label: 'Low season 01/05 – 31/05' }],
        sections: [{ id: 's', rows: [{ id: 'r', label: 'Double', cells: [{ value: '1', tone: 'danger' }, { value: '2' }] }] }],
        ...(selection ? { selection } : {}),
    })
    const mount = async (g: unknown) => {
        const el = document.createElement('mateu-matrix-grid') as MateuMatrixGrid
        el.grid = g as never
        document.body.appendChild(el)
        await el.updateComplete
        return el
    }
    afterEach(() => { document.body.innerHTML = '' })

    it('uses the room left in the window under the grid', () => {
        expect(scrollerHeight(130, 80, 900)).toBe(690)
        expect(scrollerHeight(130, 80, 1200)).toBe(990)
    })

    it('gives a grid that starts low a page-sized box instead of a sliver', () => {
        expect(scrollerHeight(800, 80, 900)).toBe(576)
        expect(scrollerHeight(2000, 80, 600)).toBe(424)
        expect(scrollerHeight(100, 80, 300)).toBe(320)
    })

    it('sets that height on the scroller', async () => {
        const el = await mount(grid())
        const scroller = el.shadowRoot!.querySelector('.scroller') as HTMLElement
        expect(scroller.style.maxHeight).toBe(`${scrollerHeight(0, 24, window.innerHeight)}px`)
    })

    it('sizes cells from the density, with no fixed 4.5rem column', () => {
        expect(css).not.toContain('4.5rem')
        expect(rule('td.cell, th.col')).toContain('min-width: var(--_col-min)')
        expect(rule(':host([dense])')).toContain('--_col-min: calc(2.25rem - 0.25rem * var(--mateu-compact, 0))')
        expect(css).toContain('--_col-min: calc(5.7rem - 3.45rem * var(--mateu-compact, 0))')
        expect(css).toMatch(/--_pad-block: calc\([^;]*--mateu-compact/)
    })

    it('lets a short heading break, and keeps a long one readable', async () => {
        const el = await mount(grid())
        const heads = Array.from(el.shadowRoot!.querySelectorAll('th.col'))
        expect(heads.map((h) => h.classList.contains('long'))).toEqual([false, true])
    })

    it('stacks the weekday over the day in a calendar, all the headings or none', async () => {
        const days = Array.from({ length: 31 }, (_, i) => ({ id: `d${i}`, label: `M ${i + 1}` }))
        expect(stacksHeadings(days.map((d) => d.label))).toBe(true)
        expect(stacksHeadings([...days.map((d) => d.label), 'Total'])).toBe(false)
        expect(stacksHeadings(['M 1', 'T 2'])).toBe(false)
        const el = await mount({ ...grid(), columns: days })
        expect(el.hasAttribute('dense')).toBe(true)
        const head = el.shadowRoot!.querySelector('th.col')!
        expect(head.querySelectorAll('.stacked')).toHaveLength(2)
        expect(head.textContent).toBe('M 1')
    })

    it('picks a range without selecting its text, only when the grid selects', async () => {
        expect((await mount(grid('range'))).hasAttribute('selecting')).toBe(true)
        expect((await mount(grid())).hasAttribute('selecting')).toBe(false)
        expect(rule(':host([selecting]) .scroller')).toContain('user-select: none')
    })

    it('keeps the Selection bar at the bottom of the window', () => {
        const bar = rule('.selection-bar')
        expect(bar).toContain('position: sticky')
        expect(bar).toContain('bottom: 0')
    })

    it('draws danger at 3:1 against an open cell, with readable text, in light and dark', () => {
        const luminance = (hex: string) => {
            const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
            return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
        }
        const contrast = (a: string, b: string) => {
            const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
            return (hi + 0.05) / (lo + 0.05)
        }
        const [, light, dark] = css.match(/--_danger: light-dark\((#\w{6}), (#\w{6})\)/)!
        for (const [fill, surface] of [[light, '#ffffff'], [light, '#dfe2e6'], [dark, '#111827'], [dark, '#1c1f26']]) {
            expect(contrast(fill, surface)).toBeGreaterThanOrEqual(3)
            expect(contrast(fill, '#ffffff')).toBeGreaterThanOrEqual(4.5)
        }
    })
})
