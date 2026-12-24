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
