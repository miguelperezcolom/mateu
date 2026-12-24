// What the user types while the answer of an earlier action is on its way: it stays, on the screen and in the next save.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);
mock.module('react-native', {
  namedExports: { Platform: { OS: 'ios' }, AccessibilityInfo: { announceForAccessibility() {}, announceForAccessibilityWithOptions() {} }, Share: {}, Linking: {} },
});
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: {} } });
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => {} } });
const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');

type Json = Record<string, any>;
const screen = (state: Json, extra: Json = {}): Json => ({ fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state, component: {
  type: 'ServerSide', id: 'cmp1', route: '/orders', serverSideType: 'app.Orders', actions: [{ id: 'tell' }, { id: 'save' }],
  children: [{ type: 'ClientSide', metadata: { type: 'Form' } }], ...extra } }] });
const stateOnly = (state: Json): Json => ({ fragments: [{ targetComponentId: 'cmp1', action: 'Replace', state }] });

async function opened(state: Json, extra: Json = {}) {
  const session = new MateuSession('http://srv', 'sid');
  const calls: Json[] = [];
  const waiting: ((answer: Json) => void)[] = [];
  (session as any).api = {
    baseUrl: 'http://srv',
    initialLoad: async () => screen(state, extra),
    runAction: (rq: Json) => { calls.push(structuredClone(rq.componentState)); return new Promise((done) => waiting.push(done)); },
  };
  session.notify = () => {};
  const c = new MateuViewController(session);
  await c.initialLoad('/orders');
  return { c, calls, waiting };
}

for (const [how, answer] of [['a redrawn screen', screen], ['a state alone', stateOnly]] as const) {
  test(`typed while the answer is on its way, which is ${how}: it stays, and travels in the next save`, async () => {
    const { c, calls, waiting } = await opened({ id: '1', name: 'Ann', total: 1 });
    const told = c.runAction('tell');
    c.putState('name', 'Bob');
    waiting[0](answer({ id: '1', name: 'Ann', total: 2 }));
    await told;
    assert.equal(c.view.state.name, 'Bob');
    assert.equal(c.view.state.total, 2);
    void c.runAction('save');
    assert.equal(calls[1].name, 'Bob');
  });

  test(`what the server did change wins (${how})`, async () => {
    const { c, waiting } = await opened({ id: '1', name: 'Ann' });
    const told = c.runAction('tell');
    c.putState('name', 'Bob');
    waiting[0](answer({ id: '1', name: 'ANN' }));
    await told;
    assert.equal(c.view.state.name, 'ANN');
  });

  test(`another record in the same form takes nothing of what was typed (${how})`, async () => {
    const { c, waiting } = await opened({ id: '1', name: 'Ann' });
    const told = c.runAction('tell');
    c.putState('name', 'Bob');
    waiting[0](answer({ id: '2', name: 'Ann' }));
    await told;
    assert.equal(c.view.state.name, 'Ann');
  });
}

test('two answers that arrive in the other order do not put the first text back', async () => {
  const { c, waiting } = await opened({ name: '' });
  c.putState('name', 'B');
  const first = c.runAction('tell');
  c.putState('name', 'Bo');
  const second = c.runAction('save');
  waiting[1](stateOnly({ name: 'Bo' }));
  await second;
  waiting[0](stateOnly({ name: 'B' }));
  await first;
  assert.equal(c.view.state.name, 'Bo');
});

test('a row the user edited in a list stays too', async () => {
  const { c, waiting } = await opened({ lines: [{ product: 'pen' }] });
  const told = c.runAction('tell');
  c.putState('lines', [{ product: 'ink', _rowNumber: 0 }]);
  waiting[0](stateOnly({ lines: [{ product: 'pen', _rowNumber: 0 }] }));
  await told;
  assert.deepEqual(c.view.state.lines, [{ product: 'ink', _rowNumber: 0 }]);
});

test('the screen is still unsaved when something was typed since the save left', async () => {
  const { c, waiting } = await opened({ name: 'Ann' }, { confirmOnNavigationIfDirty: true });
  c.putState('name', 'Bob');
  const saved = c.runAction('save');
  c.putState('name', 'Bobby');
  waiting[0]({ ...stateOnly({ name: 'Bob' }), commands: [{ type: 'MarkAsClean' }] });
  await saved;
  assert.equal(c.dirty, true);
});

test('the field being typed in takes the focus back once redrawn; a field nobody is in does not', async () => {
  const { c, waiting } = await opened({ name: 'Ann' });
  c.registerFieldFocus('name', () => {}, () => true);
  c.registerFieldFocus('note', () => {}, () => false);
  const told = c.runAction('tell');
  waiting[0](screen({ name: 'Ann' }));
  await told;
  assert.equal(c.focusAsked, true);
  let focused = false;
  c.registerFieldFocus('name', () => { focused = true; }, () => false);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(focused, true);
});
