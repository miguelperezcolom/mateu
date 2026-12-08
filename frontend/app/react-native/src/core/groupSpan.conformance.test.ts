import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spanGroupingOf, spanRows } from './groupSpan.ts';

/** The group-span corpus (conformance/client/group-span.json): which cells are blank on which rows. */
interface Case { name: string; groupBy: string; groupColumns: string[]; rows: Record<string, unknown>[]; expected: { start: boolean; blank: string[] }[] }
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/group-span.json', import.meta.url)), 'utf8',
)) as { cases: Case[] };

for (const c of corpus.cases) {
  test(`group span corpus — ${c.name}`, () => {
    assert.deepEqual(spanRows(c.rows, c.groupBy, c.groupColumns), c.expected);
  });
}

test('span grouping is on only when the listing says so', () => {
  assert.equal(spanGroupingOf({ groupBy: 'ref' }), null);
  assert.deepEqual(spanGroupingOf({ groupDisplay: 'span', groupBy: 'ref', groupColumns: ['ref', 'customer'] }), { groupBy: 'ref', groupColumns: ['ref', 'customer'] });
});
