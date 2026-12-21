import type Component from "@mateu/shared/apiClients/dtos/Component";
import type ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";

type PanelMetadata = { type?: string, colSpan?: number, rowSpan?: number }
type ChartMetadata = { type?: string, chartOptions?: Record<string, unknown> }

const metadataOf = (component: Component | undefined) =>
    (component as ClientSideComponent | undefined)?.metadata as PanelMetadata | undefined

const MAX_COLUMNS = 3
const GAP = 'var(--lumo-space-m, 1rem)'

/** N equal columns where they fit at 16rem each, fewer where they do not. The 1px absorbs rounding. */
const upTo = (columns: number) =>
    `repeat(auto-fit, minmax(max(min(100%, 16rem), calc((100% - ${columns - 1} * ${GAP}) / ${columns} - 1px)), 1fr))`

const leading = new WeakMap<object, ClientSideComponent>()

/**
 * The leading chart's panel on a full row. Chart.js keeps a chart twice as wide as tall, so on a full
 * row it would be half a screen high: it gets a height, unless it declares its own or its
 * proportions. Remembered per panel: a new object on every render would draw the chart again.
 */
const onAFullRow = (panel: ClientSideComponent): ClientSideComponent => {
    const known = leading.get(panel)
    if (known) return known
    const chart = panel.children![0] as ClientSideComponent
    const metadata = chart.metadata as ChartMetadata
    const options = metadata.chartOptions ?? {}
    const sized = /height/.test(chart.style ?? '') || 'aspectRatio' in options || 'maintainAspectRatio' in options
    const wide = {
        ...panel,
        style: `grid-column: 1 / -1; ${panel.style ?? ''}`,
        children: sized ? panel.children : [{
            ...chart,
            style: `height: 16rem; ${chart.style ?? ''}`,
            metadata: { ...metadata, chartOptions: { ...options, maintainAspectRatio: false } },
        }],
    } as ClientSideComponent
    leading.set(panel, wide)
    return wide
}

/**
 * The layout of a dashboard that declares no geometry — no columns, no panel with a span: the one
 * Redwood's own dashboard grid draws. A leading chart takes a full row, the other panels share rows
 * of up to three (four go two and two); they used to be squeezed into a single row, however many.
 * Undefined when the children are not a dashboard's (panels and KPI bands) or when a panel declares
 * a span: then the caller's grid stands.
 */
export const dashboardDefaultLayout = (
    children: readonly Component[] | undefined,
): { columns: string, children: ClientSideComponent[] } | undefined => {
    const all = (children ?? []) as ClientSideComponent[]
    const panels = all.filter(child => metadataOf(child)?.type === 'DashboardPanel')
    if (!panels.length || all.some(child => !['DashboardPanel', 'Scoreboard'].includes(metadataOf(child)?.type ?? ''))) return undefined
    if (panels.some(panel => (metadataOf(panel)?.colSpan ?? 1) > 1 || (metadataOf(panel)?.rowSpan ?? 1) > 1)) return undefined
    const first = panels[0]
    const leads = panels.length > 2 && first.children?.length === 1 && metadataOf(first.children[0])?.type === 'Chart'
    const sharing = panels.length - (leads ? 1 : 0)
    return {
        columns: upTo(sharing === 4 ? 2 : Math.min(sharing, MAX_COLUMNS)),
        children: leads ? all.map(child => (child === first ? onAFullRow(first) : child)) : all,
    }
}
