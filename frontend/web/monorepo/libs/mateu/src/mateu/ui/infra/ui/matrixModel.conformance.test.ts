import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
    acceptValue, cellKey, emptySelection, pasteAnchor, pasteEdits, rowsMatchingFilter, selectClick, selectDrag, selectExtend,
    selectionEntries, selectToggle, toneByRules, withEdit, type CellRef, type MatrixSelection, type SelectionShape,
} from './matrixModel'

/**
 * The MatrixGrid client corpora (conformance/client/matrix-selection.json, matrix-editing.json) —
 * this is the reference; Redwood, React Native / the React renderers and IntelliJ run the same files.
 */
const read = (name: string) => JSON.parse(readFileSync(
    fileURLToPath(new URL(`../../../../../../../../../../conformance/client/${name}`, import.meta.url)), 'utf8'))

const selection = read('matrix-selection.json')
const editing = read('matrix-editing.json')
const ref = (pair: [string, string]): CellRef => ({ rowId: pair[0], columnId: pair[1] })

describe('matrix selection conformance', () => {
    const shape: SelectionShape = {
        rows: selection.shape.rows,
        columns: selection.shape.columns,
        disabled: new Set((selection.shape.disabled as [string, string][]).map(([r, c]) => cellKey(r, c))),
    }
    for (const c of selection.cases) {
        it(c.name, () => {
            let state: MatrixSelection = emptySelection()
            for (const g of c.gestures) {
                if (g.type === 'click') state = selectClick(shape, c.mode, state, ref(g.cell))
                else if (g.type === 'toggle') state = selectToggle(shape, c.mode, state, ref(g.cell))
                else if (g.type === 'extend') state = selectExtend(shape, c.mode, state, ref(g.cell))
                else if (g.type === 'drag') state = selectDrag(shape, c.mode, state, ref(g.from), ref(g.to))
                else if (g.type === 'clear') state = emptySelection()
            }
            expect(selectionEntries(shape, state)).toEqual(c.expected)
        })
    }
})

describe('matrix editing conformance', () => {
    for (const c of editing.accept) it(`accept: ${c.name}`, () => {
        expect(acceptValue(c.editor, c.input)).toEqual({ ok: c.ok, value: c.value })
    })
    for (const c of editing.paste.cases) it(`paste: ${c.name}`, () => {
        expect(pasteEdits(editing.paste.rows, editing.paste.columns, ref(c.anchor), c.text, c.edits)).toEqual(c.expected)
    })
    for (const c of editing.anchor) it(`anchor: ${c.name}`, () => {
        expect(pasteAnchor(c.selected, c.focus ? ref(c.focus) : undefined)).toEqual(c.expected ? ref(c.expected) : undefined)
    })
    for (const c of editing.edit) it(`edit: ${c.name}`, () => {
        expect(withEdit(c.edits, c.rowId, c.columnId, c.value, c.original)).toEqual(c.expected)
    })
    for (const c of editing.tones.cases) it(`tone: ${c.name}`, () => {
        expect(toneByRules(editing.tones.rules, c.value, c.row, c.column, c.fallback)).toBe(c.expected)
    })
    for (const c of editing.filter.cases) it(`filter: ${c.name}`, () => {
        expect([...rowsMatchingFilter(editing.filter.rows, c.text)].sort()).toEqual([...c.expected].sort())
    })
})
