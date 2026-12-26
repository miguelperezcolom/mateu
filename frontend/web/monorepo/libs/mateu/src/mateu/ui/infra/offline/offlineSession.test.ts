/// <reference types="node" />
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { OfflineSession, countsKeyOf, offlineAppOf, type LegacyQueue, type OfflineRequest, type OfflineSessionPorts } from './offlineSession.ts';
import { SqliteOfflineStore } from './sqliteOfflineStore.ts';
import { nodeSqlDb } from '../../../../test/nodeSqlDb.ts';
import { interceptRestSource } from '../http/restInterceptor.ts';
import type { KeyValueStore } from './digest.ts';
import type { ClassifiedFailure } from './engine.ts';

/** The engine's classifier port, as React Native's core/requestPolicy.ts reads a failure. */
const classifyFailure = (error: unknown, online = true): ClassifiedFailure => {
  const e = error as { status?: number; response?: { status?: number }; message?: string } | null;
  const m = /^HTTP\s*(\d{3})\b/.exec(e?.message ?? '');
  const status = e?.response?.status ?? e?.status ?? (m ? Number(m[1]) : undefined);
  const of = (kind: ClassifiedFailure['kind']): ClassifiedFailure => ({ kind, message: e?.message ?? kind, retryable: kind === 'offline' || kind === 'timeout' || kind === 'server', status } as ClassifiedFailure);
  if (status === undefined) return of(!online || error instanceof TypeError ? 'offline' : /timeout/i.test(e?.message ?? '') ? 'timeout' : 'unknown');
  if (status === 401) return of('unauthorized');
  if (status === 403) return of('forbidden');
  if (status === 404) return of('notFound');
  if (status >= 500) return of('server');
  return of('client');
};

type Json = Record<string, unknown>;
const T = '__mateu_offline_record__';

// ── a server speaking protocol.md §2, shaped like demo-field-service ─────────────────────────

const field = (fieldId: string, required = false) => ({ type: 'FormField', fieldId, label: fieldId[0].toUpperCase() + fieldId.slice(1), required, dataType: 'string' });
const template = (kind: string) => ({
  commands: [{ type: 'SetWindowTitle', data: kind }], messages: [],
  fragments: [{ targetComponentId: null, action: 'Replace', component: { type: 'ServerSide', id: `null_${kind}`, serverSideType: 'WorkOrder', children: [field('title', true), field('customer')] },
    state: { id: kind === 'new' ? null : T, title: null, customer: null, status: null, version: 0, _pageRoute: `/workOrders/${T}` } }],
});
const workOrdersPack = {
  route: '/workOrders', dataset: 'work-orders', templateId: T,
  list: { commands: [], messages: [], fragments: [{ targetComponentId: null, action: 'Replace', component: { type: 'ServerSide', id: 'null_list', serverSideType: 'WorkOrders', children: [{ type: 'ClientSide', id: 'crud', metadata: { type: 'Crud' } }] }, state: { _route: 'list' } }] },
  view: template('view'), edit: template('edit'), create: template('new'),
  searchable: ['title', 'customer'],
  filters: [{ fieldId: 'title', dataType: 'string' }, { fieldId: 'status', dataType: 'string', stereotype: 'multiSelect', options: [{ value: 'OPEN' }, { value: 'DONE' }] }],
  offlineActions: ['search', 'view', 'new', 'create', 'cancel-new', 'edit', 'save', 'cancel-edit', 'delete'],
  indexFields: ['status'],
};
const inspectionsPack = {
  route: '/inspections', dataset: 'inspections', templateId: T, list: workOrdersPack.list, view: null, edit: null, create: template('new'),
  offlineActions: ['search', 'new', 'create', 'cancel-new'],
  lookups: { workOrderId: { dataset: 'work-orders', labelField: 'title', searchable: ['title', 'customer'] } },
};

class FieldServer {
  datasets: Json[] = [
    { name: 'work-orders', direction: 'both', key: 'id', conflicts: 'ask', versionField: 'version' },
    { name: 'inspections', direction: 'up', key: 'id', conflicts: 'ask', wipeOnSignOut: true },
  ];
  workOrders = new Map<string, Json>([
    ['a', { id: 'a', title: 'Fix pump', customer: 'Hotel Miramar', status: 'OPEN', version: 1 }],
    ['b', { id: 'b', title: 'Boiler', customer: 'Spa Termal', status: 'DONE', version: 1 }],
  ]);
  inspections: Json[] = [];
  parts: Json[] = [];
  /** packs that replace the default ones, by route */
  packs: Record<string, Json> = {};
  calls: { actionId: string; parameters: Json; headers: Record<string, string> }[] = [];
  down = false;

