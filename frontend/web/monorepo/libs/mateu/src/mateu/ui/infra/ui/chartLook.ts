/**
 * How a Chart is drawn: what Chart.js is given besides the data. Chart.js' own look is pastel fills in
 * an order nobody checked and dots on every point; here the colours are told apart also by people who
 * do not see them all, lines are thin, a legend is only drawn when there is something to tell apart.
 * What the chart declares always wins. Pure: no DOM, no Chart.js.
 */
import type { ChartConfiguration, ChartData, ChartOptions } from 'chart.js'

/**
 * The series' colours, in THIS order: neighbours stay apart with any kind of colour blindness, in
 * light and in dark (checked with a validator). A page changes them with `--mateu-chart-1`…`-8`.
 */
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
/** Past the eighth there is no colour left that can be told apart: they are all the rest. */
export const REST = '#8a8f98'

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

/** What an action is told of the point of a chart that was pressed. */
export const chartPointParameters = (data: ChartData | undefined, dataset: number, index: number): Record<string, unknown> | undefined => {
    const series = data?.datasets?.[dataset] as { label?: string, data?: unknown[] } | undefined
    if (!series || index < 0 || index >= (series.data?.length ?? 0)) return undefined
    return { _label: data?.labels?.[index] ?? null, _dataset: series.label ?? null, _index: index, _value: series.data![index] }
}
