// The view controller is plain TypeScript; only its two platform edges (a11y announcements and
// document presentation) reach react-native / expo, so those PACKAGES are replaced here — the real
// a11y.ts and documentEffects.ts run (mocking those modules themselves made node's coverage merge
// report them as uncovered). Needs `--experimental-test-module-mocks`.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);

const announced: string[] = [];
const presented: unknown[] = [];
const liveQueue: (boolean | undefined)[] = [];
mock.module('react-native', {
  namedExports: {
    Platform: { OS: 'ios' },
    AccessibilityInfo: {
      announceForAccessibility: (m: string) => announced.push(m),
      announceForAccessibilityWithOptions: (m: string, o: { queue?: boolean }) => {
        announced.push('live:' + m);
        liveQueue.push(o?.queue);
      },
    },
    // the iOS share sheet: a file it cannot hand to anything rejects
    Share: {
      share: async (content: { title: string }) => {
        if (content.title === 'locked.pdf') throw new Error('no app can open it');
        presented.push(content.title);
      },
    },
    Linking: {},
  },
});
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async (url: string) => { presented.push(url); } } });
class FakeFile {
  uri: string;
  contentUri = '';
  constructor(_dir: string, name: string) { this.uri = `file:///cache/${name}`; }
  create() {}
  write() {}
}
mock.module('expo-file-system', { namedExports: { File: FakeFile, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');
const { headerValues } = await import('./appShellExtras.ts');

type Json = Record<string, any>;
const tick = () => new Promise((r) => setTimeout(r, 0));

function harness(answers: Json[] = []) {
  const session = new MateuSession('http://srv', 'sid');
  const calls: Json[] = [];
  const notes: Json[] = [];
  const queue = [...answers];
  const answer = () => {
    const next = queue.shift() ?? {};
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(next);
  };
  (session as any).api = {
    baseUrl: 'http://srv',
    initialLoad: (route: string) => { calls.push({ kind: 'initialLoad', route }); return answer(); },
    navigate: (route: string, consumedRoute: string, sst: string, _appState?: Json, componentState?: Json) => {
      calls.push({ kind: 'navigate', route, consumedRoute, sst, componentState });
      return answer();
    },
    runAction: (rq: Json) => { calls.push({ kind: 'action', ...rq, componentState: { ...rq.componentState } }); return answer(); },
  };
  session.notify = (title, text, variant, options) => notes.push({ title, text, variant, options });
  const c = new MateuViewController(session);
  const renders: Json[] = [];
  c.onRender = (v) => renders.push(v);
  return { session, c, calls, notes, renders };
}

const ssc = (extra: Json = {}, children: Json[] = [{ type: 'ClientSide', metadata: { type: 'Form' } }]): Json => ({
  type: 'ServerSide',
  id: 'cmp1',
  route: '/orders',
  serverSideType: 'app.Orders',
  children,
  ...extra,
});
const fragment = (component: Json, state: Json = {}, data?: unknown) => ({ fragments: [{ targetComponentId: 'ux_main', action: 'Replace', component, state, data }] });

test('initialLoad renders a ServerSide fragment: state = initialData overlaid with the fragment state', async () => {
  const { c, calls, renders } = harness([fragment(ssc({ initialData: { a: 1, b: 2 } }), { b: 3 })]);
  await c.initialLoad('/orders');
  assert.deepEqual(calls[0], { kind: 'initialLoad', route: '/orders' });
  const last = renders.at(-1)!;
  assert.equal(last.loading, false);
  assert.deepEqual(last.state, { a: 1, b: 3 });
  assert.equal(c.currentComponentId, 'cmp1');
  assert.equal(c.currentServerSideType, 'app.Orders');
});

test('a failed load shows the error instead of a blank screen', async () => {
  const { c, renders } = harness([new Error('HTTP 500')]);
  await c.initialLoad('/x');
  assert.equal(renders.at(-1)!.error, 'HTTP 500');
  assert.equal(renders.at(-1)!.loading, false);
});

test('actions send the live state to the component that owns them; unowned ones bubble to the navigated orchestrator', async () => {
  const { c, calls } = harness([
    fragment(ssc({ serverSideType: 'app.Detail', actions: [{ id: 'save' }] })),
    {},
    {},
  ]);
  await c.navigate('/orders/1', '/orders', 'app.OrdersCrud');
  c.putState('name', 'Ana');
  await c.runAction('save', { p: 1 });
  const save = calls.find((x) => x.actionId === 'save')!;
  assert.equal(save.serverSideType, 'app.Detail');
  assert.deepEqual(save.componentState, { name: 'Ana' });
  assert.deepEqual(save.parameters, { p: 1 });
  await c.runAction('edit');
  assert.equal(calls.find((x) => x.actionId === 'edit')!.serverSideType, 'app.OrdersCrud');
});

test('validation: a required action with failing conditions is NOT sent, errors are shown and spoken', async () => {
  const { c, calls, notes } = harness([
    fragment(ssc({
      actions: [{ id: 'save', validationRequired: true }],
      validations: [
        { fieldId: 'name', condition: "state['name']", message: 'Required' },
        { fieldId: 'age', condition: 'state.age >= 18', message: 'Adults only' },
      ],
    })),
    {},
  ]);
  await c.initialLoad('/orders');
  announced.length = 0;
  c.putState('age', 12);
  await c.runAction('save');
  assert.equal(calls.filter((x) => x.actionId === 'save').length, 0);
  assert.deepEqual(c.fieldErrors, { name: 'Required', age: 'Adults only' });
  assert.equal(notes.at(-1)!.variant, 'warning');
  assert.match(announced.at(-1)!, /There are validation errors/);
  assert.doesNotMatch(announced.at(-1)!, /age:/); // a field's id means nothing to whoever is filling it in
  c.putState('name', 'Ana');
  c.putState('age', 30);
  await c.runAction('save');
  assert.equal(calls.filter((x) => x.actionId === 'save').length, 1);
  assert.deepEqual(c.fieldErrors, {});
});

test('bulk actions need a selection: nothing is sent and the user is told', async () => {
  const { c, calls, notes } = harness([fragment(ssc({ actions: [{ id: 'archive', rowsSelectedRequired: true }] })), {}]);
  await c.initialLoad('/orders');
  await c.runAction('archive');
  assert.equal(calls.filter((x) => x.actionId === 'archive').length, 0);
  assert.equal(notes.at(-1)!.text, 'You first need to select some rows');
  c.currentComponentState['crud_selected_items'] = [{ id: 1 }];
  await c.runAction('archive');
  assert.equal(calls.filter((x) => x.actionId === 'archive').length, 1);
});

test('client rules: conditional attributes and computed state react to edits', async () => {
  const { c, renders } = harness([fragment(ssc({
    rules: [
      { filter: 'state.kind == "company"', action: 'SetAttributeValue', fieldName: 'vat', fieldAttribute: 'hidden', value: false },
      { filter: 'state.kind != "company"', action: 'SetAttributeValue', fieldName: 'vat', fieldAttribute: 'hidden', value: true },
      { filter: '', action: 'SetStateValue', fieldName: 'total', expression: 'state.qty * 2' },
      { filter: 'state.qty > 100', action: 'SetStateValue', fieldName: 'big', value: true, result: 'Stop' },
      { filter: 'true', action: 'SetStateValue', fieldName: 'afterStop', value: 1 },
      { filter: 'state.(', action: 'SetStateValue', fieldName: 'broken', value: 1 },
    ],
    initialData: { kind: 'person', qty: 1 },
  }))]);
  await c.initialLoad('/orders');
  assert.equal(c.fieldAttributes['vat']['hidden'], true);
  assert.equal(c.currentComponentState['total'], 2);
  assert.equal(c.currentComponentState['broken'], undefined);
  const before = renders.length;
  c.putState('kind', 'company');
  assert.equal(c.fieldAttributes['vat']['hidden'], false);
  assert.ok(renders.length > before, 'a rule change re-renders');
  assert.equal(c.currentComponentState['afterStop'], 1);
  c.currentComponentState['afterStop'] = 0;
  c.putState('qty', 200);
  assert.equal(c.currentComponentState['big'], true);
  assert.equal(c.currentComponentState['afterStop'], 0, 'a matching rule with result Stop blocks the later ones');
});

test('dirty tracking: edits mark dirty, MarkAsClean clears, discarding actions ask first', async () => {
  const { c, calls } = harness([fragment(ssc({ confirmOnNavigationIfDirty: true, actions: [{ id: 'cancel-edit' }] })), {}, {}]);
  const changes: boolean[] = [];
  c.onDirtyChanged = (d) => changes.push(d);
  await c.initialLoad('/orders');
  c.putState('x', 1);
  assert.equal(c.dirty, true);
  let asked = 0;
  c.confirmDiscard = async () => { asked++; return false; };
  await c.runAction('cancel-edit');
  assert.equal(asked, 1);
  assert.equal(calls.filter((x) => x.actionId === 'cancel-edit').length, 0, 'refused → not sent');
  c.confirmDiscard = async () => true;
  await c.runAction('cancel-edit');
  assert.equal(calls.filter((x) => x.actionId === 'cancel-edit').length, 1);
  assert.equal(c.dirty, false);
  c.applyIncrement({ commands: [{ type: 'MarkAsDirty' }] });
  assert.equal(c.dirty, true);
  c.applyIncrement({ commands: [{ type: 'MarkAsClean' }] });
  assert.deepEqual(changes, [true, false, true, false]);
});

test('the Focus command asks for the focus of its field; one without a field does nothing', async () => {
  const { c } = harness([fragment(ssc())]);
  await c.initialLoad('/orders');
  c.applyIncrement({ commands: [{ type: 'Focus', data: null }] });
  assert.equal(c.focusAsked, false);
  c.applyIncrement({ commands: [{ type: 'Focus', data: 'amount' }] });
  assert.equal(c.focusAsked, true);
});

test('messages: toasts with duration and an Undo that runs the reverse action', async () => {
  const { c, calls, notes } = harness([{}]);
  c.applyIncrement({
    messages: [
      { text: '' },
      { title: 'Saved', text: 'Order saved', variant: 'info', duration: 2000, undoActionId: 'restore', undoParameters: { id: 7 } },
    ],
  });
  assert.equal(notes.length, 1);
  assert.equal(notes[0].title, 'Saved');
  assert.equal(notes[0].options.duration, 2000);
  assert.equal(notes[0].options.undo.label, 'Undo');
  notes[0].options.undo.onPress();
  await tick();
  assert.deepEqual(calls.at(-1)!.parameters, { id: 7 });
  assert.equal(calls.at(-1)!.actionId, 'restore');
});

test('an embedded island shows what its actions answer: messages, sticky errors, undo, a failed action', async () => {
  const { c, notes } = harness([
    { messages: [{ text: 'Junior suite held', variant: 'success' }] },
    { messages: [{ text: 'That user name is taken', variant: 'error', persistence: 'sticky' }] },
    new Error('HTTP 503'),
  ]);
  c.windowless = true;
  await c.runAction('hold');
  await c.runAction('save');
  await c.runAction('x');
  assert.deepEqual(notes.map((n) => n.text), ['Junior suite held', 'That user name is taken', notes[2].text]);
  assert.equal(notes[1].options.sticky, true);
  assert.equal(notes[2].variant, 'error');
  // only a trigger's (silent) failure stays quiet
  await c.runAction('poll', undefined, true);
  assert.equal(notes.length, 3);
});

test('an embedded view never names the window, and says its chrome on every request', async () => {
  const { c, session, calls } = harness([{ commands: [{ type: 'SetWindowTitle', data: 'Address' }] }, {}]);
  const titles: string[] = [];
  session.setTitle = (t) => titles.push(t);
  c.windowless = true;
  c.embeddedChrome = 'COMPACT';
  await c.runAction('edit');
  await c.navigate('/x', '', '');
  assert.deepEqual(titles, []);
  assert.equal(calls[0].embeddedChrome, 'COMPACT');
});

test('the screen tells its host each title it gives itself (the back bar names a record, not its key)', async () => {
  const { c } = harness([{ commands: [{ type: 'SetWindowTitle', data: 'Pressure 1.5 bar' }] }]);
  const told: string[] = [];
  c.onTitle = (t) => told.push(t);
  await c.runAction('save');
  assert.deepEqual(told, ['Pressure 1.5 bar']);
  assert.equal(c.shownTitle, 'Pressure 1.5 bar');
});

test('a failed action toasts unless it is a silent trigger', async () => {
  const { c, notes } = harness([new Error('HTTP 503'), new Error('HTTP 503')]);
  await c.runAction('go', undefined, true);
  assert.equal(notes.length, 0);
  await c.runAction('go');
  // in plain words, with a Retry (a 5xx may pass)
  assert.equal(notes[0].text, 'The server could not complete the request (error 503). Please try again.');
  assert.equal(notes[0].options.actions[0].label, 'Retry');
  assert.equal(notes[0].variant, 'error');
});

test('commands: window title is set and announced, navigation opens a view, events reach subscribers stamped with the emitter', async () => {
  const { c, session } = harness([fragment(ssc({
    emitsName: 'orders-list',
    triggers: [{ type: 'OnCustomEvent', eventName: 'pax-selected', actionId: 'reload', source: 'COMPONENT', from: 'guests' }],
  })), {}]);
  const titles: string[] = [];
  const opened: Json[] = [];
  session.setTitle = (t) => titles.push(t);
  session.openView = (t) => opened.push(t as Json);
  const events: Json[] = [];
  session.subscribe('test', 'saved', (p) => events.push(p as Json));
  await c.initialLoad('/orders');
  announced.length = 0;
  c.applyIncrement({ commands: [
    { type: 'SetWindowTitle', data: 'Orders' },
    { type: 'SetWindowTitle', data: '[untranslated]' },
    { type: 'NavigateTo', data: '/orders/7/' },
    { type: 'DispatchEvent', data: { eventName: 'saved', payload: { id: 1 } } },
    { type: 'DispatchEvent', data: { eventName: 'saved', payload: [1] } },
  ] });
  assert.deepEqual(titles, ['Orders']);
  assert.deepEqual(announced, ['Orders']);
  assert.equal(opened[0].route, '/orders/7/');
  assert.equal(opened[0].label, ''); // a route is no title: the screen shows its own
  assert.deepEqual(events, [{ id: 1, __source: 'orders-list' }, [1]]);
});

test('@SubscribeTo COMPONENT scope only reacts to events from the named emitter', async () => {
  const { c, session, calls } = harness([fragment(ssc({
    triggers: [{ type: 'OnCustomEvent', eventName: 'pax-selected', actionId: 'reloadPax', source: 'COMPONENT', from: 'guests' }],
  })), {}, {}]);
  await c.initialLoad('/orders');
  // the bus says whether anyone took the event (the chat's render-screen falls back to the shell)
  assert.equal(session.dispatchEvent('pax-selected', { __source: 'other', i: 1 }), false);
  assert.equal(session.dispatchEvent('nobody-listens', {}), false);
  await tick();
  assert.equal(calls.filter((x) => x.actionId === 'reloadPax').length, 0);
  assert.equal(session.dispatchEvent('pax-selected', { __source: 'guests', i: 2 }), true);
  await tick();
  const sent = calls.find((x) => x.actionId === 'reloadPax')!;
  assert.deepEqual(sent.parameters, { __source: 'guests', i: 2 });
});

test('CloseModal closes the top overlay and emits the close event; overlays open over the page', async () => {
  const { c, session } = harness([fragment(ssc())]);
  await c.initialLoad('/orders');
  let closed = 0;
  const overlays: Json[] = [];
  session.closeTopOverlay = () => { closed++; };
  session.openOverlay = (component, state, data, opener) => overlays.push({ component, opener } as Json);
  const events: unknown[] = [];
  session.subscribe('t', 'contact-saved', (p) => events.push(p));
  c.applyIncrement({ commands: [{ type: 'CloseModal', data: { eventName: 'contact-saved', payload: { ok: true } } }] });
  assert.equal(closed, 1);
  assert.equal(events.length, 1);
  c.applyIncrement({ fragments: [{ action: 'Add', component: { type: 'ClientSide', metadata: { type: 'Drawer' } } }] });
  assert.equal(overlays.length, 1);
  assert.equal(overlays[0].opener.serverSideType, 'app.Orders');
});

test('documents: DownloadFile is presented; a failure is told to the user; Print is announced, not dropped', async () => {
  const { c, notes } = harness();
  announced.length = 0;
  c.applyIncrement({ commands: [{ type: 'DownloadFile', data: { filename: 'a.pdf', base64Content: 'aGk=' } }, { type: 'Print' }, { type: 'Announce', data: { text: 'Done' } }] });
  await tick();
  assert.deepEqual(presented.at(-1), 'a.pdf');
  assert.deepEqual(announced, ['live:Printing is not available in the mobile app', 'live:Done']);
  c.applyIncrement({ commands: [{ type: 'DownloadFile', data: { filename: 'locked.pdf', base64Content: 'aGk=' } }] });
  await tick();
  assert.equal(notes.at(-1)!.text, 'no app can open it');
});

test('data-only fragments go to field handlers first, else the component handler', async () => {
  const { c } = harness();
  const field: unknown[] = [];
  const crud: unknown[] = [];
  c.registerFieldDataHandler('customer', (d) => field.push(d));
  c.registerDataHandler('crud', (d) => crud.push(d));
  c.applyIncrement({ fragments: [{ targetComponentId: 'x', data: { customer: { content: [1] } } }] });
  c.applyIncrement({ fragments: [{ targetComponentId: 'x', data: { page: { content: [] } } }] });
  assert.deepEqual(field, [{ content: [1] }]);
  assert.deepEqual(crud, [{ page: { content: [] } }]);
  c.unregisterFieldDataHandler('customer');
  c.applyIncrement({ fragments: [{ data: { customer: 1 } }] });
  assert.equal(crud.length, 2);
});

test('state-only fragments: a crud _route navigates (detail via opener), a plain one merges and re-renders', async () => {
  const { c, calls, renders } = harness([fragment(ssc()), {}]);
  await c.initialLoad('/orders');
  const opened: Json[] = [];
  c.detailOpener = (t) => opened.push(t as Json);
  c.applyIncrement({ fragments: [{ state: { _route: '/new', _componentRoute: '/orders' } }] });
  assert.equal(opened[0].route, '/orders/new');
  assert.equal(opened[0].label, 'New');
  c.detailOpener = null;
  c.applyIncrement({ fragments: [{ state: { _route: '/7', _componentRoute: '/orders' } }] });
  await tick();
  assert.equal(calls.at(-1)!.kind, 'navigate');
  assert.equal(calls.at(-1)!.route, '/orders/7');
  const n = renders.length;
  c.applyIncrement({ fragments: [{ state: { total: 9 } }] });
  assert.equal(c.currentComponentState['total'], 9);
  assert.equal(renders.length, n + 1);
});

test('banners: a bare return replaces, append accumulates; app state merges into the session', async () => {
  const { c, session } = harness();
  c.applyIncrement({ banners: [{ title: 'a' }] });
  c.applyIncrement({ banners: [{ title: 'b' }] });
  assert.deepEqual(c.actionBanners.map((b) => b.title), ['b']);
  c.applyIncrement({ banners: [{ title: 'c' }], appendBanners: true, appState: { hotel: 'H1' } });
  assert.deepEqual(c.actionBanners.map((b) => b.title), ['b', 'c']);
  assert.equal(session.appState['hotel'], 'H1');
});

test('OnLoad search is seeded with default paging state; a ServerSide with no children loads in the background', async () => {
  const { c, calls } = harness([
    fragment(ssc({ triggers: [{ type: 'OnLoad', actionId: 'search' }] })),
    {},
    fragment({ type: 'ServerSide', id: 'inner', route: '/inner', serverSideType: 'app.Inner', children: [] }),
    fragment(ssc({ id: 'inner2' })),
  ]);
  await c.initialLoad('/orders');
  await tick();
  const search = calls.find((x) => x.actionId === 'search')!;
  assert.deepEqual(search.componentState, { page: 0, size: 10, sort: [], searchText: '' });
  await c.initialLoad('/x');
  await tick();
  const bg = calls.find((x) => x.route === '/inner')!;
  assert.equal(bg.actionId, '');
  assert.equal(bg.serverSideType, 'app.Inner');
  assert.equal(c.currentComponentId, 'inner2');
});

test('an App shell answer hops to its home route (bounded, so a misresolving backend cannot loop)', async () => {
  const app = { type: 'ClientSide', metadata: { type: 'App', homeRoute: '/home', homeServerSideType: 'app.Home' } };
  const { c, calls } = harness([fragment(app), fragment(app), fragment(app), fragment(app)]);
  await c.initialLoad('/');
  await tick(); await tick(); await tick();
  const navs = calls.filter((x) => x.kind === 'navigate');
  assert.ok(navs.length >= 1 && navs.length <= 2, 'hops are bounded: ' + navs.length);
  assert.equal(navs[0].route, '/home');
});

test('an embedded App keeps its shell extras for the host bar; a header action runs app-level against the app class', async () => {
  const app = {
    type: 'ClientSide',
    metadata: {
      type: 'App', homeRoute: '/home', homeServerSideType: 'app.Home', serverSideType: 'app.Shell', rootRoute: '/fo',
      contextSelectors: [{ fieldName: 'hotel', label: 'Hotel' }],
      contextActions: [{ actionId: 'checkIn', label: 'Check in' }],
      notificationsEnabled: true,
    },
  };
  const { c, calls, session } = harness([fragment(app), fragment(ssc()), { messages: [] }]);
  session.appState['hotel'] = 'PMI';
  await c.initialLoad('/');
  await tick(); await tick();
  assert.equal(c.appExtras?.serverSideType, 'app.Shell');
  assert.deepEqual(c.appExtras?.contextSelectors.map((s) => s.fieldName), ['hotel']);
  assert.equal(c.appExtras?.notificationsEnabled, true);
  await c.runAppExtrasAction('checkIn');
  const run = calls.find((x) => x.actionId === 'checkIn')!;
  assert.equal(run.route, '/fo');
  assert.equal(run.serverSideType, 'app.Shell');
  assert.deepEqual(run.appState, { hotel: 'PMI' });
});

test('an App with no shell extras leaves the view without a bar', async () => {
  const app = { type: 'ClientSide', metadata: { type: 'App', homeRoute: '/home', homeServerSideType: 'app.Home' } };
  const { c } = harness([fragment(app), fragment(ssc())]);
  await c.initialLoad('/');
  await tick(); await tick();
  assert.equal(c.appExtras, null);
});

test('@AutoSave fires the configured action once the user is idle', async () => {
  const { c, calls } = harness([fragment(ssc({ triggers: [{ type: 'AutoSave', actionId: 'saveDraft', debounceMillis: 5 }] })), {}]);
  await c.initialLoad('/orders');
  c.putState('a', 1);
  c.putState('a', 2);
  await new Promise((r) => setTimeout(r, 20));
  const saves = calls.filter((x) => x.actionId === 'saveDraft');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].componentState.a, 2);
  c.dispose();
});

test('declared flows run client-side with no round trip; a RunAction step comes back through the dispatcher', async () => {
  const { c, calls, session } = harness([fragment(ssc({
    actions: [{ id: 'go', commands: [{ type: 'MarkAsDirty' }, { type: 'RunAction', data: { actionId: 'search' } }] }],
  })), {}]);
  await c.initialLoad('/orders');
  const before = calls.length;
  await c.runAction('go');
  await tick();
  const after = calls.slice(before);
  assert.equal(after.filter((x) => x.actionId === 'go').length, 0, 'the flow is not sent to the server');
  assert.equal(after.filter((x) => x.actionId === 'search').length, 1);
  void session;
});

test('a REST action reads the call parameters over the state and says whether it went through (a kanban move)', async () => {
  const realFetch = globalThis.fetch;
  const seen: Json[] = [];
  globalThis.fetch = (async (url: string, init: Json) => {
    seen.push({ url, init });
    if (String(url).includes('/0')) return { ok: false, status: 409, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({}) };
  }) as any;
  try {
    const { c } = harness([fragment(ssc({
      actions: [{ id: 'moveTask', restAction: { source: { url: 'https://api.x/tasks/${state._cardId}', method: 'PUT',
        body: '{"title":"${state.title}","status":"${state._toColumnId}"}' } } }],
    }))]);
    await c.initialLoad('/board');
    const ok = await c.runAction('moveTask', { _cardId: '9', _toColumnId: 'done', title: 'Varnish' });
    assert.equal(ok, true);
    assert.equal(seen[0].url, 'https://api.x/tasks/9');
    assert.equal(seen[0].init.body, '{"title":"Varnish","status":"done"}');
    // the parameters are the call's, not the screen's state
    assert.equal(c.currentComponentState['_cardId'], undefined);
    assert.equal(await c.runAction('moveTask', { _cardId: '0', _toColumnId: 'done' }), false);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('@RestAction runs against the endpoint in the client and merges the result into the state', async () => {
  const realFetch = globalThis.fetch;
  const seen: Json[] = [];
  globalThis.fetch = (async (url: string, init: Json) => {
    seen.push({ url, init });
    if (String(url).includes('fail')) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ result: { city: 'Palma' } }) };
  }) as any;
  try {
    const { c, notes, calls } = harness([fragment(ssc({
      initialData: { id: 'a b' },
      actions: [
        { id: 'lookup', restAction: { source: { url: 'https://api.x/p/${state.id}', method: 'POST', headers: { 'X-Id': '${state.id}' }, body: '{"id":"${state.id}"}' }, resultPath: 'result', successMessage: 'Found ${state.city}' } },
        { id: 'bad', restAction: { source: { url: 'https://api.x/fail' } } },
      ],
    }))]);
    await c.initialLoad('/orders');
    await c.runAction('lookup');
    assert.equal(seen[0].url, 'https://api.x/p/a%20b');
    assert.equal(seen[0].init.method, 'POST');
    assert.equal(seen[0].init.headers['X-Id'], 'a b');
    assert.equal(seen[0].init.body, '{"id":"a b"}');
    assert.equal(c.currentComponentState['city'], 'Palma');
    assert.equal(notes.at(-1)!.text, 'Found Palma');
    await c.runAction('bad');
    // the SERVICE failed, not Mateu's server: said in the web's words, like a proxied failure
    assert.equal(notes.at(-1)!.text, 'Request failed (HTTP 500)');
    assert.equal(calls.filter((x) => x.kind === 'action').length, 0, 'no Mateu round trip');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a @RestAction successRoute navigates after a 2xx (the web rule); without one the screen stays', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => ({ ok: true, status: 200, json: async () => ({ id: '7' }) })) as any;
  try {
    const { c, session } = harness([fragment(ssc({
      actions: [
        { id: 'save', restAction: { source: { url: 'https://api.x/people', method: 'POST' }, resultPath: '', successRoute: 'people/${state.id}' } },
        { id: 'keep', restAction: { source: { url: 'https://api.x/people', method: 'POST' } } },
      ],
    }))]);
    const opened: Json[] = [];
    session.openView = (t) => opened.push(t as Json);
    await c.initialLoad('/form');
    await c.runAction('save');
    assert.equal(opened.at(-1)!.route, 'people/7');
    await c.runAction('keep');
    assert.equal(opened.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a grid edited in its rows: a broken cell refuses the save and is filed under its row and column', async () => {
  const lines = { type: 'ClientSide', metadata: {
    type: 'FormField', fieldId: 'lines', label: 'Lines', dataType: 'array', stereotype: 'grid', inlineEditing: true,
    columns: [{ type: 'ClientSide', metadata: { type: 'GridColumn', id: 'concept', label: 'Concept', editable: true, editorType: 'text' } }],
    attributes: [{ key: 'rowValidations', value: [{ fieldId: 'concept', condition: "state['concept']", message: 'Cannot be empty' }] }],
  } };
  const { c, calls } = harness([
    fragment(ssc({ actions: [{ id: 'save', validationRequired: true }], children: [lines] }),
      { lines: [{ _rowNumber: 'a', concept: 'Minibar' }, { _rowNumber: 'b', concept: '' }, { _rowNumber: 'c', concept: '', _initial: {} }] }),
    {},
  ]);
  await c.initialLoad('/invoices/1');
  await c.runAction('save');
  assert.equal(calls.filter((x) => x.actionId === 'save').length, 0);
  assert.deepEqual(c.fieldErrors, { lines: '2 · Concept: Cannot be empty' });
  assert.deepEqual(c.rowErrors.lines.cells, { b: { concept: 'Cannot be empty' } });
  c.putState('lines', [{ _rowNumber: 'a', concept: 'Minibar' }, { _rowNumber: 'b', concept: 'Tax' }, { _rowNumber: 'c', concept: '', _initial: {} }]);
  await c.runAction('save');
  assert.equal(calls.filter((x) => x.actionId === 'save').length, 1);
  assert.deepEqual(c.rowErrors, {});
});

test('a state echo on the same route that changes values redraws the view (a row the server added)', async () => {
  const { c, renders } = harness([
    fragment(ssc({ actions: [{ id: 'lines_add' }] }), { _route: '', _componentRoute: '/orders', lines: [{ a: 1 }] }),
    { fragments: [{ targetComponentId: 'cmp1', action: 'Replace', component: null,
      state: { _route: '', _componentRoute: '/orders', lines: [{ a: 1 }, { a: null, _initial: {} }] } }] },
  ]);
  await c.initialLoad('/orders');
  const before = renders.length;
  await c.runAction('lines_add');
  assert.ok(renders.length > before);
  assert.equal((renders.at(-1)!.state['lines'] as unknown[]).length, 2);
});

test('proxied sources go through the reserved __restfetch__ action; a failure THROWS (never a silent {})', async () => {
  const { c, calls } = harness([
    { appData: { _restfetch: { rows: [1] } } },
    new Error('down'),
    { appData: { _restfetchError: { status: 404 } } },
  ]);
  assert.deepEqual(await c.fetchViaProxy('options', 'country'), { rows: [1] });
  assert.deepEqual(calls[0].parameters, { _sourceKind: 'options', _sourceId: 'country' });
  assert.equal(calls[0].actionId, '__restfetch__');
  await assert.rejects(c.fetchViaProxy('rows', 'x'), /down/);
  // the endpoint's own failure, reported by the server
  await assert.rejects(c.fetchViaProxy('action', 'delete'), /HTTP 404/);
});

test('a write whose proxied call fails says so — not its success message', async () => {
  const { c, notes } = harness([fragment(ssc({
    actions: [{ id: 'remove', restAction: { source: { url: 'https://api.x/p/1', method: 'DELETE', proxy: true }, successMessage: 'Deleted' } }],
  })), { appData: { _restfetchError: { status: 500 } } }]);
  await c.initialLoad('/orders');
  await c.runAction('remove');
  assert.notEqual(notes.at(-1)!.text, 'Deleted');
  // the SERVICE's failure, in the web's words (handleProxyResult) — not the Mateu server's
  assert.match(notes.at(-1)!.text, /Request failed \(HTTP 500\)/);
});

test('a validation answer naming fields marks them instead of a generic failure (proxied and direct)', async () => {
  const { c, notes } = harness([fragment(ssc({
    actions: [{ id: 'save', restAction: { source: { url: 'https://api.x/p', method: 'POST', proxy: true }, successMessage: 'Saved' } }],
  }), { name: '', email: 'x' }), { appData: { _restfetchError: { status: 400, detail: 'Validation failed', fieldErrors: { name: 'must not be blank', zip: 'bad zip' } } } }]);
  await c.initialLoad('/people/new');
  assert.equal(await c.runAction('save'), false);
  assert.deepEqual(c.fieldErrors, { name: 'must not be blank' });
  assert.equal(notes.at(-1)!.text.includes('zip: bad zip'), true);

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => ({ ok: false, status: 422,
    text: async () => '{"detail":[{"loc":["body","Email"],"msg":"not an email"}]}' })) as any;
  try {
    const direct = harness([fragment(ssc({
      actions: [{ id: 'save', restAction: { source: { url: 'https://api.x/p', method: 'POST' }, successMessage: 'Saved' } }],
    }), { name: 'Luke', email: 'x' })]);
    await direct.c.initialLoad('/people/new');
    assert.equal(await direct.c.runAction('save'), false);
    assert.deepEqual(direct.c.fieldErrors, { email: 'not an email' });
    assert.notEqual(direct.notes.at(-1)!.text, 'Saved');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('forEachSelectedRow: a proxied source loops on the server (one call), a direct one per checked row', async () => {
  const realFetch = globalThis.fetch;
  const seen: string[] = [];
  globalThis.fetch = (async (url: string) => { seen.push(String(url)); return { ok: true, status: 204, json: async () => null }; }) as any;
  try {
    const { c, calls, notes } = harness([fragment(ssc({
      actions: [
        { id: 'delete-proxied', restAction: { forEachSelectedRow: true, source: { url: 'https://api.x/p/${state.id}', method: 'DELETE', proxy: true }, successMessage: 'Deleted' } },
        { id: 'delete-direct', restAction: { forEachSelectedRow: true, source: { url: 'https://api.x/p/${state.id}', method: 'DELETE' }, successMessage: 'Deleted' } },
      ],
    })), { appData: { _restfetch: null } }]);
    await c.initialLoad('/orders');
    await c.runAction('delete-direct');
    assert.equal(notes.at(-1)!.text, 'You first need to select some rows');
    c.currentComponentState['crud_selected_items'] = [{ id: 1, name: 'Luke' }, { id: 2, name: 'Leia' }];
    await c.runAction('delete-direct');
    assert.deepEqual(seen, ['https://api.x/p/1', 'https://api.x/p/2']);
    assert.equal(notes.at(-1)!.text, 'Deleted');
    await c.runAction('delete-proxied');
    const proxied = calls.filter((x) => x.actionId === '__restfetch__');
    assert.equal(proxied.length, 1);
    assert.deepEqual(proxied[0].parameters, { _sourceKind: 'action', _sourceId: 'delete-proxied', _forEachSelectedRow: true });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('mountServerSide (embedded island) renders the node with its initialData', () => {
  const { c, renders } = harness();
  c.mountServerSide(ssc({ route: '/island', serverSideType: 'app.Island', initialData: { k: 1 } }));
  assert.equal(c.currentRoute, '/island');
  assert.deepEqual(renders.at(-1)!.state, { k: 1 });
});

test('mountServerSide keeps the island node\'s own data (a lookup\'s labels)', () => {
  const { c, renders } = harness();
  c.mountServerSide({ ...ssc({ route: '/island', serverSideType: 'app.Island', initialData: { author: 'g2' } }), data: { author: [{ value: 'g2', label: 'Alan Turing' }] } });
  assert.deepEqual(renders.at(-1)!.data, { author: [{ value: 'g2', label: 'Alan Turing' }] });
});

test('validation falls back to the legacy matcher for syntax the parser does not cover', async () => {
  const { c, calls } = harness([fragment(ssc({
    actions: [{ id: 'save', validationRequired: true }],
    validations: [
      { fieldId: 'qty', condition: "state['qty'] >= 3;", message: 'Min 3' },
      { fieldId: 'tags', condition: "state['tags'] #", message: 'Pick one' },
      { fieldId: 'any', condition: 'whatever #' },
    ],
  })), {}]);
  await c.initialLoad('/orders');
  c.putState('qty', '2');
  c.putState('tags', []);
  await c.runAction('save');
  assert.deepEqual(c.fieldErrors, { qty: 'Min 3', tags: 'Pick one' });
  c.putState('qty', 5);
  c.putState('tags', ['a']);
  await c.runAction('save');
  assert.equal(calls.filter((x) => x.actionId === 'save').length, 1);
});

test('a LongTask (sse action) streams: every increment is applied as it arrives', async () => {
  const { c, session, renders } = harness([fragment(ssc({ actions: [{ id: 'importAll', sse: true }] }))]);
  await c.initialLoad('/orders');
  const streamed: Json[] = [];
  (session as any).api.runActionStream = async (rq: Json, onIncrement: (i: unknown) => void) => {
    streamed.push(rq);
    onIncrement({ fragments: [{ state: { progress: 0.5 } }] });
    assert.equal(c.currentComponentState['progress'], 0.5, 'the first step is on screen before the stream ends');
    onIncrement({ fragments: [{ state: { progress: 1, done: true } }] });
  };
  await c.runAction('importAll', { file: 'a.csv' });
  assert.equal(streamed.length, 1);
  assert.equal(streamed[0].actionId, 'importAll');
  assert.deepEqual(streamed[0].parameters, { file: 'a.csv' });
  assert.equal(renders.at(-1)!.state.done, true);
});

test('a LongTask streams Progress commands into the session task center: cancel, retry, result actions', async () => {
  const { c, session, calls } = harness([fragment(ssc({ actions: [{ id: 'importAll', sse: true }] }))]);
  await c.initialLoad('/orders');
  announced.length = 0;
  let streams = 0;
  (session as any).api.runActionStream = async (_rq: Json, onIncrement: (i: unknown) => void) => {
    streams++;
    const base = { taskId: 'task-1', title: 'Import', blocking: false, cancellable: true, retryable: true, state: 'running' };
    onIncrement({ commands: [{ type: 'Progress', data: { ...base, text: 'Starting...', fraction: null } }] });
    assert.equal(session.tasks.get('task-1')!.state, 'running', 'on the task center while the stream runs');
    onIncrement({ commands: [{ type: 'Progress', data: { ...base, text: 'Row 2', done: 2, total: 4, fraction: 0.5 } }] });
    if (streams === 1) {
      onIncrement({ commands: [{ type: 'Progress', data: { ...base, state: 'done', text: 'Imported', fraction: 1, resultActions: [{ label: 'Open report', route: '/reports/1' }] } }] });
    }
    // the second run ends without saying so: the connection dropped
  };
  await c.runAction('importAll', { file: 'a.csv' });
  const task = session.tasks.get('task-1')!;
  assert.equal(task.state, 'done');
  assert.equal(task.text, 'Imported', 'each command is the whole state');
  assert.equal(task.done, null, 'nothing merged from an earlier step');
  assert.equal(session.tasks.list().length, 1, 'upserted, not stacked');
  assert.deepEqual(announced, ['live:Import started', 'live:Import finished: Imported']);

  // Cancel: `_progress-cancel` with the taskId; the answer (cancelled) lands on the task center
  const t2 = session.tasks;
  t2.upsert({ ...task, taskId: 'task-2', state: 'running' }, { cancel: undefined });
  (session as any).api.runAction = (rq: Json) => {
    calls.push({ kind: 'action', ...rq });
    return Promise.resolve({ commands: [{ type: 'Progress', data: { taskId: rq.parameters.taskId, title: 'Import', state: 'cancelled' } }] });
  };
  task.origin.cancel!();
  await tick();
  const cancel = calls.find((x) => x.actionId === '_progress-cancel');
  assert.deepEqual(cancel?.parameters, { taskId: 'task-1' });

  // a stream that ends without the end of its task: the task failed, and Retry runs the action again
  session.tasks.dismiss('task-1');
  await c.runAction('importAll', { file: 'b.csv' });
  const failed = session.tasks.get('task-1')!;
  assert.equal(failed.state, 'failed');
  assert.match(failed.error ?? '', /connection/i);
  failed.origin.retry!();
  await tick();
  assert.equal(streams, 3, 'Retry re-dispatched the same streamed action');
});

test('a LongTask stream that breaks while its task runs is resumed: _progress-tasks, then _progress-resume', async () => {
  const { c, session, calls } = harness([fragment(ssc({ actions: [{ id: 'importAll', sse: true }] }))]);
  await c.initialLoad('/orders');
  const streamed: Json[] = [];
  const base = { taskId: 'task-r', title: 'Import', blocking: false, state: 'running' };
  (session as any).api.runActionStream = async (rq: Json, onIncrement: (i: unknown) => void) => {
    streamed.push(rq);
    if (rq.actionId === 'importAll') {
      onIncrement({ commands: [{ type: 'Progress', data: { ...base, fraction: 0.2 } }] });
      return; // the connection dropped
    }
    onIncrement({ commands: [{ type: 'Progress', data: { ...base, state: 'done', text: 'Imported' } }], messages: [{ text: 'Import finished', persistence: 'inbox', key: 'k1' }] });
  };
  (session as any).api.runAction = (rq: Json) => {
    calls.push({ kind: 'action', ...rq });
    return Promise.resolve(rq.actionId === '_progress-tasks'
      ? { commands: [{ type: 'Progress', data: { ...base, fraction: 0.6, etaSeconds: 40 } }] }
      : {});
  };
  assert.equal(await c.runAction('importAll'), true);
  await tick();
  const asked = calls.find((x) => x.actionId === '_progress-tasks');
  assert.deepEqual(asked?.parameters, { taskIds: ['task-r'] });
  assert.equal(asked?.route, '/orders');
  assert.deepEqual(streamed.map((s) => s.actionId), ['importAll', '_progress-resume']);
  assert.deepEqual(streamed[1].parameters, { taskId: 'task-r' });
  const task = session.tasks.get('task-r')!;
  assert.equal(task.state, 'done', 'the resumed stream told how it ended — not "connection lost"');
  assert.ok(task.origin.retry, 'the screen that started it is still here: Retry stays');
  assert.ok(session.inbox.items().some((i) => i.id === 'k1'), 'the resumed stream\'s inbox message lands in the inbox');
  assert.equal(session.reattach.has('task-r'), false);
});

test('a message offers every action, dedups by key, and an inbox message lands in the session inbox', async () => {
  const { c, notes, calls, session } = harness([{}]);
  c.applyIncrement({
    messages: [{
      variant: 'success', text: '3 rows deleted', persistence: 'inbox', key: 'del-1',
      actions: [{ style: 'undo', actionId: 'restore', parameters: { ids: [1] } }, { label: 'View', route: '/trash' }],
      undoActionId: 'restore', undoParameters: { ids: [1] },
    }],
  });
  const opts = notes.at(-1)!.options;
  assert.deepEqual(opts.actions.map((a: Json) => a.label), ['Undo', 'View'], 'the unlabelled undo is labelled by the renderer');
  assert.equal(opts.key, 'del-1');
  opts.actions[0].onPress();
  await tick();
  assert.deepEqual(calls.at(-1)!.parameters, { ids: [1] });
  assert.equal(calls.at(-1)!.actionId, 'restore');
  const entry = session.inbox.items().find((i) => i.id === 'del-1')!;
  assert.equal(entry.local, true);
  assert.equal(entry.title, '3 rows deleted');
  // an error is sticky, as before
  c.applyIncrement({ messages: [{ variant: 'error', text: 'Nope' }] });
  assert.equal(notes.at(-1)!.options.sticky, true);
});

test('a NotificationsChanged command reaches the session inbox', () => {
  const { c, session } = harness();
  c.applyIncrement({ commands: [{ type: 'NotificationsChanged', data: { notification: { id: 'n9', title: 'Approve PO-9', unread: true } } }] });
  assert.ok(session.inbox.items().find((i) => i.id === 'n9'));
  c.applyIncrement({ commands: [{ type: 'NotificationsChanged', data: { removedId: 'n9' } }] });
  assert.ok(!session.inbox.items().find((i) => i.id === 'n9'));
});

test('a live header value change is announced once; Announce honours assertive', () => {
  const { c } = harness();
  headerValues.seed([{ id: 'businessDate', label: 'Business date', value: '1 Oct' }]);
  announced.length = 0;
  liveQueue.length = 0;
  c.applyIncrement({ commands: [{ type: 'UpdateHeaderValue', data: { id: 'businessDate', value: '2 Oct' } }] });
  c.applyIncrement({ commands: [{ type: 'UpdateHeaderValue', data: { id: 'businessDate', value: '2 Oct' } }] });
  assert.deepEqual(announced, ['live:Business date changed to 2 Oct']);
  c.applyIncrement({ commands: [{ type: 'Announce', data: { text: 'Payment failed', assertive: true } }, { type: 'Announce', data: 'Saved' }] });
  assert.deepEqual(announced.slice(1), ['live:Payment failed', 'live:Saved']);
  assert.deepEqual(liveQueue.slice(1), [false, true]);
  headerValues.reset();
});

test('crud mediator moves on a phone stack: Back to list pops to the listing; the same inner route stays put', async () => {
  const { c, calls } = harness([fragment(ssc()), {}]);
  await c.initialLoad('/orders');
  // open a record in place (no opener yet): the inner route becomes "7"
  c.applyIncrement({ fragments: [{ state: { _route: '/7', _componentRoute: '/orders' } }] });
  await tick();
  assert.equal(calls.at(-1)!.route, '/orders/7');
  const stacked: Json[] = [];
  c.detailOpener = () => assert.fail('a list is never opened as a detail');
  c.stackNavigator = (target, replaceTop) => stacked.push({ ...target, replaceTop });
  c.applyIncrement({ fragments: [{ state: { _route: '', _componentRoute: '/orders' } }] });
  assert.deepEqual(stacked, [{ label: '', route: '/orders', consumedRoute: '/orders', serverSideType: 'app.Orders', replaceTop: false }]);
  // the record answering for itself again ("7" → "7") just merges the state
  const before = calls.length;
  c.applyIncrement({ fragments: [{ state: { _route: '/7/', _componentRoute: '/orders', total: 3 } }] });
  assert.equal(calls.length, before);
  assert.equal(c.currentComponentState['total'], 3);
  c.stackNavigator = null;
  c.detailOpener = null;
});

test('a page with no app shell: the REST sources a response names resolve its refs', async () => {
  const { getRestSource, clearReferencedRestSources, registerRestSources } = await import('./restFetch.ts');
  registerRestSources([]);
  clearReferencedRestSources();
  const { c } = harness([{}]);
  c.applyIncrement({ restSources: [{ name: 'late', source: { url: 'https://late.example.com/x' } }] });
  assert.equal((getRestSource('late')?.['source'] as Json)?.['url'], 'https://late.example.com/x');
  // the App's catalogue still wins a name clash
  registerRestSources([{ name: 'late', source: { url: '/app' } }]);
  assert.equal((getRestSource('late')?.['source'] as Json)?.['url'], '/app');
  registerRestSources([]);
  clearReferencedRestSources();
});

test('an island behind a mediator carries what its host seeded: on its loads, its actions and its streamed ones', async () => {
  const island = ssc(
    { serverSideType: 'app.DocumentView', route: '/doc?_embeddedMediator=1', initialData: { stayId: 'st-1' }, actions: [{ id: 'scan', sse: true }] },
    [{ type: 'ClientSide', metadata: { type: 'App', variant: 'MEDIATOR', homeRoute: '/doc', homeConsumedRoute: '/doc', serverSideType: 'app.DocumentView' } }],
  );
  const view = fragment(ssc({ serverSideType: 'app.DocumentView', actions: [{ id: 'scan' }, { id: 'reload' }] }, [{ type: 'ClientSide', metadata: { type: 'Form' } }]), { aviso: 'pending' });
  const { c, calls, session } = harness([view, {}]);
  const streamed: Json[] = [];
  (session as any).api.runActionStream = async (rq: Json) => { streamed.push({ ...rq, componentState: { ...rq.componentState } }); };
  c.mountServerSide(island);
  await tick();
  await tick();
  const load = calls.find((x) => x.kind === 'navigate')!;
  assert.deepEqual(load.componentState, { stayId: 'st-1' });
  await c.runAction('reload');
  assert.deepEqual(calls.find((x) => x.actionId === 'reload')!.componentState, { stayId: 'st-1', aviso: 'pending' });
  await c.runAction('scan');
  assert.equal(streamed.length, 1, 'the mediator declared the scan as a stream');
  assert.equal(streamed[0]!.componentState.stayId, 'st-1');
});

test('no double submit: a second press of an action in flight is dropped; its control knows it is busy', async () => {
  const { session, c, calls } = harness();
  let release: (v: unknown) => void = () => {};
  (session as any).api.runAction = (rq: Json) => {
    calls.push(rq);
    return rq.actionId === 'save' ? new Promise((r) => (release = r)) : Promise.resolve({});
  };
  const heard: boolean[] = [];
  c.subscribePending(() => heard.push(c.isPending('save')));
  const first = c.runAction('save');
  await tick();
  assert.equal(await c.runAction('save'), false);
  // a read (a type-ahead search) is never held back
  await c.runAction('search');
  await c.runAction('search');
  release({});
  assert.equal(await first, true);
  assert.deepEqual(calls.map((x) => x.actionId), ['save', 'search', 'search']);
  assert.deepEqual(heard, [true, false]);
});

test('an edit re-renders what reads the state (no remount) and runs the field\'s OnValueChange action', async () => {
  const { c, calls, renders } = harness([fragment(ssc({
    triggers: [{ type: 'OnValueChange', actionId: 'recalculate', propertyName: 'quantity' }],
  }), { quantity: 1 }), {}]);
  await c.initialLoad('/orders');
  const version = renders.at(-1)!.version;
  c.putState('quantity', 3);
  await tick();
  assert.equal(renders.at(-1)!.state.quantity, 3);
  assert.equal(renders.at(-1)!.version, version, 'same version: fields keep their focus');
  assert.equal(calls.at(-1)!.actionId, 'recalculate');
  // the same value again changes nothing
  const sent = calls.length;
  c.putState('quantity', 3);
  assert.equal(calls.length, sent);
});

test('data / appState / appData an answer carries reach the screen', async () => {
  const { c, session, renders } = harness([fragment(ssc()), { fragments: [{ targetComponentId: 'cmp1', data: { lastUpdate: '22:23' } }], appState: { language: 'es' }, appData: { museum: 'Rijks', _restfetch: 1 } }]);
  await c.initialLoad('/orders');
  await c.runAction('newData');
  assert.deepEqual(renders.at(-1)!.data, { lastUpdate: '22:23' });
  assert.equal(session.appState.language, 'es');
  assert.deepEqual(session.appData, { museum: 'Rijks' });
});

test('an edited @ConfirmOnNavigationIfDirty island makes the whole app ask before leaving', async () => {
  const { c, session } = harness();
  c.mountServerSide(ssc({ confirmOnNavigationIfDirty: true }));
  assert.equal(session.anyUnsavedChanges(), false);
  c.putState('name', 'Ada');
  assert.equal(session.anyUnsavedChanges(), true);
  assert.equal(session.hasUnsavedChanges(), true);
  c.dispose();
  assert.equal(session.anyUnsavedChanges(), false, 'a view that is gone has nothing to lose');
});

test('an @Action(js) is client-side only: never sent to the server (RunJS is off on the app)', async () => {
  const { c, calls } = harness([fragment(ssc({ actions: [{ id: 'changeNote', js: "state.note = 'x'" }, { id: 'save', js: '' }] })), {}]);
  await c.initialLoad('/orders');
  const warn = console.warn;
  const warned: string[] = [];
  console.warn = (m: string) => warned.push(m);
  try {
    assert.equal(await c.runAction('changeNote'), false);
  } finally {
    console.warn = warn;
  }
  assert.equal(calls.filter((x) => x.kind === 'action').length, 0);
  assert.match(warned[0], /RunJS is off/);
  await c.runAction('save');
  assert.equal(calls.at(-1)!.actionId, 'save');
});

test('an action sends its declared timeout and idempotency', async () => {
  const { c, calls } = harness([fragment(ssc({ actions: [{ id: 'slowCheck', timeoutMillis: 1500, idempotent: true }] })), {}]);
  await c.initialLoad('/orders');
  await c.runAction('slowCheck');
  assert.equal(calls.at(-1)!.timeoutMillis, 1500);
  assert.equal(calls.at(-1)!.idempotent, true);
});

test('a Notification / ConfirmDialog an island action returns floats: the island keeps its content', async () => {
  const notification = { type: 'ClientSide', metadata: { type: 'Notification', title: 'Catalogue exported', text: '1,284 records' } };
  const confirm = { type: 'ClientSide', metadata: { type: 'ConfirmDialog', header: 'Delete?', confirmActionId: 'doDelete' }, children: [] };
  const { c, session, notes, renders } = harness([fragment(ssc()), fragment(notification), fragment(confirm)]);
  const opened: Json[] = [];
  session.openOverlay = (component, _s, _d, opener) => opened.push({ component, opener });
  await c.navigate('/orders', '', '');
  const shown = renders.at(-1)!.component;
  await c.runAction('notifyMe');
  await c.runAction('askToDelete');
  assert.equal(renders.at(-1)!.component, shown);
  assert.deepEqual(notes.map((n) => [n.title, n.text]), [['Catalogue exported', '1,284 records']]);
  assert.equal(opened.length, 1);
  assert.equal(opened[0].component, confirm);
  // its buttons run on the view that opened it
  assert.equal(opened[0].opener.controller, c);
});

test('@Action(shortcut): the shown view registers its keys in the session; another view replaces them, dispose drops them', async () => {
  const { session, c, calls } = harness([
    fragment(ssc({ actions: [{ id: 'save', shortcut: 'ctrl+s' }, { id: 'cancel' }] })),
    {},
    fragment(ssc({ actions: [{ id: 'approve', shortcut: 'f9' }] })),
  ]);
  await c.initialLoad('/orders');
  assert.equal(session.keyShortcuts.size(), 1);
  assert.equal(session.keyShortcuts.handle({ key: 's', ctrlKey: true }, true), true);
  await tick();
  assert.ok(calls.some((x) => x.actionId === 'save'));
  await c.initialLoad('/orders');
  assert.equal(session.keyShortcuts.handle({ key: 's', ctrlKey: true }, false), false);
  assert.equal(session.keyShortcuts.size(), 1);
  c.dispose();
  assert.equal(session.keyShortcuts.size(), 0);
});

test('a @Searchable selector pick in a dialog lands on the form that opened it: value, label, and the dialog closes', async () => {
  const pick = {
    commands: [
      { type: 'DispatchEvent', data: { eventName: 'value-changed', detail: { value: 'menorca', fieldId: 'zona' } } },
      { type: 'DispatchEvent', data: { eventName: 'data-changed', detail: { value: 'Menorca', key: 'zona-label' } } },
      { type: 'DispatchEvent', data: { eventName: 'close-modal-requested', detail: null } },
    ],
  };
  const { c: form, session } = harness([fragment(ssc({ actions: [{ id: 'codesearch-zona' }] }))])
  await form.navigate('/orders', '', '');
  let closed = 0;
  const bus: string[] = [];
  session.closeTopOverlay = () => { closed++; };
  session.dispatchEvent = (name: string) => { bus.push(name); };
  // the selector listing inside the dialog: its own controller, opened by the form
  const selector = new MateuViewController(session);
  selector.openerController = form;
  (session as any).api.runAction = () => Promise.resolve(pick);
  selector.mountServerSide(ssc({ id: 'sel', serverSideType: 'app.ZoneSelector', actions: [{ id: 'action-on-row-select' }] }));
  await selector.runAction('action-on-row-select', { _clickedRow: { id: 'menorca' } });
  assert.equal(form.currentComponentState['zona'], 'menorca');
  assert.equal((form.rendered.data as Json)['zona-label'], 'Menorca');
  assert.equal(selector.currentComponentState['zona'], undefined);
  assert.equal(closed, 1);
  assert.deepEqual(bus, []);
});

test('a dispatched event that is not one of the form events still travels on the bus', async () => {
  const { c, session } = harness([fragment(ssc()), { commands: [{ type: 'DispatchEvent', data: { eventName: 'pax-selected', detail: { n: 2 } } }] }]);
  const bus: string[] = [];
  session.dispatchEvent = (name: string) => { bus.push(name); };
  await c.navigate('/orders', '', '');
  await c.runAction('pick');
  assert.deepEqual(bus, ['pax-selected']);
});

test('a list field\'s row editor aimed at <field>-container is drawn in that container, not over the view', async () => {
  const editor = { type: 'ServerSide', id: 'ed1', serverSideType: 'app.Guest', children: [{ type: 'ClientSide', metadata: { type: 'Form', title: 'Edit guest' } }], initialData: { name: 'Ada', _rowNumber: 0 } };
  const { c, renders } = harness([
    fragment(ssc({ actions: [{ id: 'guests_select' }, { id: 'guests_save' }] }), { guests: [{ name: 'Ada', _rowNumber: 0 }] }),
    { fragments: [
      { targetComponentId: 'cmp1', action: 'Replace', component: null, state: { guests: [{ name: 'Ada', _rowNumber: 0 }], _show_detail: { guests: true } } },
      { targetComponentId: 'guests-container', action: 'Replace', component: editor, state: null, data: null },
    ] },
  ]);
  await c.navigate('/orders', '', '');
  const shown = renders.at(-1)!.component;
  const drawn: Json[] = [];
  const off = c.registerContainer('guests-container', (component) => drawn.push(component));
  await c.runAction('guests_select', { name: 'Ada', _rowNumber: 0 });
  assert.deepEqual(drawn, [editor]);
  assert.equal(renders.at(-1)!.component, shown);
  assert.deepEqual(c.currentComponentState['_show_detail'], { guests: true });
  // Next: the next row as the container's state
  const states: Json[] = [];
  c.registerContainer('guests-container', (component, state) => states.push({ component, state }));
  c.applyIncrement({ fragments: [{ targetComponentId: 'guests-container', action: 'Replace', component: null, state: { name: 'Alan', _rowNumber: 1 } }] });
  assert.deepEqual(states, [{ component: null, state: { name: 'Alan', _rowNumber: 1 } }]);
  assert.equal(c.currentComponentState['name'], undefined);
  off();
});

test('an action a nested view does not own goes to the view it is drawn in, with its state as initiatorState', async () => {
  const { c: holder, calls } = harness([fragment(ssc({ actions: [{ id: 'guests_save' }] }), { guests: [{ name: 'Ada', _rowNumber: 0 }] }), {}]);
  await holder.navigate('/orders', '', '');
  const editor = new MateuViewController(holder.session);
  editor.bubbleTo = holder;
  editor.mountServerSide({ type: 'ServerSide', id: 'ed1', serverSideType: 'app.Guest', children: [{ type: 'ClientSide', metadata: { type: 'Form' } }], initialData: { name: 'Ada', _rowNumber: 0 } });
  editor.putState('name', 'Ada L.');
  await editor.runAction('guests_save');
  const sent = calls.at(-1)!;
  assert.equal(sent.actionId, 'guests_save');
  assert.equal(sent.serverSideType, 'app.Orders');
  assert.deepEqual(sent.parameters.initiatorState, { name: 'Ada L.', _rowNumber: 0 });
  assert.deepEqual(sent.componentState.guests, [{ name: 'Ada', _rowNumber: 0 }]);
});

test('fieldsToValidate: a partial validation checks only the named fields', async () => {
  const { c, calls } = harness([
    fragment(ssc({
      actions: [{ id: 'checkEmail', validationRequired: true, fieldsToValidate: 'email' }],
      validations: [
        { fieldId: 'email', condition: "state['email']", message: 'Required' },
        { fieldId: 'name', condition: "state['name']", message: 'Required' },
      ],
    })),
    {},
  ]);
  await c.initialLoad('/orders');
  c.putState('email', 'ana@example.com');
  await c.runAction('checkEmail');
  assert.deepEqual(c.fieldErrors, {});
  assert.equal(calls.filter((x) => x.actionId === 'checkEmail').length, 1, 'name is not checked, so it is sent');
});

test('customEvent: the action dispatches its event on the bus and is not sent', async () => {
  const { session, c, calls } = harness([fragment(ssc({ actions: [{ id: 'pick', customEvent: { eventName: 'room-picked', detail: { room: 12 } } }] }))]);
  await c.initialLoad('/orders');
  const heard: unknown[] = [];
  session.subscribe({}, 'room-picked', (p) => { heard.push(p); return true; });
  await c.runAction('pick');
  assert.deepEqual(heard, [{ room: 12 }]);
  assert.equal(calls.filter((x) => x.actionId === 'pick').length, 0);
});

test('OnLoad `times`: once by default across in-place re-renders; 0 re-fires on each', async () => {
  const onLoad = (actionId: string, times?: number) => ({ type: 'OnLoad', actionId, timeoutMillis: 0, ...(times === undefined ? {} : { times }) });
  const screen = () => fragment(ssc({ actions: [{ id: 'refresh' }, { id: 'poll' }], triggers: [onLoad('refresh'), onLoad('poll', 0)] }));
  const { c, calls } = harness([screen(), screen(), screen(), screen(), screen()]);
  await c.initialLoad('/orders');
  await tick(); await tick();
  const count = (id: string) => calls.filter((x) => x.actionId === id).length;
  assert.equal(count('refresh'), 1);
  assert.ok(count('poll') >= 1);
  const pollBefore = count('poll');
  // the same screen answered again (an action returning `this`)
  c.applyIncrement(screen() as Json);
  await tick(); await tick();
  assert.equal(count('refresh'), 1, 'times = 1 means once for the screen');
  assert.ok(count('poll') > pollBefore, 'times = 0 fires on every render');
});

test('a fuzzed tree (a null child, non-list children) renders its siblings instead of throwing', async () => {
  // a ServerSide whose first child is null threw "Cannot read properties of null (reading 'type')"
  // and the render boundary replaced the whole screen
  const marker = { type: 'ClientSide', metadata: { type: 'Text', text: 'fuzz-marker' }, children: [] };
  const stat = { type: 'ClientSide', metadata: { type: 'Stat', label: '0' }, children: 'oops' };
  const { c, renders } = harness([fragment(ssc({}, [null as unknown as Json, marker, stat]))]);
  await c.initialLoad('/orders');
  const last = renders.at(-1)!;
  assert.equal(last.loading, false);
  assert.equal(last.error ?? null, null);
  const kids = last.component.children as Json[];
  assert.deepEqual(kids.map((k) => k.metadata.type), ['Text', 'Stat']);
  assert.deepEqual(kids[1].children, []);
});

test('a validation notice goes once what it said is put right, another view\'s stays', async () => {
  const form = () => fragment(ssc({ actions: [{ id: 'save', validationRequired: true }], validations: [{ fieldId: 'name', condition: "state['name']", message: 'Required' }] }));
  const { c, session, notes } = harness([form(), {}]);
  const withdrawn: string[] = [];
  session.withdrawNotice = (key) => withdrawn.push(key);
  await c.initialLoad('/orders');
  await c.runAction('save');
  const key = notes.at(-1)!.options?.key as string;
  assert.ok(key);
  withdrawn.length = 0;
  c.putState('name', 'Ana');
  await c.runAction('save');
  assert.ok(withdrawn.includes(key));
  const other = harness([form()]);
  await other.c.initialLoad('/orders');
  await other.c.runAction('save');
  assert.notEqual(other.notes.at(-1)!.options?.key, key);
});

test('the server\'s refusal of a step is withdrawn by the step that follows it', async () => {
  const refusal = { messages: [{ variant: 'warning', title: 'There are validation errors', text: 'name: Required' }] };
  const { c, session, notes } = harness([fragment(ssc({ actions: [{ id: 'next' }] })), refusal, fragment(ssc({ actions: [{ id: 'next' }] }))]);
  const withdrawn: string[] = [];
  session.withdrawNotice = (key) => withdrawn.push(key);
  await c.initialLoad('/orders');
  await c.runAction('next');
  const key = notes.at(-1)!.options?.key as string;
  assert.ok(key);
  withdrawn.length = 0;
  await c.runAction('next');
  assert.deepEqual(withdrawn, [key]);
});

test('a dashboard is titled as its window, which its answer names after drawing it', async () => {
  const grid = { type: 'ClientSide', metadata: { type: 'ResponsiveGrid' }, children: [] };
  const answer = { ...fragment(ssc({ pageType: 'dashboard' }, [grid])), commands: [{ type: 'SetWindowTitle', data: 'Ops' }] };
  const { c, renders } = harness([answer]);
  await c.initialLoad('/ops');
  assert.equal(((renders.at(-1)!.component as Json).metadata as Json).title, 'Ops');
});
