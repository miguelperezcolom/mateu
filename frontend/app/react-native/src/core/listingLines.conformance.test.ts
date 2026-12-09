import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMultiLine, linePairTitle, rowLines, splitLines } from './listingLines.ts';

/**
 * The listing-lines corpus (conformance/client/listing-lines.json) on the phone: which «Label: value»
 * pairs the extra lines of a row show — the same rule as libs/mateu, Redwood and IntelliJ.
 */
interface Column { id: string; label: string; line?: number; valueLabels?: Record<string, string> }
interface Case {
  name: string; columns: Column[]; row: Record<string, unknown>;
  expected: { id: string; label: string; text: string }[][];
}
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/listing-lines.json', import.meta.url)), 'utf8',
)) as { cases: Case[] };

for (const c of corpus.cases) {
  test(`listing lines corpus — ${c.name}`, () => {
    const lines = rowLines(c.columns, c.row).map((line) => line.map(({ id, label, text }) => ({ id, label, text })));
    assert.deepEqual(lines, c.expected);
  });
}

test('line 1 keeps the columns without a line, in wire order', () => {
  const cols = [{ id: 'a' }, { id: 'b', line: 2 }, { id: 'c', line: 1 }];
  assert.deepEqual(splitLines(cols).first.map((c) => c.id), ['a', 'c']);
  assert.equal(isMultiLine(cols), true);
  assert.equal(isMultiLine([{ id: 'a' }]), false);
});

test('a pair reads whole as «Label: value»', () => {
  assert.equal(linePairTitle({ label: 'Agency', text: 'Viajes Sol' }), 'Agency: Viajes Sol');
  assert.equal(linePairTitle({ label: '', text: 'x' }), 'x');
});
