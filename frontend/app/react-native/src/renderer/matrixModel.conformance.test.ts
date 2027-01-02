import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  acceptValue, cellKey, emptySelection, pasteAnchor, pasteEdits, rowsMatchingFilter, selectClick, selectDrag, selectExtend,
  selectionEntries, selectToggle, toneByRules, withEdit, type CellRef, type MatrixSelection, type SelectionShape,
} from './matrixModel.ts';

// The MatrixGrid client corpora (conformance/client/matrix-selection.json, matrix-editing.json) —
// the same files libs/mateu (the reference), Redwood and IntelliJ run.

/* eslint-disable @typescript-eslint/no-explicit-any */
const read = (name: string): any => JSON.parse(readFileSync(
  fileURLToPath(new URL(`../../../../../conformance/client/${name}`, import.meta.url)), 'utf8',
));
const selection = read('matrix-selection.json');
const editing = read('matrix-editing.json');
const ref = (pair: [string, string]): CellRef => ({ rowId: pair[0], columnId: pair[1] });

const shape: SelectionShape = {
  rows: selection.shape.rows,
  columns: selection.shape.columns,
  disabled: new Set((selection.shape.disabled as [string, string][]).map(([r, c]) => cellKey(r, c))),
};

for (const c of selection.cases) {
  test(`matrix selection: ${c.name}`, () => {
    let state: MatrixSelection = emptySelection();
    for (const g of c.gestures) {
      if (g.type === 'click') state = selectClick(shape, c.mode, state, ref(g.cell));
      else if (g.type === 'toggle') state = selectToggle(shape, c.mode, state, ref(g.cell));
      else if (g.type === 'extend') state = selectExtend(shape, c.mode, state, ref(g.cell));
      else if (g.type === 'drag') state = selectDrag(shape, c.mode, state, ref(g.from), ref(g.to));
      else if (g.type === 'clear') state = emptySelection();
    }
    assert.deepEqual(selectionEntries(shape, state), c.expected);
  });
}

for (const c of editing.accept) test(`matrix accept: ${c.name}`, () => {
  assert.deepEqual(acceptValue(c.editor, c.input), { ok: c.ok, value: c.value });
});
for (const c of editing.paste.cases) test(`matrix paste: ${c.name}`, () => {
  assert.deepEqual(pasteEdits(editing.paste.rows, editing.paste.columns, ref(c.anchor), c.text, c.edits), c.expected);
});
for (const c of editing.anchor) test(`matrix anchor: ${c.name}`, () => {
  assert.deepEqual(pasteAnchor(c.selected, c.focus ? ref(c.focus) : undefined), c.expected ? ref(c.expected) : undefined);
});
for (const c of editing.edit) test(`matrix edit: ${c.name}`, () => {
  assert.deepEqual(withEdit(c.edits, c.rowId, c.columnId, c.value, c.original), c.expected);
});
for (const c of editing.tones.cases) test(`matrix tone: ${c.name}`, () => {
  assert.equal(toneByRules(editing.tones.rules, c.value, c.row, c.column, c.fallback), c.expected);
});
for (const c of editing.filter.cases) test(`matrix filter: ${c.name}`, () => {
  assert.deepEqual([...rowsMatchingFilter(editing.filter.rows, c.text)].sort(), [...c.expected].sort());
});
