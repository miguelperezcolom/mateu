import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultView, deleteView, listSavedViews, reconcileView, saveView, savedViewsOf, SavedViewsStore, setDefaultView, staleViewText, type SavedView, type SavedViewsServer } from './savedViews.ts';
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
