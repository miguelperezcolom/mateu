import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serviceFieldErrorsOf, serviceMessageOf } from './serviceErrors.ts';

/** The phone's leg of conformance/client/service-errors.json (the shared lib's rule, imported in place). */
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/service-errors.json', import.meta.url)), 'utf8',
)) as { cases: { name: string; body: string; message: string | null; fieldErrors: Record<string, string> | null }[] };

for (const c of corpus.cases) {
  test(`service errors — ${c.name}`, () => {
    assert.equal(serviceMessageOf(c.body) ?? null, c.message);
    assert.deepEqual(serviceFieldErrorsOf(c.body) ?? null, c.fieldErrors);
  });
}
