import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { evaluateExpression } from './expressions.ts';
import { isBlankRow, rowErrors, rowsStacked, type RowColumn, type RowErrors, type RowValidation } from './gridRows.ts';

// The rows of a grid edited in its cells (conformance/client/grid-rows.json) — the same file libs/mateu,
// Redwood and IntelliJ run; this module also serves the React web renderers (Primer, UI5, SLDS).
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/grid-rows.json', import.meta.url)), 'utf8',
)) as {
  blank: { name: string; row: unknown; blank: boolean }[];
  errors: { name: string; columns: RowColumn[]; validations: RowValidation[]; rows: Record<string, unknown>[]; expected: RowErrors }[];
  stacked: { name: string; width: number; columns: RowColumn[]; stacked: boolean }[];
};

// the conditions are the servers' own, read with the row as `state` (the app's own evaluator)
const evaluate = (condition: string, row: Record<string, unknown>) => evaluateExpression(condition, { state: row });

for (const c of corpus.blank) test(`grid rows, blank — ${c.name}`, () => assert.equal(isBlankRow(c.row), c.blank));
for (const c of corpus.errors) test(`grid rows, errors — ${c.name}`, () => assert.deepEqual(rowErrors(c.rows, c.validations, c.columns, evaluate), c.expected));
for (const c of corpus.stacked) test(`grid rows, stacked — ${c.name}`, () => assert.equal(rowsStacked(c.width, c.columns), c.stacked));
