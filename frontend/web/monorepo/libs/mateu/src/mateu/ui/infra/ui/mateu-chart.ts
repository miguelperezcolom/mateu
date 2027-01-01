import {css, html, LitElement, nothing, PropertyValues} from "lit";
import {customElement, property, query, state} from 'lit/decorators.js';
import type {Chart, ChartData, ChartOptions} from 'chart.js';
import {chartAlternativeOf} from '@infra/a11y/chartAlternative.ts';
import {announce} from '@infra/a11y/announcer.ts';
import {chromeTextf} from '@infra/ui/chromeTexts.ts';
import {chartConfigOf, chartPointParameters, isDark, SERIES_DARK, SERIES_LIGHT} from '@infra/ui/chartLook.ts';
import {uiLocale} from '@infra/ui/moneyFormat.ts';
import {renderFailure, reportRenderFailure} from '@infra/ui/renderers/renderSafety.ts';


@customElement('mateu-chart')
export class MateuChart extends LitElement {

    @property()
    type: string | undefined

    @property()
    data: ChartData | undefined

    @property()
    options: ChartOptions | undefined

    /** the action that runs when a point, a bar or a slice is pressed */
    @property()
    actionId: string | undefined

    @query('#chart')
    private chartElement!: HTMLCanvasElement;


    private chart: Chart | undefined;

    // Chart.js refused the configuration: the chart is replaced by a readable error
    @state()
    private failed = false

    protected updated(_changedProperties: PropertyValues) {
        super.updated(_changedProperties);
        // the failure display came in: nothing to draw
        if (_changedProperties.size === 1 && (_changedProperties.has('failed') || _changedProperties.has('actionId'))) {
            return
        }
        if (this.chart) {
            this.chart.destroy();
            this.chart = undefined;
        }
        this.failed = false
        if (this.data) {
            this.createChart(this.data)
        }
    }

    // chart.js (~254 kB with the date-fns adapter) is lazy-loaded so it stays out of the initial bundle.
    private async createChart(data: ChartData) {
        const [{default: LoadedChart}] = await Promise.all([
            import('chart.js/auto'),
            // @ts-ignore side-effect module (registers the date adapter on chart.js); ships no types
            import('chartjs-adapter-date-fns'),
        ])
        // the canvas is back if a failure display was replaced
        await this.updateComplete
        // the data may have changed (or been cleared) while the module was loading
        if (data !== this.data) {
            return
        }
        if (this.chart) {
            this.chart.destroy()
        }
        // The page's colours and letter, not Chart.js' own, made for a white page (in dark its labels
        // were as good as gone); what the chart declares still wins (chartLook.ts).
        const colours = getComputedStyle(this.shadowRoot!.querySelector('.container')!)
        LoadedChart.defaults.color = colours.color
        const page = colours.columnRuleColor
        const config = chartConfigOf(this.type, data, this.options, {
            series: (isDark(page) ? SERIES_DARK : SERIES_LIGHT)
                .map((own, i) => colours.getPropertyValue(`--mateu-chart-${i + 1}`).trim() || own),
            text: colours.color, grid: colours.outlineColor, page, font: colours.fontFamily || undefined, locale: uiLocale(),
        })
        if (this.actionId) {
            config.options!.onClick = (_event, elements) => this.press(elements[0])
            config.options!.onHover = (_event, elements) => { this.chartElement.style.cursor = elements.length ? 'pointer' : '' }
        }
        try {
            this.chart = new LoadedChart(this.chartElement, config);
        } catch (error) {
            // options Chart.js refuses (an axis it cannot type…): a readable error, never an uncaught one
            reportRenderFailure('Chart', error)
            this.failed = true
        }
    }

    // The theme changed while the chart was on screen: it is drawn again in the new colours.
    private redraw = () => this.requestUpdate()
    private themeWatch: MutationObserver | undefined
    private readonly darkQuery = globalThis.matchMedia?.('(prefers-color-scheme: dark)')

