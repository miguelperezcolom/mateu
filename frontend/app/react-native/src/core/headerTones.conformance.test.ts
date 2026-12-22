import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tabBadgeOf } from './headerTones.ts';

const corpus = JSON.parse(readFileSync(fileURLToPath(new URL('../../../../../conformance/client/tab-badge.json', import.meta.url)), 'utf8'));

for (const { badge, tone, text, shownTone } of corpus.tabBadge) {
  test(`the badge of a tab: ${badge} in tone ${tone}`, () => {
    assert.deepEqual(tabBadgeOf({ badge, tone }), { text, tone: shownTone ?? undefined });
  });
}
