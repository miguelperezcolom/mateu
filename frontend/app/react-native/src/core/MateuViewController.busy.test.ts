// The busy button in the view controller (core/busyButton.ts): which run shows its control busy, the
// busy label it shows, the one announcement and the action noted on the session's activity for the
// web renderers' pressed control. The a11y edge reaches react-native: the PACKAGE is replaced.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);

const announced: string[] = [];
mock.module('react-native', {
  namedExports: {
    Platform: { OS: 'ios' },
    AccessibilityInfo: {
      announceForAccessibility: (m: string) => announced.push(m),
      announceForAccessibilityWithOptions: (m: string, o: { queue?: boolean }) => announced.push(`${o?.queue ? 'polite' : 'assertive'}:${m}`),
    },
    Share: { share: async () => undefined },
    Linking: {},
  },
});
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => undefined } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');

type Json = Record<string, any>;
const tick = () => new Promise((r) => setTimeout(r, 0));

const actions = [
  { id: 'save', busyLabel: '  Saving…  ' },
  { id: 'refresh' },
  { id: 'autosave', background: true, busyLabel: 'Saving…' },
];

async function harness() {
  const session = new MateuSession('http://srv', 'sid');
  const releases: Record<string, (v: unknown) => void> = {};
  const sent: Json[] = [];
  (session as any).api = {
    baseUrl: 'http://srv',
    initialLoad: () => Promise.resolve({ fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state: {}, component: {
      type: 'ServerSide', id: 'cmp1', route: '/orders', serverSideType: 'app.Orders', actions,
      children: [{ type: 'ClientSide', metadata: { type: 'Form' } }],
    } }] }),
    runAction: (rq: Json) => { sent.push(rq); return new Promise((r) => (releases[rq.actionId] = r)); },
  };
  session.notify = () => {};
  const noted: Json[] = [];
  session.activity.subscribeActions((a) => noted.push(a as Json));
  const c = new MateuViewController(session);
  c.onRender = () => {};
  await c.initialLoad('/orders');
  announced.length = 0;
  return { session, c, releases, noted, sent };
}

test('a pressed run: its control is busy with the busy label, said once, noted for the web control', async () => {
  const { c, releases, noted } = await harness();
  assert.equal(c.busyOf('save', 'Save'), null, 'not in flight: nothing');
  const run = c.runAction('save');
  await tick();
  assert.deepEqual(c.busyOf('save', 'Save'), { busy: true, text: 'Saving…', announce: 'Saving…', veil: 'hidden' });
  assert.deepEqual(c.busyOf('save', null), { busy: true, text: null, announce: 'Saving…', veil: 'hidden' }, 'icon-only: the spinner alone');
  assert.deepEqual(noted, [{ id: 'save', busyLabel: '  Saving…  ', background: false }]);
  assert.deepEqual(announced, ['polite:Saving…']);
  releases['save']!({});
  assert.equal(await run, true);
  assert.equal(c.busyOf('save', 'Save'), null);
  assert.deepEqual(announced, ['polite:Saving…'], 'the end is not announced');
});

test('no busy label: the control keeps its own label and nothing is said', async () => {
  const { c, releases } = await harness();
  const run = c.runAction('refresh');
  await tick();
  assert.deepEqual(c.busyOf('refresh', 'Refresh'), { busy: true, text: 'Refresh', announce: null, veil: 'hidden' });
  assert.deepEqual(announced, []);
  releases['refresh']!({});
  await run;
});

test('a shortcut run is announced but shows no busy control: the bar is its feedback', async () => {
  const { c, releases } = await harness();
  const run = c.runAction('save', undefined, false, false, { kind: 'shortcut' });
  await tick();
  assert.deepEqual(c.busyOf('save', 'Save'), { busy: false, text: null, announce: 'Saving…', veil: 'shown' });
  assert.deepEqual(announced, ['polite:Saving…']);
  releases['save']!({});
  await run;
});

test('a background action (declared, or run as one) is never busy and never said', async () => {
  const { c, releases, noted, sent } = await harness();
  const declared = c.runAction('autosave');
  const asked = c.runAction('save', undefined, false, true);
  await tick();
  assert.equal(c.busyOf('autosave', 'Save')!.busy, false);
  assert.equal(c.busyOf('save', 'Save')!.busy, false);
  assert.deepEqual(announced, []);
  assert.deepEqual(noted.map((n) => n.background), [true, true]);
  assert.deepEqual(sent.map((rq) => rq.background), [true, true], 'not counted by the wait indicator');
  releases['autosave']!({});
  releases['save']!({});
  await Promise.all([declared, asked]);
});

test('an undeclared action: no busy label, the control\'s own label; a nested view asks the view it bubbles to', async () => {
  const { session, c } = await harness();
  assert.equal(c.busyActionOf('search'), null);
  const child = new MateuViewController(session);
  (child as any).bubbleTo = c;
  assert.deepEqual(child.busyActionOf('save'), { id: 'save', busyLabel: '  Saving…  ', background: false });
});