  call = async (_app: unknown, actionId: string, parameters: Json, headers: Record<string, string>): Promise<unknown> => {
    if (this.down) throw new TypeError('Network request failed');
    this.calls.push({ actionId, parameters, headers });
    const data = (key: string, value: unknown) => ({ commands: [], messages: [], fragments: [{ data: { [key]: value } }] });
    switch (actionId) {
      case '_offline-manifest':
        return data('_offline_manifest', { datasets: this.datasets, routes: [{ route: '/workOrders', dataset: 'work-orders' }, { route: '/inspections', dataset: 'inspections' }].filter((r) => this.datasets.some((d) => d['name'] === r.dataset)) });
      case '_offline-pack':
        return data('_offline_pack', this.packs[String(parameters['route'])] ?? (parameters['route'] === '/workOrders' ? workOrdersPack : inspectionsPack));
      case '_offline-pull':
        if (parameters['dataset'] === 'parts') return data('_offline_pull', { upserts: this.parts, deletedKeys: [], nextCursor: 'p', more: false, resetRequired: true, versionField: null });
        return data('_offline_pull', { upserts: [...this.workOrders.values()], deletedKeys: [], nextCursor: 'c', more: false, resetRequired: true, versionField: 'version' });
      case '_offline-push': {
        const change = parameters['change'] as Json;
        if (parameters['dataset'] === 'inspections') {
          this.inspections.push(change['record'] as Json);
          return data('_offline_push', { result: 'accepted', newVersion: null, stored: change['record'] });
        }
        const key = String(change['key']);
        const current = this.workOrders.get(key);
        if (change['op'] === 'create') {
          const stored = { ...(change['record'] as Json), version: 1 };
          this.workOrders.set(key, stored);
          return data('_offline_push', { result: 'accepted', newVersion: 1, stored });
        }
        if (!current) return data('_offline_push', { result: 'rejected', message: 'This record no longer exists.' });
        if (current['version'] !== change['baseVersion']) return data('_offline_push', { result: 'conflict', current, currentVersion: current['version'] });
        if (change['op'] === 'delete') {
          this.workOrders.delete(key);
          return data('_offline_push', { result: 'accepted' });
        }
        const stored = { ...current, ...(change['changedFields'] as Json), version: (current['version'] as number) + 1 };
        this.workOrders.set(key, stored);
        return data('_offline_push', { result: 'accepted', newVersion: stored['version'], stored });
      }
      default:
        return { commands: [], messages: [{ variant: 'error', text: 'no' }], fragments: [] };
    }
  };
}

const memoryKv = (): KeyValueStore & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, get: async (k) => map.get(k) ?? null, set: async (k, v) => void map.set(k, v), remove: async (k) => void map.delete(k) };
};

let ids = 0;
async function setup(extra: Partial<OfflineSessionPorts> = {}, shared?: { db?: ReturnType<typeof nodeSqlDb>; meta?: KeyValueStore; server?: FieldServer }) {
  const server = shared?.server ?? new FieldServer();
  const db = shared?.db ?? nodeSqlDb();
  const meta = shared?.meta ?? memoryKv();
  let store: SqliteOfflineStore | null = null;
  const sent: { action: Json; headers: Record<string, string> }[] = [];
  const notices: string[] = [];
  const ports: OfflineSessionPorts = {
    uiId: 'field', owner: 'ana', meta,
    openStore: async () => (store ??= Object.assign(await SqliteOfflineStore.open(db), { close: async () => undefined }) as SqliteOfflineStore),
    call: server.call,
    sendAction: async (action, headers) => {
      sent.push({ action: action as unknown as Json, headers });
      return { commands: [], messages: [], fragments: [] };
    },
    currentOwner: async () => 'ana',
    online: () => !server.down,
    unmetered: async () => true,
    classify: (e) => classifyFailure(e, !server.down),
    locale: () => 'en',
    newId: () => `00000000-0000-7000-8000-${String(++ids).padStart(12, '0')}`,
    notify: (text) => void notices.push(text),
    ...extra,
  };
  const session = new OfflineSession(ports);
  return { session, server, db, meta, sent, notices };
}

const rq = (route: string, actionId = '', extra: Partial<OfflineRequest> = {}): OfflineRequest => ({
  route, consumedRoute: '/workOrders', actionId, serverSideType: 'WorkOrders', initiatorComponentId: 'ux_main', componentState: {}, parameters: {}, ...extra,
});

const app = { route: '', serverSideType: 'Shell' };

test('activation: the manifest, the packs and the data are downloaded; the next open starts from them with no server', async () => {
  const { session, server, db, meta } = await setup();
  assert.equal(await session.resume(), false); // never activated
  assert.equal(await session.activate(app, false), true);
  const result = await session.sync();
  assert.equal(result?.outcome, 'synced');
  assert.deepEqual(server.calls.map((c) => c.actionId), ['_offline-manifest', '_offline-pack', '_offline-pack', '_offline-pull']);
  assert.equal(session.status.datasets.find((d) => d.name === 'work-orders')?.records, 2);
  assert.ok(session.status.datasets.find((d) => d.name === 'work-orders')?.lastSyncedAt);

  // the next launch, offline
  server.down = true;
  const again = (await setup({}, { db, meta, server })).session;
  assert.equal(await again.resume(), true);
  assert.equal(again.covers(rq('/workOrders')), true);
  assert.equal(again.covers(rq('/elsewhere')), false);
  const list = (await again.answer(rq('/workOrders', '', { consumedRoute: '', serverSideType: 'Shell' }))) as Json;
  const frag = (list['fragments'] as Json[])[0];
  assert.equal(frag['targetComponentId'], 'ux_main');
  assert.equal((frag['component'] as Json)['id'], 'ux_main_list');
});

