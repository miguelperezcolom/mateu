// What follows a @StepUp action (its OnSuccess / OnError triggers), from the press to the requests
// that reach the server: the real controller, scheduler and client, with the network replaced. The
// action runs only once the user is confirmed, so what waits for its success must not run before.
import { afterEach, mock, test } from 'node:test';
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
const { MAX_STEP_UP_ATTEMPTS, setStepUpAsker, STEP_UP_HEADER, STEP_UP_VERIFY_ACTION } = await import('./stepUp.ts');

const nothing = { fragments: [], commands: [], messages: [] };
const held = {
  fragments: [],
  commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'totp', input: 'code', prompt: null, actionId: 'pay' } }],
  messages: [{ variant: 'warning', title: "Confirm it's you", text: '…', duration: 0 }],
};
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; setStepUpAsker(undefined); });

/** Presses `pay` (held until a proof comes, only 123456 accepted) and tells what was sent and how the run ended. */
async function press(asker: () => Promise<string | null>, actionId = 'pay', streamed: unknown[] = []) {
  const sent: string[] = [];
  globalThis.fetch = (async (_url: unknown, init: RequestInit) => {
    const rq = JSON.parse(String(init.body));
    sent.push(rq.actionId);
    const answer = rq.actionId === STEP_UP_VERIFY_ACTION
      ? { ...nothing, fragments: [{ data: { _stepUp: rq.parameters.response === '123456' ? { proof: 'P' } : { error: 'Wrong' } } }] }
      : ['pay', '__restfetch__'].includes(rq.actionId) && !new Headers(init.headers).get(STEP_UP_HEADER) ? held : nothing;
    return new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  const session = new MateuSession('http://srv', 'sid');
  (session.api as any).initialLoad = () => Promise.resolve({ fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state: {}, component: {
    type: 'ServerSide', id: 'c1', route: '/pay', serverSideType: 'x.Pay',
    actions: [{ id: 'pay' }, { id: 'receipt' }, { id: 'recover' }, { id: 'import', sse: true }, {
      id: 'charge', restAction: { source: { url: '/payments', method: 'POST', proxy: true }, successMessage: 'Charged' },
    }],
    triggers: [
      { type: 'OnSuccess', calledActionId: 'pay', actionId: 'receipt' },
      { type: 'OnError', calledActionId: 'pay', actionId: 'recover' },
      { type: 'OnSuccess', calledActionId: 'import', actionId: 'receipt' },
      { type: 'OnError', calledActionId: 'import', actionId: 'recover' },
    ],
    children: [{ type: 'ClientSide', metadata: { type: 'Form' } }],
  } }] });
  (session.api as any).runActionStream = async (rq: { actionId: string }, onIncrement: (i: unknown) => void) => {
    sent.push(rq.actionId);
    for (const increment of streamed) {
      if (increment instanceof Error) throw increment;
      onIncrement(increment);
    }
  };
  const said: string[] = [];
  session.notify = ((_title: string | null, text: string) => { said.push(text); }) as typeof session.notify;
  const c = new MateuViewController(session);
  c.onRender = () => {};
  await c.initialLoad('/pay');
  setStepUpAsker(asker);
  sent.length = 0;
  const went = await c.runAction(actionId);
  await new Promise((r) => setTimeout(r, 30));
  return actionId === 'charge' ? { went, said } : { went, sent };
}

test('a confirmed step-up: the action runs and its OnSuccess follows, once', async () => {
  assert.deepEqual(await press(async () => '123456'), { went: true, sent: ['pay', STEP_UP_VERIFY_ACTION, 'pay', 'receipt'] });
});

test('the user says no: the action did not run, so neither its OnSuccess nor its OnError does', async () => {
  assert.deepEqual(await press(async () => null), { went: false, sent: ['pay'] });
});

test('a no after a wrong answer is still a no', async () => {
  const answers = ['000000'];
  assert.deepEqual(await press(async () => answers.shift() ?? null), { went: false, sent: ['pay', STEP_UP_VERIFY_ACTION] });
});

test('every attempt refused: the action failed, its OnError runs once and its OnSuccess does not', async () => {
  assert.deepEqual(await press(async () => '000000'),
    { went: false, sent: ['pay', ...Array(MAX_STEP_UP_ATTEMPTS).fill(STEP_UP_VERIFY_ACTION), 'recover'] });
});

test('a REST action whose source asks for it says it worked only when it did', async () => {
  assert.deepEqual(await press(async () => '123456', 'charge'), { went: true, said: ['Charged'] });
  assert.deepEqual(await press(async () => null, 'charge'), { went: false, said: [] });
  const refused = await press(async () => '000000', 'charge');
  assert.equal(refused.went, false);
  assert.match(refused.said!.join(), /failed/i);
});

test('a streamed action the server holds did not run (a stream asks for nothing): its OnError follows, once', async () => {
  assert.deepEqual(await press(async () => '123456', 'import', [held]), { went: false, sent: ['import', 'recover'] });
  assert.deepEqual(await press(async () => '123456', 'import', [nothing, nothing]), { went: true, sent: ['import', 'receipt'] });
});

const progress = (state: string) => ({ ...nothing, commands: [{ type: 'Progress', data: { taskId: 't1', title: 'Import', state } }] });
const error = { ...nothing, messages: [{ variant: 'error', text: 'Row 2' }] };
for (const [name, streamed, went, follows] of [
  ['a task that ends well', [progress('running'), progress('done')], true, ['receipt']],
  ['an error, and more after it', [nothing, error, nothing], false, ['recover']],
  ['two errors', [error, error], false, ['recover']],
  ['a task that fails', [progress('running'), progress('failed')], false, ['recover']],
  ['a task the user cancels', [progress('running'), progress('cancelled')], false, []],
  ['the connection breaks', [nothing, new TypeError('network error')], false, ['recover']],
] as [string, unknown[], boolean, string[]][]) {
  test(`what follows a stream: ${name}`, async () => {
    const run = await press(async () => null, 'import', streamed);
    assert.deepEqual({ ...run, sent: run.sent!.filter((a) => !a.startsWith('_progress')) }, { went, sent: ['import', ...follows] });
  });
}

test('a stream cut in the middle of an answer is a broken connection, even if it closed politely', async () => {
  globalThis.fetch = (async () => new Response(`data:${JSON.stringify(nothing)}\n\ndata:{"messa`, { headers: { 'Content-Type': 'text/event-stream' } })) as typeof fetch;
  const received: unknown[] = [];
  const request = { route: '/pay', actionId: 'import' } as Parameters<InstanceType<typeof MateuSession>['api']['runActionStream']>[0];
  await assert.rejects(new MateuSession('http://srv', 'sid').api.runActionStream(request, (i) => received.push(i)), /network error/);
  assert.deepEqual(received, [nothing]);
});
