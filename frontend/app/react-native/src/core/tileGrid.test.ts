import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tileGridOf } from './tileGrid.ts';

const band = { metadata: { type: 'Scoreboard' } };
const tile = (colSpan = 1, rowSpan = 1) => ({ metadata: { type: 'DashboardPanel', colSpan, rowSpan } });
const spans = (children: unknown[], columns: number, width: number) => {
  const g = tileGridOf(children, columns, width)!;
  return [g.columns, ...g.tiles.map((t) => t.span)];
};

test('the KPI band takes a row and a tile alone in the next one takes it whole', () => {
  assert.deepEqual(spans([band, tile()], 3, 1200), [3, 3, 3]);
  assert.deepEqual(spans([band, tile(), tile()], 3, 1200), [3, 3, 1, 2]);
  assert.deepEqual(spans([tile(2), tile(), tile(2)], 3, 1200), [3, 2, 1, 3]);
});

test('only as many columns as fit at 16rem: one on a phone', () => {
  assert.deepEqual(spans([band, tile(), tile(2)], 3, 358), [1, 1, 1, 1]);
  assert.deepEqual(spans([tile(), tile(), tile()], 3, 700), [2, 1, 1, 2]);
});

test('no declared columns: up to three, four go two and two', () => {
  assert.equal(tileGridOf([tile(), tile(), tile(), tile()], 0, 1200)!.columns, 2);
  assert.equal(tileGridOf([tile(), tile(), tile(), tile(), tile()], 0, 1200)!.columns, 3);
});

test('a tile over two rows keeps every declared span; other grids are left alone', () => {
  assert.deepEqual(tileGridOf([tile(1, 2), tile(), tile()], 3, 1200)!.tiles.map((t) => t.span), [1, 1, 1]);
  assert.equal(tileGridOf([tile(), { metadata: { type: 'Text' } }], 3, 1200), undefined);
  assert.equal(tileGridOf([], 3, 1200), undefined);
});
