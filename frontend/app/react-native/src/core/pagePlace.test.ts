// Back returns to where a page was scrolled; a page opened by navigation starts at the top (the web:
// libs/mateu pageScroll.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { backTo, notePlace, placeToRestore, restored } from './pagePlace.ts';

test('a screen that is opened starts at the top, one gone back to returns to its place', () => {
  notePlace('/home|0', 900);
  assert.equal(placeToRestore('/home|0'), 0);
  backTo('/home|0');
  assert.equal(placeToRestore('/home|0'), 900);
  assert.equal(placeToRestore('/other|0'), 0);
  restored('/home|0');
  assert.equal(placeToRestore('/home|0'), 0);
});
