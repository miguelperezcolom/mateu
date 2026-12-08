import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tabHoldingField, tabPathIndex, tabPathRoute } from './tabRoutes.ts';

// The tab-path corpus (conformance/client/tab-paths.json) — the same file libs/mateu, Redwood and
// IntelliJ run. The React web renderers (Primer, UI5, SLDS) use this module as is.

type Case = { name: string; path: string; ancestors: (string | null)[]; keys: (string | null)[]; key?: string; expected: unknown };
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/tab-paths.json', import.meta.url)), 'utf8',
)) as { selected: Case[]; paths: Case[] };

assert.ok(corpus.selected.length > 0 && corpus.paths.length > 0, 'the corpus has cases');

for (const c of corpus.selected) {
  test(`tab paths (selected): ${c.name}`, () => {
    assert.equal(tabPathIndex(c.path, c.ancestors, c.keys), c.expected);
  });
}

for (const c of corpus.paths) {
  test(`tab paths (path): ${c.name}`, () => {
    assert.equal(tabPathRoute(c.path, c.ancestors, c.keys, c.key as string), c.expected);
  });
}

test('tabHoldingField finds the tab holding a field at any depth', () => {
  const field = (id: string) => ({ type: 'ClientSide', metadata: { type: 'FormField', fieldId: id } });
  const tabs = [
    { metadata: { type: 'Tab' }, children: [field('name')] },
    { metadata: { type: 'Tab' }, children: [{ metadata: { type: 'TabLayout' }, children: [
      { metadata: { type: 'Tab' }, children: [field('conditions-prices-rate')] },
    ] }] },
  ];
  assert.equal(tabHoldingField(tabs, 'conditions-prices-rate'), 1);
  assert.equal(tabHoldingField(tabs, 'name'), 0);
  assert.equal(tabHoldingField(tabs, 'nope'), -1);
  assert.equal(tabHoldingField(tabs, null), -1);
});

test("tabHoldingField looks inside a Card's content (a nested level's sub-form is one)", () => {
  const card = (child: unknown) => ({ type: 'ClientSide', metadata: { type: 'Card', content: { type: 'ClientSide', children: [child] } }, children: [] });
  const tabs = [
    { metadata: { type: 'Tab' }, children: [] },
    { metadata: { type: 'Tab' }, children: [card(card({ type: 'ClientSide', metadata: { type: 'FormField', fieldId: 'conditions-prices-season' } }))] },
  ];
  assert.equal(tabHoldingField(tabs, 'conditions-prices-season'), 1);
});
