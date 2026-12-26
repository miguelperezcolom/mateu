import {css, html, LitElement, PropertyValues} from "lit";
import {customElement, property, query, state} from 'lit/decorators.js';
import type {Chart, ChartConfiguration, ChartTypeRegistry, ChartData, ChartOptions} from 'chart.js';
import {chartAlternativeOf} from '@infra/a11y/chartAlternative.ts';
import {chromeTextf} from '@infra/ui/chromeTexts.ts';
import {renderFailure, reportRenderFailure} from '@infra/ui/renderers/renderSafety.ts';


@customElement('mateu-chart')
export class MateuChart extends LitElement {

    @property()
    type: string | undefined

    @property()
    data: ChartData | undefined

    @property()
    options: ChartOptions | undefined

    @query('#chart')
    private chartElement!: HTMLCanvasElement;


    private chart: Chart | undefined;

    // Chart.js refused the configuration: the chart is replaced by a readable error
    @state()
    private failed = false

    protected updated(_changedProperties: PropertyValues) {
        super.updated(_changedProperties);
        // the failure display came in: nothing to draw
        if (_changedProperties.has('failed') && _changedProperties.size === 1) {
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
        // Chart.js draws in its own greys, made for a white page: in dark its labels were as good as
        // gone. The page's colours are its defaults; what the chart declares still wins.
        const colours = getComputedStyle(this.shadowRoot!.querySelector('.container')!)
        LoadedChart.defaults.color = colours.color
        // (not defaults.borderColor: touching it turns off Chart.js' own palette, and every bar goes grey)
        if (LoadedChart.defaults.scale?.grid) LoadedChart.defaults.scale.grid.color = colours.outlineColor
        if (LoadedChart.defaults.elements?.arc) LoadedChart.defaults.elements.arc.borderColor = colours.columnRuleColor
        const config: ChartConfiguration = {
            type: this.type as keyof ChartTypeRegistry,
            data: this.data,
            options: this.options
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
            <div class="container">
                <canvas id="chart" role="img" aria-label="${alt.name}"></canvas>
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
        /* read by createChart: the text, the grid lines and the page behind (nothing here draws them) */
        color: var(--lumo-secondary-text-color, #5f6b7a);
        outline-color: var(--lumo-contrast-10pct, rgba(0, 0, 0, .1));
        column-rule-color: var(--lumo-base-color, #fff);
    }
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


