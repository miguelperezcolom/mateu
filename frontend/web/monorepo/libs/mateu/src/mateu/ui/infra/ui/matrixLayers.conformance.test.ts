import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
    cellActionParameters, drawnEdits, editsByLayer, layeredGrid, layersOf, readLayerChoice, selectionOfRows,
    selectionOnDrawnRows, toggleLayer, visibleLayers, windowParameters, writeLayerChoice, type LayeredRow,
} from './matrixLayers'

/**
 * The MatrixGrid layers corpus (conformance/client/matrix-layers.json) — this is the reference;
 * Redwood and React Native / the React renderers run the same file.
 */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/matrix-layers.json', import.meta.url)), 'utf8'))

/** The drawn rows in drawing order (each row, then its children), as the corpus lists them. */
const flatten = (rows: LayeredRow[]): LayeredRow[] => rows.flatMap((r) => [r, ...flatten(r.children ?? [])])

describe('matrix layers conformance', () => {
    for (const c of corpus.visible) it(`visible: ${c.name}`, () => {
        expect(visibleLayers(corpus.layers, c.stored)).toEqual(c.expected)
    })
    it('visible: all hidden shows the first', () => {
        expect(visibleLayers(corpus.allHidden.layers, null)).toEqual(corpus.allHidden.expected)
    })
    for (const c of corpus.toggle) it(`toggle: ${c.name}`, () => {
        expect(toggleLayer(corpus.layers, c.visible, c.layer)).toEqual(c.expected)
    })
    for (const c of corpus.layered) it(`layered: ${c.name}`, () => {
        const view = layeredGrid(corpus.grid, c.visible)
        const rows = flatten(view.grid.sections![0].rows!)
        expect(rows.map((r) => {
            const out: Record<string, unknown> = {
                id: r.id, label: r.label, editable: !!r.editable, editor: r.editor?.type ?? null,
                values: (r.cells ?? []).map((cell) => cell?.value ?? null),
            }
            if (r.layerId !== undefined) out.layerId = r.layerId
            if (r.layerLabel !== undefined) { out.layerLabel = r.layerLabel; out.layerFirst = r.layerFirst; out.children = (r.children ?? []).map((ch) => ch.id) }
            return out
        })).toEqual(c.rows)
        expect(view.refs).toEqual(c.refs)
    })
    it('edits: drawn from each shown layer', () => {
        const e = corpus.edits
        const view = layeredGrid(corpus.grid, e.visible)
        expect(drawnEdits(view.refs, (k) => e.state[k], e.gridId)).toEqual(e.drawn)
    })
    for (const c of corpus.edits.byLayer) it(`edits: ${c.name}`, () => {
        const view = layeredGrid(corpus.grid, corpus.edits.visible)
        expect(editsByLayer(view.refs, c.edits)).toEqual(c.expected)
    })
    for (const c of corpus.parameters) it(`parameters: ${c.name}`, () => {
        const grid = c.visible ? corpus.grid : { ...corpus.grid, layers: [] }
        const view = layeredGrid(grid, c.visible ?? [])
        expect(cellActionParameters(view.refs, c.row, c.column, c.value)).toEqual(c.expected)
    })
    for (const c of corpus.selection.travels) it(`selection: ${c.name}`, () => {
        const view = layeredGrid(corpus.grid, corpus.selection.visible)
        expect(selectionOfRows(view.refs, c.entries)).toEqual(c.expected)
    })
    for (const c of corpus.selection.restores) it(`selection: ${c.name}`, () => {
        const view = layeredGrid(corpus.grid, corpus.selection.visible)
        expect(selectionOnDrawnRows(view.refs, c.entries)).toEqual(c.expected)
    })
    for (const c of corpus.window) it(`window: ${c.name}`, () => {
        expect(windowParameters(c.grid, c.direction)).toEqual(c.expected)
    })
})

describe('matrix layer choice', () => {
    const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }
    it('is remembered per grid', () => {
        const s = memory()
        writeLayerChoice(s, 'stock', ['sold', 'rate'])
        writeLayerChoice(s, 'other', ['a'])
        expect(readLayerChoice(s, 'stock')).toEqual(['sold', 'rate'])
        expect(readLayerChoice(s, 'missing')).toBeUndefined()
    })
    it('survives broken or missing storage', () => {
        expect(readLayerChoice(null, 'stock')).toBeUndefined()
        expect(readLayerChoice({ getItem: () => '{not json', setItem: () => {} }, 'stock')).toBeUndefined()
        expect(() => writeLayerChoice({ getItem: () => null, setItem: () => { throw new Error('quota') } }, 'stock', ['a'])).not.toThrow()
    })
    it('ignores layers without an id and repeats', () => {
        expect(layersOf({ layers: [{ id: 'a' }, { id: '' }, { id: 'a', label: 'again' }, { id: 'b' }] }).map((l) => l.id)).toEqual(['a', 'b'])
    })
})
