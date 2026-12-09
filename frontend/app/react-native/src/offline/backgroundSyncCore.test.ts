import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveSessions, syncInBackground, syncInBackgroundWhileOpen, type BackgroundSyncable } from './backgroundSyncCore.ts';

const session = (active: boolean, run: () => Promise<{ outcome?: string } | null>, calls: string[], name: string): BackgroundSyncable => ({
  status: { active },
  sync: async () => { calls.push(name); return run(); },
});

test('a wake-up syncs every active session, one after another; inactive ones are left alone', async () => {
  const calls: string[] = [];
  const out = await syncInBackground([
    session(true, async () => ({ outcome: 'synced' }), calls, 'a'),
    session(false, async () => ({ outcome: 'synced' }), calls, 'idle'),
    session(true, async () => ({ outcome: 'synced' }), calls, 'b'),
  ]);
  assert.equal(out, 'synced');
  assert.deepEqual(calls, ['a', 'b']);
});

test('nothing to sync, a sync that failed or threw, and the time budget', async () => {
  assert.equal(await syncInBackground([]), 'nothing');
  assert.equal(await syncInBackground([session(false, async () => null, [], 'x')]), 'nothing');
  const calls: string[] = [];
  assert.equal(await syncInBackground([
    session(true, async () => { throw new Error('boom'); }, calls, 'a'),
    session(true, async () => ({ outcome: 'synced' }), calls, 'b'),
  ]), 'failed');
  assert.deepEqual(calls, ['a', 'b'], 'one failing does not stop the others');
  assert.equal(await syncInBackground([session(true, async () => ({ outcome: 'failed' }), [], 'c')]), 'failed');
  assert.equal(await syncInBackground([session(true, () => new Promise(() => {}), [], 'slow')], 30), 'failed');
});

test('a bound session is synced by the next wake-up until it is removed', () => {
  const s = session(true, async () => null, [], 's');
  const remove = syncInBackgroundWhileOpen(s);
  assert.ok(liveSessions().includes(s));
  remove();
  assert.ok(!liveSessions().includes(s));
});
