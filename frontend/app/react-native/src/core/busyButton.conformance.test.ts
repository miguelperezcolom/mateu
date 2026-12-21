import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { busyAnnouncement, busyLabelOf, busyPresentation, type BusyAsked } from './busyButton.ts';

// The busy-button corpus (conformance/client/busy-button.json) — the same file libs/mateu, Redwood
// and IntelliJ run; this module also serves the React web renderers (Primer, UI5, SLDS).

const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/busy-button.json', import.meta.url)), 'utf8',
)) as { cases: { name: string; asked: BusyAsked; expected: unknown }[] };

test('the corpus has cases', () => assert.ok(corpus.cases.length > 0));

for (const c of corpus.cases) {
  test(`busy button — ${c.name}`, () => {
    assert.deepEqual(busyPresentation(c.asked), c.expected);
  });
}

test('the announcement is the same whether the run was pressed or not', () => {
  for (const c of corpus.cases) {
    assert.equal(busyAnnouncement(c.asked.action), busyPresentation(c.asked).announce, c.name);
  }
  assert.equal(busyAnnouncement(undefined), null);
});

test('a busy label that is not a string is no busy label', () => {
  assert.equal(busyLabelOf({ busyLabel: 42 as never }), null);
  assert.equal(busyLabelOf(null), null);
});
