// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { html, LitElement, render } from 'lit'
import { RENDERERS } from './renderClientSideComponent'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { ComponentRenderer, componentRenderer } from './ComponentRenderer'
import { BasicComponentRenderer } from './BasicComponentRenderer'
import { renderComponent } from './renderComponent'
import { setNodeIdStamping, stampNode } from './nodeIdStamp'

/**
 * `data-mateu-type` conformance (Lumo and Aura share this code): EVERY wire type of the catalogue the
 * shared switch draws carries its type — and its id — on the first element it paints, on every page.
 * The renderer-neutral hook a test or a recording script finds a component by; the React renderers
 * (Primer, UI5, SLDS) and Redwood are held to the same list by their own suites.
 */
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); setNodeIdStamping(false) })

const settle = async () => { for (let i = 0; i < 4; i++) await Promise.resolve() }

// The minimum some renderers need to have something to draw (as in the dispatch test).
const text = (id: string, t: string) => ({ id, type: ComponentType.ClientSide, metadata: { type: 'Text', text: t } })
const MINIMAL: Record<string, Record<string, unknown>> = {
    Directory: { menu: [] },
    Breadcrumbs: { breadcrumbs: [] },
    VirtualList: { page: { content: [] } },
    Icon: { icon: 'vaadin:check' },
}
const CHILDREN: Record<string, unknown[]> = {
    SplitLayout: [text('a', 'master'), text('b', 'detail')],
    MasterDetailLayout: [text('a', 'master'), text('b', 'detail')],
}

/**
 * Types whose renderer paints NO element of its own in place (it opens an overlay elsewhere, or only
 * registers something): nothing to carry the attribute. Each with the reason; a new entry needs one.
 */
const PAINTS_NOTHING_IN_PLACE: Record<string, string> = {
}

const paint = async (type: string, id = 'c1') => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    render(renderComponent(document.createElement('div') as unknown as LitElement,
        { id, type: ComponentType.ClientSide, children: CHILDREN[type] ?? [], metadata: { type, ...MINIMAL[type] } } as never,
        '/base', {}, {}, {}, {}), target)
    await settle()
    return target
}

describe('data-mateu-type on every component (Lumo / Aura)', () => {
    it('every type the shared switch draws carries data-mateu-type and data-mateu-id on its root', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        vi.spyOn(console, 'error').mockImplementation(() => {})
        const missing: string[] = []
        for (const type of Object.keys(RENDERERS)) {
            if (type in PAINTS_NOTHING_IN_PLACE) continue
            const target = await paint(type)
            const root = target.firstElementChild
            if (!root || root.getAttribute('data-mateu-type') !== type || root.getAttribute('data-mateu-id') !== 'c1') {
                missing.push(`${type} → ${root ? `<${root.localName} data-mateu-type=${root.getAttribute('data-mateu-type')}>` : 'nothing painted'}`)
            }
        }
        expect(missing).toEqual([])
    })

    it('the exemptions are real: each still paints nothing in place', async () => {
        for (const type of Object.keys(PAINTS_NOTHING_IN_PLACE)) {
            expect(Object.keys(RENDERERS)).toContain(type)
            expect((await paint(type)).firstElementChild?.getAttribute('data-mateu-type') ?? null).toBeNull()
        }
    })

    it('a nested component is found by its own type, inside its parent', async () => {
        const target = document.createElement('div')
        render(renderComponent(document.createElement('div') as unknown as LitElement,
            { id: 'v', type: ComponentType.ClientSide, metadata: { type: 'VerticalLayout' }, children: [text('t', 'Hello')] } as never,
            '/base', {}, {}, {}, {}), target)
        await settle()
        const layout = target.querySelector('[data-mateu-type="VerticalLayout"]')!
        expect(layout).not.toBeNull()
        const inner = layout.querySelector('[data-mateu-type="Text"]') ?? layout.shadowRoot?.querySelector('[data-mateu-type="Text"]')
        expect(inner?.getAttribute('data-mateu-id')).toBe('t')
    })

    it('the backends\' "no id" placeholder is no data-mateu-id (many components share it)', async () => {
        const root = (await paint('Icon', 'fieldId')).firstElementChild!
        expect(root.getAttribute('data-mateu-type')).toBe('Icon')
        expect(root.hasAttribute('data-mateu-id')).toBe(false)
    })

    it('production pages carry no editor id; the editor gets both', async () => {
        let target = await paint('Text', 've-0')
        expect(target.firstElementChild!.hasAttribute('data-node-id')).toBe(false)
        setNodeIdStamping(true)
        target = await paint('Text', 've-0')
        expect(target.firstElementChild!.getAttribute('data-node-id')).toBe('ve-0')
        expect(target.firstElementChild!.getAttribute('data-mateu-type')).toBe('Text')
    })
})

describe('stampNode', () => {
    it('innermost wins on a shared root; a component without an id drops the outer one', async () => {
        const host = document.createElement('div')
        render(stampNode('Card', 'outer', undefined, html`${stampNode('Text', undefined, undefined, html`<div class="shared"></div>`)}`), host)
        await settle()
        const el = host.querySelector('.shared')!
        expect(el.getAttribute('data-mateu-type')).toBe('Text')
        expect(el.hasAttribute('data-mateu-id')).toBe(false)
    })

    it('re-tags an element a re-render hands to another component', async () => {
        const host = document.createElement('div')
        const draw = (type: string, id: string) => render(html`${stampNode(type, id, undefined, html`<div class="n"></div>`)}`, host)
        draw('Badge', 'a'); await settle()
        draw('Text', 'b'); await settle()
        expect(host.querySelector('.n')!.getAttribute('data-mateu-type')).toBe('Text')
        expect(host.querySelector('.n')!.getAttribute('data-mateu-id')).toBe('b')
    })
})
