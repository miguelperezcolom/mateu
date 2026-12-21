import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFreeMap, mapCellText } from './mapCellText.ts';
import { cellText } from '../renderer/cellText.ts';

test('a free-form map reads as its entries', () => {
  assert.equal(mapCellText({ value: '4', max: '5' }), 'value: 4, max: 5');
  assert.equal(cellText({ value: '4', max: '5' }), 'value: 4, max: 5');
  assert.equal(cellText({}), '');
});

test('structured values keep their own reading', () => {
  assert.equal(isFreeMap({ value: 'OPEN', label: 'Open' }), false);
  assert.equal(isFreeMap({ type: 'SUCCESS', message: 'Paid' }), false);
  assert.equal(cellText({ type: 'SUCCESS', message: 'Paid' }), 'Paid');
});
