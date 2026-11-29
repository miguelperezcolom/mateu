import { test } from 'node:test';
import assert from 'node:assert/strict';
import { persistedMemoryStore } from './persistedMemoryStore.ts';

test('the web store survives a reload, and a rolled-back transaction is not written', async () => {
  let saved: string | null = null;
  const first = persistedMemoryStore(() => saved, (v) => { saved = v; });
  await first.putRecord({ dataset: 'd', key: 'a', record: { id: 'a' }, base: null, localStatus: 'pending' });
  await first.setCursor('d', 'c1');
  await assert.rejects(first.transaction(async () => {
    await first.setMeta('m', 1);
    throw new Error('no');
  }));
  const second = persistedMemoryStore(() => saved, () => undefined);
  assert.equal((await second.getRecord('d', 'a'))?.localStatus, 'pending');
  assert.equal(await second.getCursor('d'), 'c1');
  assert.equal(await second.getMeta('m'), undefined);
});
