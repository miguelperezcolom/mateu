/**
 * How a Chart is drawn: what Chart.js is given besides the data. Chart.js' own look is pastel fills in
 * an order nobody checked and dots on every point; here the colours are told apart also by people who
 * do not see them all, lines are thin, a legend is only drawn when there is something to tell apart.
 * What the chart declares always wins. Pure: no DOM, no Chart.js.
 */
import type { ChartConfiguration, ChartData, ChartOptions } from 'chart.js'

import { REST, SERIES_DARK, SERIES_LIGHT, chartPointParameters } from './chartSeries.ts'

export { REST, SERIES_DARK, SERIES_LIGHT, chartPointParameters }

/** What the page says: its colours, its letter and its language. */
export interface ChartLook { series: string[], text: string, grid: string, page: string, font?: string, locale?: string }

/** Whether a colour (`rgb(…)`, `#rrggbb`) is a dark one — a page's, to choose the series' steps. */
export const isDark = (colour: string): boolean => {
    const hex = /^#([0-9a-f]{6})/i.exec(colour.trim())
    const parts = hex ? [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)) : (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
    if (parts.length < 3) return false
    const scale = !hex && /^color\(/.test(colour.trim()) ? 255 : 1
    return (parts[0] * 0.299 + parts[1] * 0.587 + parts[2] * 0.114) * scale < 128
}

const SLICES = new Set(['pie', 'doughnut', 'polarArea'])
const POINTS = new Set(['scatter', 'bubble'])

type Dataset = Record<string, unknown> & { data?: unknown[] }

const wash = (colour: string): string => /^#[0-9a-f]{6}$/i.test(colour) ? colour + '1f' : `color-mix(in srgb, ${colour} 12%, transparent)`

/** One series as it is drawn; `count` is how many things there are to draw in it. */
const dressed = (dataset: Dataset, index: number, type: string, look: ChartLook): Dataset => {
    const colourAt = (i: number) => look.series[i] ?? REST
    const colour = colourAt(index)
    const count = dataset.data?.length ?? 0
    if (SLICES.has(type)) {
        return { backgroundColor: Array.from({ length: count }, (_, i) => colourAt(i)), borderColor: look.page, borderWidth: 2, ...dataset }
    }
    if (type === 'line' || type === 'radar') {
        // the points appear under the pointer; a line of one value is only its point
        return { borderColor: colour, backgroundColor: type === 'radar' ? wash(colour) : colour, borderWidth: 2, borderJoinStyle: 'round', borderCapStyle: 'round',
            pointRadius: count < 2 ? 4 : 0, pointHoverRadius: 5, pointHitRadius: 12, pointHoverBorderColor: look.page, pointHoverBorderWidth: 2, ...dataset }
    }
    if (POINTS.has(type)) {
        return { backgroundColor: colour, borderColor: look.page, borderWidth: 2, ...(type === 'scatter' ? { pointRadius: 5, pointHoverRadius: 7 } : {}), ...dataset }
    }
    return { backgroundColor: colour, borderRadius: 4, maxBarThickness: 48, categoryPercentage: 0.7, barPercentage: 0.92, ...dataset }
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** `over` on top of `base`, object by object: only what is said replaces. */
const merged = (base: Record<string, unknown>, over: unknown): Record<string, unknown> => {
    const out = { ...base }
    for (const [key, value] of Object.entries(isObject(over) ? over : {})) {
        if (value === undefined || value === null) continue
        out[key] = isObject(value) && isObject(out[key]) ? merged(out[key] as Record<string, unknown>, value) : value
    }
    return out
}

export const chartConfigOf = (type: string | undefined, data: ChartData, options: ChartOptions | undefined, look: ChartLook): ChartConfiguration => {
    const kind = type || 'bar'
    const slices = SLICES.has(kind)
    const radial = slices || kind === 'radar'
    const datasets = (data.datasets ?? []) as unknown as Dataset[]
    const font = look.font ? { family: look.font, size: 12 } : { size: 12 }
    const axis = (grid: boolean) => ({ border: { display: false }, grid: { display: grid, color: look.grid }, ticks: { color: look.text, maxRotation: 0, autoSkipPadding: 12 } })
    const base: Record<string, unknown> = {
        responsive: true,
        // the box decides the height (mateu-chart's styles), unless the chart asks for the proportion
        maintainAspectRatio: false,
        animation: { duration: 250 },
        color: look.text,
        font,
        ...(look.locale ? { locale: look.locale } : {}),
        interaction: radial || POINTS.has(kind) ? { mode: 'nearest', intersect: true } : { mode: 'index', intersect: false },
        plugins: {
            legend: {
                display: slices || datasets.length > 1,
                position: slices ? 'right' : 'top',
                align: slices ? 'center' : 'start',
                labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, padding: 16, color: look.text, font },
            },
            tooltip: { usePointStyle: true, boxPadding: 6, padding: 10, cornerRadius: 6, titleFont: font, bodyFont: font },
        },
        ...(slices ? {} : radial
            ? { scales: { r: { grid: { color: look.grid }, angleLines: { color: look.grid }, ticks: { backdropColor: 'transparent', color: look.text }, pointLabels: { color: look.text, font } } } }
            : { scales: { x: axis(POINTS.has(kind)), y: axis(true) } }),
    }
    return {
        type: kind,
        data: { ...data, datasets: datasets.map((d, i) => dressed(d, i, kind, look)) },
        options: merged(base, options),
    } as unknown as ChartConfiguration
}
