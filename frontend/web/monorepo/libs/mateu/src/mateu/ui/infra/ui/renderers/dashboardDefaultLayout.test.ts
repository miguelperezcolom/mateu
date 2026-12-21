import { describe, expect, it } from 'vitest'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { dashboardDefaultLayout } from './dashboardDefaultLayout'

const node = (metadata: Record<string, unknown>, children: unknown[] = [], over = {}) =>
    ({ type: 'ClientSide', id: String(metadata.type), metadata, children, ...over }) as unknown as ClientSideComponent
const chart = (over = {}, metadata = {}) => node({ type: 'Chart', chartType: 'bar', ...metadata }, [], over)
const panel = (content: unknown, metadata = {}) => node({ type: 'DashboardPanel', title: 'P', ...metadata }, [content])
const text = node({ type: 'Markdown' })
const kpis = node({ type: 'Scoreboard' })

/** What Redwood's own dashboard grid draws when the dashboard declares no geometry. */
describe('a dashboard that declares no columns', () => {
    it('gives its first chart a full row and the panels after it up to three columns', () => {
        const layout = dashboardDefaultLayout([kpis, panel(chart()), panel(chart()), panel(text), panel(text)])!
        expect(layout.columns).toContain('/ 3')
        expect(layout.children[1].style).toContain('grid-column: 1 / -1')
        expect(layout.children[2].style ?? '').not.toContain('grid-column')
        expect(layout.children[0]).toBe(kpis)
    })

    it('gives that chart a height of its own: twice as wide as tall it would fill the screen', () => {
        const first = dashboardDefaultLayout([panel(chart()), panel(text), panel(text)])!.children[0].children![0] as ClientSideComponent
        expect(first.style).toContain('height: 16rem')
        expect((first.metadata as any).chartOptions.maintainAspectRatio).toBe(false)
    })

    it('leaves alone a chart that declares its height or its proportions', () => {
        const own = chart({ style: 'height: 30rem;' })
        expect(dashboardDefaultLayout([panel(own), panel(text), panel(text)])!.children[0].children![0]).toBe(own)
        const ratio = chart({}, { chartOptions: { aspectRatio: 3 } })
        expect(dashboardDefaultLayout([panel(ratio), panel(text), panel(text)])!.children[0].children![0]).toBe(ratio)
    })

    it('hands the same components on every render, so the chart is not drawn again', () => {
        const children = [panel(chart()), panel(text), panel(text)]
        expect(dashboardDefaultLayout(children)!.children[0]).toBe(dashboardDefaultLayout(children)!.children[0])
    })

    it('never leaves one panel alone in a row of four: two and two', () => {
        expect(dashboardDefaultLayout([panel(text), panel(text), panel(text), panel(text)])!.columns).toContain('/ 2')
        expect(dashboardDefaultLayout([panel(chart()), panel(text)])!.columns).toContain('/ 2')
        expect(dashboardDefaultLayout([panel(chart()), panel(text)])!.children[0].style).toBeUndefined()
    })

    it('does not touch a panel with a span of its own, nor a grid that is not a dashboard', () => {
        expect(dashboardDefaultLayout([panel(chart(), { colSpan: 2 }), panel(text), panel(text)])).toBeUndefined()
        expect(dashboardDefaultLayout([panel(chart()), text, panel(text)])).toBeUndefined()
        expect(dashboardDefaultLayout([kpis])).toBeUndefined()
        expect(dashboardDefaultLayout(undefined)).toBeUndefined()
    })
})
