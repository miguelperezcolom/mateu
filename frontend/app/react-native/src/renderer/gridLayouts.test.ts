import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GridLayoutStore, RN_GRID_LAYOUTS, activeGridLayoutOf, gridLayoutChoicesOf, gridLayoutForView, gridLayoutName, gridLayoutOfView, gridLayoutTexts,
} from './gridLayouts.ts';
import { GRID_LAYOUT_KEY, conditionsOf, layoutOf, layoutValuesOf, reconcileView } from './savedViews.ts';
import { clearListingPrefsOf, listingScopeOf } from './persistedScopes.ts';
import type { KeyValueStore } from '../core/sessionId.ts';

const memoryKv = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => { data.set(k, v); },
    remove: async (k) => { data.delete(k); },
  };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

test('the choices: the layouts RN draws among those offered, in order, with the default', () => {
  assert.deepEqual([...RN_GRID_LAYOUTS], ['table', 'list', 'cards', 'masterDetail']);
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] }), { offered: ['table', 'list', 'cards'], wireDefault: 'table' });
  // tree / auto are never offered, duplicates once, `card` is cards
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'list', gridLayouts: ['list', 'tree', 'auto', 'card', 'list'] }).offered, ['list', 'cards']);
  // fewer than two left: no switcher, the declared layout stays
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'cards', gridLayouts: ['cards', 'tree'] }), { offered: [], wireDefault: 'cards' });
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'masterDetail'] }, ['list', 'cards']).offered, []);
  assert.equal(gridLayoutChoicesOf({ gridLayouts: ['cards', 'table'] }).wireDefault, 'table');
  assert.equal(gridLayoutChoicesOf({ gridLayouts: ['cards', 'list'] }).wireDefault, 'cards');
});

test('the active layout: the remembered choice while still offered, else the default', () => {
  const choices = gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] });
  assert.equal(activeGridLayoutOf(choices, undefined), 'table');
  assert.equal(activeGridLayoutOf(choices, 'cards'), 'cards');
  assert.equal(activeGridLayoutOf(choices, 'masterDetail'), 'table');
});

test('the choice is remembered per route + listing and survives a restart (one key per UI)', async () => {
  const kv = memoryKv();
  const store = new GridLayoutStore();
  await store.attach(kv, 'https://a.example');
  const scope = listingScopeOf('/products', 'crud');
  store.set(scope, 'cards', 'table');
  await flush();
  assert.deepEqual(JSON.parse(kv.data.get('mateu-grid-layouts:https://a.example') ?? '{}'), { 'products#crud': 'cards' });
  const next = new GridLayoutStore();
  await next.attach(kv, 'https://a.example');
  assert.equal(next.get(scope), 'cards');
  assert.equal(next.get(listingScopeOf('/products', 'other')), undefined);
  // back to the default forgets it
  next.set(scope, 'table', 'table');
  await flush();
  assert.equal(next.get(scope), undefined);
  assert.equal(kv.data.has('mateu-grid-layouts:https://a.example'), false);
  // a UI removed from the hub forgets its result views too
  next.set(scope, 'list', 'table');
  await flush();
  await clearListingPrefsOf(kv, 'https://a.example');
  assert.equal(kv.data.size, 0);
});

test('saved views carry `_gridLayout` as a layout key: kept when not the default, never a condition', () => {
  const choices = gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] });
  assert.equal(GRID_LAYOUT_KEY, '_gridLayout');
  assert.deepEqual(layoutValuesOf({ gridLayout: gridLayoutForView(choices, 'cards') }, undefined, choices.wireDefault), { _gridLayout: 'cards' });
  assert.deepEqual(layoutValuesOf({ gridLayout: gridLayoutForView(choices, 'table') }, undefined, choices.wireDefault), {});
  assert.equal(gridLayoutForView(gridLayoutChoicesOf({ gridLayout: 'list' }), 'list'), undefined);
  assert.deepEqual(conditionsOf({ status: 'OPEN', _gridLayout: 'cards' }), { status: 'OPEN' });
  assert.equal(layoutOf({ _gridLayout: 'list' }).gridLayout, 'list');
  // reconciling a view against the listing's columns keeps it (it names no column)
  assert.deepEqual(reconcileView({ name: 'v', values: { _gridLayout: 'cards' } }, [], ['name']), { values: { _gridLayout: 'cards' }, dropped: [] });
  // applying: the offered layout, the default when the view has none, an unknown one dropped
  assert.equal(gridLayoutOfView(choices, 'list'), 'list');
  assert.equal(gridLayoutOfView(choices, undefined), 'table');
  assert.equal(gridLayoutOfView(choices, 'masterDetail'), null);
});

test('the switcher speaks the app language and is a named group of toggle buttons with their state', () => {
  assert.equal(gridLayoutTexts('es-ES').viewAs, 'Ver como');
  assert.equal(gridLayoutName('masterDetail', 'en'), 'Master / detail');
  assert.equal(gridLayoutName('cards', 'de'), 'Karten');
  for (const lang of ['en', 'es', 'fr', 'de', 'pt', 'it']) {
    const t = gridLayoutTexts(lang) as unknown as Record<string, string>;
    for (const k of ['viewAs', 'table', 'list', 'cards', 'masterDetail']) assert.ok(t[k]?.trim(), `${lang}.${k}`);
  }
  const src = readFileSync(new URL('./CrudRenderer.tsx', import.meta.url), 'utf8');
  const switcher = src.slice(src.indexOf('function GridLayoutSwitcher'));
  assert.match(switcher, /role="group" accessibilityLabel=\{gridLayoutTexts\(locale\)\.viewAs\}/);
  assert.match(switcher, /accessibilityRole="togglebutton"/);
  assert.match(switcher, /accessibilityState=\{\{ checked: pressed \}\}/);
  assert.match(switcher, /accessibilityLabel=\{gridLayoutName\(layout, locale\)\}/);
});
