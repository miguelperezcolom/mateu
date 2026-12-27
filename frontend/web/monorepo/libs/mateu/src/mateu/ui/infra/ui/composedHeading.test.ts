// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { MateuComposedHeading, needsComposedHeading, opensWithOwnHeading, windowTitleChanged } from './composedHeading'

/**
 * A composed archetype (Dashboard, SmartSearchPage, ItemOverview) has no Page in its tree, so the
 * web drew no heading for it; it shows its window title, as the Redwood shell does (owner,
 * 2026-10-12).
 */
describe('composed page heading', () => {
    const text = (id: string) => ({ type: 'ClientSide', id, metadata: { type: 'Text' } })
    const grid = { type: 'ClientSide', metadata: { type: 'ResponsiveGrid' }, children: [text('kpi')] }

    it('a dashboard / smart search / item overview with nothing naming it gets one', () => {
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'dashboard', children: [grid] })).toBe(true)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'collection',
            children: [{ type: 'ClientSide', metadata: { type: 'Crud' } }] })).toBe(true)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'detail', children: [grid] })).toBe(true)
    })

    it('a YAML page filling a template (a detail/collection page) is named by its Form title', () => {
        const form = (title?: string) => ({ type: 'ClientSide', metadata: { type: 'Form', ...(title ? { title } : {}) }, children: [grid] })
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'detail', children: [form('${state.title}')] })).toBe(false)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'detail', children: [form()] })).toBe(true)
    })

    it('a page that names itself does not', () => {
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'dashboard',
            children: [{ type: 'ClientSide', metadata: { type: 'Page' } }] })).toBe(false)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'detail',
            children: [text('gantt-page-title')] })).toBe(false)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'collection',
            children: [{ type: 'ClientSide', metadata: { type: 'Crud', title: 'Orders' } }] })).toBe(false)
    })

    it('a page that opens with its own h1/h2 Text does not (no title drawn twice)', () => {
        const heading = (container: string, value = 'Dashboard') =>
            ({ type: 'ClientSide', metadata: { type: 'Text', container, text: value } })
        const layout = (child: ReturnType<typeof heading>) => ({ type: 'ServerSide', pageType: 'dashboard',
            children: [{ type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [child, grid] }] })
        expect(needsComposedHeading(layout(heading('h2')))).toBe(false)
        expect(needsComposedHeading(layout(heading('h1')))).toBe(false)
        // a sub-heading or an empty one names nothing
        expect(needsComposedHeading(layout(heading('h3')))).toBe(true)
        expect(needsComposedHeading(layout(heading('h2', ' ')))).toBe(true)
    })

    it('neither does a form, a process, an embedded island nor a client-side component', () => {
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'form', children: [grid] })).toBe(false)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'process', children: [grid] })).toBe(false)
        expect(needsComposedHeading({ type: 'ServerSide', pageType: 'dashboard', route: '/x?_embeddedMediator=1',
            children: [grid] })).toBe(false)
        expect(needsComposedHeading({ type: 'ClientSide', pageType: 'dashboard' })).toBe(false)
    })

    it('the heading shows the window title and follows it', async () => {
        windowTitleChanged('Sales')
        const el = document.createElement('mateu-composed-heading') as MateuComposedHeading
        document.body.appendChild(el)
        await el.updateComplete
        expect(el.shadowRoot!.querySelector('h2')!.textContent).toBe('Sales')
        windowTitleChanged('Operations')
        await el.updateComplete
        expect(el.shadowRoot!.querySelector('h2')!.textContent).toBe('Operations')
        el.remove()
    })

    it('a page that opens with its own heading is told from one that has it further down', () => {
        const title = { type: 'ClientSide', metadata: { type: 'Text', container: 'h2', text: 'Onboarding' } }
        const page = (children: unknown[], route = '/onboarding') => ({ type: 'ServerSide', route,
            children: [{ type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children }] }) as never
        expect(opensWithOwnHeading(page([title, grid]))).toBe(true)
        expect(opensWithOwnHeading(page([grid, title]))).toBe(false)
        // the gantt archetype's: a plain Text told by its id
        expect(opensWithOwnHeading(page([{ ...title, id: 'gantt-page-title', metadata: { type: 'Text', text: 'Plan' } }, grid]))).toBe(true)
        expect(opensWithOwnHeading(page([title], '/_x?_embeddedMediator=1'))).toBe(false)
    })
})
