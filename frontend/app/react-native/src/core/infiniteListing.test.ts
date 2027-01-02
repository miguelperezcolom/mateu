import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendRowsPage, isNearEnd } from './infiniteListing.ts';
import { takeContextDefaults } from './contextDefaults.ts';

const answer = (pageNumber: number, ids: number[]) => ({ page: { content: ids.map((id) => ({ id })), pageNumber, totalElements: 5 } });
const ids = (d: unknown) => (d as { page: { content: { id: number }[] } }).page.content.map((r) => r.id);

test('the next page is added under the rows; the first one starts over; a repeated one changes nothing', () => {
  const two = appendRowsPage(answer(0, [1, 2]), answer(1, [3, 4]));
  assert.deepEqual(ids(two), [1, 2, 3, 4]);
  assert.equal(appendRowsPage(two, answer(1, [3, 4])), two);
  assert.deepEqual(ids(appendRowsPage(two, answer(0, [9]))), [9]);
  assert.deepEqual(ids(appendRowsPage(undefined, answer(0, [1]))), [1]);
});

test('the end is near within 200 points of the bottom, and on a content shorter than the screen', () => {
  assert.equal(isNearEnd({ layoutMeasurement: { height: 500 }, contentOffset: { y: 0 }, contentSize: { height: 2000 } }), false);
  assert.equal(isNearEnd({ layoutMeasurement: { height: 500 }, contentOffset: { y: 1350 }, contentSize: { height: 2000 } }), true);
});

test('a context default is taken while nothing is picked, and travels as a context key', () => {
  const appState: Record<string, unknown> = { year: '2027' };
  const keys = new Set<string>();
  takeContextDefaults(appState, keys, [{ fieldName: 'city', defaultValue: 'madrid' }, { fieldName: 'year', defaultValue: '2026' }]);
  assert.deepEqual(appState, { year: '2027', city: 'madrid' });
  assert.deepEqual([...keys], ['city']);
});
