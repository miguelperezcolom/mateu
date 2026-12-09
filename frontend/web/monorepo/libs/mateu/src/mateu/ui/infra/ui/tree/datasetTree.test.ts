import { describe, expect, it } from 'vitest'
import { allGroupKeys, ancestorKeysOf, hasChildren, treeKeyEffect, visibleNodes } from './datasetTree'

const rows = [
    { id: 'europe', title: 'Europe', children: [
        { id: 'spain', title: 'Spain', children: [
            { id: 'palma', title: 'Palma', children: [] },
            { id: 'madrid', title: 'Madrid', children: [] },
        ] },
    ] },
    { id: 'americas', title: 'Americas', children: [{ id: 'cancun', title: 'Cancún' }] },
]

describe('datasetTree', () => {
    it('a leaf with an empty children list is a leaf', () => {
        expect(hasChildren({ children: [] })).toBe(false)
        expect(hasChildren({})).toBe(false)
        expect(hasChildren(rows[0])).toBe(true)
    })

    it('every group starts expanded and the rows read in order with their level', () => {
        const nodes = visibleNodes(rows, 'id', new Set())
        expect(nodes.map(n => n.row.id)).toEqual(['europe', 'spain', 'palma', 'madrid', 'americas', 'cancun'])
        expect(nodes.map(n => n.level)).toEqual([1, 2, 3, 3, 1, 2])
        expect(allGroupKeys(rows, 'id')).toEqual(['id:europe', 'id:spain', 'id:americas'])
    })

    it('a collapsed group hides its descendants', () => {
        const nodes = visibleNodes(rows, 'id', new Set(['id:europe']))
        expect(nodes.map(n => n.row.id)).toEqual(['europe', 'americas', 'cancun'])
        expect(nodes[0].expanded).toBe(false)
    })

    it('rows without ids are keyed by position', () => {
        const nodes = visibleNodes([{ title: 'a', children: [{ title: 'b' }] }], undefined, new Set())
        expect(nodes.map(n => n.key)).toEqual(['pos:/0', 'pos:/0/0'])
    })

    it('the ancestors of a selected node are the groups to reveal', () => {
        expect(ancestorKeysOf(rows, 'id', 'madrid')).toEqual(['id:europe', 'id:spain'])
        expect(ancestorKeysOf(rows, 'id', 'nope')).toEqual([])
    })

    it('follows the treegrid keyboard pattern', () => {
        const all = visibleNodes(rows, 'id', new Set())
        expect(treeKeyEffect(all, 'id:europe', 'ArrowDown')).toEqual({ kind: 'focus', key: 'id:spain' })
        expect(treeKeyEffect(all, 'id:spain', 'ArrowUp')).toEqual({ kind: 'focus', key: 'id:europe' })
        expect(treeKeyEffect(all, 'id:spain', 'ArrowLeft')).toEqual({ kind: 'collapse', key: 'id:spain' })
        expect(treeKeyEffect(all, 'id:palma', 'ArrowLeft')).toEqual({ kind: 'focus', key: 'id:spain' })
        expect(treeKeyEffect(all, 'id:europe', 'ArrowRight')).toEqual({ kind: 'focus', key: 'id:spain' })
        expect(treeKeyEffect(all, 'id:madrid', 'Enter')).toEqual({ kind: 'open', key: 'id:madrid' })
        expect(treeKeyEffect(all, 'id:europe', 'End')).toEqual({ kind: 'focus', key: 'id:cancun' })
        expect(treeKeyEffect(all, 'id:cancun', 'Home')).toEqual({ kind: 'focus', key: 'id:europe' })
        const collapsed = visibleNodes(rows, 'id', new Set(['id:spain']))
        expect(treeKeyEffect(collapsed, 'id:spain', 'ArrowRight')).toEqual({ kind: 'expand', key: 'id:spain' })
        expect(treeKeyEffect(all, 'id:cancun', 'ArrowDown')).toEqual({ kind: 'none' })
    })
})