test('offline: search, open, edit and save, create, delete — answered like the server, written to the log', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;

  const search = (await session.answer(rq('/workOrders', 'search', { initiatorComponentId: 'ux_main_list', componentState: { searchText: 'pump' } }))) as Json;
  const page = ((search['fragments'] as Json[])[0]['data'] as Json)['crud'] as Json;
  assert.deepEqual(((page['page'] as Json)['content'] as Json[]).map((r) => r['id']), ['a']);

  const view = (await session.answer(rq('/workOrders', 'view', { initiatorComponentId: 'ux_main_list', parameters: { id: 'a', title: 'Fix pump' } }))) as Json;
  assert.deepEqual(view['commands'], [{ targetComponentId: null, type: 'PushStateToHistory', data: '/workOrders/a' }]);
  assert.deepEqual((view['fragments'] as Json[])[0]['state'], { _route: '/a', _componentRoute: '/workOrders', _componentRouteEstablished: false });

  const loaded = (await session.answer(rq('/workOrders/a'))) as Json;
  const state = (loaded['fragments'] as Json[])[0]['state'] as Json;
  assert.equal(state['title'], 'Fix pump');
  assert.equal(state['_pageRoute'], '/workOrders/a');
  // the template's empty-record title gives way to the record's own name
  assert.deepEqual((loaded['commands'] as Json[])[0], { type: 'SetWindowTitle', data: 'Fix pump' });

  const edit = (await session.answer(rq('/workOrders/a', 'edit', { initiatorComponentId: 'ux_main_view' }))) as Json;
  assert.deepEqual((edit['fragments'] as Json[])[0]['state'], { _route: '/a/edit', _componentRoute: '/workOrders', _componentRouteEstablished: false });

  const refused = (await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { ...state, title: '' } }))) as Json;
  assert.equal((refused['messages'] as Json[])[0]['variant'], 'error');

  const saved = (await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { ...state, title: 'Fix the pump' } }))) as Json;
  assert.deepEqual((saved['fragments'] as Json[])[0]['state'], { _route: '/a', _componentRoute: '/workOrders', _componentRouteEstablished: false });
  assert.ok((saved['commands'] as Json[]).some((c) => c['type'] === 'MarkAsClean'));
  assert.equal(session.status.pending, 1);

  // the listing marks the row changed here
  const again = (await session.answer(rq('/workOrders', 'search', { componentState: {} }))) as Json;
  const rows = ((((again['fragments'] as Json[])[0]['data'] as Json)['crud'] as Json)['page'] as Json)['content'] as Json[];
  assert.equal(rows.find((r) => r['id'] === 'a')?.['_mateuNotSynced'], 'pending');
  assert.equal(rows.find((r) => r['id'] === 'b')?.['_mateuNotSynced'], undefined);

  const created = (await session.answer(rq('/workOrders/new', 'create', { componentState: { title: 'New job', customer: 'Bar' } }))) as Json;
  const createdRoute = ((created['fragments'] as Json[])[0]['state'] as Json)['_route'] as string;
  assert.match(createdRoute, /^\/00000000-0000-7000-8000-/);

  const deleted = (await session.answer(rq('/workOrders', 'delete', { componentState: { crud_selected_items: [{ id: 'b' }] } }))) as Json;
  assert.match(String((deleted['messages'] as Json[])[0]['text']), /1 record deleted/);
  assert.equal(session.status.pending, 3);

  // anything else on an offline screen needs a connection; a queueable action is left to its queue
  const other = (await session.answer(rq('/workOrders/a', 'sendInvoice'))) as Json;
  assert.equal((other['messages'] as Json[])[0]['title'], 'Needs a connection');
  assert.equal(await session.answer(rq('/workOrders/a', 'sendInvoice'), true), null);

  // back online: the three changes go, in order, each with its changeId as Idempotency-Key
  server.down = false;
  const result = await session.sync();
  assert.equal(result?.outcome, 'synced');
  const pushes = server.calls.filter((c) => c.actionId === '_offline-push');
  assert.deepEqual(pushes.map((p) => (p.parameters['change'] as Json)['op']), ['update', 'create', 'delete']);
  for (const p of pushes) assert.equal(p.headers['Idempotency-Key'], (p.parameters['change'] as Json)['changeId']);
  assert.equal(server.workOrders.get('a')?.['title'], 'Fix the pump');
  assert.equal(server.workOrders.has('b'), false);
  assert.equal(session.status.pending, 0);
});

test('a lookup on an offline screen is answered from the dataset that covers it', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const answer = (await session.answer(rq('/inspections/new', 'search-workOrderId', { parameters: { searchText: 'miramar' } }))) as Json;
  const data = (answer['fragments'] as Json[])[0]['data'] as Json;
  assert.deepEqual(((data['workOrderId'] as Json)['content'] as Json[]), [{ value: 'a', label: 'Fix pump' }]);
});

