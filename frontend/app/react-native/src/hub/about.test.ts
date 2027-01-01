import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aboutRows } from './about.ts';

test('the app version carries the native build number when the platform reports one', () => {
  assert.deepEqual(aboutRows({ version: '1.0.0', build: 200002 }), [{ label: 'App version', value: '1.0.0 (200002)' }]);
  assert.deepEqual(aboutRows({ version: '1.0.0', build: null }), [{ label: 'App version', value: '1.0.0' }]);
});

test('the Mateu release, when the build carries one', () => {
  assert.deepEqual(aboutRows({ version: '1.3.0', mateuVersion: '3.4.0' })[1], { label: 'Mateu', value: '3.4.0' });
});