    connectedCallback() {
        super.connectedCallback()
        this.themeWatch = new MutationObserver(this.redraw)
        this.themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['theme'] })
        this.darkQuery?.addEventListener?.('change', this.redraw)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.themeWatch?.disconnect()
        this.darkQuery?.removeEventListener?.('change', this.redraw)
    }

    private press(point: { datasetIndex: number, index: number } | undefined) {
        const parameters = point && chartPointParameters(this.data, point.datasetIndex, point.index)
        if (!this.actionId || !parameters) return
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.actionId, parameters },
            bubbles: true,
            composed: true,
        }))
    }

    // with an action, the points are reached with the keyboard too: the arrows go from one to the
    // next (up and down, from a series to another) and Enter presses the one marked
    private at: { datasetIndex: number, index: number } | undefined

    private onKey = (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
            if (this.at) { e.preventDefault(); this.press(this.at) }
            return
        }
        const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key]
        const series = this.data?.datasets ?? []
        if (!step || !series.length || !this.chart) return
        e.preventDefault()
        const inside = (n: number, count: number) => Math.min(Math.max(n, 0), Math.max(count - 1, 0))
        const datasetIndex = inside((this.at?.datasetIndex ?? 0) + (this.at ? step[0] : 0), series.length)
        const index = inside((this.at?.index ?? 0) + (this.at ? step[1] : 0), series[datasetIndex].data?.length ?? 0)
        this.mark({ datasetIndex, index })
        const row = chartAlternativeOf(this.data).table
        if (row.rows[index]) announce(`${row.rows[index][0]}, ${row.headers[datasetIndex + 1]}: ${row.rows[index][datasetIndex + 1]}`)
    }

    private mark(point: { datasetIndex: number, index: number } | undefined) {
        this.at = point
        if (!this.chart) return
        this.chart.setActiveElements(point ? [point] : [])
        this.chart.tooltip?.setActiveElements(point ? [point] : [], { x: 0, y: 0 })
        this.chart.update()
    }

    private handleSlotChange() {
    }

    render() {
        // WCAG 1.1.1: the canvas is an image named by the chart's title, and the numbers it draws
        // travel as a visually-hidden table next to it
        const alt = chartAlternativeOf(this.data, this.options, this.type)
        if (this.failed) {
            return renderFailure('Chart')
        }
        return html`
            <div class="container ${this.style.height ? '' : 'own-height'}">
                <canvas id="chart" role="${this.actionId ? 'application' : 'img'}" aria-label="${alt.name}"
                        tabindex="${this.actionId ? '0' : nothing}"
                        @keydown="${this.actionId ? this.onKey : nothing}"
                        @blur="${this.actionId ? () => this.mark(undefined) : nothing}"></canvas>
            </div>
            <table class="sr-only">
                <caption>${chromeTextf('chartDataOf', {name: alt.name})}</caption>
                <thead><tr>${alt.table.headers.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
                <tbody>${alt.table.rows.map((r) => html`<tr>${r.map((c, i) => i === 0
                    ? html`<th scope="row">${c}</th>` : html`<td>${c}</td>`)}</tr>`)}</tbody>
            </table>
            <div style="display: none;">
                <slot @slotchange=${this.handleSlotChange}></slot>
            </div>
       `
    }

    static styles = css`
    /* the host's inline height (Chart.style) must reach the canvas parent — chart.js
       measures .container to size the canvas when maintainAspectRatio is false */
    /* a chart with no width of its own fills its column: in a vertical layout that does not
       stretch its children (the Java default) it shrank to the canvas' default 300px */
    :host {
        display: block;
        align-self: stretch;
        min-width: 0;
    }
    .container {
        height: 100%;
        position: relative;
        font-family: var(--lumo-font-family, inherit);
        /* read by createChart: the text, the grid lines and the page behind (nothing here draws them) */
        color: var(--lumo-secondary-text-color, #5f6b7a);
        outline-color: var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
        column-rule-color: var(--lumo-base-color, #fff);
    }
    /* nobody said how high: half its width, and no more than what is read at a glance (a chart as wide
       as the page used to be as high as the screen). Under 12rem nothing can be read. */
    .own-height { width: 100%; aspect-ratio: 2; max-height: 20rem; min-height: 12rem; }
    canvas:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: 2px; border-radius: 4px; }
    .sr-only {
        position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
        overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0;
    }
  `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-chart': MateuChart
    }
}