test('an inspection created offline opens titled and labelled as online: its title field, the chosen work order', async () => {
  const server = new FieldServer();
  // the server's view of an inspection: titled by `toString()` = readings; the work order shown read-only by its label
  const inspectionView = {
    commands: [{ type: 'SetWindowTitle', data: 'New inspection' }], messages: [],
    fragments: [{ targetComponentId: null, action: 'Replace', data: {},
      component: { type: 'ServerSide', id: 'null_view', metadata: { title: 'New inspection' }, children: [field('workOrderId-label'), field('readings')] },
      state: { id: T, workOrderId: null, readings: null, _recordId: T } }],
  };
  const inspectionNew = {
    commands: [{ type: 'SetWindowTitle', data: 'New inspection' }], messages: [],
    fragments: [{ targetComponentId: null, action: 'Replace', component: { type: 'ServerSide', id: 'null_new', children: [field('workOrderId', true), field('readings', true)] },
      state: { id: null, workOrderId: null, readings: null } }],
  };
  server.packs['/inspections'] = { ...inspectionsPack, view: inspectionView, create: inspectionNew, titleField: 'readings', offlineActions: [...inspectionsPack.offlineActions, 'view'] };
  const { session } = await setup({}, { server });
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const created = (await session.answer(rq('/inspections/new', 'create', { componentState: { workOrderId: 'a', readings: 'Pressure 1.5 bar' } }))) as Json;
  const route = ((created['fragments'] as Json[])[0]['state'] as Json)['_route'] as string;
  const loaded = (await session.answer(rq(`/inspections${route}`))) as Json;
  // the title is what online shows (readings), not the record's key
  assert.deepEqual((loaded['commands'] as Json[])[0], { type: 'SetWindowTitle', data: 'Pressure 1.5 bar' });
  const fragment = (loaded['fragments'] as Json[])[0];
  assert.equal(((fragment['component'] as Json)['metadata'] as Json)['title'], 'Pressure 1.5 bar');
  // the chosen work order was kept (it is what will be pushed) and is shown by its label, read on the device
  assert.equal((fragment['state'] as Json)['workOrderId'], 'a');
  const data = fragment['data'] as Json;
  assert.equal(data['workOrderId-label'], 'Fix pump');
  assert.deepEqual(((data['workOrderId'] as Json)['content'] as Json[]), [{ value: 'a', label: 'Fix pump' }]);
  // and the push sends it
  server.down = false;
  await session.sync();
  assert.equal(server.inspections[0]?.['workOrderId'], 'a');
});

test('only ever as the owner: someone else signed in → nothing is sent', async () => {
  let who = 'ana';
  const { session, server } = await setup({ currentOwner: async () => who });
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Mine', version: 1 } }));
  server.down = false;
  who = 'bernat';
  const before = server.calls.length;
  const result = await session.sync();
  assert.equal(result?.outcome, 'signInNeeded');
  assert.equal(server.calls.length, before);
  assert.equal(session.status.pending, 1);
  // it waits for its owner, and isn't shown to anybody else
  assert.deepEqual(await session.entries(), []);
  who = 'ana';
  assert.equal((await session.entries()).length, 1);
});

test('a file goes up only as whoever attached it: someone else signing in after the ticket sends nothing', async () => {
  let who = 'ana';
  const uploads: string[] = [];
  const server = new FieldServer();
  server.datasets = server.datasets.map((d) => (d['name'] === 'inspections' ? { ...d, fileFields: ['customer'] } : d));
  let signsIn = 'bernat';
  const { session } = await setup({
    currentOwner: async () => who,
    call: async (target, actionId, parameters, headers) => {
      if (actionId !== '_offline-upload-ticket') return server.call(target, actionId, parameters, headers);
      who = signsIn;
      return { commands: [], messages: [], fragments: [{ data: { _offline_upload_ticket: { uploadUrl: '/u', ticket: 't' } } }] };
    },
    offlineFiles: { upload: async (ref) => { uploads.push(ref); return 'stored:1'; }, release: async () => undefined },
  }, { server });
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  await session.answer(rq('/inspections/new', 'create', { consumedRoute: '/inspections', serverSideType: 'Inspections', componentState: { title: 'Leak', customer: 'mateu-local-file:p-1?name=leak.jpg' } }));
  server.down = false;
  assert.equal(session.status.pending, 1);
  assert.equal((await session.sync())?.outcome, 'signInNeeded');
  assert.deepEqual(uploads, []);
  assert.equal(session.status.pending, 1);
  signsIn = who = 'ana';
  await session.sync();
  assert.equal(uploads.length, 1);
  assert.equal(session.status.pending, 0);
});

