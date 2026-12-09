import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ancestorKeysOf, carriesListingRows, isSelectedRow, nodeKeyOf, ownListingData, rowOpens, treeChildrenOf,
  treeKeyEffect, visibleNodes, withoutChildren,
} from './datasetTree.ts';

const rows = [
  { id: 'europe', title: 'Europe', viewable: false, children: [
    { id: 'spain', title: 'Spain', viewable: false, children: [
      { id: 'palma', title: 'Palma', children: [] },
      { id: 'madrid', title: 'Madrid', children: [] },
    ] },
  ] },
  { id: 'americas', title: 'Americas', viewable: false, children: [{ id: 'cancun', title: 'Cancún' }] },
];

test('a row with an empty children list is a leaf; junk children are ignored', () => {
  assert.deepEqual(treeChildrenOf({ children: [] }), []);
  assert.deepEqual(treeChildrenOf({}), []);
  assert.deepEqual(treeChildrenOf(null), []);
  assert.deepEqual(treeChildrenOf({ children: [null, 3, { id: 'a' }] }), [{ id: 'a' }]);
});

test('a listing reads its own rows in a page data (data[<id>]), else the data as it came', () => {
  const own = { page: { content: [{ id: 'h1' }] } };
  assert.equal(ownListingData({ other: { page: {} }, collection: own }, 'collection'), own);
  const plain = { page: { content: [] } };
  assert.equal(ownListingData(plain, 'collection'), plain);
  assert.equal(ownListingData(null, 'collection'), null);
  const noId = { collection: 3 };
  assert.equal(ownListingData(noId, ''), noId);
  assert.equal(ownListingData([1], 'collection') instanceof Array, true);
  assert.equal(carriesListingRows({ collection: own }, 'collection'), true);
  assert.equal(carriesListingRows({ collection: {} }, 'collection'), false);
  assert.equal(carriesListingRows([own], 'collection'), false);
  assert.equal(carriesListingRows(null, 'collection'), false);
});

test('the selected row is the page _selectedId, else the row whose route is on screen', () => {
  assert.equal(isSelectedRow({ id: 'h2' }, { selectedId: 'h2' }), true);
  assert.equal(isSelectedRow({ id: 2 }, { selectedId: '2' }), true);
  assert.equal(isSelectedRow({ id: 'h1' }, { selectedId: 'h2' }), false);
  assert.equal(isSelectedRow({ title: 'x' }, { selectedId: 'h2' }), false);
  assert.equal(isSelectedRow({ id: 'h2', __mateuGroup: {} }, { selectedId: 'h2' }), false);
  const open = { kind: 'route' as const, template: 'collection-detail-tree/${row.id}' };
  assert.equal(isSelectedRow({ id: 'madrid' }, { open, currentRoute: '/collection-detail-tree/madrid' }), true);
  assert.equal(isSelectedRow({ id: 'madrid' }, { open, currentRoute: '/yaml/collection-detail-tree/madrid?x=1' }), true);
  assert.equal(isSelectedRow({ id: 'palma' }, { open, currentRoute: '/collection-detail-tree/madrid' }), false);
  assert.equal(isSelectedRow({ title: 'no id' }, { open, currentRoute: '/collection-detail-tree/madrid' }), false);
  assert.equal(isSelectedRow({ id: 'madrid' }, { open }), false);
  assert.equal(isSelectedRow({ id: 'madrid' }, { open: { kind: 'action', actionId: 'view' }, currentRoute: 'x' }), false);
});

test('a group node (viewable: false) does not open; a leaf does', () => {
  const open = { kind: 'action' as const, actionId: 'view' };
  assert.equal(rowOpens(open, rows[0]), false);
  assert.equal(rowOpens(open, { id: 'palma' }), true);
  assert.equal(rowOpens(undefined, { id: 'palma' }), false);
});

