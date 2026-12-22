import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { barGeometry } from '../shared/mateuLib.ts';
import { cellText } from '../renderer/cellText.ts';

// The bar-cell corpus (conformance/client/bar-cells.json): the phone and the React renderers use
// libs/mateu's barCell.ts through the shared door, so they answer exactly as the web does.
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/bar-cells.json', import.meta.url)), 'utf8',
)) as { cases: { name: string; value: unknown; expected: unknown }[] };

for (const c of corpus.cases) {
  test(`bar cells: ${c.name}`, () => {
    assert.deepEqual(barGeometry(c.value), c.expected);
  });
}

test('a bar cell reads as its label where text is needed', () => {
  assert.equal(cellText({ length: 40 }, null, { dataType: 'bar' }), '0 – 40 / 100');
  assert.equal(cellText({ length: 1, label: '+5 ms' }, null, { dataType: 'bar' }), '+5 ms');
});