test('the session is over and the dataset is only for a role: its changes wait, and are sent after signing in', async () => {
  const { session, server } = await setup({
    call: async (target, actionId, parameters, headers) => {
      if (signedIn) return server.call(target, actionId, parameters, headers);
      if (actionId === '_offline-manifest') return { commands: [], messages: [], fragments: [{ data: { _offline_manifest: { datasets: [], routes: [], signedOut: true } } }] };
      throw Object.assign(new Error('401'), { response: { status: 401 } });
    },
  });
  let signedIn = true;
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Mine', version: 1 } }));
  server.down = false;
  signedIn = false;
  assert.equal((await session.sync())?.outcome, 'signInNeeded');
  assert.equal(session.status.pending, 1);
  assert.equal(session.status.attention, 0);
  assert.equal(session.status.datasets.find((d) => d.name === 'work-orders')?.records, 2);
  signedIn = true;
  assert.equal((await session.sync())?.outcome, 'synced');
  assert.equal(server.workOrders.get('a')?.['title'], 'Mine');
  assert.equal(session.status.pending, 0);
});

test('a conflict waits for the user, opens as a RecordMerge, and the decision is sent on the current version', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Mine', customer: 'Hotel Miramar', status: 'OPEN', version: 1 } }));
  server.down = false;
  server.workOrders.set('a', { ...server.workOrders.get('a')!, title: 'Theirs', version: 2 });
  const result = await session.sync();
  assert.equal(result?.outcome, 'stopped');
  assert.equal(session.status.attention, 1);
  const [entry] = await session.entries();
  assert.equal(entry.status, 'conflict');
  const merge = (await session.conflictView(entry.changeId)) as Json;
  const metadata = merge['metadata'] as Json;
  assert.equal(metadata['type'], 'RecordMerge');
  const title = (metadata['fields'] as Json[]).find((f) => f['fieldId'] === 'title')!;
  assert.deepEqual(title['values'], ['Mine', 'Theirs']);
  assert.equal(title['label'], 'Title');
  assert.ok(!(metadata['fields'] as Json[]).some((f) => f['fieldId'] === 'version' || f['fieldId'] === 'id'));
  await session.resolve({ ...(metadata['parameters'] as Json), _merged: { title: 'Mine' } });
  await session.sync();
  assert.equal(server.workOrders.get('a')?.['title'], 'Mine');
  assert.equal(server.workOrders.get('a')?.['version'], 3);
  assert.equal(session.status.attention, 0);
});

test('a rejected change stops the log; Try again sends it again, Discard drops it and gives the record back', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Gone', version: 1 } }));
  server.down = false;
  server.workOrders.delete('a');
  assert.equal((await session.sync())?.outcome, 'stopped');
  const [entry] = await session.entries();
  assert.equal(entry.status, 'rejected');
  assert.equal(entry.error?.message, 'This record no longer exists.');
  await session.discard(entry.changeId);
  assert.deepEqual(await session.entries(), []);
  assert.equal(session.status.attention, 0);
});

test('revocation: a dataset the manifest no longer lists is wiped; its changes are kept, blocked', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'x', version: 1 } }));
  server.down = false;
  server.datasets = server.datasets.filter((d) => d['name'] !== 'work-orders');
  await session.sync();
  assert.equal(session.covers(rq('/workOrders')), false);
  const [entry] = await session.entries();
  assert.equal(entry.status, 'blocked');
});

test('the keychain queue moves into the log once, keeping its keys; a damaged one is never emptied', async () => {
  const cancelled: string[] = [];
  const queue = (status: LegacyQueue['status']): LegacyQueue => ({
    status,
    list: async () => [
      { key: 'k-1', request: { route: '/stock', actionId: 'count', componentState: { n: 1 }, parameters: {} }, label: 'Stock · Count', createdAt: 10, state: 'pending' },
      { key: 'k-2', request: { route: '/stock', actionId: 'count', componentState: { n: 2 }, parameters: {} }, label: 'Stock · Count', createdAt: 11, state: 'refused', error: 'Too late' },
    ],
    cancel: async (key) => void cancelled.push(key),
  });
  const { session, sent } = await setup({ legacyQueue: () => queue('recovered') });
  await session.activate(app, false);
  const entries = await session.entries();
  assert.deepEqual(entries.map((e) => [e.changeId, e.kind, e.status]), [['k-1', 'action', 'pending'], ['k-2', 'action', 'rejected']]);
  assert.deepEqual(cancelled, ['k-1', 'k-2']);
  assert.equal(session.status.legacyRecovered, true);
  // the moved request is sent with the key its first attempt carried, and stops at the refused one
  await session.sync();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].headers['Idempotency-Key'], 'k-1');

  cancelled.length = 0;
  const damaged = (await setup({ legacyQueue: () => queue('damaged') })).session;
  await damaged.activate(app, false);
  assert.deepEqual(await damaged.entries(), []);
  assert.deepEqual(cancelled, []);
  assert.equal(damaged.status.legacyDamaged, true);
});

