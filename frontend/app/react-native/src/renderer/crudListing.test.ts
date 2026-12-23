// The CRUD listing view-model (crudListing.ts) — what the phone listing shows and sends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeFilterCount,
  allRowsSelected,
  applySearchToState,
  cellLook,
  cellTone,
  rowToneOf,
  spanDisplayOf,
  columnDefsOf,
  emptyMessageOf,
  emptyStateOf,
  withoutConditions,
  listRowModel,
  extractListing,
  firstRowAction,
  isBlankFilterValue,
  nextSort,
  normalizeCrudData,
  pagingOf,
  sortMark,
  toggledSelection,
} from './crudListing.ts';

const page = (content: unknown[], extra: Record<string, unknown> = {}) => ({ content, ...extra });

test('a search response keyed by the crud id is reduced to its listing envelope, keeping totals and groups', () => {
  const envelope = { page: page([{ id: 1 }]), aggregates: { total: 3 } };
  assert.equal(normalizeCrudData({ crud1: envelope, other: 'x' }), envelope);
  assert.equal(normalizeCrudData(envelope), envelope);
  const bare = page([{ id: 1 }]);
  assert.equal(normalizeCrudData(bare), bare);
  assert.equal(normalizeCrudData(null), null);
  assert.deepEqual(extractListing(envelope), envelope);
  assert.deepEqual(extractListing(bare), {}, 'a bare page has no aggregates/groups');
});

test('paging counters come from the server page; a page without counters is one full page', () => {
  const p = pagingOf({ page: page([{ id: 1 }, { id: 2 }], { totalElements: 25, pageSize: 10, pageNumber: 1 }) });
  assert.equal(p.rows.length, 2);
  assert.equal(p.totalPages, 3);
  assert.equal(p.hasPrevious, true);
  assert.equal(p.hasNext, true);
  const last = pagingOf(page([{}], { totalElements: 21, pageSize: 10, pageNumber: 2 }));
  assert.equal(last.hasNext, false);
  const bare = pagingOf(page([{}, {}, {}]));
  assert.deepEqual({ ...bare, rows: bare.rows.length }, { rows: 3, totalElements: 3, pageSize: 3, pageNumber: 0, totalPages: 1, hasPrevious: false, hasNext: false });
  const rowsArray = pagingOf([{ a: 1 }]);
  assert.equal(rowsArray.rows.length, 1, 'a plain array of rows is accepted');
  const nothing = pagingOf(undefined);
  assert.deepEqual([nothing.rows.length, nothing.totalPages, nothing.hasNext], [0, 1, false]);
  assert.equal(pagingOf({ content: 'not rows' }).rows.length, 0);
});

test('a header tap cycles ascending, descending, none; another column restarts ascending', () => {
  let s = nextSort(null, 'name');
  assert.deepEqual(s, { field: 'name', direction: 'ascending' });
  assert.equal(sortMark(s, 'name'), ' ▲');
  s = nextSort(s, 'name');
  assert.equal(sortMark(s, 'name'), ' ▼');
  assert.equal(sortMark(s, 'age'), '');
  assert.equal(nextSort(s, 'name'), null);
  assert.deepEqual(nextSort(s, 'age'), { field: 'age', direction: 'ascending' });
});

test('blank filters are not counted and are removed from the state instead of being sent empty', () => {
  assert.equal(isBlankFilterValue([]), true);
  assert.equal(isBlankFilterValue(0), false);
  assert.equal(isBlankFilterValue(false), false);
  assert.equal(activeFilterCount({ a: '', b: null, c: [], d: 'x', e: ['A'], f: 0 }), 3);
  const state: Record<string, unknown> = { page: 4, status: 'OPEN', city: 'Palma', other: 1 };
  applySearchToState(state, 'ana', { status: '', city: 'Madrid', tags: ['A'] });
  assert.deepEqual(state, { page: 0, city: 'Madrid', other: 1, searchText: 'ana', tags: ['A'] });
});

