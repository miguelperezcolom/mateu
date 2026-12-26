// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { partsOf, partsSignature } from './webPartLoads.ts'

const node = (o: Record<string, unknown>) => ({ type: 'ClientSide', children: [], ...o })

describe('partsOf', () => {
    it('finds the parts down to (not into) the server-side components inside the page', () => {
        const page = {
            type: 'ServerSide', id: 'page', children: [
                node({ id: 'kpi', metadata: { type: 'Card', title: 'Revenue' }, load: { action: 'computeKpi' } }),
                node({
                    id: 'address', metadata: { type: 'FormSection', title: 'Address' }, load: { source: { url: '/a' }, into: ['street'] },
                    children: [node({ metadata: { type: 'FormField', fieldId: 'street', readOnly: false } })],
                }),
                { type: 'ServerSide', id: 'island', children: [node({ id: 'inner', load: { action: 'x' } })] },
                node({ metadata: { type: 'Card' }, load: { action: 'noId' } }),
            ],
        }
        const defs = partsOf(page as never)
        expect(defs.map((d) => [d.id, d.label, d.editable, d.type])).toEqual([
            ['kpi', 'Revenue', false, 'Card'],
            ['address', 'Address', true, 'FormSection'],
        ])
        expect(partsSignature(defs)).toBe(partsSignature(partsOf(page as never)))
    })

    it('a read-only field does not make a part editable', () => {
        const page = { type: 'ServerSide', children: [node({ id: 'p', load: { action: 'a' },
            children: [node({ metadata: { type: 'FormField', fieldId: 'total', readOnly: true } })] })] }
        expect(partsOf(page as never)[0]?.editable).toBe(false)
    })
})

import { inPlaceOf, paintInPlace } from './webPartLoads.ts'

describe('paintInPlace', () => {
    const title = { type: 'ClientSide', metadata: { type: 'Text', text: 'Profile' }, children: [] }
    const value = { type: 'ClientSide', metadata: { type: 'Text', text: '${state.customerName}' }, children: [] }
    const field = { type: 'ClientSide', metadata: { type: 'FormField', fieldId: 'city' }, children: [] }
    it('what is known is drawn; the nodes showing the part\'s values wait', () => {
        const drawn = paintInPlace(['customerName', 'city'], 'loading', () =>
            [inPlaceOf(title as never), inPlaceOf(value as never), inPlaceOf(field as never)], () => null as never)
        const [t, v, f] = drawn.template as unknown[]
        expect(t).toBeNull()
        expect(v).not.toBeNull()
        expect(f).not.toBeNull()
        expect(drawn.hits).toBe(2)
        expect(inPlaceOf(value as never)).toBeNull() // outside a part's paint: drawn as usual
    })
    it('failed: the error once, where the first value goes', () => {
        let errors = 0
        const drawn = paintInPlace(['customerName', 'city'], 'failed', () =>
            [inPlaceOf(value as never), inPlaceOf(field as never)], () => { errors++; return 'E' as never })
        expect(errors).toBe(1)
        expect((drawn.template as unknown[])[0]).toBe('E')
    })
    it('a child component in the metadata is not the node\'s own read', () => {
        const card = { type: 'ClientSide', metadata: { type: 'Card', content: value }, children: [] }
        expect(paintInPlace(['customerName'], 'loading', () => inPlaceOf(card as never), () => null as never).hits).toBe(0)
    })
})

describe('a part without an id (A16)', () => {
    it('is drawn as its error in its place, and nothing asks for it', async () => {
        const { render } = await import('lit')
        const { renderDeferredPart } = await import('./webPartLoads.ts')
        const el = document.createElement('div')
        const painted: string[] = []
        const t = renderDeferredPart(el, node({ metadata: { type: 'Card' }, load: { action: 'x' } }) as never,
            () => { painted.push('content'); return null as never })
        render(t, el)
        expect(el.textContent).toContain('A part that loads later needs an id.')
        expect(el.querySelector('[data-part-status="invalid"]')).not.toBeNull()
        expect(painted).toEqual([])
    })
})
