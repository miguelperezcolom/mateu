// Record editing across levels (design/backoffice-components.md A2/A5): the pure rules, then the
// view controller keeping them (bound Apply, `_islands` on the host's Save). The controller's two
// platform edges are stubbed like in MateuViewController.test.ts.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';
import {
  boundStateEntries, boundStatePathOf, holdsIsland, isBoundOverlayAction, isLazyTab, islandsToPost,
  runBoundOverlayAction, tabPanelDrawn, withBoundState, withHostSaveIslands, type HostSaveIsland,
} from './recordEditing.ts';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);
mock.module('react-native', { namedExports: { Platform: { OS: 'ios' }, AccessibilityInfo: { announceForAccessibility: () => {}, announceForAccessibilityWithOptions: () => {} }, Share: {}, Linking: {} } });
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => {} } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');

type Json = Record<string, any>;

test('bound overlay actions and paths', () => {
  assert.ok(isBoundOverlayAction('bound-apply'));
  assert.ok(isBoundOverlayAction('bound-cancel'));
  assert.ok(!isBoundOverlayAction('save'));
  assert.ok(!isBoundOverlayAction(undefined));
  assert.equal(boundStatePathOf({ metadata: { type: 'Dialog', boundStatePath: 'prices-roomRates' } }), 'prices-roomRates');
  assert.equal(boundStatePathOf({ metadata: { type: 'Drawer' } }), '');
  assert.equal(boundStatePathOf(null), '');
});

test('Apply writes the content form under the path, leaving out its markers', () => {
  assert.deepEqual(
    boundStateEntries('prices-roomRates', { rate: 10, rows: [{ a: 1 }], _embeddedMediator: true, _route: '/x' }),
    { 'prices-roomRates-rate': 10, 'prices-roomRates-rows': [{ a: 1 }] },
  );
  assert.deepEqual(boundStateEntries('', { a: 1 }), {});
  // a nested object at the path follows the dash keys
  const host = { name: 'H', prices: { x: 1 }, 'prices-y': 2 };
  assert.deepEqual(withBoundState(host, 'prices', { y: 3, _k: 1 }), { name: 'H', prices: { x: 1, y: 3 }, 'prices-y': 3 });
  assert.deepEqual(withBoundState({ a: 1 }, 'p', { b: 2 }), { a: 1, 'p-b': 2 });
});

const island = (key: string, loaded: boolean, state: Json, inner: HostSaveIsland[] = []): HostSaveIsland => ({
  hostSaveKey: () => key, islandLoaded: () => loaded, islandState: () => state, islandViews: inner,
});

test('the host posts every loaded island taking part in its save, looking through the others', () => {
  const islands = [
    island('allotment', true, { _hostSave: 'allotment', rooms: 3 }),
    island('conditions-allotment', false, { _hostSave: 'conditions-allotment' }), // never opened
    island('', true, { x: 1 }, [island('notes', true, { _hostSave: 'notes', text: 'hi' })]),
    island('profile', true, { _hostSave: 'profile' }, [island('deep', true, { _hostSave: 'deep' })]),
  ];
  assert.deepEqual(islandsToPost(islands), {
    allotment: { _hostSave: 'allotment', rooms: 3 },
    notes: { _hostSave: 'notes', text: 'hi' },
    profile: { _hostSave: 'profile' },
  });
  assert.deepEqual(withHostSaveIslands({ a: 1 }, []), { a: 1 });
  assert.deepEqual(withHostSaveIslands({ a: 1 }, [island('k', true, { v: 2 })]), { a: 1, _islands: { k: { v: 2 } } });
});

test('a lazy tab is drawn once shown, then kept; an island-holding tab is kept once shown', () => {
  const lazy = { metadata: { type: 'Tab', lazy: true }, children: [] };
  const plain = { metadata: { type: 'Tab' }, children: [{ type: 'ClientSide', metadata: { type: 'Text' } }] };
  const withIsland = { metadata: { type: 'Tab' }, children: [{ type: 'ClientSide', metadata: { type: 'Card' }, children: [{ type: 'ServerSide' }] }] };
  assert.ok(isLazyTab(lazy));
  assert.ok(!isLazyTab(plain));
  assert.ok(holdsIsland(withIsland));
  assert.ok(!holdsIsland(plain));
  const none = new Set<number>();
  assert.ok(tabPanelDrawn(lazy, 1, 1, none));
  assert.ok(!tabPanelDrawn(lazy, 1, 0, none));
  assert.ok(tabPanelDrawn(lazy, 1, 0, new Set([1])));
  // a design system mounting every panel: only the lazy one waits
  assert.ok(!tabPanelDrawn(lazy, 1, 0, none, true));
  assert.ok(tabPanelDrawn(plain, 1, 0, none, true));
  // one drawing only the selected panel: an island-holding tab stays once shown, a plain one does not
  assert.ok(!tabPanelDrawn(plain, 1, 0, new Set([1])));
  assert.ok(tabPanelDrawn(withIsland, 1, 0, new Set([1])));
  assert.ok(!tabPanelDrawn(withIsland, 1, 0, none));
});