test('selection toggles rows by identity, and select-all needs every row', () => {
  const a = { id: 1 };
  const b = { id: 1 };
  let sel = toggledSelection([], a);
  assert.deepEqual(sel, [a]);
  sel = toggledSelection(sel, b);
  assert.equal(sel.length, 2, 'an equal-looking row is another row');
  sel = toggledSelection(sel, a);
  assert.equal(sel[0], b);
  assert.equal(allRowsSelected([a, b], [b]), false);
  assert.equal(allRowsSelected([a, b], [b, a]), true);
  assert.equal(allRowsSelected([], []), false);
});

test('a non-navigable row press runs its first group action; rows without one do nothing', () => {
  const columns = [
    { metadata: { id: 'name', dataType: 'string' } },
    { metadata: { id: 'ops', dataType: 'actionGroup' } },
  ];
  assert.equal(firstRowAction(columns, { name: 'x', ops: { actions: [{ methodNameInCrud: 'checkIn' }, { methodNameInCrud: 'b' }] } }), 'action-on-row-checkIn');
  assert.equal(firstRowAction(columns, { name: 'x', ops: { actions: [] } }), '');
  assert.equal(firstRowAction([{}], {}), '');
});

test('column definitions: the row-action columns are not cells; display columns keep their own press only on navigable rows', () => {
  const columns = [
    { metadata: { id: 'name', label: 'Name', sortable: true, valueLabels: { A: 'Aa' } } },
    { id: 'status', label: 'Status' },
    { metadata: { id: 'open', dataType: 'action', label: 'Open' } },
    { metadata: { id: 'edit', label: 'Edit', stereotype: 'button', actionId: 'editRow', editable: true } },
  ];
  const plain = columnDefsOf(columns, undefined);
  assert.deepEqual(plain.map((c) => c.fieldId), ['name', 'status', 'edit']);
  assert.equal(plain[0].sortable, true);
  assert.deepEqual(plain[0].valueLabels, { A: 'Aa' });
  assert.equal(plain[1].label, 'Status');
  assert.equal(plain[2].display, false);
  assert.equal(plain[2].editable, true);
  assert.equal(plain[2].cellAction, 'editRow');
  const navigable = columnDefsOf(columns, { kind: 'action', actionId: 'view' });
  assert.equal(navigable[2].display, true);
  assert.equal(navigable[0].display, false);
});

test('a status cell is painted by its column tones, or by the status object it carries', () => {
  const col = { dataType: 'status', tones: { Available: 'success', OutOfStock: 'danger' } };
  assert.equal(cellTone('Available', col), 'success');
  assert.equal(cellTone('OutOfStock', col), 'danger');
  assert.equal(cellTone('Other', col), 'neutral', 'an unmapped status value is still a status');
  assert.equal(cellTone({ type: 'WARNING', message: 'Low' }, { dataType: '', tones: null }), 'warning');
  assert.equal(cellTone('x', { dataType: 'string', tones: null }), null);
  assert.equal(cellTone(null, col), null);
});

test('a list row: first column headlines, statuses and true booleans become chips, the rest is supporting text', () => {
  const cols = [
    { fieldId: 'id', label: 'Id', dataType: 'string', stereotype: '', valueLabels: null, tones: null },
    { fieldId: 'name', label: 'Name', dataType: 'string', stereotype: '', valueLabels: null, tones: null },
    { fieldId: 'certified', label: 'Certified', dataType: 'bool', stereotype: '', valueLabels: null, tones: null },
    { fieldId: 'status', label: 'Status', dataType: 'status', stereotype: '', valueLabels: { OutOfStock: 'Out of stock' }, tones: { OutOfStock: 'danger' } },
    { fieldId: 'price', label: 'Price', dataType: 'number', stereotype: '', valueLabels: null, tones: null },
  ];
  const text = (v: unknown, c: { valueLabels?: Record<string, string> | null }) => (v == null ? '' : c.valueLabels?.[String(v)] ?? String(v));
  assert.deepEqual(listRowModel({ id: '0006', name: 'Producto 6', certified: true, status: 'OutOfStock', price: 30 }, cols, text), {
    headline: '0006',
    supporting: 'Producto 6 · 30',
    chips: [{ label: 'Certified', tone: 'neutral' }, { label: 'Out of stock', tone: 'danger' }],
  });
  assert.deepEqual(listRowModel({ id: '1', name: 'N', certified: false, status: null, price: 1 }, cols, text).chips, []);
});

