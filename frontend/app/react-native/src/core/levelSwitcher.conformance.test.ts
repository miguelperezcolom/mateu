import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { levelKeyOf, siblingsOf, switchableLevels, switcherEntries, switchTarget, withRecent } from './levelSwitcher.ts';

/**
 * The level switcher corpus (conformance/client/level-switcher.json) on the phone — and on the React
 * web renderers, which use this module: the same rule as libs/mateu, Redwood and IntelliJ.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/level-switcher.json', import.meta.url)), 'utf8',
)) as Record<string, Any[]>;

for (const c of corpus.switchable) {
  test(`level switcher corpus — switchable: ${c.name}`, () => assert.deepEqual(switchableLevels(c.trail), c.expected));
}
for (const c of corpus.targets) {
  test(`level switcher corpus — target: ${c.name}`, () => assert.equal(switchTarget(c.trail, c.index, c.chosen), c.expected));
}
for (const c of corpus.siblings) {
  test(`level switcher corpus — siblings: ${c.name}`, () => assert.deepEqual(siblingsOf(c.page, c.levelRoute), c.expected));
}
for (const c of corpus.entries) {
  test(`level switcher corpus — entries: ${c.name}`, () => assert.deepEqual(switcherEntries({
    current: c.current, declared: c.declared, siblings: c.siblings, recents: c.recents, query: c.query,
  }), c.expected));
}
for (const c of corpus.recents) {
  test(`level switcher corpus — recents: ${c.name}`, () => assert.deepEqual(withRecent(c.recents, c.visited, c.max ?? undefined), c.expected));
}
for (const c of corpus.levelKeys) {
  test(`level switcher corpus — level key: ${c.name}`, () => assert.equal(levelKeyOf(c.trail, c.index), c.expected));
}
