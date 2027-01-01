import { describe, expect, it } from 'vitest'
import { chartConfigOf, chartPointParameters, isDark, REST, SERIES_LIGHT, type ChartLook } from './chartLook'

const look: ChartLook = { series: SERIES_LIGHT, text: '#555', grid: '#eee', page: '#fff', font: 'Inter', locale: 'es' }
const data = (...series: number[][]) => ({ labels: ['a', 'b'], datasets: series.map((d, i) => ({ label: 's' + i, data: d })) }) as never
const of = (type: string, d: never, options?: unknown) => chartConfigOf(type, d, options as never, look) as any

describe('the look of a chart', () => {
    it('each series takes its colour in order, and the legend is only for more than one', () => {
        const two = of('bar', data([1, 2], [3, 4]))
        expect(two.data.datasets.map((d: any) => d.backgroundColor)).toEqual(SERIES_LIGHT.slice(0, 2))
        expect(two.options.plugins.legend.display).toBe(true)
        expect(of('bar', data([1, 2])).options.plugins.legend.display).toBe(false)
    })

    it('a pie gives one to each slice; past the eighth they are the rest', () => {
        const colours = of('pie', data(Array(10).fill(1))).data.datasets[0].backgroundColor
        expect(new Set(colours.slice(0, 8)).size).toBe(8)
        expect(colours.slice(8)).toEqual([REST, REST])
    })

    it('a line has no dots, except when it is only one', () => {
        expect(of('line', data([1, 2])).data.datasets[0].pointRadius).toBe(0)
        expect(of('line', data([1])).data.datasets[0].pointRadius).toBe(4)
    })

    it('what the chart declares wins, and the rest stays', () => {
        const c = of('line', { labels: ['a'], datasets: [{ data: [1, 2], borderColor: 'red' }] } as never, { maintainAspectRatio: true, scales: { y: { beginAtZero: true } } })
        expect(c.data.datasets[0].borderColor).toBe('red')
        expect(c.options.maintainAspectRatio).toBe(true)
        expect(c.options.scales.y.beginAtZero).toBe(true)
        expect(c.options.scales.y.grid.color).toBe('#eee')
        expect(c.options.locale).toBe('es')
    })

    it('the data it was given is not touched', () => {
        const given = data([1, 2])
        of('bar', given)
        expect((given as any).datasets[0]).toEqual({ label: 's0', data: [1, 2] })
    })

    it('a point says its label, its series and its value', () => {
        expect(chartPointParameters(data([1, 2], [3, 4]), 1, 0)).toEqual({ _label: 'a', _dataset: 's1', _index: 0, _value: 3 })
        expect(chartPointParameters(data([1, 2]), 0, 5)).toBeUndefined()
        expect(chartPointParameters(undefined, 0, 0)).toBeUndefined()
    })

    it('tells a dark page from a light one', () => {
        expect(isDark('rgb(20, 22, 30)')).toBe(true)
        expect(isDark('#ffffff')).toBe(false)
        expect(isDark('color(srgb 0.1 0.1 0.1)')).toBe(true)
        expect(isDark('')).toBe(false)
    })
})
