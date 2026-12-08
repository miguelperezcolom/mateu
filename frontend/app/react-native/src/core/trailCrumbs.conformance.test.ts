import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { trailCrumbs, type TrailLevel } from './trailCrumbs.ts';

/**
 * The trail-crumbs corpus (conformance/client/trail-crumbs.json) on the phone and the React
 * renderers: the breadcrumb drawn from the server's trail — the same rule as libs/mateu, Redwood
 * and IntelliJ.
 */
interface Case {
  name: string; trail: TrailLevel[]; pageTitle?: string; seen?: Record<string, string>;
  expected: { text: string; route?: string }[];
}
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/trail-crumbs.json', import.meta.url)), 'utf8',
)) as { cases: Case[] };

for (const c of corpus.cases) {
  test(`trail crumbs corpus — ${c.name}`, () => {
    assert.deepEqual(trailCrumbs(c.trail, c.pageTitle, c.seen ?? {}), c.expected);
  });
}
