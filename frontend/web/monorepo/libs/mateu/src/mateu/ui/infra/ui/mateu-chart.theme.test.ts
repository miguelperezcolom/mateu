// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

const drawn: { color?: unknown, border?: unknown }[] = []
vi.mock('chart.js/auto', () => {
    class Chart {
        static defaults: { color?: unknown, borderColor?: unknown, elements: { arc: { borderColor?: unknown } } } = { color: '#666', borderColor: 'rgba(0,0,0,0.1)', elements: { arc: { borderColor: '#fff' } } }
        constructor() { drawn.push({ color: Chart.defaults.color, border: Chart.defaults.borderColor }) }
        destroy() {}
    }
    return { default: Chart }
})
vi.mock('chartjs-adapter-date-fns', () => ({}))

import './mateu-chart'
import type { MateuChart } from './mateu-chart'

/** Chart.js' own greys are made for a white page: the chart takes the page's colours, also when they change. */
describe('mateu-chart and the theme', () => {
    it('draws in the colours of its page, and again when the theme changes', async () => {
        const el = document.createElement('mateu-chart') as MateuChart
        el.type = 'bar'
        el.data = { labels: ['a'], datasets: [{ data: [1] }] } as never
        document.body.appendChild(el)
        await vi.waitFor(() => expect(drawn).toHaveLength(1))
        const { color } = getComputedStyle(el.shadowRoot!.querySelector('.container')!)
        expect(drawn[0].color).toBe(color)
        expect(drawn[0].color).not.toBe('#666')
        // changed, Chart.js gives no colour to the bars of a chart that declares none
        expect(drawn[0].border).toBe('rgba(0,0,0,0.1)')
        document.documentElement.setAttribute('theme', 'dark')
        await vi.waitFor(() => expect(drawn).toHaveLength(2))
        el.remove()
        document.documentElement.removeAttribute('theme')
        await new Promise(r => setTimeout(r, 20))
        expect(drawn).toHaveLength(2)
    })
})