test('a list row: a @Lookup column reads as its label, and as the id when it has none', () => {
  const cols = [
    { fieldId: 'name', label: 'Name', dataType: 'string', stereotype: '', valueLabels: null, tones: null },
    { fieldId: 'teamId', label: 'Team', dataType: 'string', stereotype: '', valueLabels: null, tones: null, labelPath: 'teamId-label' },
  ];
  const text = (v: unknown) => String(v ?? '');
  assert.equal(listRowModel({ name: 'Ana', teamId: 't-2', 'teamId-label': 'Billing' }, cols, text).supporting, 'Billing');
  assert.equal(listRowModel({ name: 'Bo', teamId: 't-9' }, cols, text).supporting, 't-9');
});

test('a list row: a primary first column leads with its picture and its caption', () => {
  const cols = [
    { fieldId: 'name', label: 'Name', dataType: 'string', stereotype: 'primary', valueLabels: null, tones: null, leadingPath: 'image', captionPath: 'homeworldName' },
    { fieldId: 'gender', label: 'Gender', dataType: 'string', stereotype: '', valueLabels: null, tones: null },
  ];
  const text = (v: unknown) => (v == null ? '' : String(v));
  assert.deepEqual(listRowModel({ name: 'Luke', gender: 'male', homeworldName: 'Tatooine', image: 'https://img.example/luke.png' }, cols, text), {
    headline: 'Luke', supporting: 'Tatooine · male', chips: [], leading: 'https://img.example/luke.png',
  });
  // only an http(s) / data:image url is a picture
  assert.equal(listRowModel({ name: 'X', image: 'javascript:alert(1)' }, cols, text).leading, undefined);
});

test('a search with no hits says so and offers to clear it; an empty store says there is nothing', () => {
  const filters = [{ fieldId: 'status' }, { fieldId: 'in', stereotype: 'dateRange' }, { fieldId: 'hotel', readOnly: true }];
  const empty = { page: { content: [] } };
  const of = (state: Record<string, unknown>, locale = 'en', metadata = {}, data: unknown = empty) => emptyStateOf(data, metadata, filters, state, locale);
  assert.deepEqual(of({}), { message: 'No data', clear: null });
  assert.deepEqual(of({ searchText: 'zzz' }), { message: 'Nothing matches your search or filters.', clear: 'Clear search and filters' });
  assert.deepEqual(of({ status: 'OPEN' }, 'es-ES'), { message: 'Nada coincide con la búsqueda o los filtros.', clear: 'Quitar búsqueda y filtros' });
  assert.equal(of({ in_from: '2026-01-01' }).clear, 'Clear search and filters');
  // a read-only filter is the listing's scope, not something the user can clear
  assert.deepEqual(of({ hotel: 'H1', searchText: '', status: [] }), { message: 'No data', clear: null });
  // the listing's own message wins, and the way out stays
  assert.deepEqual(of({ searchText: 'zzz' }, 'en', { emptyStateMessage: 'No bookings' }), { message: 'No bookings', clear: 'Clear search and filters' });
});

test('clearing the conditions keeps the rest of the state', () => {
  const filters = [{ fieldId: 'status' }, { fieldId: 'in', stereotype: 'dateRange' }, { fieldId: 'hotel', readOnly: true }];
  assert.deepEqual(withoutConditions(filters, { searchText: 'zzz', status: 'OPEN', in_from: 'a', in_to: 'b', hotel: 'H1', size: 20 }), { hotel: 'H1', size: 20 });
});

