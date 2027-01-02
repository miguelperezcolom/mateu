import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBackOf } from './splitBack.ts';

const lists = new Map([['/inbox', { serverSideType: 'x.Inbox' }]]);

test('a record of a split list has a way back to it; the list itself, another place or a pushed screen has none', () => {
  assert.deepEqual(splitBackOf(lists, '/inbox/c1', false), { route: '/inbox', serverSideType: 'x.Inbox' });
  assert.equal(splitBackOf(lists, '/inbox', false), null);
  assert.equal(splitBackOf(lists, '/other/c1', false), null);
  assert.equal(splitBackOf(lists, '/inbox/c1', true), null);
});
