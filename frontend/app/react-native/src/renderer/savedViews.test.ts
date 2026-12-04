import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionsOf, defaultView, deleteView, layoutOf, layoutValuesOf, listSavedViews, reconcileView, saveView, savedViewsOf, SavedViewsStore, setDefaultView, staleViewText, type SavedView, type SavedViewsServer } from './savedViews.ts';
import { getHiddenColumns, setHiddenColumns } from './columnPrefs.ts';

test('saved views: save, replace by (trimmed) name, ignore empty names and empty snapshots', () => {
  const s = 'listing-a';
  assert.deepEqual(listSavedViews(s), []);
  saveView(s, { name: '  Palma ', values: { city: 'Palma' } });
  saveView(s, { name: 'Big', values: { amount_from: 100 } });
  saveView(s, { name: '', values: { x: 1 } });
  saveView(s, { name: '   ', values: { x: 1 } });
  saveView(s, { name: 'Empty', values: {} });
  assert.deepEqual(listSavedViews(s).map((v) => v.name), ['Palma', 'Big']);
  saveView(s, { name: 'Palma', values: { city: 'Palma', searchText: 'x' } });
  assert.deepEqual(listSavedViews(s).map((v) => v.name), ['Big', 'Palma']);
  assert.deepEqual(listSavedViews(s).find((v) => v.name === 'Palma')?.values, { city: 'Palma', searchText: 'x' });
  // scopes do not leak into each other
  assert.deepEqual(listSavedViews('listing-b'), []);
});

test('saved views: one default per scope, toggled; delete removes it and the empty scope', () => {
  const s = 'listing-c';
  saveView(s, { name: 'A', values: { a: 1 } });
  saveView(s, { name: 'B', values: { b: 1 } });
  assert.equal(defaultView(s), undefined);
  setDefaultView(s, 'A');
  assert.equal(defaultView(s)?.name, 'A');
  setDefaultView(s, 'B');
  assert.equal(defaultView(s)?.name, 'B');
  assert.equal(listSavedViews(s).filter((v) => v.isDefault).length, 1);
  setDefaultView(s, 'B'); // toggle off
  assert.equal(defaultView(s), undefined);
  deleteView(s, 'A');
  assert.deepEqual(listSavedViews(s).map((v) => v.name), ['B']);
  deleteView(s, 'B');
  assert.deepEqual(listSavedViews(s), []);
});

test('column prefs: hidden ids per scope, a copy is stored, empty clears', () => {
  const ids = ['amount'];
  setHiddenColumns('crud-1', ids);
  ids.push('city');
  assert.deepEqual(getHiddenColumns('crud-1'), ['amount']);
  assert.deepEqual(getHiddenColumns('crud-2'), []);
  setHiddenColumns('crud-1', []);
  assert.deepEqual(getHiddenColumns('crud-1'), []);
});

test('kept on the server: fetched once, sent on every change, never on the device', async () => {
  const kept = new Map<string, SavedView[]>();
  const calls: string[] = [];
  const server: SavedViewsServer = async (action, p) => {
    calls.push(action);
    const scope = p.scope as string;
    let views = kept.get(scope) ?? [];
    if (action === 'save') views = [...views.filter((v) => v.name !== p.name), { name: p.name as string, values: p.values as Record<string, unknown> }];
    if (action === 'delete') views = views.filter((v) => v.name !== p.name);
    if (action === 'default') views = views.map((v) => ({ ...v, isDefault: v.name === p.name }));
    kept.set(scope, views);
    return views;
  };
  const store = new SavedViewsStore();
  store.setServer(server);
  let notified = 0;
  store.subscribe(() => { notified++; });
  assert.deepEqual(store.list('/orders'), []);
  await store.whenLoaded('/orders');
  store.save('/orders', { name: 'Open', values: { status: 'OPEN' } });
  await new Promise((r) => setTimeout(r, 0));
  store.setDefault('/orders', 'Open');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(store.defaultView('/orders')?.name, 'Open');
  store.delete('/orders', 'Open');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(store.list('/orders'), []);
  assert.deepEqual(calls, ['list', 'save', 'default', 'delete']);
  assert.ok(notified > 0);
});

test('reconcileView names the conditions the listing lost', () => {
  assert.deepEqual(reconcileView({ name: 'v', values: { searchText: 'x', gone: 1, total_from: 2 } }, ['searchText']),
    { values: { searchText: 'x' }, dropped: ['gone', 'total'] });
  assert.match(staleViewText('es-ES', 'v', ['gone']), /ya no se aplican: gone/);
});

test('savedViewsOf reads the answer or throws the refusal', () => {
  assert.deepEqual(savedViewsOf({ fragments: [{ data: { _savedViews: [] } }] }), []);
  assert.throws(() => savedViewsOf({ messages: [{ variant: 'error', text: 'Give the view a name.' }] }), /Give the view a name/);
});

{
  test('layout travels as reserved keys, only when not the default', () => {
    const values = layoutValuesOf({ sort: [{ fieldId: 'total', direction: 'descending' }], columnOrder: ['total'], hiddenColumns: ['notes'], pageSize: 50 }, 10);
    assert.deepEqual(values, { _sort: ['total:descending'], _columnOrder: ['total'], _hiddenColumns: ['notes'], _pageSize: 50 });
    assert.deepEqual(layoutValuesOf({ pageSize: 10 }, 10), {});
    assert.deepEqual(layoutOf(values).sort, [{ fieldId: 'total', direction: 'descending' }]);
    assert.deepEqual(conditionsOf({ a: 1, ...values }), { a: 1 });
  });

  test('a sort or column the listing lost is dropped and named', () => {
    const r = reconcileView({ name: 'v', values: { a: 1, _sort: ['gone:ascending'], _columnOrder: ['old', 'total'] } }, ['a'], ['a', 'total']);
    assert.deepEqual(r, { values: { a: 1, _columnOrder: ['total'] }, dropped: ['gone', 'old'] });
  });

  test('rename keeps values and star; on the server it is _saved-views-rename', async () => {
    const store = new SavedViewsStore();
    const calls: Array<[string, Record<string, unknown>]> = [];
    store.setServer(async (action, parameters) => {
      calls.push([action, parameters]);
      return action === 'rename' ? [{ name: String(parameters.newName), values: { a: 1 }, isDefault: true }] : [{ name: 'Big', values: { a: 1 }, isDefault: true }];
    });
    await store.load('/o');
    store.rename('/o', 'Big', ' Bigger ');
    assert.deepEqual(store.list('/o').map((v) => v.name), ['Bigger']);
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(calls.at(-1), ['rename', { scope: '/o', name: 'Big', newName: 'Bigger' }]);
  });
}
