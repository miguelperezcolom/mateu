// The controller with an offline session (src/offline): the server first; a request of a covered
// route that cannot reach it is answered on the device; with the connection known down, no request
// is even tried; anything else fails as before. Same package stubs as MateuViewController.test.ts.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);
mock.module('react-native', { namedExports: { Platform: { OS: 'ios' }, AccessibilityInfo: { announceForAccessibility: () => {}, announceForAccessibilityWithOptions: () => {} }, Share: {}, Linking: {} } });
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => {} } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');
const { connectivity } = await import('./connectivity.ts');

type Json = Record<string, any>;

const listAnswer = (id: string, title: string): Json => ({
  commands: [{ type: 'SetWindowTitle', data: title }], messages: [],
  fragments: [{ targetComponentId: 'ux_main', component: { type: 'ServerSide', id, serverSideType: 'Orders', route: '/orders', children: [{ type: 'ClientSide', metadata: { type: 'Form', title } }] }, state: {}, action: 'Replace' }],
});

function harness(server: (rq: Json) => Promise<unknown>) {
  const session = new MateuSession('http://srv', 'sid');
  const calls: Json[] = [];
  (session as any).api = {
    baseUrl: 'http://srv',
    initialLoad: (route: string) => server({ route, actionId: '' }),
    navigate: (route: string, consumedRoute: string) => { calls.push({ route, consumedRoute }); return server({ route, actionId: '' }); },
    runAction: (rq: Json) => { calls.push(rq); return server(rq); },
  };
  const notes: Json[] = [];
  session.notify = (title, text, variant) => notes.push({ title, text, variant });
  const offline = {
    active: true,
    ready: Promise.resolve(),
    answered: [] as Json[],
    observed: [] as Json[],
    queued: [] as Json[],
    screens: [] as Json[],
    covers: (rq: Json) => String(rq.route).startsWith('/orders'),
    answer: async (rq: Json) => {
      offline.answered.push(rq);
      return listAnswer('local', 'Orders (on this device)');
    },
    observe: async (rq: Json, inc: unknown) => {
      offline.observed.push(rq);
      return inc;
    },
    noteScreen: async (route: string, local: boolean) => void offline.screens.push({ route, local }),
    enqueueAction: async (rq: Json, key: string, label: string) => {
      offline.queued.push({ rq, key, label });
      return true;
    },
  };
  (session as any).offline = offline;
  const c = new MateuViewController(session);
  const renders: Json[] = [];
  c.onRender = (v) => renders.push(v);
  return { session, c, calls, notes, renders, offline };
}

const titleOf = (v: Json) => v.component?.metadata?.title;

test('online: the server answers, its answer passes by the offline session', async () => {
  connectivity.notePlatform(true);
  const h = harness(async () => listAnswer('srv', 'Orders'));
  await h.c.navigate('/orders', '', 'Shell');
  assert.equal(titleOf(h.renders.at(-1)!), 'Orders');
  assert.equal(h.offline.observed.length, 1);
  assert.equal(h.offline.answered.length, 0);
  assert.deepEqual(h.offline.screens, [{ route: '/orders', local: false }]);
});

test('no connection: a covered route is answered on the device, an uncovered one fails as before', async () => {
  connectivity.notePlatform(true);
  const h = harness(async () => { throw new TypeError('Network request failed'); });
  await h.c.navigate('/orders', '', 'Shell');
  assert.equal(titleOf(h.renders.at(-1)!), 'Orders (on this device)');
  assert.deepEqual(h.offline.screens.at(-1), { route: '/orders', local: true });

  const other = harness(async () => { throw new TypeError('Network request failed'); });
  await other.c.navigate('/reports', '', 'Shell');
  assert.ok(other.renders.at(-1)!.error, 'the failure is shown');
  assert.equal(other.offline.answered.length, 0);
});

test('a refusal is not an outage: a 403 on a covered route is not answered locally', async () => {
  connectivity.notePlatform(true);
  const h = harness(async () => { throw new Error('HTTP 403: forbidden'); });
  await h.c.navigate('/orders', '', 'Shell');
  assert.equal(h.offline.answered.length, 0);
  assert.ok(h.renders.at(-1)!.error);
});

test('connection known down: the device answers at once, nothing is sent', async () => {
  connectivity.notePlatform(false);
  try {
    const h = harness(async () => listAnswer('srv', 'Orders'));
    await h.c.navigate('/orders', '', 'Shell');
    assert.equal(h.calls.length, 0);
    assert.equal(titleOf(h.renders.at(-1)!), 'Orders (on this device)');
  } finally {
    connectivity.notePlatform(true);
  }
});

test('a proxied call of a named source goes through the REST interceptor; with none registered it is one __restfetch__', async () => {
  const { registerRestSourceInterceptor } = await import('../shared/offlineEngine.ts');
  const { restSourceCallOf } = await import('./restFetch.ts');
  const h = harness(async () => ({ appData: { _restfetch: { online: true } } }));
  h.session.sources.register([{ name: 'parts', source: { url: '/api/parts', proxy: true } }]);
  const call = restSourceCallOf({ ref: 'parts' }, { searchText: 'v' }, true, h.session.sources);
  assert.deepEqual(await h.c.fetchViaProxy('rows', 'crud', {}, call), { online: true });
  registerRestSourceInterceptor(async (c) => ({ local: c.state['searchText'] }));
  try {
    assert.deepEqual(await h.c.fetchViaProxy('rows', 'crud', {}, call), { local: 'v' });
    assert.equal(h.calls.length, 1, 'answered with no request');
  } finally {
    registerRestSourceInterceptor(null);
  }
});
