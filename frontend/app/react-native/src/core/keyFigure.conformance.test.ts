import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keyFigureText } from './keyFigure.ts';

// The key figure corpus, the same in every renderer (conformance/client/key-figures.json).
const corpus = JSON.parse(readFileSync(new URL('../../../../../conformance/client/key-figures.json', import.meta.url), 'utf8')) as {
  cases: { name: string; figure: Parameters<typeof keyFigureText>[0]; locale: string; expected: string }[];
};

for (const c of corpus.cases) {
  test(`key figure: ${c.name}`, () => assert.equal(keyFigureText(c.figure, c.locale), c.expected));
}
