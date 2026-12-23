import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cellA11yLabel, cellParameters, cellTone, groupHeaders, initialCollapsed, isActionableLink, matrixLines,
  shouldCommit, toggleSection, type MatrixGridMeta,
  addColumnLabelOf, attributeValue, editableShape, editsOf, effectiveTone, glyphOf, isCellEditable, isEdited, isGreyed,
  legendItems, markTone, rowLines, rowToggleKey, selectionShapeOf, shownValue, cellAtPoint, nextEditableBelow,
  layerToggles, rowHeading, type MatrixRowMeta,
} from './matrixGrid.ts';
import { cellKey, pasteEdits } from './matrixModel.ts';
import { layeredGrid } from './matrixLayers.ts';

const meta: MatrixGridMeta = {
  rowHeaderLabel: 'Type',
  cellActionId: 'openCell',
  editActionId: 'editCell',
  columns: [
    { id: 'd1', label: 'Fri 9', group: 'October', tone: null },
    { id: 'd2', label: 'Sat 10', group: 'October', tone: 'warning' },
    { id: 'd3', label: 'Sun 1', group: 'November', tone: null },
    { id: 'd4', label: 'Mon 2', group: null, tone: null },
  ],
  sections: [
    {
      id: 'top', title: '', collapsed: true,
      rows: [{ id: 'occ', label: 'Occupancy', emphasis: true, cells: [{ value: '1' }, { value: '2' }, { value: '3' }, { value: '4' }] }],
    },
    {
      id: 'rooms', title: 'Rooms', collapsed: false,
      rows: [
        { id: 'avail', label: 'Available', editable: true, cells: [{ value: '10' }, { value: '12', tone: 'danger', link: true }, { value: '9' }, { value: '8' }] },
        { id: 'sold', label: 'Sold', cells: [{ value: '1' }, { value: '2' }, { value: '3' }, { value: '4' }] },
      ],
    },
    { id: 'rates', title: 'Rates', collapsed: true, rows: [{ id: 'bar', label: 'BAR', cells: [] }] },
  ],
};

test('group headers: one span per run of consecutive columns sharing a group', () => {
  assert.deepEqual(groupHeaders(meta.columns), [
    { label: 'October', start: 0, span: 2 },
    { label: 'November', start: 2, span: 1 },
    { label: '', start: 3, span: 1 },
  ]);
  assert.deepEqual(groupHeaders([{ id: 'a' }, { id: 'b' }]), []);
  assert.deepEqual(groupHeaders(null), []);
  // a group interrupted by another starts a new span
  assert.deepEqual(groupHeaders([{ group: 'A' }, { group: 'B' }, { group: 'A' }]).map((g) => g.span), [1, 1, 1]);
});

test('tones: the cell wins over the column; unknown tones are ignored', () => {
  assert.equal(cellTone({ value: 'x' }, meta.columns![1]), 'warning');
  assert.equal(cellTone({ value: 'x', tone: 'danger' }, meta.columns![1]), 'danger');
  assert.equal(cellTone({ value: 'x' }, meta.columns![0]), undefined);
  assert.equal(cellTone({ value: 'x', tone: 'purple' }, { tone: 'info' }), 'info');
});

test('sections: titled ones are toggle headers, untitled rows go to the top level, initial state = collapsed', () => {
  const collapsed = initialCollapsed(meta);
  assert.deepEqual([...collapsed], ['rates']); // the untitled section's flag is meaningless
  const lines = matrixLines(meta, collapsed);
  assert.deepEqual(lines.map((l) => (l.kind === 'section' ? `[${l.title}${l.collapsed ? '+' : '-'}]` : l.row.id)),
    ['occ', '[Rooms-]', 'avail', 'sold', '[Rates+]']);
  const opened = matrixLines(meta, toggleSection(collapsed, 'rates'));
  assert.deepEqual(opened.map((l) => (l.kind === 'section' ? l.title : l.row.id)), ['occ', 'Rooms', 'avail', 'sold', 'Rates', 'bar']);
  const closed = matrixLines(meta, toggleSection(collapsed, 'rooms'));
  assert.deepEqual(closed.map((l) => (l.kind === 'section' ? l.title : l.row.id)), ['occ', 'Rooms', 'Rates']);
});