test('an empty listing says what its search answer says (ListingData.emptyStateMessage)', () => {
  const answered = { page: { content: [] }, emptyStateMessage: 'Pick a warehouse on the header' };
  assert.equal(emptyMessageOf(answered, {}), 'Pick a warehouse on the header');
  assert.equal(emptyMessageOf(answered, { emptyStateMessage: 'Nada' }), 'Pick a warehouse on the header');
  assert.equal(emptyMessageOf({ page: { content: [] }, emptyStateMessage: ' ' }, { emptyStateMessage: 'Nada' }), 'Nada');
  assert.equal(emptyMessageOf({ page: { content: [] } }, {}), 'No data');
  assert.equal(emptyMessageOf(null, {}), 'No data');
});

test('a cell is drawn by its icon, its status chip (a rule winning) or its text (toned by a rule)', () => {
  const base = { fieldId: 'state', dataType: 'string', valueLabels: null, tones: null, icons: null, toneWhen: null };
  assert.deepEqual(cellLook({ ...base, icons: { OK: { icon: 'vaadin:check', tone: 'success' } } }, { state: 'OK' }),
    { kind: 'icon', icon: { icon: 'vaadin:check', tone: 'success', label: 'OK' } });
  assert.deepEqual(cellLook({ ...base, tones: { OPEN: 'info' }, toneWhen: [{ expression: 'row.late', tone: 'danger' }] }, { state: 'OPEN', late: true }),
    { kind: 'chip', tone: 'danger' });
  assert.deepEqual(cellLook({ ...base, fieldId: 'amount', toneWhen: [{ expression: 'row.amount < 0', tone: 'danger' }] }, { amount: -1 }),
    { kind: 'text', tone: 'danger' });
  assert.deepEqual(cellLook({ ...base, fieldId: 'amount' }, { amount: 1 }), { kind: 'text', tone: null });
});

test('a row is toned by its rules, else its @RowStatus field', () => {
  assert.equal(rowToneOf({ rowToneWhen: [{ expression: 'row.amount < 0', tone: 'danger' }], rowStatusField: 's' }, { amount: -1, s: 'success' }), 'danger');
  assert.equal(rowToneOf({ rowStatusField: 's' }, { s: 'WARNING' }), 'warning');
  assert.equal(rowToneOf({}, { s: 'WARNING' }), null);
});

test('a span listing blanks the group columns of the rows that do not start a group', () => {
  const rows = [{ ref: 'A', c: 'x', n: 1 }, { ref: 'A', c: 'x', n: 2 }, { ref: 'B', c: 'y', n: 3 }];
  const shown = spanDisplayOf({ groupDisplay: 'span', groupBy: 'ref', groupColumns: ['ref', 'c'] }, rows)!;
  assert.deepEqual(shown.map((s) => s.start), [true, false, true]);
  assert.deepEqual(shown[1]!.shown, { ref: undefined, c: undefined, n: 2 });
  assert.equal(rows[1]!.ref, 'A');
  assert.equal(spanDisplayOf({ groupBy: 'ref' }, rows), null);
});

test('row-action columns are the action / actionGroup / menu ones; a line column carries what the lines module reads', async () => {
  const { actionColumnIdsOf, lineColumnOf } = await import('./crudListing.ts');
  assert.deepEqual(
    actionColumnIdsOf([
      { metadata: { id: 'name', dataType: 'string' } },
      { metadata: { id: 'actions', dataType: 'actionGroup' } },
      { metadata: { id: 'more', dataType: 'menu' } },
      { metadata: { id: 'go', dataType: 'action' } },
      { metadata: { dataType: 'action' } },
      {},
    ]),
    ['actions', 'more', 'go'],
  );
  assert.deepEqual(
    lineColumnOf({ fieldId: 'name', label: 'Name', valueLabels: { a: 'A' }, line: 2 } as never),
    { id: 'name', label: 'Name', valueLabels: { a: 'A' }, line: 2 },
  );
});
