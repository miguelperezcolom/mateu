import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { landingOf, sidewaysOf, type RememberedPage } from './sideways.ts';

/**
 * The sideways corpus (conformance/client/sideways.json) on the phone — and on the React web
 * renderers, which use this module: the automatic previous / next of a record opened from a
 * collection, the same rule as libs/mateu, Redwood and IntelliJ.
 */
interface SidewaysCase { name: string; collection: RememberedPage; current: string; expected: unknown }
interface LandingCase {
  name: string; collection: RememberedPage; current: string;
  step: { page: number; pick: 'first' | 'last' };
  fetched: { ids: string[]; routes?: string[]; labels?: string[]; total?: number };
  expected: string | null;
}
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/sideways.json', import.meta.url)), 'utf8',
)) as { sideways: SidewaysCase[]; landings: LandingCase[] };

for (const c of corpus.sideways) {
  test(`sideways corpus — ${c.name}`, () => {
    assert.deepEqual(sidewaysOf(c.collection, c.current), c.expected);
  });
}
for (const c of corpus.landings) {
  test(`sideways corpus — landing: ${c.name}`, () => {
    assert.equal(landingOf(c.collection, c.current, c.step, c.fetched)?.route ?? null, c.expected);
  });
}
