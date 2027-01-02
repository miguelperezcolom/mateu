// A guided process has previous / next under its step (the web: apps/vaadin guidedStepNav.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepNavOf } from './stepNav.ts';

test('the first step has no previous, the last no next', () => {
  assert.deepEqual(stepNavOf('guided-process', 0, 3), { previous: null, next: 1 });
  assert.deepEqual(stepNavOf('guided-process', 1, 3), { previous: 0, next: 2 });
  assert.deepEqual(stepNavOf('guided-process', 2, 3), { previous: 1, next: null });
});

test('other tab strips have none', () => {
  assert.equal(stepNavOf('tabs', 1, 3), null);
  assert.equal(stepNavOf('guided-process', 0, 1), null);
});
