import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isoText } from './temporalText.ts';

// The ISO text corpus (conformance/client/iso-text.json): the phone writes a server's ISO temporal
// exactly as the web does.
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/iso-text.json', import.meta.url)), 'utf8',
)) as { cases: { name: string; value: unknown; locale: string; expected: unknown }[] };

for (const c of corpus.cases) {
  test(`iso text: ${c.name}`, () => {
    assert.deepEqual(isoText(c.value, c.locale), c.expected);
  });
}