function harness() {
  const session = new MateuSession('http://srv', 'sid');
  const calls: Json[] = [];
  (session as any).api = {
    baseUrl: 'http://srv',
    runAction: (rq: Json) => { calls.push(JSON.parse(JSON.stringify(rq))); return Promise.resolve({}); },
    navigate: () => Promise.resolve({}),
  };
  session.notify = () => {};
  return { session, calls };
}

const form = (id: string, sst: string, initialData: Json, actions: Json[] = []): Json => ({
  type: 'ServerSide', id, route: '/hotels/1', serverSideType: sst, initialData, actions,
  children: [{ type: 'ClientSide', metadata: { type: 'Form' } }],
});

test("the host's Save posts its loaded host-save islands under _islands; another action does not", async () => {
  const { session, calls } = harness();
  const host = new MateuViewController(session);
  host.mountServerSide(form('host', 'app.Hotel', { name: 'H' }, [{ id: 'save', validationRequired: true }, { id: 'refresh' }]));
  const level = new MateuViewController(session);
  level.hostView = host;
  host.islandViews.add(level);
  level.mountServerSide(form('lvl', 'app.Allotment', { _hostSave: 'allotment', _level: true, rooms: 2 }));
  level.putState('rooms', 5);
  const unopened = new MateuViewController(session); // a lazy island never shown: nothing drawn
  host.islandViews.add(unopened);

  await host.runAction('refresh');
  assert.equal(calls[0].componentState._islands, undefined);
  await host.runAction('save');
  assert.deepEqual(calls[1].componentState, { name: 'H', _islands: { allotment: { _hostSave: 'allotment', _level: true, rooms: 5 } } });
});

test("an edit inside a host-save island is the page's unsaved change", () => {
  const { session } = harness();
  const host = new MateuViewController(session);
  host.mountServerSide(form('host', 'app.Hotel', {}));
  const level = new MateuViewController(session);
  level.hostView = host;
  host.islandViews.add(level);
  level.mountServerSide(form('lvl', 'app.Allotment', { _hostSave: 'allotment' }));
  assert.equal(session.anyUnsavedChanges(), false);
  level.putState('rooms', 1);
  assert.equal(host.dirty, true);
  assert.equal(session.anyUnsavedChanges(), true);
});

test('bound Apply writes the content into the opener and closes; Cancel only closes; neither is sent', async () => {
  const { session, calls } = harness();
  const host = new MateuViewController(session);
  host.mountServerSide(form('host', 'app.Hotel', { name: 'H', 'prices-roomRates-rate': 1 }));
  const content = new MateuViewController(session);
  content.mountServerSide(form('dlg', 'app.RoomRates', { rate: 1, _embeddedMediator: true }));
  content.putState('rate', 9);
  const overlay = { component: { type: 'ClientSide', metadata: { type: 'Dialog', boundStatePath: 'prices-roomRates' } }, opener: { controller: host } };
  let stack = [overlay];
  session.boundOverlayAction = (actionId) => runBoundOverlayAction(actionId, stack.at(-1), content, () => { stack = stack.slice(0, -1); });

  // the footer runs on the opener (the overlay hosts draw it against it)
  assert.equal(await host.runAction('bound-apply'), true);
  assert.equal(stack.length, 0);
  assert.equal(host.currentComponentState['prices-roomRates-rate'], 9);
  assert.equal(host.currentComponentState['prices-roomRates-_embeddedMediator'], undefined);
  assert.equal(host.dirty, true);
  assert.equal(calls.length, 0);

  stack = [overlay];
  content.putState('rate', 42);
  assert.equal(await host.runAction('bound-cancel'), true);
  assert.equal(stack.length, 0);
  assert.equal(host.currentComponentState['prices-roomRates-rate'], 9);
  // no bound overlay open: still never sent
  assert.equal(await host.runAction('bound-apply'), false);
  assert.equal(calls.length, 0);
});

test('an overlay that is not bound leaves its footer actions alone', () => {
  let closed = false;
  assert.equal(runBoundOverlayAction('bound-apply', { component: { metadata: { type: 'Dialog' } } }, null, () => { closed = true; }), false);
  assert.equal(runBoundOverlayAction('save', { component: { metadata: { boundStatePath: 'p' } } }, null, () => { closed = true; }), false);
  assert.equal(runBoundOverlayAction('bound-apply', undefined, null, () => { closed = true; }), false);
  assert.equal(closed, false);
});
