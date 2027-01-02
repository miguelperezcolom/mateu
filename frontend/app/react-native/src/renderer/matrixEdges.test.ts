import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cellA11yLabel, cellEditor, editsGoSomewhere, editsStateKey, isBatch, isNumericEditor, sectionKey, selectedText,
  selectionStateKey, selects, type MatrixGridMeta,
} from './matrixGrid.ts';
import {
  cellKey, cellsBetween, drawnNumber, editorOf, editsFrom, isEditableCell, normalisedMode, parseTsv, refOf, ruleValueOf,
  selectedCount, selectionFromEntries,
} from './matrixModel.ts';

test('matrix edges: keys, modes and the batch switches', () => {
  assert.equal(sectionKey({ id: ' s1 ' }, 0), 's1');
  assert.equal(sectionKey({}, 3), '#3');
  assert.equal(selectionStateKey('inv'), 'inv_selection');
  assert.equal(editsStateKey('inv'), 'inv_edits');
  const meta = (m: Partial<MatrixGridMeta>) => m as MatrixGridMeta;
  assert.equal(isBatch(meta({ editMode: ' Batch ' })), true);
  assert.equal(isBatch(meta({})), false);
  assert.equal(selects(meta({ selection: 'range' })), true);
  assert.equal(selects(meta({ selection: 'nonsense' })), false);
  assert.equal(editsGoSomewhere(meta({ editActionId: 'save' })), true);
  assert.equal(editsGoSomewhere(meta({ editActionId: '  ' })), false);
  assert.equal(normalisedMode('cell'), 'cell');
  assert.equal(normalisedMode(null), 'none');
  assert.equal(selectedText(3), '3 selected');
});

test('matrix edges: editors — the column\'s wins, else the row\'s; numeric ones', () => {
  assert.equal(cellEditor({ editor: { type: 'integer' } }, {})?.type, 'integer');
  assert.equal(cellEditor({ editor: { type: 'integer' } }, { editor: { type: 'text' } })?.type, 'text');
  assert.equal(cellEditor({}, {}), null);
  assert.equal(isNumericEditor({ type: 'number' }), true);
  assert.equal(isNumericEditor({ type: 'integer' }), true);
  assert.equal(isNumericEditor({ type: 'text' }), false);
  assert.equal(isNumericEditor(null), false);
  assert.equal(editorOf({ id: 'r', editor: { type: 'number' } }, { id: 'c' })?.type, 'number');
  assert.equal(isEditableCell([], [], 0, 0), false);
  assert.equal(isEditableCell([{ id: 'r', editable: true }], [{ id: 'c' }], 0, 0), true);
  assert.equal(isEditableCell([{ id: 'r', editable: true, cells: [{ disabled: true }] }], [{ id: 'c' }], 0, 0), false);
});

test('matrix edges: a11y label with its tooltip and the changed mark', () => {
  assert.equal(cellA11yLabel({ label: 'Double' }, { label: 'Mon' }, '3', { tooltip: ' Closed ', changed: true }), 'Double, Mon: 3, Closed, changed');
  assert.equal(cellA11yLabel({}, {}, null), ', : ');
});

test('matrix edges: selection read back, counted and between cells', () => {
  const sel = selectionFromEntries([null, { rowId: 'a', columnIds: ['x', 7] }, { rowId: 2, columnIds: ['y'] }, { rowId: 'b' }]);
  assert.deepEqual([...sel.cells], [cellKey('a', 'x')]);
  assert.equal(selectionFromEntries('no').cells.size, 0);
  assert.deepEqual(refOf(cellKey('a', 'x')), { rowId: 'a', columnId: 'x' });
  assert.equal(selectedCount([{ rowId: 'a', columnIds: ['x', 'y'] }, { rowId: 'b', columnIds: ['x'] }]), 3);
  const shape = { rows: ['a', 'b'], columns: ['x', 'y'] };
  assert.deepEqual(cellsBetween(shape, 'range', { rowId: 'z', columnId: 'x' }, { rowId: 'a', columnId: 'x' }), []);
  assert.equal(cellsBetween(shape, 'rowRange', { rowId: 'b', columnId: 'x' }, { rowId: 'a', columnId: 'y' }).length, 2);
});

test('matrix edges: edits read back keep strings only; TSV and rule values', () => {
  assert.deepEqual(editsFrom({ a: { x: 1, y: null }, b: 'no', c: [1] }), { a: { x: '1' } });
  assert.deepEqual(editsFrom(null), {});
  assert.deepEqual(editsFrom([1]), {});
  assert.deepEqual(parseTsv('1\t2\r\n3\n'), [['1', '2'], ['3']]);
  assert.equal(ruleValueOf(' -1.5 '), -1.5);
  assert.equal(ruleValueOf('abc'), 'abc');
  assert.equal(ruleValueOf(null), '');
});

test('a number of 10,000 or more in an editable cell is drawn with its marks; a year and a text are not', () => {
  assert.equal(drawnNumber('12500', { type: 'integer' }, 'en-US'), '12,500');
  assert.equal(drawnNumber('2026', { type: 'integer' }, 'en-US'), '2026');
  assert.equal(drawnNumber('12500', { type: 'text' }, 'en-US'), '12500');
});
