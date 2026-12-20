import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { confirmationAskedOf, confirmationOf, type ConfirmationAsked } from './actionConfirmation.ts';

// The confirmation corpus (conformance/client/confirmation-texts.json) — the same file libs/mateu,
// Redwood and IntelliJ run; this module also serves the React web renderers (Primer, UI5, SLDS).

type Dict = Record<string, unknown>;
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/confirmation-texts.json', import.meta.url)), 'utf8',
)) as {
  asked: { name: string; action: Dict; actionId: string; tree: Dict; state: Dict; parameters: Dict; expected: Dict }[];
  texts: { name: string; lang: string; action: Dict; asked: ConfirmationAsked; expected: Dict }[];
};

for (const c of corpus.asked) {
  test(`confirmation, asked — ${c.name}`, () => {
    assert.deepEqual(confirmationAskedOf(c.action, c.actionId, c.tree, c.state, c.parameters), c.expected);
  });
}
for (const c of corpus.texts) {
  test(`confirmation, texts — ${c.name}`, () => {
    assert.deepEqual(confirmationOf({ ...c.action, confirmationRequired: true }, c.asked, c.lang), c.expected);
  });
}