test('cell parameters and link actionability', () => {
  const row = meta.sections![1].rows![0];
  assert.deepEqual(cellParameters(row, meta.columns![1], '12'), { _rowId: 'avail', _columnId: 'd2', _value: '12' });
  assert.equal(isActionableLink(meta, row.cells![1]), true);
  assert.equal(isActionableLink(meta, row.cells![0]), false);
  assert.equal(isActionableLink({ ...meta, cellActionId: null }, row.cells![1]), false);
});

test('no-op commits do not dispatch, nor anything without an editActionId', () => {
  assert.equal(shouldCommit(meta, '12', '12'), false);
  assert.equal(shouldCommit(meta, '12', '13'), true);
  assert.equal(shouldCommit(meta, null, ''), false);
  assert.equal(shouldCommit({ ...meta, editActionId: '' }, '12', '13'), false);
});

test('a11y label names the row, the column and the value', () => {
  assert.equal(cellA11yLabel(meta.sections![1].rows![0], meta.columns![1], '12'), 'Available, Sat 10: 12');
});

// ── wave 2 ──────────────────────────────────────────────────────────────────────────────────────

const allotment: MatrixGridMeta = {
  editMode: 'batch',
  selection: 'range',
  toneRules: [{ when: 'value < 0', tone: 'danger' }],
  columns: [{ id: 'mon', label: 'Mon' }, { id: 'tue', label: 'Tue', past: true }, { id: 'wed', label: 'Wed', editor: { type: 'text' } }],
  attributeColumns: [{ id: 'code', label: 'Code' }],
  legend: [{ label: 'Stop sell', tone: 'danger', kind: 'mark' }, { label: 'Weekend', tone: 'info' }, { label: '' }],
  sections: [{
    id: 'rooms', title: 'Rooms', header: '  3 types ',
    rows: [
      {
        id: 'dbl', label: 'Double room', attributes: { code: 'DBL' },
        children: [
          { id: 'dbl-allot', label: 'Allotment', editable: true, editor: { type: 'integer', min: 0 },
            cells: [{ value: '5', mark: 'danger', tooltip: 'Stop sell' }, { value: '4' }, { value: '3', disabled: true }] },
          { id: 'dbl-sold', label: 'Sold', cells: [{ value: '1' }, { value: '2' }, { value: '-1' }] },
        ],
      },
      { id: 'sgl', label: 'Single room', attributes: { code: 'SGL' }, collapsed: true, children: [{ id: 'sgl-allot', label: 'Allotment' }] },
    ],
  }],
};

test('sub-rows: children follow their parent one level deeper; a collapsed parent hides them', () => {
  const collapsed = initialCollapsed(allotment);
  assert.deepEqual([...collapsed], [rowToggleKey({ id: 'sgl' })]);
  const lines = matrixLines(allotment, collapsed);
  assert.deepEqual(lines.map((l) => (l.kind === 'section' ? `[${l.title}|${l.header}]` : `${l.row.id}@${l.depth ?? 0}${l.toggleKey ? (l.expanded ? '-' : '+') : ''}`)),
    ['[Rooms|3 types]', 'dbl@0-', 'dbl-allot@1', 'dbl-sold@1', 'sgl@0+']);
  const opened = matrixLines(allotment, toggleSection(collapsed, rowToggleKey({ id: 'sgl' })));
  assert.deepEqual(rowLines(opened).map((l) => l.row.id), ['dbl', 'dbl-allot', 'dbl-sold', 'sgl', 'sgl-allot']);
});