test('nodes are keyed by id, else by place; a selection reveals its ancestors', () => {
  assert.equal(nodeKeyOf({ id: 'a' }, '/0'), 'id:a');
  assert.equal(nodeKeyOf({ id: '' }, '/0/1'), 'pos:/0/1');
  assert.deepEqual(ancestorKeysOf(rows, (r) => r['id'] === 'madrid'), ['id:europe', 'id:spain']);
  assert.deepEqual(ancestorKeysOf(rows, (r) => r['id'] === 'europe'), []);
  assert.deepEqual(ancestorKeysOf(rows, (r) => r['id'] === 'nope'), []);
  assert.deepEqual(ancestorKeysOf(undefined as never, () => true), []);
});

test('visible nodes read in order with their level; a collapsed group hides its descendants', () => {
  const all = visibleNodes(rows, new Set());
  assert.deepEqual(all.map((n) => n.row['id']), ['europe', 'spain', 'palma', 'madrid', 'americas', 'cancun']);
  assert.deepEqual(all.map((n) => n.level), [1, 2, 3, 3, 1, 2]);
  assert.equal(all[2].parentKey, 'id:spain');
  const some = visibleNodes(rows, new Set(['id:europe']));
  assert.deepEqual(some.map((n) => n.row['id']), ['europe', 'americas', 'cancun']);
  assert.equal(some[0].expanded, false);
  assert.deepEqual(visibleNodes(undefined as never, new Set()), []);
});

test('the keys follow the WAI-ARIA tree pattern', () => {
  const all = visibleNodes(rows, new Set());
  assert.deepEqual(treeKeyEffect(all, 'id:europe', 'ArrowDown'), { kind: 'focus', key: 'id:spain' });
  assert.deepEqual(treeKeyEffect(all, 'id:spain', 'ArrowUp'), { kind: 'focus', key: 'id:europe' });
  assert.deepEqual(treeKeyEffect(all, 'id:europe', 'ArrowUp'), { kind: 'none' });
  assert.deepEqual(treeKeyEffect(all, 'id:cancun', 'ArrowDown'), { kind: 'none' });
  assert.deepEqual(treeKeyEffect(all, 'id:spain', 'ArrowLeft'), { kind: 'collapse', key: 'id:spain' });
  assert.deepEqual(treeKeyEffect(all, 'id:palma', 'ArrowLeft'), { kind: 'focus', key: 'id:spain' });
  assert.deepEqual(treeKeyEffect(all, 'id:europe', 'ArrowRight'), { kind: 'focus', key: 'id:spain' });
  assert.deepEqual(treeKeyEffect(all, 'id:palma', 'ArrowRight'), { kind: 'none' });
  assert.deepEqual(treeKeyEffect(all, 'id:madrid', 'Enter'), { kind: 'open', key: 'id:madrid' });
  assert.deepEqual(treeKeyEffect(all, 'id:madrid', ' '), { kind: 'open', key: 'id:madrid' });
  assert.deepEqual(treeKeyEffect(all, 'id:europe', 'End'), { kind: 'focus', key: 'id:cancun' });
  assert.deepEqual(treeKeyEffect(all, 'id:cancun', 'End'), { kind: 'none' });
  assert.deepEqual(treeKeyEffect(all, 'id:cancun', 'Home'), { kind: 'focus', key: 'id:europe' });
  assert.deepEqual(treeKeyEffect(all, 'id:europe', 'Home'), { kind: 'none' });
  assert.deepEqual(treeKeyEffect(all, 'id:europe', 'x'), { kind: 'none' });
  assert.deepEqual(treeKeyEffect(all, 'id:nope', 'ArrowDown'), { kind: 'none' });
  const collapsed = visibleNodes(rows, new Set(['id:spain']));
  assert.deepEqual(treeKeyEffect(collapsed, 'id:spain', 'ArrowRight'), { kind: 'expand', key: 'id:spain' });
  // a top-level leaf has nowhere to go left
  assert.deepEqual(treeKeyEffect(visibleNodes([{ id: 'x' }], new Set()), 'id:x', 'ArrowLeft'), { kind: 'none' });
});

test('a view carries the row without its subtree', () => {
  assert.deepEqual(withoutChildren({ id: 'a', title: 'A', children: [{ id: 'b' }] }), { id: 'a', title: 'A' });
});
