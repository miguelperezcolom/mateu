/// <reference types="node" />
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { OfflineDatabases, databaseNameOf, type OpenOfflineStore } from './databases.ts';
import { SqliteOfflineStore } from './sqliteOfflineStore.ts';
import { nodeSqlDb } from '../../../../test/nodeSqlDb.ts';
import type { KeyValueStore } from './digest.ts';

const kv = (): KeyValueStore & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, get: async (k) => map.get(k) ?? null, set: async (k, v) => void map.set(k, v), remove: async (k) => void map.delete(k) };
};

function setup(openable = true) {
  const keys = kv();
  const meta = kv();
  const files = new Map<string, { db: ReturnType<typeof nodeSqlDb>; key: string }>();
  const deleted: string[] = [];
  const dbs = new OfflineDatabases({
    keys, meta,
    openStore: async (name, keyHex) => {
      if (!openable) return null;
      let f = files.get(name);
      if (!f) files.set(name, (f = { db: nodeSqlDb(), key: keyHex }));
      assert.equal(f.key, keyHex, 'the same key every time');
      return Object.assign(await SqliteOfflineStore.open(f.db), { close: async () => undefined }) as unknown as OpenOfflineStore;
    },
    deleteStore: async (name) => {
      deleted.push(name);
      files.delete(name);
    },
    random: (b) => b.fill(7),
  });
  return { dbs, keys, meta, files, deleted };
}

test('one database per UI and owner, each with its own key; nobody → none', async () => {
  const { dbs, keys, files } = setup();
  const ana = await dbs.storeFor('field', 'ana');
  const again = await dbs.storeFor('field', 'ana');
  assert.ok(ana);
  assert.equal(ana, again);
  const bernat = await dbs.storeFor('field', 'bernat');
  assert.notEqual(bernat, ana);
  assert.equal(await dbs.storeFor('field', null), null);
  assert.equal(files.size, 2);
  assert.equal(keys.map.size, 2);
  assert.ok([...keys.map.values()].every((k) => /^[0-9a-f]{64}$/.test(k)));
  // the owner is never written in clear in a name
  assert.ok(!databaseNameOf('field', 'https://idp|ana').includes('ana'));
  // what one wrote, the other does not see
  await ana!.setMeta('x', 1);
  assert.equal(await bernat!.getMeta('x'), undefined);
});

test('a closed (signed-out) database opens again for the same owner with its data', async () => {
  const { dbs } = setup();
  const s = await dbs.storeFor('field', 'ana');
  await s!.setMeta('kept', true);
  await dbs.close('field', 'ana');
  assert.equal(await (await dbs.storeFor('field', 'ana'))!.getMeta('kept'), true);
});

test('removing the UI deletes every database it has and their keys', async () => {
  const { dbs, keys, meta, deleted } = setup();
  await dbs.storeFor('field', 'ana');
  await dbs.storeFor('field', 'bernat');
  await dbs.storeFor('other', 'ana');
  await dbs.removeUi('field');
  assert.deepEqual(deleted.sort(), [databaseNameOf('field', 'ana'), databaseNameOf('field', 'bernat')].sort());
  assert.equal(keys.map.size, 1);
  assert.equal([...meta.map.keys()].filter((k) => k.includes('.field.')).length, 0);
});

test('a platform without SQLite answers null: offline off, nothing indexed', async () => {
  const { dbs, meta } = setup(false);
  assert.equal(await dbs.storeFor('field', 'ana'), null);
  assert.equal(meta.map.size, 0);
});

test('a database that cannot be opened (a wrong key, a broken file) turns offline off and is tried again later', async () => {
  const keys = kv();
  const meta = kv();
  let attempts = 0;
  let broken = true;
  const dbs = new OfflineDatabases({
    keys, meta,
    openStore: async () => {
      attempts++;
      if (broken) throw Object.assign(new Error('file is not a database'), { name: 'SQLiteError' });
      return Object.assign(await SqliteOfflineStore.open(nodeSqlDb()), { close: async () => { throw new Error('already closed'); } }) as unknown as OpenOfflineStore;
    },
    deleteStore: async () => { throw new Error('busy'); },
    random: (b) => b.fill(1),
  });
  assert.equal(await dbs.storeFor('field', 'ana'), null);
  await new Promise((r) => setTimeout(r, 0));
  broken = false;
  // the failure was not kept: the next ask opens it
  assert.ok(await dbs.storeFor('field', 'ana'));
  assert.equal(attempts, 2);
  // an index that cannot be read is an empty one; a store that fails to close or delete does not stop the removal
  await dbs.close('field', 'ana');
  meta.map.set('mateu.offline.field.databases', '{broken');
  await dbs.storeFor('field', 'ana');
  await dbs.removeUi('field');
  assert.equal(meta.map.has('mateu.offline.field.databases'), false);
});
