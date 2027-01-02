// What the Vaadin cases added, in the platform-free core every React renderer and the app run on:
// streams of a second action, a load answered with NavigateTo, and the shared corpora's redirects.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);
mock.module('react-native', {
  namedExports: {
    Platform: { OS: 'ios' },
    AccessibilityInfo: { announceForAccessibility: () => {}, announceForAccessibilityWithOptions: () => {} },
    Share: { share: async () => undefined },
    Linking: {},
  },
});
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => undefined } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');
const { redirectOfLoad, bootFailureOf } = await import('./uxRules.ts');

type Json = Record<string, any>;

const screen = (said: string) => ({ fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state: {}, component: {
  type: 'ServerSide', id: 'cmp1', route: '/chat', serverSideType: 'app.Chat', actions: [{ id: 'one', sse: true }, { id: 'two', sse: true }],
  children: [{ type: 'ClientSide', metadata: { type: 'Text', text: said } }],
} }] });

const redirect = { commands: [{ type: 'NavigateTo', data: 'bookings/7' }], fragments: [] };

async function controllerOver(api: Json) {
  const session = new MateuSession('http://srv', 'sid');
  (session as any).api = { baseUrl: 'http://srv', ...api };
  session.notify = () => {};
  const c = new MateuViewController(session);
  c.onRender = () => {};
  const went: [string, boolean][] = [];
  c.stackNavigator = (t, replaceTop) => went.push([t.route, replaceTop]);
  return { c, went };
}

test('the second streamed action of a screen is drawn whole, like the first', async () => {
  const { c } = await controllerOver({
    initialLoad: async () => screen('first'),
    runActionStream: async (rq: Json, on: (i: unknown) => void) => { on(screen(`${rq.actionId} 1`)); on(screen(`${rq.actionId} 2`)); },
  });
  await c.initialLoad('/chat');
  const drawn = () => /"text":"([^"]*)"/.exec(JSON.stringify(c.rendered.component))?.[1];
  await c.runAction('one');
  assert.equal(drawn(), 'one 2');
  await c.runAction('two');
  assert.equal(drawn(), 'two 2');
});

test('a page that answers its own load with NavigateTo takes its place: no step in the history', async () => {
  const { c, went } = await controllerOver({ initialLoad: async () => redirect, navigate: async () => redirect });
  await c.initialLoad('/bookings/new');
  await c.navigate('bookings/new', '_empty', '');
  assert.deepEqual(went, [['bookings/7', true], ['bookings/7', true]]);
});

test('an action, or a view embedded in another, that sends somewhere else leaves a step', async () => {
  const { c, went } = await controllerOver({ initialLoad: async () => screen('x'), runAction: async () => redirect, navigate: async () => redirect });
  await c.initialLoad('/chat');
  await c.runAction('go');
  c.windowless = true;
  await c.navigate('island', '_empty', '');
  assert.deepEqual(went.map(([, replaceTop]) => replaceTop), [false, false]);
});

test('a load that only sends somewhere else is not a failed load', () => {
  assert.equal(redirectOfLoad(redirect), 'bookings/7');
  assert.equal(redirectOfLoad(screen('x')), null);
  assert.equal(redirectOfLoad({ ...screen('x'), commands: redirect.commands }), null);
  assert.equal(bootFailureOf(redirect), null);
  assert.notEqual(bootFailureOf({ fragments: [] }), null);
});
