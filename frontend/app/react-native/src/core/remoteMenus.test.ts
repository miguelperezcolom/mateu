import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MateuSession } from './MateuSession.ts';
import { appRootOf, expandRemoteMenus, remoteAppOf } from './remoteMenus.ts';

type Dict = Record<string, unknown>;

/** A load answered with an App shell holding `menu`, as a remote Mateu app answers a fresh load. */
const appAnswer = (menu: unknown[]) => ({
  fragments: [{ component: { type: 'ClientSide', metadata: { type: 'App', route: '', serverSideType: 'RemoteApp', menu } } }],
});

function withFetch(impl: (url: string) => Promise<Response>, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = ((url: string) => impl(String(url))) as typeof fetch;
  return run().finally(() => {
    globalThis.fetch = original;
  });
}

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

test('the App of a remote answer: its menu, route and type', () => {
  const app = remoteAppOf(appAnswer([{ label: 'Things', route: '/things' }]));
  assert.deepEqual(app, { menu: [{ label: 'Things', route: '/things' }], route: '', serverSideType: 'RemoteApp' });
  assert.equal(remoteAppOf({ fragments: [{ component: { metadata: { type: 'Form' } } }] }), undefined);
  // an App nested as the first child of a ServerSide counts too
  const nested = { fragments: [{ component: { metadata: { type: 'ServerSide' }, children: [{ metadata: { type: 'App', menu: [] } }] } }] };
  assert.equal(((appRootOf(nested) as Dict)['metadata'] as Dict)['type'], 'App');
});

test('a remote section of the shell gets the remote menu as its submenus, and one that fails stays disabled', async () => {
  const host = new MateuSession('https://shell.example', 'sid', {}, null);
  const app = {
    homeRoute: '/page',
    menu: [
      { label: 'Page', route: '/page' },
      { label: 'Remote navigation', shellLabel: true, remote: true, baseUrl: 'https://remote.example', route: '' },
      { label: 'Offline', remote: true, baseUrl: 'https://down.example', route: '' },
    ],
  };
  const menus: unknown[][] = [];
  await withFetch(
    async (url) => (url.startsWith('https://remote.example') ? json(appAnswer([{ label: 'Things', route: '/things' }, { label: 'Stock', route: '/stock' }])) : new Response('', { status: 503 })),
    async () => {
      await new Promise<void>((done) => {
        expandRemoteMenus(host, app, '/page', ({ menu }) => {
          menus.push(menu);
          if (menus.length === 2) done();
        });
      });
    },
  );
  const last = menus[menus.length - 1] as Dict[];
  const remote = last.find((m) => m['label'] === 'Remote navigation')!;
  // the section keeps its label and gets the remote's pages, each on the remote's own backend
  const pages = (remote['submenus'] as Dict[]).map((m) => [m['label'], m['baseUrl']]);
  assert.deepEqual(pages, [['Things', 'https://remote.example'], ['Stock', 'https://remote.example']]);
  const offline = last.find((m) => m['label'] === 'Offline')!;
  assert.equal(offline['disabled'], true);
});

test('a remote with ONE page stands in for its section (the shared navTree rule)', async () => {
  const host = new MateuSession('https://shell.example', 'sid', {}, null);
  const app = { menu: [{ label: 'Remote navigation', remote: true, baseUrl: 'https://remote.example', route: '' }] };
  let last: Dict[] = [];
  await withFetch(
    async () => json(appAnswer([{ label: 'Things', route: '/things' }])),
    () => new Promise<void>((done) => expandRemoteMenus(host, app, '', ({ menu }) => ((last = menu as Dict[]), done()))),
  );
  assert.deepEqual(last.map((m) => [m['label'], m['baseUrl']]), [['Things', 'https://remote.example']]);
});

test('a shell with no remote sections asks nobody', () => {
  const host = new MateuSession('https://shell.example', 'sid', {}, null);
  let called = false;
  const stop = expandRemoteMenus(host, { menu: [{ label: 'Page', route: '/page' }] }, '', () => {
    called = true;
  });
  stop();
  assert.equal(called, false);
});
