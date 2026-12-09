/// <reference types="node" />
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteOfflineStore } from './sqliteOfflineStore.ts';
import { nodeSqlDb } from '../../../../test/nodeSqlDb.ts';
import { recordLocalChange, runSync, type OfflineDataset, type PullPage, type PushResult, type Row, type WireChange } from './engine.ts';

const clean = (dataset: string, key: string, record: Row, extra: object = {}) => ({ dataset, key, record, base: record, localStatus: 'clean' as const, ...extra });

test('records per dataset: put / get / filters / delete / clear (the same contract as the in-memory store)', async () => {
  const s = await SqliteOfflineStore.open(nodeSqlDb());
  const rec = clean('d', 'a', { id: 'a', s: 'x', n: 3, when: null });
  await s.putRecord({ ...rec, version: 2 });
  const back = await s.getRecord('d', 'a');
  assert.deepEqual(back, { ...rec, version: 2 });
  await s.putRecord({ dataset: 'd', key: 'b', record: { s: 'y' }, base: null, localStatus: 'pending', deleted: true });
  await s.putRecord(clean('e', 'a', { s: 'x' }));
  assert.deepEqual((await s.getRecords('d')).map((r) => r.key), ['a']);
  assert.deepEqual((await s.getRecords('d', { includeDeleted: true })).map((r) => r.key), ['a', 'b']);
  assert.deepEqual((await s.getRecords('d', { includeDeleted: true, equals: { s: 'y' } })).map((r) => r.key), ['b']);
  const b = await s.getRecord('d', 'b');
  assert.equal(b?.deleted, true);
  assert.equal(b?.base, null);
  assert.equal(b?.version, undefined);
  await s.deleteRecord('d', 'a');
  assert.equal(await s.getRecord('d', 'a'), null);
  await s.clearDataset('d');
  assert.deepEqual(await s.getRecords('d', { includeDeleted: true }), []);
  assert.equal((await s.getRecords('e')).length, 1);
});

test('an update replaces the row; serverChanged / serverRecord round-trip', async () => {
  const s = await SqliteOfflineStore.open(nodeSqlDb());
  await s.putRecord(clean('d', 'a', { id: 'a', t: 'one' }, { version: 1 }));
  await s.putRecord({ dataset: 'd', key: 'a', record: { id: 'a', t: 'two' }, base: { id: 'a', t: 'one' }, version: 1, localStatus: 'pending', serverChanged: true, serverRecord: { id: 'a', t: 'three' } });
  const r = await s.getRecord('d', 'a');
  assert.equal(r?.record.t, 'two');
  assert.equal(r?.serverChanged, true);
  assert.deepEqual(r?.serverRecord, { id: 'a', t: 'three' });
  assert.equal((await s.getRecords('d')).length, 1);
});

test('the index table answers `equals` on the pack\'s index fields, and is rebuilt when they change', async () => {
  const s = await SqliteOfflineStore.open(nodeSqlDb());
  await s.putRecord(clean('wo', '1', { id: '1', status: 'OPEN', priority: 1 }));
  await s.putRecord(clean('wo', '2', { id: '2', status: 'CLOSED', priority: 1 }));
  await s.setIndexFields('wo', ['status', 'priority']);
  await s.putRecord(clean('wo', '3', { id: '3', status: 'OPEN', priority: 2 }));
  assert.deepEqual((await s.getRecords('wo', { equals: { status: 'OPEN' } })).map((r) => r.key), ['1', '3']);
  assert.deepEqual((await s.getRecords('wo', { equals: { status: 'OPEN', priority: 2 } })).map((r) => r.key), ['3']);
  // a number index value matches the number, not its text
  assert.deepEqual((await s.getRecords('wo', { equals: { priority: '2' } })).map((r) => r.key), []);
  // an un-indexed field is filtered after the read
  assert.deepEqual((await s.getRecords('wo', { equals: { id: '2' } })).map((r) => r.key), ['2']);
  // a record that changes leaves its old index entries behind
  await s.putRecord(clean('wo', '1', { id: '1', status: 'CLOSED', priority: 1 }));
  assert.deepEqual((await s.getRecords('wo', { equals: { status: 'OPEN' } })).map((r) => r.key), ['3']);
  await s.deleteRecord('wo', '3');
  assert.deepEqual((await s.getRecords('wo', { equals: { status: 'OPEN' } })).map((r) => r.key), []);
});

