// Flows that WAIT (3.4) on the native view controller: the `Flow` command runs step by step with
// the web's interpreter and condition evaluator (shared/mateuLib.ts); each RunAction goes through
// the controller's ordinary path and says how it ended (`runActionOutcome`).
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { stubNativePackages } from '../../scripts/test/native-packages.mjs';

stubNativePackages(['react-native', 'expo-web-browser', 'expo-file-system']);
mock.module('react-native', {
  namedExports: {
    Platform: { OS: 'ios' },
    AccessibilityInfo: { announceForAccessibility: () => {}, announceForAccessibilityWithOptions: () => {} },
    Share: { share: async () => {} },
    Linking: {},
  },
});
mock.module('expo-web-browser', { namedExports: { openBrowserAsync: async () => {} } });
mock.module('expo-file-system', { namedExports: { File: class {}, Paths: { cache: '/cache' } } });

const { MateuViewController } = await import('./MateuViewController.ts');
const { MateuSession } = await import('./MateuSession.ts');
const { unconfirmedStepUpAnswer } = await import('./stepUp.ts');

type Json = Record<string, any>;
const tick = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

function harness(answers: (Json | Error)[] = []) {
  const session = new MateuSession('http://srv', 'sid');
  const calls: Json[] = [];
  const notes: Json[] = [];
  const events: string[] = [];
  const queue = [...answers];
  const answer = () => {
    const next = queue.shift() ?? {};
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve(next);
  };
  (session as any).api = {
    baseUrl: 'http://srv',
    initialLoad: () => answer(),
    navigate: () => answer(),
    runAction: (rq: Json) => { calls.push({ ...rq }); return answer(); },
  };
  session.notify = (title, text, variant) => notes.push({ title, text, variant });
  const realDispatch = session.dispatchEvent.bind(session);
  session.dispatchEvent = ((name: string, detail?: unknown) => { events.push(name); return realDispatch(name, detail); }) as any;
  const c = new MateuViewController(session);
  return { session, c, calls, notes, events };
}

const flow = (steps: Json[]) => [{ type: 'Flow', data: { v: 1, steps } }];
const page = (actions: Json[], state: Json = {}) => ({
  fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state,
    component: { type: 'ServerSide', id: 'cmp1', route: '/orders', serverSideType: 'app.Orders',
      children: [{ type: 'ClientSide', metadata: { type: 'Form' } }], actions } }],
});
const saveThen = [
  { id: 'saveOrder', commands: flow([
    { type: 'RunAction', actionId: 'save', onSuccess: [{ type: 'Emit', event: 'saved' }], onError: [{ type: 'Emit', event: 'failed' }] },
    { type: 'Emit', event: 'after' },
  ]) },
  { id: 'save' },
];

test('a flow waits for the server action, then runs onSuccess and the rest', async () => {
  const { c, calls, events } = harness([page(saveThen), {}]);
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('saveOrder'), 'ok');
  assert.deepEqual(calls.map((x) => x.actionId), ['save']);
  assert.deepEqual(events.filter((e) => e !== 'mateu-dirty'), ['saved', 'after']);
});

test('an answer carrying any error message runs onError and ends the flow as an error', async () => {
  const { c, events } = harness([page(saveThen), { messages: [{ variant: 'info', text: 'x' }, { variant: 'error', text: 'Nope' }] }]);
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('saveOrder'), 'error');
  assert.deepEqual(events, ['failed']);
});

test('a failed request runs onError', async () => {
  const { c, events } = harness([page(saveThen), new Error('HTTP 500')]);
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('saveOrder'), 'error');
  assert.deepEqual(events, ['failed']);
});

test('a cancelled step-up runs no branch, and no OnSuccess', async () => {
  const held = unconfirmedStepUpAnswer({ commands: [{ type: 'StepUpRequired', data: {} }], messages: [] }, 'cancelled');
  const { c, events } = harness([page(saveThen), held as Json]);
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('saveOrder'), 'cancelled');
  assert.deepEqual(events, []);
});

test('a step-up whose every attempt was refused is an error: onError runs once', async () => {
  const held = unconfirmedStepUpAnswer({ commands: [{ type: 'StepUpRequired', data: {} }], messages: [] }, 'failed');
  const { c, events } = harness([page(saveThen), held as Json]);
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('saveOrder'), 'error');
  assert.deepEqual(events, ['failed']);
});

test('a declined confirmation is cancelled, not a failure', async () => {
  const { c, session, events, calls } = harness([page([saveThen[0], { id: 'save', confirmationRequired: true }])]);
  (session as any).confirmAction = async () => false;
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('saveOrder'), 'cancelled');
  assert.deepEqual(events, []);
  assert.equal(calls.length, 0);
});

test('a second press while the flow runs is ignored', async () => {
  let release: (v: Json) => void = () => {};
  const { c, session, calls } = harness([page(saveThen)]);
  await c.initialLoad('/orders');
  (session as any).api.runAction = (rq: Json) => { calls.push(rq); return new Promise((r) => { release = r; }); };
  const first = c.runActionOutcome('saveOrder');
  await tick();
  assert.equal(await c.runActionOutcome('saveOrder'), 'cancelled');
  release({});
  assert.equal(await first, 'ok');
  assert.equal(calls.length, 1);
});

test('a view disposed while waiting ends the flow cancelled', async () => {
  const { c, session, events } = harness([page(saveThen)]);
  await c.initialLoad('/orders');
  (session as any).api.runAction = () => new Promise(() => {});
  const running = c.runActionOutcome('saveOrder');
  await tick();
  c.dispose();
  assert.equal(await running, 'cancelled');
  assert.deepEqual(events, []);
});

test('a condition reads the state the answer left, with the web evaluator (a missing value is unknown)', async () => {
  const { c, events } = harness([page([
    { id: 'go', commands: flow([
      { type: 'RunAction', actionId: 'save' },
      { type: 'Emit', event: 'saved', when: 'state.pendingLines > 0' },
      { type: 'Emit', event: 'never', when: '!(state.missing > 0)' },
    ]) },
    { id: 'save' },
  ]), { fragments: [{ targetComponentId: 'cmp1', action: 'Replace', state: { pendingLines: 2 } }] }]);
  await c.initialLoad('/orders');
  assert.equal(await c.runActionOutcome('go'), 'ok');
  assert.deepEqual(events, ['saved']);
});

test('a definition with a mistake runs nothing and tells the user', async () => {
  const { c, notes, calls } = harness([page([{ id: 'go', commands: flow([{ type: 'RunAction', actionId: 'save' }, { type: 'ForEach' }]) }])]);
  const warn = console.warn;
  console.warn = () => {};
  try {
    await c.initialLoad('/orders');
    assert.equal(await c.runActionOutcome('go'), 'error');
  } finally {
    console.warn = warn;
  }
  assert.equal(calls.length, 0);
  assert.equal(notes.at(-1)!.text, 'These steps stopped: the way they are defined has a mistake.');
});