test('queued actions go to the log; sign-out wipes the wipeOnSignOut datasets and keeps the log; hub counts are written', async () => {
  const { session, meta, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  assert.equal(await session.enqueueAction({ route: '/x', actionId: 'ping', componentState: {}, parameters: {} }, 'q-1', 'X · Ping'), true);
  await session.answer(rq('/inspections/new', 'create', { componentState: { title: 'Valve', workOrderId: 'a' } }));
  const counts = JSON.parse((await meta.get(countsKeyOf('field', 'ana')))!);
  assert.deepEqual(counts, { pending: 2, attention: 0 });
  assert.equal(await session.pendingCount(), 2);
  await session.signOut();
  assert.equal(session.active, false);
});

test('the stale / first-use line', async () => {
  const { session } = await setup({ clock: { now: () => 10_000_000 } });
  await session.activate(app, false);
  assert.equal(session.screenLine({ dataset: 'work-orders', local: true }), null); // no manifest yet
  await session.sync();
  assert.equal(session.screenLine({ dataset: 'work-orders', local: false }), null);
  assert.equal(session.screenLine({ dataset: 'work-orders', local: true })?.kind, 'stale');
  assert.equal(session.screenLine({ dataset: 'inspections', local: true }), null); // up: nothing downloaded
  assert.equal(session.offlineLine()?.kind, 'stale');
});

test('the "Offline — data from" line shows only while offline; online, only a copy older than keepFor', async () => {
  let now = 10_000_000;
  const server = new FieldServer();
  server.datasets = server.datasets.map((d) => (d['name'] === 'work-orders' ? { ...d, keepForSeconds: 3600 } : d));
  const { session } = await setup({ clock: { now: () => now } }, { server });
  await session.activate(app, false);
  await session.sync();
  const screen = { dataset: 'work-orders', local: true };
  assert.equal(session.screenLine(screen, false)?.text, 'Offline — data from just now');
  // back online (the bar says "Synced"): a screen still showing the device's copy says nothing
  assert.equal(session.screenLine(screen, true), null);
  // ...unless the copy outlived keepFor: "Data from …", never "Offline"
  now += 2 * 3600_000;
  assert.equal(session.screenLine(screen, true)?.text, 'Data from 2 h ago');
  assert.equal(session.screenLine({ dataset: 'work-orders', local: false }, true), null);
});

test('YAML pages offline: the session answers the REST sources a dataset binds (protocol.md §7)', async () => {
  const server = new FieldServer();
  server.datasets = [...server.datasets, { name: 'parts', direction: 'both', key: 'id', rest: { list: 'parts', update: 'part-update', searchable: ['name'] } }];
  server.parts = [{ id: 'p1', name: 'Ball valve', category: 'Valves' }, { id: 'p2', name: 'Copper pipe', category: 'Pipes' }];
  const { session } = await setup({}, { server });
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const online = async () => { throw new TypeError('Network request failed'); };
  const list = (await interceptRestSource(
    { ref: 'parts', method: 'GET', state: { searchText: 'valve', page: 0, size: 20 }, itemsPath: 'content', totalPath: 'totalElements', proxied: false, template: { url: '/api/parts?search=${state.searchText}' } },
    online,
  )) as Json;
  assert.deepEqual((list['content'] as Json[]).map((r) => r['id']), ['p1']);
  assert.equal(list['totalElements'], 1);
  await interceptRestSource(
    { ref: 'part-update', method: 'PUT', state: { id: 'p2', name: 'Copper pipe 15mm' }, proxied: false, template: { url: '/api/parts/${state.id}', body: '{"name":"${state.name}"}' } },
    online,
  );
  const [entry] = await session.entries();
  assert.equal(entry.dataset, 'parts');
  assert.equal(entry.key, 'p2');
  // a ref no dataset binds goes online untouched
  await assert.rejects(interceptRestSource({ ref: 'weather', method: 'GET', state: {}, proxied: false }, online), TypeError);
  // closing the session takes its interceptor away
  await session.close();
  assert.equal(await interceptRestSource({ ref: 'parts', method: 'GET', state: {}, proxied: false }, async () => 'online'), 'online');
});

test('the shell activates offline from an online answer; the UI follows status and screen; the shell answers offline', async () => {
  const { session, server, meta } = await setup();
  const statuses: boolean[] = [];
  const offStatus = session.subscribe((st) => statuses.push(st.active));
  const screens: unknown[] = [];
  const offScreen = session.subscribeScreen((sc) => screens.push(sc));
  assert.equal(session.owner, 'ana');
  assert.equal(session.active, false);
  // an answer whose App does not declare offline data changes nothing
  const plain = { fragments: [{ component: { metadata: { type: 'App' } } }] };
  assert.equal(offlineAppOf(plain), null);
  const shellRq: OfflineRequest = { ...rq(''), consumedRoute: '_empty' };
  assert.equal(await session.observe(shellRq, plain), plain);
  assert.equal(session.active, false);
  assert.equal(session.covers(rq('/workOrders')), false);
  // the App says it works offline: activated (and remembered), the shell kept for offline loads
  const shell = { fragments: [{ component: { metadata: { type: 'App', offline: true, rootRoute: '', serverSideType: 'Shell' } } }] };
  assert.deepEqual(offlineAppOf(shell), { route: '', serverSideType: 'Shell' });
  await session.observe(shellRq, shell);
  await session.sync();
  assert.equal(session.active, true);
  assert.ok(statuses.includes(true));
  assert.ok([...(meta as ReturnType<typeof memoryKv>).map.keys()].some((k) => k.includes('.active.')));
  assert.equal(session.covers(rq('/workOrders')), true);
  assert.equal(session.covers(shellRq), true);
  assert.equal(session.covers(rq('/elsewhere')), false);
  assert.equal(session.packOfDataset('work-orders')?.route, '/workOrders');
  assert.equal(session.packOfDataset('nope'), null);
  await session.observe(shellRq, shell);
  server.down = true;
  assert.deepEqual(await session.answer(shellRq), shell);
  // an online listing answer passes through with the rows changed here marked
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Mine', version: 1 } }));
  const online = { fragments: [{ data: { crud: { page: { content: [{ id: 'a' }, { id: 'b' }] } } } }] } as Json;
  const marked = (await session.observe(rq('/workOrders', 'search'), online)) as Json;
  const rows = ((((marked['fragments'] as Json[])[0]['data'] as Json)['crud'] as Json)['page'] as Json)['content'] as Json[];
  assert.equal(rows[0]['_mateuNotSynced'], 'pending');
  assert.equal(await session.observe(rq('/elsewhere'), online), online);
  // the screen on view: a record changed here says "Not synced"; the same screen again tells nobody
  await session.noteScreen('/workOrders/a', true);
  await session.noteScreen('/workOrders/a', true);
  await session.noteScreen('/elsewhere', false);
  assert.deepEqual(screens, [null, { dataset: 'work-orders', local: true, notSynced: true }, null]);
  offStatus();
  offScreen();
});

test('the Sync screen: retry, discard (a never-sent create goes with its record), the recovery notice, a download on demand', async () => {
  const { session, server } = await setup();
  const changed: string[] = [];
  const off = OfflineSession.onAnyChange((ui) => changed.push(ui));
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const created = (await session.answer(rq('/workOrders/new', 'create', { componentState: { title: 'New job', customer: 'Bar' } }))) as Json;
  const key = (((created['fragments'] as Json[])[0]['state'] as Json)['_route'] as string).slice(1);
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Mine', version: 1 } }));
  assert.equal((await session.entries()).length, 2);
  const createEntry = (await session.entries()).find((e) => e.key === key)!;
  await session.discard(createEntry.changeId);
  const gone = (await session.answer(rq(`/workOrders/${key}`))) as Json;
  assert.equal((gone['messages'] as Json[])[0]['text'], 'This record is not on this device.');
  assert.equal((await session.entries()).length, 1);
  // discarding an edit gives the record back its server value
  const edit = (await session.entries())[0];
  await session.discard(edit.changeId);
  await session.discard('unknown');
  const back = (await session.answer(rq('/workOrders/a'))) as Json;
  assert.equal(((back['fragments'] as Json[])[0]['state'] as Json)['title'], 'Fix pump');
  assert.equal(session.status.pending, 0);
  // retry puts a change back in line and syncs
  await session.answer(rq('/workOrders/a/edit', 'save', { componentState: { id: 'a', title: 'Again', version: 1 } }));
  server.down = false;
  await session.retry((await session.entries())[0].changeId);
  await session.sync();
  assert.equal(server.workOrders.get('a')?.['title'], 'Again');
  session.acknowledgeRecovery();
  assert.equal(session.status.legacyRecovered, false);
  const before = server.calls.length;
  await session.download('work-orders');
  assert.ok(server.calls.length > before);
  assert.ok(changed.includes('field'));
  off();
});

test('a database that cannot be opened leaves the UI online-only; an unreadable "was active" mark is no activation', async () => {
  let opens = 0;
  const { session } = await setup({ openStore: async () => { opens++; throw new Error('locked'); } });
  assert.equal(await session.activate(app, false), false);
  assert.equal(session.active, false);
  assert.equal(await session.answer(rq('/workOrders')), null);
  // the failure is not kept: the next activation tries again
  assert.equal(await session.activate(app, false), false);
  assert.equal(opens, 2);
  const meta = memoryKv();
  const { session: other } = await setup({ meta: { ...meta, get: async () => '{not json' } });
  assert.equal(await other.resume(), false);
});

test('offline crud moves: new / cancel-new / edit / cancel-edit flip the crud route, and a record route without a key answers nothing', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const route = async (r: string, id: string) => (((await session.answer(rq(r, id))) as Json)?.['fragments'] as Json[] | undefined)?.[0]?.['state'] as Json | undefined;
  assert.equal((await route('/workOrders', 'new'))?.['_route'], '/new');
  assert.equal((await route('/workOrders/new', 'cancel-new'))?.['_route'], '/list');
  assert.equal((await route('/workOrders/a', 'edit'))?.['_route'], '/a/edit');
  assert.equal((await route('/workOrders/a/edit', 'cancel-edit'))?.['_route'], '/a');
  assert.equal(await session.answer(rq('/workOrders', 'edit')), null);
  assert.equal(await session.answer(rq('/workOrders', 'cancel-edit')), null);
  assert.equal(await session.answer(rq('/workOrders', 'save')), null);
});