test('cursors, log (in order) and meta', async () => {
  const s = await SqliteOfflineStore.open(nodeSqlDb());
  assert.equal(await s.getCursor('d'), null);
  await s.setCursor('d', 'c1');
  assert.equal(await s.getCursor('d'), 'c1');
  await s.setCursor('d', null);
  assert.equal(await s.getCursor('d'), null);
  const entry = (seq: number) => ({ seq, changeId: `c${seq}`, kind: 'change' as const, dataset: 'd', key: 'k', madeAt: seq, status: 'pending' as const });
  await s.writeLog([entry(3), entry(1), entry(2)]);
  assert.deepEqual((await s.readLog()).map((e) => e.seq), [1, 2, 3]);
  await s.writeLog([entry(2)]);
  assert.deepEqual((await s.readLog()).map((e) => e.changeId), ['c2']);
  assert.equal(await s.getMeta('m'), undefined);
  await s.setMeta('m', { a: 1 });
  assert.deepEqual(await s.getMeta('m'), { a: 1 });
  await s.setMeta('m', undefined);
  assert.equal(await s.getMeta('m'), undefined);
});

test('a transaction rolls back everything on a throw; a nested one joins the outer', async () => {
  const s = await SqliteOfflineStore.open(nodeSqlDb());
  await s.setCursor('d', 'before');
  await assert.rejects(s.transaction(async () => {
    await s.setCursor('d', 'after');
    await s.putRecord(clean('d', 'a', {}));
    await s.writeLog([{ seq: 1, changeId: 'x', kind: 'change', dataset: 'd', key: 'k', madeAt: 0, status: 'pending' }]);
    await s.transaction(async () => s.setMeta('n', 2));
    throw new Error('fail');
  }), /fail/);
  assert.equal(await s.getCursor('d'), 'before');
  assert.equal(await s.getRecord('d', 'a'), null);
  assert.deepEqual(await s.readLog(), []);
  assert.equal(await s.getMeta('n'), undefined);
  assert.equal(await s.transaction(async () => 42), 42);
});

test('it survives a restart (a database file), index fields included', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mateu-offline-'));
  try {
    const file = join(dir, 'ui.db');
    const first = await SqliteOfflineStore.open(nodeSqlDb(file));
    await first.setIndexFields('wo', ['status']);
    await first.putRecord(clean('wo', '1', { id: '1', status: 'OPEN' }));
    await first.close();
    const again = await SqliteOfflineStore.open(nodeSqlDb(file));
    assert.deepEqual((await again.getRecords('wo', { equals: { status: 'OPEN' } })).map((r) => r.key), ['1']);
    await again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the engine runs on it: a local edit pushed, then the server\'s copy pulled', async () => {
  const store = await SqliteOfflineStore.open(nodeSqlDb());
  const dataset: OfflineDataset = { name: 'wo', direction: 'both', key: 'id', conflicts: 'ask' };
  const server = new Map<string, Row>([['1', { id: '1', title: 'Fix pump', version: 1 }], ['2', { id: '2', title: 'Oil', version: 1 }]]);
  const pushes: WireChange[] = [];
  const transport = {
    async pull(): Promise<PullPage> {
      return { upserts: [...server.values()], deletedKeys: [], nextCursor: 'all', more: false, resetRequired: true, versionField: 'version' };
    },
    async push(_d: string, change: WireChange): Promise<PushResult> {
      pushes.push(change);
      const current = server.get(change.key)!;
      if (current.version !== change.baseVersion) return { result: 'conflict', current, currentVersion: current.version };
      const stored = { ...current, ...(change.changedFields ?? {}), version: (current.version as number) + 1 };
      server.set(change.key, stored);
      return { result: 'accepted', newVersion: stored.version, stored };
    },
  };
  const ports = { store, transport, datasets: [dataset], classify: () => ({ kind: 'unknown' }) };
  let result = await runSync(ports);
  assert.equal(result.outcome, 'synced');
  assert.equal((await store.getRecords('wo')).length, 2);
  await recordLocalChange({ store }, dataset, { op: 'update', key: '1', changedFields: { title: 'Fix the pump' } });
  assert.equal((await store.getRecord('wo', '1'))?.localStatus, 'pending');
  result = await runSync(ports);
  assert.equal(result.outcome, 'synced');
  assert.equal(pushes.length, 1);
  assert.deepEqual(pushes[0].changedFields, { title: 'Fix the pump' });
  const after = await store.getRecord('wo', '1');
  assert.equal(after?.localStatus, 'clean');
  assert.equal(after?.version, 2);
  assert.deepEqual(await store.readLog(), []);
});
