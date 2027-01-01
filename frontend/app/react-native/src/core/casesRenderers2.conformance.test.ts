import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appContextDefaultsOf, isSectionEmptied, nextRowsPage, withUnit } from '../shared/mateuLib.ts';
import { ruledHidden } from './ruledHidden.ts';

const corpus = (name: string): any => JSON.parse(readFileSync(
  fileURLToPath(new URL(`../../../../../conformance/client/${name}.json`, import.meta.url)), 'utf8'));

for (const c of corpus('infinite-scrolling').cases) {
  test(`infinite scrolling corpus — ${c.name}`, () => assert.equal(nextRowsPage(c), c.expected));
}
for (const c of corpus('hidden-sections').cases) {
  test(`hidden sections corpus — ${c.name}`, () => assert.equal(isSectionEmptied(c.component, c.data), c.expected));
}
for (const c of corpus('app-context-default').cases) {
  test(`app context default corpus — ${c.name}`, () => assert.deepEqual(appContextDefaultsOf(c.selectors, c.picked), c.expected));
}
for (const c of corpus('meter-unit').cases) {
  test(`meter unit corpus — ${c.number} ${c.unit ?? ''}`, () => assert.equal(withUnit(c.number, c.unit), c.expected));
}
test('what rules hid: by attribute, by state, and an attribute turned back off', () => {
  assert.deepEqual(ruledHidden({ a: { hidden: true }, b: { hidden: false } }, { 'b.hidden': true, 'c.hidden': true }), { 'a.hidden': true, 'c.hidden': true });
});