test('row filter: keeps matches, their ancestors and descendants, unfolded; a section with nothing kept goes', () => {
  const collapsed = initialCollapsed(allotment);
  assert.deepEqual(rowLines(matrixLines(allotment, collapsed, 'sgl')).map((l) => l.row.id), ['sgl', 'sgl-allot']);
  assert.deepEqual(rowLines(matrixLines(allotment, collapsed, 'sold')).map((l) => l.row.id), ['dbl', 'dbl-sold']);
  assert.deepEqual(matrixLines(allotment, collapsed, 'nothing like it'), []);
});

test('selection shape: the rows on screen, the columns, the disabled cells', () => {
  const shape = selectionShapeOf(allotment, matrixLines(allotment, initialCollapsed(allotment)));
  assert.deepEqual(shape.rows, ['dbl', 'dbl-allot', 'dbl-sold', 'sgl']);
  assert.deepEqual(shape.columns, ['mon', 'tue', 'wed']);
  assert.deepEqual([...shape.disabled!], [cellKey('dbl-allot', 'wed')]);
});

test('editing: editable rows only, never a past column or a disabled cell; batch edits shown and marked', () => {
  const allot = allotment.sections![0].rows![0].children![0];
  const sold = allotment.sections![0].rows![0].children![1];
  assert.equal(isCellEditable(allotment, allot, 0), true);
  assert.equal(isCellEditable(allotment, allot, 1), false); // past column
  assert.equal(isCellEditable(allotment, allot, 2), false); // disabled cell
  assert.equal(isCellEditable(allotment, sold, 0), false);
  assert.equal(isCellEditable({ ...allotment, editMode: null }, allot, 0), false); // no editActionId, not batch
  const edits = editsOf({ g_edits: { 'dbl-allot': { mon: '-2' } } }, 'g');
  const mon = allotment.columns![0];
  assert.equal(shownValue(edits, allot, mon, allot.cells![0]), '-2');
  assert.equal(isEdited(edits, allot, mon), true);
  assert.equal(cellA11yLabel(allot, mon, '-2', { tooltip: 'Stop sell', changed: true }), 'Allotment, Mon: -2, Stop sell, changed');
  const { rows, columns } = editableShape(allotment, matrixLines(allotment, initialCollapsed(allotment)));
  assert.deepEqual(pasteEdits(rows, columns, { rowId: 'dbl-allot', columnId: 'mon' }, '7\t8\t9', {}), { 'dbl-allot': { mon: '7' } });
});

test('tones: a rule wins live over the cell tone; the mark is its own ring; past/disabled are greyed', () => {
  const sold = allotment.sections![0].rows![0].children![1];
  const allot = allotment.sections![0].rows![0].children![0];
  assert.equal(effectiveTone(allotment, sold, allotment.columns![2], sold.cells![2], '-1'), 'danger');
  assert.equal(effectiveTone(allotment, sold, allotment.columns![0], { value: '1', tone: 'info' }, '1'), 'info');
  assert.equal(markTone(allot.cells![0]), 'danger');
  assert.equal(isGreyed(allot.cells![1], allotment.columns![1]), true);
  assert.equal(isGreyed(allot.cells![2], allotment.columns![2]), true);
  assert.equal(isGreyed(allot.cells![0], allotment.columns![0]), false);
});

test('legend, attribute columns, add column and glyphs', () => {
  assert.deepEqual(legendItems(allotment), [{ label: 'Stop sell', tone: 'danger', kind: 'mark' }, { label: 'Weekend', tone: 'info', kind: 'fill' }]);
  assert.equal(attributeValue(allotment.sections![0].rows![0], allotment.attributeColumns![0]), 'DBL');
  assert.equal(addColumnLabelOf(allotment), 'Add column');
  assert.equal(addColumnLabelOf({ addColumnLabel: 'New rate' }), 'New rate');
  assert.equal(glyphOf('star'), '★');
  assert.equal(glyphOf('vaadin:lock'), '🔒');
  assert.equal(glyphOf('custom'), 'custom');
});

