import { describe, expect, it } from 'vitest'
import { keyTreeRows, openNewBranches, TREE_KEY, type ExpandableGrid } from './treeExpansion.ts'

const rows = () => [{ name: 'src', children: [{ name: 'main', children: [{ name: 'App.java', children: [] }] }] }, { name: 'README', children: [] }]
const grid = () => ({ expandedItems: [] }) as unknown as ExpandableGrid
const names = (g: ExpandableGrid) => g.expandedItems.map(r => (r as { name: string }).name)
const keyOf = (r: unknown) => (r as Record<string, unknown>)[TREE_KEY]

describe('a tree told apart by key', () => {
    it('gives the same row the same key when the rows come again, without it travelling with the row', () => {
        const a = keyTreeRows(rows())
        const b = keyTreeRows(rows())
        expect(keyOf(b[0])).toBe(keyOf(a[0]))
        expect(keyOf(a[0])).not.toBe(keyOf(a[1]))
        expect(JSON.stringify(a)).not.toContain(TREE_KEY)
    })

    it('tells apart two rows that say the same', () => {
        const [x, y] = keyTreeRows([{ name: 'a' }, { name: 'a' }])
        expect(keyOf(x)).not.toBe(keyOf(y))
    })

    it('opens every branch the first time, and leaves closed what the user closed', () => {
        const g = grid()
        openNewBranches(g, keyTreeRows(rows()))
        expect(names(g)).toEqual(['src', 'main'])
        g.expandedItems = g.expandedItems.filter(r => (r as { name: string }).name !== 'main')
        openNewBranches(g, keyTreeRows(rows()))
        expect(names(g)).toEqual(['src'])
    })
})
