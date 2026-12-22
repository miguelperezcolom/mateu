// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { html, LitElement } from 'lit'
import { upstream } from '@domain/state'
import ComponentElement from '../ComponentElement'
import { childrenOf, installRenderErrorBoundary, saneNode, saneTree } from './renderSafety'

/**
 * renderSafety: the one place where a malformed wire tree is made safe (wire fuzzing, conformance
 * matrix) — children always a list of nodes, a whole fragment fixed when it arrives, and a mateu-*
 * element that throws while updating drawing "Cannot display …" instead of an uncaught error.
 */
afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
})

const node = (children?: unknown) => ({ type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children }) as any

describe('child iteration', () => {
    it('childrenOf: always a list, of nodes only', () => {
        const a = node([]), b = node()
        expect(childrenOf(node([null, a, 'x', 3, undefined, [], b]))).toEqual([a, b])
        expect(childrenOf(node({ 0: 'not a list' }))).toEqual([])
        expect(childrenOf(node('not a list'))).toEqual([])
        expect(childrenOf(node())).toEqual([])
        expect(childrenOf(null)).toEqual([])
    })

    it('saneNode fixes the node in place and leaves a well-formed one untouched', () => {
        const good = node([node([])])
        const children = good.children
        expect(saneNode(good).children).toBe(children)
        const bad = node([null, node([])])
        expect(saneNode(bad)).toBe(bad)
        expect(bad.children).toHaveLength(1)
        expect(saneNode(node({ 0: 'x' })).children).toEqual([])
    })

    it('saneNode gives a node with metadata but no type back its ClientSide type (VirtualList rows)', () => {
        const row = { metadata: { type: 'HorizontalLayout' }, children: [] } as any
        saneNode(row)
        expect(row.type).toBe('ClientSide')
        const server = { type: 'ServerSide', serverSideType: 'x', children: [] } as any
        saneNode(server)
        expect(server.type).toBe('ServerSide')
        const bare = { children: [] } as any
        saneNode(bare)
        expect(bare.type).toBeUndefined()
    })

    it('saneTree reaches every level, 120 deep included', () => {
        let leaf = node([null])
        const deepest = leaf
        for (let i = 0; i < 120; i++) leaf = node([leaf, 'junk'])
        saneTree(leaf)
        expect(deepest.children).toEqual([])
        expect(leaf.children).toHaveLength(1)
        expect(saneTree(null)).toBeNull()
    })
})

class TestComponent extends ComponentElement {}
customElements.define('render-safety-component', TestComponent)

describe('a fragment is made safe when it arrives', () => {
    it('null children and children that are not a list never reach the elements', () => {
        const el = document.createElement('render-safety-component') as TestComponent
        el.id = 'target'
        document.body.appendChild(el)
        const inner = node({ 0: 'not a list' })
        upstream.next({
            fragment: { targetComponentId: 'target', component: { id: 'x', type: 'ServerSide', serverSideType: 'x.Page', children: [null, inner] } },
            callbackToken: '',
        } as any)
        expect(el.component!.children).toEqual([inner])
        expect(inner.children).toEqual([])
    })
})

class Throwing extends LitElement {
    fail = true
    render() {
        if (this.fail) throw new Error('boom')
        return html`fine`
    }
}
customElements.define('mateu-render-safety-throws', Throwing)

describe('installRenderErrorBoundary', () => {
    it('a mateu-* element that throws while rendering shows "Cannot display" and throws nothing', async () => {
        installRenderErrorBoundary()
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
        const el = document.createElement('mateu-render-safety-throws') as Throwing
        document.body.appendChild(el)
        await el.updateComplete.catch(() => {})
        await el.updateComplete
        expect(el.shadowRoot!.textContent).toContain('Cannot display mateu-render-safety-throws')
        expect(errors).toHaveBeenCalled()
        // fixed: the next update draws it again
        el.fail = false
        el.requestUpdate()
        await el.updateComplete
        expect(el.shadowRoot!.textContent).toContain('fine')
    })
})
