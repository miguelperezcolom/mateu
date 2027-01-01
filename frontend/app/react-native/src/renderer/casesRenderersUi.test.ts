import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openBranchesOf } from '../core/treeRows.ts';
import { emptyStateText } from './displayModels.ts';
import { gridColumnBox } from './wireWidgets.ts';

test('a tree grid keeps its open branches for the view it is in, each grid its own', () => {
  const view = {};
  openBranchesOf(view, 'files').add('#src');
  assert.deepEqual([...openBranchesOf(view, 'files')], ['#src']);
  assert.deepEqual([...openBranchesOf(view, 'other')], []);
  assert.deepEqual([...openBranchesOf({}, 'files')], []);
});

test('an empty state with a title says nothing under it; without one it says nothing is there yet', () => {
  assert.equal(emptyStateText({ title: 'Select one row' }), null);
  assert.equal(emptyStateText({ title: 'Select one row', description: 'Pick one' }), 'Pick one');
  assert.equal(emptyStateText({}), 'Nothing here yet.');
});

test('a list column keeps its width: fixed where another column has none to take the rest', () => {
  const fixed = { width: '6rem', flexGrow: '0' };
  assert.deepEqual(gridColumnBox(fixed, [fixed, {}], true), { flexGrow: 0, flexShrink: 1, flexBasis: 96 });
  assert.deepEqual(gridColumnBox(fixed, [fixed, fixed], true), { flexGrow: 1, flexShrink: 1, flexBasis: 96 });
  assert.deepEqual(gridColumnBox({ width: '100px' }, [{}], true), { flexGrow: 1, flexShrink: 1, flexBasis: 100 });
  assert.deepEqual(gridColumnBox(fixed, [fixed, fixed], false), { flexGrow: 0, flexShrink: 1, flexBasis: 96 });
  assert.equal(gridColumnBox({}, [fixed, {}], true), null);
});