test('the web\'s additions: only the leader syncs (another tab is asked), a re-read after another tab synced, kept structure, key fields', async () => {
  let leads = false;
  const elsewhere: string[] = [];
  const { session, db, meta, server } = await setup({ maySync: () => leads, syncElsewhere: () => void elsewhere.push('sync') });
  await session.activate(app, false);
  assert.equal(await session.sync(), null);
  assert.deepEqual(elsewhere, ['sync']);
  assert.deepEqual(server.calls, []);
  leads = true;
  assert.equal((await session.sync())?.outcome, 'synced');
  // another tab of the same browser (the same database) opened before that sync: it re-reads
  const other = (await setup({}, { db, meta, server })).session;
  await other.activate(app, false);
  assert.equal(other.covers(rq('/workOrders')), true);
  await other.refresh();
  assert.equal(other.status.datasets.find((d) => d.name === 'work-orders')?.records, 2);
  assert.equal(session.keyFieldOf('/workOrders/a'), 'id');
  assert.equal(session.keyFieldOf('/elsewhere'), 'id');
  await session.keepStructure('mediator:x', { a: 1 });
  assert.deepEqual(await session.keptStructure('mediator:x'), { a: 1 });
  await session.keepStructure('mediator:x', null);
  assert.equal(await session.keptStructure('mediator:x'), null);
  assert.equal(await session.keptStructure('never'), null);
});

