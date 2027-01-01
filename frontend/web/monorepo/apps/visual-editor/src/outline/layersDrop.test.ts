import { describe, expect, it } from 'vitest'
import { layersDrop } from './layersDrop'
import { moveNode, nodeAt, parsePage, slotSeg, type NodePath } from '../model/pageModel'

const PAGE = `type: VerticalLayout
content:
  - type: Text
    text: a
  - type: HorizontalLayout
    content:
      - type: Text
        text: b
  - type: Listing
    toolbar:
      - {type: Button, label: one, actionId: one}
      - {type: Button, label: two, actionId: two}
  - type: Text
    text: c
`
const doc = () => parsePage(PAGE)
const slot = (i: number): NodePath => [2, slotSeg('toolbar', i)]

describe('layersDrop', () => {
    it('beside a row: before its upper half, after its lower half', () => {
        expect(layersDrop(doc(), [3], [0], 0.2)).toEqual({ where: 'before', to: { parentPath: [], index: 0 } })
        expect(layersDrop(doc(), [3], [0], 0.8)).toEqual({ where: 'after', to: { parentPath: [], index: 1 } })
        expect(layersDrop(doc(), [3], [1, 0], 0.8)).toEqual({ where: 'after', to: { parentPath: [1], index: 1 } })
    })

    it('the middle of a container is inside it, at the end; its edges are beside it', () => {
        expect(layersDrop(doc(), [0], [1], 0.5)).toEqual({ where: 'inside', to: { parentPath: [1], index: 1 } })
        expect(layersDrop(doc(), [3], [1], 0.1)).toEqual({ where: 'before', to: { parentPath: [], index: 1 } })
        expect(layersDrop(doc(), [0], [], 0.1)).toEqual({ where: 'inside', to: { parentPath: [], index: 4 } })
    })

    it('nowhere: the root, into itself, or where it already is', () => {
        expect(layersDrop(doc(), [], [0], 0.5)).toBeNull()
        expect(layersDrop(doc(), [1], [1, 0], 0.5)).toBeNull()
        expect(layersDrop(doc(), [0], [1], 0.1)).toBeNull()
        expect(layersDrop(doc(), [1, 0], [1], 0.5)).toBeNull()
    })

    it('a part of a component only changes its place among its own', () => {
        const [first, second] = [slot(0), slot(1)]
        expect(nodeAt(doc(), first)?.label).toBe('one')
        expect(layersDrop(doc(), first, second, 0.8)).toEqual({ where: 'after', delta: 1 })
        expect(layersDrop(doc(), second, first, 0.2)).toEqual({ where: 'before', delta: -1 })
        expect(layersDrop(doc(), first, second, 0.2)).toBeNull()
        expect(layersDrop(doc(), first, [0], 0.2)).toBeNull()
        // and nothing is dropped beside one
        expect(layersDrop(doc(), [0], first, 0.2)).toBeNull()
    })

    it('what it answers is a move the model makes', () => {
        const d = doc()
        const drop = layersDrop(d, [0], [1], 0.5)!
        expect(moveNode(d, [0], drop.to!.parentPath, drop.to!.index)).toEqual([0, 1])
        expect(nodeAt(d, [0, 1])?.text).toBe('a')
    })
})
