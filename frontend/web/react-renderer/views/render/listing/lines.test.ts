import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defsByLine, linePairTitle, linesOfRow, lineOfDef, splitDefs } from './lines.ts'

const def = (fieldId: string, extra: Record<string, unknown> = {}) => ({ fieldId, label: fieldId.toUpperCase(), valueLabels: null, ...extra })
const metas: Record<string, Record<string, unknown>> = {
  hotel: { id: 'hotel' },
  agency: { id: 'agency', line: 2 },
  board: { id: 'board', line: 2, valueLabels: { HB: 'Half board' } },
  version: { id: 'version', line: 3 },
}
const metaOf = (id: string) => metas[id]

test('the line comes from the ColDef, else from the column metadata', () => {
  assert.equal(lineOfDef(def('hotel'), metaOf), 1)
  assert.equal(lineOfDef(def('agency'), metaOf), 2)
  assert.equal(lineOfDef(def('hotel', { line: 4 }), metaOf), 4)
  assert.equal(lineOfDef(def('unknown'), metaOf), 1)
})

test('line 1 is the table, the rest goes under each row', () => {
  const defs = [def('hotel'), def('version'), def('agency'), def('board')]
  const s = splitDefs(defs, metaOf)
  assert.deepEqual(s.first.map((d) => d.fieldId), ['hotel'])
  assert.deepEqual(s.extra.map((d) => d.fieldId), ['version', 'agency', 'board'])
  assert.equal(s.multiLine, true)
  assert.equal(splitDefs([def('hotel')], metaOf).multiLine, false)
  assert.deepEqual(defsByLine(defs, metaOf).map((d) => d.fieldId), ['hotel', 'agency', 'board', 'version'])
})

test('a row\'s extra lines: ascending, blank pairs and empty lines dropped, enum labels', () => {
  const s = splitDefs([def('hotel'), def('version'), def('agency'), def('board')], metaOf)
  const lines = linesOfRow(s.extra, { hotel: 'Mirador', agency: '  ', board: 'HB', version: 4 }, metaOf)
  assert.deepEqual(lines.map((l) => l.map((p) => [p.id, p.label, p.text])), [[['board', 'BOARD', 'Half board']], [['version', 'VERSION', '4']]])
  assert.deepEqual(linesOfRow(s.extra, { hotel: 'Mirador' }, metaOf), [])
  assert.equal(linePairTitle(lines[0][0]), 'BOARD: Half board')
})
