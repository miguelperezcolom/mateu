import { trendArrow, trendLook, type TrendTone } from '@infra/ui/trendLook.ts'
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import MetricCard from "@mateu/shared/apiClients/dtos/componentmetadata/MetricCard";
import DashboardPanel from "@mateu/shared/apiClients/dtos/componentmetadata/DashboardPanel";
import DashboardLayout from "@mateu/shared/apiClients/dtos/componentmetadata/DashboardLayout";
import { html, LitElement, nothing } from "lit";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { dashboardDefaultLayout } from "@infra/ui/renderers/dashboardDefaultLayout.ts";
import { icon } from "@infra/ui/renderers/neutralIcon.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { interpolateFields } from "@infra/ui/interpolation.ts";

const cardSurface = `
    background: var(--lumo-base-color, #fff);
    border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));
    border-radius: var(--lumo-border-radius-l, 12px);
    padding: var(--lumo-space-m, 1rem);
    box-sizing: border-box;
`

/** The colour of a trend's meaning (trendLook.ts: a real trend only, lowerIsBetter applied). */
const trendColor = (tone: TrendTone) => {
    if (tone === 'good') return 'var(--lumo-success-text-color, #1a7f37)' // design-token-ok: fallback
    if (tone === 'bad') return 'var(--lumo-error-text-color, #c5221f)' // design-token-ok: fallback
    return 'var(--lumo-secondary-text-color, #666)' // design-token-ok: fallback
}

const handleMetricClick = (event: Event, metadata: MetricCard) => {
    if (!metadata.actionId) {
        return
    }
    event.target?.dispatchEvent(new CustomEvent('action-requested', {
        detail: {
            actionId: metadata.actionId
        },
        bubbles: true,
        composed: true
    }))
}

const present = (s?: string): s is string => s != null && String(s).trim() != ''

/**
 * The tile's accessible text, in reading order: "Revenue, 12.4k €, Last 7 days, +8%, …".
 * Visually the tile is several spans a screen reader would read as unrelated fragments; the
 * timeframe in particular must travel with the number it qualifies.
 */
export const metricCardAccessibleText = (metadata: MetricCard): string => {
    const value = [metadata.value, metadata.unit].filter(present).map(s => String(s).trim()).join(' ')
    return [metadata.title, value, metadata.timeframe, metadata.trendLabel, metadata.description]
        .filter(present)
        .map(s => String(s).trim())
        .join(', ')
}

/** A long figure steps down in size, so the tile shows all of it (it used to run over its neighbour). */
const valueSize = (value: unknown): string => {
    const length = String(value ?? '').length
    if (length > 16) return 'var(--lumo-font-size-xl, 1.375rem)'
    return length > 10 ? 'var(--lumo-font-size-xxl, 1.75rem)' : 'var(--lumo-font-size-xxxl, 2rem)'
}

export const renderMetricCard = (component: ClientSideComponent, state?: ComponentState, data?: ComponentData) => {
    const metadata = interpolateFields(component.metadata as MetricCard,
        ['title', 'value', 'unit', 'timeframe', 'trendLabel', 'description'], state, data)
    const clickable = !!metadata.actionId
    const timeframe = present(metadata.timeframe) ? metadata.timeframe.trim() : undefined
    return html`
        <div class="mateu-metric-card ${component.cssClasses??''}"
             style="${cardSurface} display: flex; flex-direction: column; gap: .25rem; max-width: 100%; flex: 1 0 11rem; ${clickable?'cursor: pointer;':''} ${component.style??''}"
             slot="${component.slot??nothing}"
             role="${clickable?'button':'group'}"
             aria-label="${metricCardAccessibleText(metadata)}"
             @click="${(e: Event) => handleMetricClick(e, metadata)}"
        >
            <div style="display: flex; align-items: center; justify-content: space-between; gap: .5rem;">
                <span style="font-size: var(--lumo-font-size-s, .875rem); color: var(--lumo-secondary-text-color, #666);">${metadata.title}</span>
                ${metadata.icon?icon(metadata.icon, 'color: var(--lumo-tertiary-text-color, #999); width: 1.1em; height: 1.1em;'):nothing}
            </div>
            <div style="display: flex; align-items: baseline; gap: .35rem;">
                <span class="mateu-metric-value" style="font-size: ${valueSize(metadata.value)}; font-weight: 600; line-height: 1.1; min-width: 0; overflow-wrap: break-word;">${metadata.value}</span>
                ${metadata.unit?html`<span style="font-size: var(--lumo-font-size-m, 1rem); color: var(--lumo-secondary-text-color, #666);">${metadata.unit}</span>`:nothing}
            </div>
            ${timeframe?html`<span class="mateu-metric-timeframe" style="font-size: var(--lumo-font-size-xs, .8rem); color: var(--lumo-secondary-text-color, #666);">${timeframe}</span>`:nothing}
            ${metadata.trend || metadata.trendLabel?(() => {
                // an arrow and a colour only for a REAL trend: "▲ of 5" was a count drawn as growth
                const look = trendLook(metadata.trend, metadata.trendLabel, metadata.lowerIsBetter)
                return html`
                <span class="mateu-metric-trend" data-tone="${look.tone}" style="font-size: var(--lumo-font-size-s, .875rem); color: ${trendColor(look.tone)};">
                    ${trendArrow(look.direction)} ${metadata.trendLabel??nothing}
                </span>`
            })():nothing}
            ${metadata.description?html`<span style="font-size: var(--lumo-font-size-xs, .8rem); color: var(--lumo-secondary-text-color, #5f6b7a);">${metadata.description}</span>`:nothing}
        </div>
    `
}

