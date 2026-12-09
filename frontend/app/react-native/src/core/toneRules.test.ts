import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasCellRules, valueKey } from './toneRules.ts';

test('valueKey: the key of a value, an option-shaped value by its value, anything else none', () => {
  assert.equal(valueKey(null), null);
  assert.equal(valueKey(true), 'true');
  assert.equal(valueKey(false), 'false');
  assert.equal(valueKey(3), '3');
  assert.equal(valueKey(Number.NaN), null);
  assert.equal(valueKey('PAID'), 'PAID');
  assert.equal(valueKey({ value: 'PAID', label: 'Paid' }), 'PAID');
  assert.equal(valueKey({ value: { value: 2 } }), '2');
  assert.equal(valueKey(['a']), null);
  assert.equal(valueKey({ label: 'no value' }), null);
});

test('hasCellRules: a column with no tone rules and no icons has none', () => {
  assert.equal(hasCellRules(null), false);
  assert.equal(hasCellRules({} as never), false);
});
