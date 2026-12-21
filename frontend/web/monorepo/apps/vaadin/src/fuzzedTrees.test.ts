// @vitest-environment jsdom
/// <reference types="node" />
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { LitElement, render } from 'lit'
import { componentRenderer } from '@infra/ui/renderers/ComponentRenderer.ts'
import { renderComponent } from '@infra/ui/renderers/renderComponent.ts'
import { VaadinComponentRenderer } from './VaadinComponentRenderer'

/**
 * Wire fuzzing (conformance matrix, conformance/matrix/fuzz-gen.mjs): one malformed node used to
 * crash or blank the whole screen — "Cannot read properties of null (reading 'type')" for a null
 * child, "(e.children ?? []).filter is not a function" for children that are not a list, a Form whose
 * buttons are a string, a Calendar with a month that is no date ("Invalid time value"), a Workflow
 * with no value… Whatever the node, the renderer draws its siblings, shows "Cannot display <type>"
 * (or nothing) for the bad one, and throws nothing uncaught.
 */
class Host extends LitElement { createRenderRoot() { return this } }
customElements.define('fuzz-tree-host', Host)

const uncaught: string[] = []
const onError = (e: ErrorEvent) => { uncaught.push(e.message) }
const onRejection = (e: PromiseRejectionEvent) => { uncaught.push(String((e.reason as Error)?.message ?? e.reason)) }
const onNodeRejection = (reason: unknown) => { uncaught.push(String((reason as Error)?.message ?? reason)) }

beforeAll(() => {
    // a jsdom gap vaadin-master-detail-layout trips over when it disconnects
    if (!(Element.prototype as { getAnimations?: unknown }).getAnimations) {
        (Element.prototype as unknown as { getAnimations: () => Animation[] }).getAnimations = () => []
    }
    componentRenderer.set(new VaadinComponentRenderer())
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    process.on('unhandledRejection', onNodeRejection)
})
afterAll(() => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    process.off('unhandledRejection', onNodeRejection)
})
afterEach(() => {
    document.body.innerHTML = ''
    uncaught.length = 0
})

const node = (type: string, metadata: Record<string, unknown> = {}, children: unknown = []) =>
    ({ type: 'ClientSide', metadata: { type, ...metadata }, children })
const text = (t: string) => node('Text', { text: t })

/** The fuzz case's shape: a VerticalLayout with a marker Text next to the generated subtree. */
const paint = async (subtree: unknown) => {
    const host = document.createElement('fuzz-tree-host') as Host
    document.body.appendChild(host)
    const tree = node('VerticalLayout', { spacing: true }, [text('fuzz-marker'), subtree])
    render(renderComponent(host, tree as never, '', {}, {}, {}, {}), host)
    // the elements' own update cycles (and the errors they used to throw) run after the render
    for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0))
    return host
}

const failures = (host: HTMLElement) =>
    [...host.querySelectorAll('[data-mateu-render-error]')].map(e => e.textContent!.trim())

describe('a malformed node never takes the screen down', () => {
    it('a null child: the siblings are drawn, the null is skipped', async () => {
        const host = await paint(node('HorizontalLayout', {}, [
            null, text('sibling'), undefined, 'loose string',
            node('ResponsiveGrid', {}, [null]),
            node('Grid', {}, [null]),
            node('FormRow', {}, [null]),
        ]))
        expect(host.textContent).toContain('fuzz-marker')
        expect(host.textContent).toContain('sibling')
        expect(failures(host)).toEqual([])
        expect(uncaught).toEqual([])
    })

    it('children that are an object or a string, not a list: drawn as no children', async () => {
        for (const children of [{ 0: 'not a list' }, 'not a list', 42]) {
            const host = await paint(node('VerticalLayout', {}, children))
            expect(host.textContent).toContain('fuzz-marker')
            host.remove()
        }
        const host = await paint(node('FormLayout', {}, { 0: 'not a list' }))
        expect(host.textContent).toContain('fuzz-marker')
        expect(uncaught).toEqual([])
    })

    it('a member of the wrong type: "Cannot display <type>" in place of that node only', async () => {
        const host = await paint(node('HorizontalLayout', {}, [
            node('Form', { buttons: 'x', title: 42 }),
            text('sibling'),
        ]))
        expect(host.textContent).toContain('fuzz-marker')
        expect(host.textContent).toContain('sibling')
        expect(failures(host)).toEqual(['Cannot display Form'])
        expect(uncaught).toEqual([])
    })

    it('a MasterDetailLayout with no master, a Card with no members, a Dialog with nothing in it', async () => {
        const host = await paint(node('VerticalLayout', {}, [
            node('MasterDetailLayout', { master: null, detail: null }),
            node('Card', {}),
            node('Card', { title: null, content: null, variants: 'x' }),
            node('Dialog', { header: null, content: null, footer: null }),
            text('sibling'),
        ]))
        expect(host.textContent).toContain('fuzz-marker')
        expect(host.textContent).toContain('sibling')
        expect(uncaught).toEqual([])
    })

    it('an element that throws in its own update (a Calendar with no date, a Workflow with no value)', async () => {
        const host = await paint(node('VerticalLayout', {}, [
            node('Calendar', { month: 'Line\nbreak', view: 'null', events: [], views: [] }),
            node('Workflow', { value: 'null' }),
            text('sibling'),
        ]))
        expect(host.textContent).toContain('fuzz-marker')
        expect(host.textContent).toContain('sibling')
        expect(uncaught).toEqual([])
    })

    it('a tree Grid without rows is an empty grid, not an error inside vaadin-grid', async () => {
        const host = await paint(node('Grid', { tree: true, content: [] }, [text('W'.repeat(100))]))
        expect(host.textContent).toContain('fuzz-marker')
        expect(uncaught).toEqual([])
    })
})