export const renderScoreboard = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    return html`
        <div class="mateu-scoreboard ${component.cssClasses??''}"
             style="display: flex; flex-wrap: wrap; gap: var(--lumo-space-m, 1rem); grid-column: 1 / -1; ${component.style??''}"
             slot="${component.slot??nothing}"
        >
            ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
}

export const renderDashboardPanel = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as DashboardPanel
    const colSpan = metadata.colSpan && metadata.colSpan > 1 ? `grid-column: span ${metadata.colSpan};` : ''
    const rowSpan = metadata.rowSpan && metadata.rowSpan > 1 ? `grid-row: span ${metadata.rowSpan};` : ''
    // a panel whose ONLY content is a MetricCard renders the metric ALONE: the metric brings its
    // own card and title, so the panel chrome would be a double frame with a redundant heading
    const children = component.children ?? []
    if (children.length === 1
        && (children[0] as ClientSideComponent).metadata?.type === 'MetricCard') {
        return html`
            <div style="min-width: 0; ${colSpan} ${rowSpan} ${component.style??''}" slot="${component.slot??nothing}">
                ${renderComponent(container, children[0], baseUrl, state, data, appState, appData)}
            </div>`
    }
    return html`
        <div class="mateu-dashboard-panel ${component.cssClasses??''}"
             style="${cardSurface} display: flex; flex-direction: column; gap: .5rem; min-width: 0; ${colSpan} ${rowSpan} ${component.style??''}"
             slot="${component.slot??nothing}"
        >
            ${metadata.title?html`
                <div>
                    <h3 style="margin: 0; font-size: var(--lumo-font-size-l, 1.125rem);">${metadata.title}</h3>
                    ${metadata.subtitle?html`<span style="font-size: var(--lumo-font-size-s, .875rem); color: var(--lumo-secondary-text-color, #666);">${metadata.subtitle}</span>`:nothing}
                </div>
            `:nothing}
            <div style="flex: 1; min-height: 0;">
                ${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
            </div>
        </div>
    `
}

export const renderDashboardLayout = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as DashboardLayout
    const declared = !!metadata.columns && metadata.columns > 0
    const layout = declared ? undefined : dashboardDefaultLayout(component.children)
    const columns = declared
        ? `repeat(${metadata.columns}, minmax(0, 1fr))`
        : layout?.columns ?? 'repeat(auto-fit, minmax(min(100%, 20rem), 1fr))'
    const span = Math.max(1, ...(component.children ?? []).map(child =>
        ((child as ClientSideComponent).metadata as DashboardPanel | undefined)?.colSpan ?? 1))
    const slot = component.slot ?? nothing
    // A panel spanning more columns than fit made one of its own, out of the page: narrower than its
    // span needs it takes the row. A set number of columns, thought for a desktop, stacks on a phone.
    const fit = declared
        ? { below: '30rem', key: 'columns' }
        : span > 1 ? { below: `${span * 21}rem`, key: `span-${span}` } : undefined
    const grid = html`
        <div class="mateu-dashboard ${component.cssClasses??''}" data-fit="${fit?.key ?? nothing}"
             style="display: grid; grid-template-columns: ${columns}; gap: var(--lumo-space-m, 1rem); align-items: stretch; ${component.style??''}"
             slot="${fit ? nothing : slot}"
        >
            ${(layout?.children ?? component.children)?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}
        </div>
    `
    if (!fit) return grid
    return html`
        <div class="mateu-dashboard-container" slot="${slot}" style="container-type: inline-size; width: 100%; min-width: 0;">
            <style>
                @container (max-width: ${fit.below}) {
                    .mateu-dashboard[data-fit="columns"] { grid-template-columns: minmax(0, 1fr) !important; }
                    .mateu-dashboard[data-fit="${fit.key}"] > * { grid-column: 1 / -1 !important; }
                }
            </style>
            ${grid}
        </div>
    `
}
