import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { colorSchemeChoice } from './colorSchemeChoice.ts';

// The colour-scheme corpus (conformance/client/color-scheme.json) — the same file libs/mateu, the
// React web renderers and IntelliJ run.

interface Case { name: string; stored?: string; appDefault?: string; deviceDark: boolean; applied: string; followsDevice: boolean; afterToggle: string }
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/color-scheme.json', import.meta.url)), 'utf8',
)) as { cases: Case[] };

for (const c of corpus.cases) {
  test(`color scheme: ${c.name}`, () => {
    const out = colorSchemeChoice({ stored: c.stored, appDefault: c.appDefault, deviceDark: c.deviceDark });
    assert.deepEqual(out, { applied: c.applied, followsDevice: c.followsDevice, afterToggle: c.afterToggle });
  });
}
