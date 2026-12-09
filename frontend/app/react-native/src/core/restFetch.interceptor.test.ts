// Every call of a NAMED catalogue source goes through the REST interceptor (libs/mateu
// infra/http/restInterceptor.ts, protocol.md §7) — the hook offline YAML pages answer through —
// with the same RestSourceCall the web builds; an inline source never does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RestSourceCatalogue, fetchExternalJson, restSourceCallOf } from './restFetch.ts';
import { registerRestSourceInterceptor, type RestSourceCall } from '../shared/offlineEngine.ts';

const catalogue = () => {
  const c = new RestSourceCatalogue();
  c.relativeBase = 'http://srv';
  c.register([{ name: 'parts', source: { url: '/api/parts?search=${state.searchText}', itemsPath: 'content' }, totalPath: 'totalElements' },
    { name: 'part-update', source: { url: '/api/parts/${state.id}', method: 'put', body: '{"name":"${state.name}"}' } }]);
  return c;
};

test('the call the interceptor sees: ref, method, state, how the answer is read, the templates', () => {
  const call = restSourceCallOf({ ref: 'part-update' }, { id: 'p1', name: 'Valve' }, true, catalogue())!;
  assert.deepEqual(call, {
    ref: 'part-update', method: 'PUT', url: '', state: { id: 'p1', name: 'Valve' }, itemsPath: undefined, totalPath: null, proxied: true,
    template: { url: '/api/parts/${state.id}', body: '{"name":"${state.name}"}' },
  });
  assert.equal(restSourceCallOf({ ref: 'parts' }, {}, false, catalogue())!.totalPath, 'totalElements');
  assert.equal(restSourceCallOf({ url: 'https://x' }, {}, false, catalogue()), null);
});

test('a direct fetch of a named source goes through the interceptor; an inline one is fetched as always', async () => {
  const realFetch = globalThis.fetch;
  const fetched: string[] = [];
  globalThis.fetch = (async (url: string) => { fetched.push(url); return { ok: true, status: 200, text: async () => '{"online":true}', json: async () => ({ online: true }) }; }) as never;
  const seen: RestSourceCall[] = [];
  try {
    registerRestSourceInterceptor(async (call, online) => {
      seen.push(call);
      return call.state['searchText'] === 'local' ? { content: ['answered here'] } : online();
    });
    const sources = catalogue();
    const resolve = (t: unknown) => String(t ?? '').replace('${state.searchText}', 'local');
    assert.deepEqual(await fetchExternalJson({ ref: 'parts' }, resolve, resolve, sources, { searchText: 'local' }), { content: ['answered here'] });
    assert.deepEqual(fetched, []);
    assert.equal(seen[0].ref, 'parts');
    assert.equal(seen[0].proxied, false);
    assert.equal(seen[0].url, 'http://srv/api/parts?search=local');
    assert.deepEqual(await fetchExternalJson({ ref: 'parts' }, resolve, resolve, sources, { searchText: 'x' }), { online: true });
    assert.equal(fetched.length, 1);
    await fetchExternalJson({ url: 'https://inline/x' }, String, String, sources, {});
    assert.equal(seen.length, 2, 'an inline source is not intercepted');
  } finally {
    registerRestSourceInterceptor(null);
    globalThis.fetch = realFetch;
  }
});