test('a point of the cells pane names its cell; headers and section lines name none', () => {
  const lines = matrixLines(allotment, initialCollapsed(allotment));
  const g = { cellWidth: 72, lineHeight: 36, headerLines: 1 };
  assert.equal(cellAtPoint(allotment, lines, 10, 10, g), null); // header
  assert.equal(cellAtPoint(allotment, lines, 10, 36 + 5, g), null); // the section line
  assert.deepEqual(cellAtPoint(allotment, lines, 80, 36 * 3 + 5, g), { rowId: 'dbl-allot', columnId: 'tue' });
  assert.equal(cellAtPoint(allotment, lines, 72 * 3 + 1, 36 * 3 + 5, g), null);
  assert.equal(nextEditableBelow(allotment, lines, 1, 0), 2);
  assert.equal(nextEditableBelow(allotment, lines, 2, 0), -1);
});

// ── layers (3.4) ───────────────────────────────────────────────────────────────────────────────

test('a layer sub-row names its row once and its layer on each; other rows are their label', () => {
  const grid = {
    layers: [{ id: 'a', label: 'Allotment' }, { id: 's', label: 'Sold' }],
    sections: [{ rows: [{ id: 'dbl', label: 'Double', cells: [{ values: { a: '10', s: '6' } }] }] }],
  };
  const drawnRows = layeredGrid(grid, ['a', 's']).grid.sections[0].rows as MatrixRowMeta[];
  assert.deepEqual(drawnRows.map(rowHeading), [{ name: 'Double', layer: 'Allotment' }, { name: '', layer: 'Sold' }]);
  assert.deepEqual(rowHeading({ id: 'x', label: 'Plain' }), { name: 'Plain' });
  // one layer: drawn as an ordinary row
  const one = layeredGrid(grid, ['s']).grid.sections[0].rows as MatrixRowMeta[];
  assert.deepEqual(one.map(rowHeading), [{ name: 'Double' }]);
  assert.equal(one[0].cells?.[0]?.value, '6');
});

test('the layer toggles: labels, state, and the last one shown is locked', () => {
  const layers = [{ id: 'a', label: 'Allotment' }, { id: 's', label: ' ' }];
  assert.deepEqual(layerToggles(layers, ['a']), [
    { id: 'a', label: 'Allotment', on: true, locked: true },
    { id: 's', label: 's', on: false, locked: false },
  ]);
  assert.deepEqual(layerToggles(layers, ['a', 's']).map((t) => t.locked), [false, false]);
});

test('selection bar: a group is one menu where its first action was declared; parameters travel with the selection', async () => {
  const { selectionBarItems, selectionActionParameters, selectionConfirmationMessage } = await import('./matrixGrid.ts');
  const items = selectionBarItems([
    { actionId: 'close', label: 'Close' },
    { actionId: 'season', label: 'High', group: 'Season', parameters: { season: 'high' } },
    { actionId: '', label: 'no id' },
    { actionId: 'open', label: 'Open' },
    { actionId: 'season', label: 'Low', group: 'Season', parameters: { season: 'low' } },
  ]);
  assert.deepEqual(items.map((i) => i.kind === 'action' ? i.action.actionId : `${i.label}:${i.actions.map((a) => a.label).join('+')}`),
    ['close', 'Season:High+Low', 'open']);
  const entries = [{ rowId: 'r', columnIds: ['c'] }];
  assert.deepEqual(selectionActionParameters({ actionId: 'a', parameters: { season: 'low', _selection: 'x' } }, entries), { season: 'low', _selection: entries });
  assert.equal(selectionConfirmationMessage('Close {count} days? {count}', 3), 'Close 3 days? 3');
  assert.equal(selectionConfirmationMessage(null, 3), undefined);
});
