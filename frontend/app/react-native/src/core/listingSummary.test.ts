import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALL_BACKOFFICE_TEXTS, backofficeTexts, summaryAtBottom, summaryLineText, summaryLinesOf, summaryValueText } from './listingSummary.ts';
import { CHROME_LANGUAGES } from './chromeLanguage.ts';

/** The summary band of the golden search answer (conformance/cases/summary-band). */
const golden = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/cases/summary-band/expected.json', import.meta.url)), 'utf8',
)) as { fragments: { data: Record<string, unknown> }[] };

test('the golden answer reads as one line per currency', () => {
  const lines = summaryLinesOf(golden.fragments[0].data['crud'], 'en');
  assert.equal(lines.length, 2);
  assert.equal(summaryLineText(lines[0]), 'EUR  Amount 12.50 · Invoice 2');
  assert.equal(summaryLineText(lines[1]), 'USD  Amount 4.00 · Invoice —');
});

test('values follow their data type', () => {
  assert.equal(summaryValueText(1234.5, 'money', 'en'), '1,234.50');
  assert.equal(summaryValueText(1234.5, 'money', 'es'), '1234,50');
  assert.equal(summaryValueText(7, 'integer', 'en'), '7');
  assert.equal(summaryValueText(2.345, 'number', 'en'), '2.35');
  assert.equal(summaryValueText(undefined, 'number', 'en'), '—');
});

test('no summary, no lines; a line without label is a totals line', () => {
  assert.deepEqual(summaryLinesOf({ page: {} }), []);
  const [line] = summaryLinesOf({ summary: { lines: [{ values: [{ label: 'Total', value: 3, dataType: 'integer', tone: 'ERROR' }] }] } }, 'en');
  assert.equal(line.label, null);
  assert.equal(line.values[0].tone, 'danger');
  assert.equal(summaryLineText(line), 'Total 3');
});

test('the band goes under the rows only when the listing says so', () => {
  assert.equal(summaryAtBottom({ summaryPosition: 'bottom' }), true);
  assert.equal(summaryAtBottom({}), false);
});

test('the band and the switch are named in every language', () => {
  for (const lang of CHROME_LANGUAGES) {
    const t = ALL_BACKOFFICE_TEXTS[lang];
    assert.ok(t.compactView.trim() && t.summary.trim(), lang);
  }
  assert.equal(backofficeTexts('es-ES').summary, 'Resumen');
});
