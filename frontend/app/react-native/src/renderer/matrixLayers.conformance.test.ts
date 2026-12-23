import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  cellActionParameters, drawnEdits, editsByLayer, layeredGrid, layerEditWrites, layersOf, readLayerChoice, selectionOfRows,
  selectionOnDrawnRows, toggleLayer, visibleLayers, windowParameters, writeLayerChoice, type LayeredRow,
} from './matrixLayers.ts';

// The MatrixGrid layers corpus (conformance/client/matrix-layers.json) — the same file libs/mateu
// (the reference) and Redwood run.

/* eslint-disable @typescript-eslint/no-explicit-any */
const corpus: any = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/matrix-layers.json', import.meta.url)), 'utf8',
));

const flatten = (rows: LayeredRow[]): LayeredRow[] => rows.flatMap((r) => [r, ...flatten(r.children ?? [])]);
const plain = (v: unknown) => JSON.parse(JSON.stringify(v));

for (const c of corpus.visible) {
  test(`matrix layers visible: ${c.name}`, () => assert.deepEqual(visibleLayers(corpus.layers, c.stored), c.expected));
}
test('matrix layers visible: all hidden shows the first', () => {
  assert.deepEqual(visibleLayers(corpus.allHidden.layers, null), corpus.allHidden.expected);
});
for (const c of corpus.toggle) {
  test(`matrix layers toggle: ${c.name}`, () => assert.deepEqual(toggleLayer(corpus.layers, c.visible, c.layer), c.expected));
}
for (const c of corpus.layered) {
  test(`matrix layers layered: ${c.name}`, () => {
    const view = layeredGrid(corpus.grid, c.visible);
    const rows = flatten(view.grid.sections[0].rows);
    assert.deepEqual(rows.map((r) => {
      const out: Record<string, unknown> = {
        id: r.id, label: r.label, editable: !!r.editable, editor: r.editor?.type ?? null,
        values: (r.cells ?? []).map((cell) => cell?.value ?? null),
      };
      if (r.layerId !== undefined) out.layerId = r.layerId;
      if (r.layerLabel !== undefined) {
        out.layerLabel = r.layerLabel;
        out.layerFirst = r.layerFirst;
        out.children = (r.children ?? []).map((ch) => ch.id);
      }
      return out;
    }), c.rows);
    assert.deepEqual(plain(view.refs), c.refs);
  });
}
test('matrix layers edits: drawn from each shown layer', () => {
  const e = corpus.edits;
  const view = layeredGrid(corpus.grid, e.visible);
  assert.deepEqual(drawnEdits(view.refs, (k) => e.state[k], e.gridId), e.drawn);
});
for (const c of corpus.edits.byLayer) {
  test(`matrix layers edits: ${c.name}`, () => {
    const view = layeredGrid(corpus.grid, corpus.edits.visible);
    assert.deepEqual(editsByLayer(view.refs, c.edits), c.expected);
  });
}
for (const c of corpus.parameters) {
  test(`matrix layers parameters: ${c.name}`, () => {
    const grid = c.visible ? corpus.grid : { ...corpus.grid, layers: [] };
    const view = layeredGrid(grid, c.visible ?? []);
    assert.deepEqual(cellActionParameters(view.refs, c.row, c.column, c.value), c.expected);
  });
}
for (const c of corpus.selection.travels) {
  test(`matrix layers selection: ${c.name}`, () => {
    const view = layeredGrid(corpus.grid, corpus.selection.visible);
    assert.deepEqual(selectionOfRows(view.refs, c.entries), c.expected);
  });
}
for (const c of corpus.selection.restores) {
  test(`matrix layers selection: ${c.name}`, () => {
    const view = layeredGrid(corpus.grid, corpus.selection.visible);
    assert.deepEqual(selectionOnDrawnRows(view.refs, c.entries), c.expected);
  });
}
for (const c of corpus.window) {
  test(`matrix layers window: ${c.name}`, () => assert.deepEqual(windowParameters(c.grid, c.direction), c.expected));
}

test('matrix layers: a change writes only the layer that changed, keeping undrawn rows', () => {
  const view = layeredGrid(corpus.grid, ['allotment', 'rate']);
  const state: Record<string, unknown> = { stock_edits_allotment: { dbl: { c1: '12' }, other: { c1: '1' } } };
  const writes = layerEditWrites(view.refs, (k) => state[k], 'stock', { 'dbl\u001fallotment': { c1: '13' } });
  assert.deepEqual(writes, [{ key: 'stock_edits_allotment', value: { other: { c1: '1' }, dbl: { c1: '13' } } }]);
});

test('matrix layer choice is remembered per grid and survives broken storage', () => {
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
  writeLayerChoice(s, 'stock', ['sold', 'rate']);
  assert.deepEqual(readLayerChoice(s, 'stock'), ['sold', 'rate']);
  assert.equal(readLayerChoice(s, 'missing'), undefined);
  assert.equal(readLayerChoice(null, 'stock'), undefined);
  assert.equal(readLayerChoice({ getItem: () => '{x', setItem: () => {} }, 'stock'), undefined);
  assert.doesNotThrow(() => writeLayerChoice({ getItem: () => null, setItem: () => { throw new Error('quota'); } }, 'stock', ['a']));
  assert.deepEqual(layersOf({ layers: [{ id: 'a' }, { id: '' }, { id: 'a' }, { id: 'b' }] }).map((l) => l.id), ['a', 'b']);
});
