import { describe, expect, it } from 'vitest'
import { firstValueNode, invalidPartsOf, lacksPartId, partsOf, shownKeys } from './deferredPartsTree.ts'

const cs = (metadata: Record<string, unknown>, children: unknown[] = [], extra: Record<string, unknown> = {}) =>
    ({ type: 'ClientSide', metadata, children, ...extra })

describe('deferredPartsTree', () => {
    it('reads the keys a node shows off its own metadata, not its child components', () => {
        expect(shownKeys(cs({ type: 'FormField', fieldId: 'rating' }))).toEqual(['rating'])
        expect(shownKeys(cs({ type: 'Text', text: 'Score ${state.score}', header: cs({ type: 'Text', text: '${state.other}' }) })))
            .toEqual(['score'])
    })

    it('finds the first node showing a key, not inside a nested part nor an island', () => {
        const keys = new Set(['rating'])
        const shows = cs({ type: 'Text', text: '${state.rating}' })
        const part = cs({ type: 'VerticalLayout', title: 'Rating' }, [
            cs({ type: 'VerticalLayout' }, [cs({ type: 'Text', text: '${state.rating}' })], { id: 'inner', load: { action: 'x' } }),
            { type: 'ServerSide', metadata: {}, children: [shows] },
            cs({ type: 'Text', text: 'Rating' }),
            shows,
        ])
        expect(firstValueNode(part, keys)).toBe(shows)
        expect(firstValueNode(cs({ type: 'Text', text: 'nothing' }), keys)).toBeNull()
    })

    it('A16: a part needs a non-blank id; without one it is never listed, and is marked as lacking it', () => {
        const load = { action: 'x' }
        const tree = cs({ type: 'VerticalLayout' }, [
            cs({ type: 'Card' }, [], { load }),
            cs({ type: 'Card' }, [], { id: '  ', load }),
            cs({ type: 'Card' }, [], { id: 'ok', load }),
            cs({ type: 'Card' }, [], { id: 'nullLoad', load: null }),
            cs({ type: 'Card' }, [], { id: 'emptyLoad', load: {} }),
        ])
        expect(partsOf(tree).map((p) => p.id)).toEqual(['ok'])
        const kids = (tree as { children: unknown[] }).children
        expect(kids.map(lacksPartId)).toEqual([true, true, false, false, false])
    })

    it('A16: a duplicate id in one view: neither is listed, both are invalid; another view may reuse it', () => {
        const load = { action: 'x' }
        const tree = cs({ type: 'VerticalLayout' }, [
            cs({ type: 'Card', title: 'A' }, [], { id: 'p', load }),
            cs({ type: 'Card', title: 'B' }, [], { id: 'p', load }),
            { type: 'ServerSide', children: [cs({ type: 'Card' }, [], { id: 'p', load })] },
        ])
        expect(partsOf(tree)).toEqual([])
        expect(invalidPartsOf(tree).map((p) => [p.id, p.label, p.message]))
            .toEqual([['p', 'A', 'Two parts have the id p.'], ['p', 'B', 'Two parts have the id p.']])
    })
})

