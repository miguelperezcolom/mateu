import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSections } from './pageSections.ts';

test("a page's parts leave its toolbar, the primary one selected", () => {
  const items = { actionId: '__md_pick:items', buttonStyle: 'tertiary' };
  const customer = { actionId: '__md_pick:customer', buttonStyle: 'primary' };
  const print = { actionId: 'print', buttonStyle: 'primary' };
  assert.deepEqual(splitSections([items, print, customer]), { sections: [items, customer], selected: 1, rest: [print] });
  assert.equal(splitSections([items]).selected, -1);
  assert.deepEqual(splitSections([print]), { sections: [], selected: -1, rest: [print] });
});
