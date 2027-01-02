/**
 * What every renderer that draws a Chart shares, whatever draws it: the series' colours and what an
 * action is told of the point pressed. No imports: the mobile app takes it as it is.
 */
/**
 * The series' colours, in THIS order: neighbours stay apart with any kind of colour blindness, in
 * light and in dark (checked with a validator). A page changes them with `--mateu-chart-1`…`-8`.
 */
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'] // design-token-ok: the chart palette, its order checked for colour blindness
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] // design-token-ok: the chart palette, its order checked for colour blindness
/** Past the eighth there is no colour left that can be told apart: they are all the rest. */
export const REST = '#8a8f98' // design-token-ok: the chart palette, its order checked for colour blindness

type PressedData = { labels?: unknown[], datasets?: unknown[] }

/** What an action is told of the point of a chart that was pressed. */
export const chartPointParameters = (data: PressedData | undefined, dataset: number, index: number): Record<string, unknown> | undefined => {
    const series = data?.datasets?.[dataset] as { label?: string, data?: unknown[] } | undefined
    if (!series || index < 0 || index >= (series.data?.length ?? 0)) return undefined
    return { _label: data?.labels?.[index] ?? null, _dataset: series.label ?? null, _index: index, _value: series.data![index] }
}
