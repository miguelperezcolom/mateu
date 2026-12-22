import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appDensityOf, effectiveDensity } from './density.ts';

/** The density corpus (conformance/client/density.json): which density applies, the web's rule. */
interface Case { name: string; appDensity: unknown; densityToggle: unknown; stored: unknown; expected: string; expectedWithoutDense?: string }
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/density.json', import.meta.url)), 'utf8',
)) as { cases: Case[] };

for (const c of corpus.cases) {
  test(`density corpus — ${c.name}`, () => {
    assert.equal(effectiveDensity(c.appDensity, c.densityToggle, c.stored), c.expectedWithoutDense ?? c.expected);
  });
}

test('the app metadata reads as its density and switch', () => {
  assert.deepEqual(appDensityOf({ density: 'compact', densityToggle: true }), { density: 'compact', toggle: true });
  assert.deepEqual(appDensityOf({ density: 'dense' }), { density: 'compact', toggle: false });
  assert.deepEqual(appDensityOf(undefined), { density: 'default', toggle: false });
});
