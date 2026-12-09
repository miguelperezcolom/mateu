import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cellIcon, cellTone, normalizeTone, rowTone, valueKey, type ToneColumn, type ToneListing } from './toneRules.ts';

/** The tone-rules corpus (conformance/client/tone-rules.json): cell tone, row tone and cell icon. */
interface CellCase { name: string; column: ToneColumn; row: Record<string, unknown>; expected: { tone: string | null; icon: unknown } }
interface RowCase { name: string; listing: ToneListing; row: Record<string, unknown>; expected: string | null }
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/tone-rules.json', import.meta.url)), 'utf8',
)) as { cells: CellCase[]; rows: RowCase[] };

for (const c of corpus.cells) {
  test(`tone rules corpus (cell) — ${c.name}`, () => {
    assert.deepEqual({ tone: cellTone(c.column, c.row), icon: cellIcon(c.column, c.row) }, c.expected);
  });
}

for (const c of corpus.rows) {
  test(`tone rules corpus (row) — ${c.name}`, () => {
    assert.equal(rowTone(c.listing, c.row), c.expected);
  });
}

test('keys and tones read like the web', () => {
  assert.equal(valueKey(2.5), '2.5');
  assert.equal(valueKey(undefined), null);
  assert.equal(normalizeTone('Warning'), 'warning');
  assert.equal(normalizeTone(null), null);
});
