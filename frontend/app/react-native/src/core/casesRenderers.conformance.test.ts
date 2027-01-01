import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { typedValue } from './customValues.ts';
import { rowChangesOf } from './fixedRows.ts';
import { focusTargetOf } from './focusCommand.ts';
import { visibleTreeRows } from './treeRows.ts';
import { gridCellParameters } from '../renderer/wireWidgets.ts';

const corpus = <T>(name: string): T => JSON.parse(readFileSync(
  fileURLToPath(new URL(`../../../../../conformance/client/${name}.json`, import.meta.url)), 'utf8')) as T;

type Row = Record<string, unknown>;
for (const c of corpus<{ cases: any[] }>('custom-values').cases) {
  test(`custom values corpus — ${c.name}`, () => {
    assert.deepEqual(typedValue(c.options, c.value, c.multiple, c.allow, c.typed), c.expected);
  });
}
for (const c of corpus<{ cases: any[] }>('fixed-rows').cases) {
  test(`fixed rows corpus — ${c.name}`, () => assert.deepEqual(rowChangesOf(c.field), c.expected));
}
for (const c of corpus<{ cases: any[] }>('focus-command').cases) {
  test(`focus command corpus — ${c.name}`, () => assert.equal(focusTargetOf(c.commands), c.expected));
}
const tree = corpus<{ column: { actionId: string }; rows: Row[]; press: any[]; open: any[] }>('tree-row-action');
const everyRow = (rows: Row[]): Row[] => rows.flatMap((r) => [r, ...everyRow((r['children'] as Row[] | undefined) ?? [])]);
for (const c of tree.press) {
  test(`tree row action corpus — ${c.name}`, () => {
    const row = everyRow(tree.rows).find((r) => r['id'] === c.row)!;
    const { children, ...parameters } = gridCellParameters(tree.column.actionId, row) as Row;
    void children;
    assert.deepEqual({ actionId: tree.column.actionId, parameters }, c.expected);
  });
}
for (const c of tree.open) {
  test(`tree row action corpus — ${c.name}`, () => {
    // opened on the first rows, by the keys those gave
    const opened = new Set<string>();
    for (const id of c.open) opened.add(visibleTreeRows(tree.rows, opened).find((r) => r.row['id'] === id)!.key);
    assert.deepEqual(visibleTreeRows(c.nextRows, opened).map((r) => r.row['id']), c.expected);
  });
}