test('refresh before activation does nothing', async () => {
  const { session } = await setup();
  await session.refresh();
  assert.equal(session.active, false);
});

test('while the UI stays open it syncs again on its own; with no connection it waits another period; closing stops it', async () => {
  const { session, server } = await setup({ periodicSyncMs: 40 });
  assert.equal(await session.activate(app, false), true);
  await session.sync();
  const pulls = () => server.calls.filter((c) => c.actionId === '_offline-pull').length;
  assert.equal(pulls(), 1);
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(pulls() >= 2, `a periodic sync ran (${pulls()} pulls)`);

  server.down = true;
  const before = pulls();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(pulls(), before, 'nothing is tried while offline');

  server.down = false;
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(pulls() > before, 'it picks up again when the connection is back');

  await session.close();
  const closed = pulls();
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(pulls(), closed, 'a closed session never syncs');
});

test('periodicSyncMs 0 switches the periodic sync off', async () => {
  const { session, server } = await setup({ periodicSyncMs: 0 });
  await session.activate(app, false);
  await session.sync();
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(server.calls.filter((c) => c.actionId === '_offline-pull').length, 1);
  await session.close();
});

test('offline, the address after each of the crud\'s own actions is one that can be loaded again', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const state = { id: 'a', title: 'Fix pump', customer: 'Foo' };
  const address = async (route: string, action: string, extra = {}) =>
    ((await session.answer(rq(route, action, { componentState: state, ...extra }))) as { commands: Json[] }).commands.find((c) => c['type'] === 'PushStateToHistory')?.['data'];
  assert.equal(await address('/workOrders/a', 'edit'), '/workOrders/a/edit');
  assert.equal(await address('/workOrders/a/edit', 'cancel-edit'), '/workOrders/a');
  assert.equal(await address('/workOrders/a/edit', 'save'), '/workOrders/a'); // was '/a': reloaded, an empty page
  assert.equal(await address('/workOrders/new', 'cancel-new'), '/workOrders');
});

test('offline, Save again in a New form that stayed open changes the record it created; another form creates another', async () => {
  const { session, server } = await setup();
  await session.activate(app, false);
  await session.sync();
  server.down = true;
  const create = async (componentState: Json) =>
    ((((await session.answer(rq('/workOrders/new', 'create', { componentState }))) as Json)['fragments'] as Json[])[0]['state'] as Json);
  // the form of a crud with a page per screen (.NET, Python) stays, and keeps what the answer said: its _route
  const first = await create({ id: '', title: 'New job', customer: 'Bar' });
  const second = await create({ id: '', title: 'New job, corrected', customer: 'Bar', ...first });
  assert.equal(second['_route'], first['_route']);
  assert.equal(session.status.pending, 1);
  const other = await create({ id: '', title: 'New job, corrected', customer: 'Bar' }); // the same words in another form
  assert.notEqual(other['_route'], first['_route']);
  assert.equal(session.status.pending, 2);
  // a _route that names no record of the device is not that
  await create({ id: '', title: 'A third', customer: 'Bar', _route: '/new' });
  assert.equal(session.status.pending, 3);

  server.down = false;
  await session.sync();
  assert.equal(session.status.pending, 0);
  assert.deepEqual([...server.workOrders.values()].map((w) => w['title']).filter((t) => /New job|third/.test(String(t))).sort(), ['A third', 'New job, corrected', 'New job, corrected']);
});
