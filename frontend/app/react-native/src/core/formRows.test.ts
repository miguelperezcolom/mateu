import assert from 'node:assert/strict';
import test from 'node:test';
import { withoutRow, withRow } from './formRows.ts';

const drawn = () => [{ name: 'Ana', _rowNumber: 0 }, { name: 'Bea', _rowNumber: 1 }, { name: 'Cid', _rowNumber: 2 }];
const added = (rows: Record<string, unknown>[], name: string) => withRow(rows, rows.length, { name });

for (const [which, index, left] of [['last', 2, [0, 1]], ['first', 0, [1, 2]]] as const) {
  test(`what is added after the ${which} row is removed is new, however many are added`, () => {
    const rows = added(added(withoutRow(drawn(), index), 'Dan'), 'Eve');
    assert.deepEqual(rows.slice(0, 2).map((r) => r['_rowNumber']), left);
    const numbers = rows.slice(2).map((r) => String(r['_rowNumber']));
    assert.ok(numbers.every((n) => n.startsWith('new-')));
    assert.equal(new Set(numbers).size, 2);
    assert.deepEqual(rows.slice(2).map((r) => r['name']), ['Dan', 'Eve']);
  });
}

test('a row that is edited is still the one it was', () => {
  assert.deepEqual(withRow(drawn(), 1, { name: 'Bee' })[1], { name: 'Bee', _rowNumber: 1 });
  const one = added([], 'Dan');
  assert.equal(withRow(one, 0, { name: 'Don' })[0]!['_rowNumber'], one[0]!['_rowNumber']);
});

test('a new row says that it is, whatever its form brought', () => {
  assert.match(String(withRow([], 0, { name: 'Dan', _rowNumber: 0 })[0]!['_rowNumber']), /^new-/);
});
