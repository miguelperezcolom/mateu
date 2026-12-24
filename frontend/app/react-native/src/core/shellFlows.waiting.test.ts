// Flows that WAIT (3.4) at app scope: a menu leaf runs its flow step by step (runShellFlow), and
// the corpus every renderer runs (conformance/client/flow-steps.json) decides the same here — the
// native renderer imports the web's interpreter and condition evaluator (shared/mateuLib.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { menuLeafWaitingFlow, runShellFlow, type ShellEffect, type ShellFlowSurface } from './shellFlows.ts';
import { evaluateCondition, type FlowOutcome } from '../shared/mateuLib.ts';

type Json = Record<string, any>;
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../../conformance/client/flow-steps.json', import.meta.url)), 'utf8',
)) as { contexts: Record<string, Json>; conditions: { name: string; context: string; expr: string; expected: unknown }[] };

assert.ok(corpus.conditions.length > 0, 'the corpus has conditions');
for (const c of corpus.conditions) {
  test(`flow steps (when): ${c.name}`, () => {
    const result = evaluateCondition(c.expr, corpus.contexts[c.context]);
    const decided = result.ok ? !!result.value : { $unknown: true };
    assert.deepEqual(decided, c.expected);
  });
}

const surface = (answers: FlowOutcome[] = [], over: Partial<ShellFlowSurface> = {}) => {
  const effects: ShellEffect[] = [];
  const ran: string[] = [];
  const s: ShellFlowSurface = {
    actions: [],
    catalogue: [],
    effect: (e) => effects.push(e),
    runAppAction: async (id) => { ran.push(id); return answers.shift() ?? 'ok'; },
    appState: () => ({ tenant: 't1' }),
    route: () => ({}),
    alive: () => true,
    notify: () => {},
    ...over,
  };
  return { s, effects, ran };
};
const leaf = { rules: [{ action: 'RunAction', actionId: 'syncAndGo' }] };
const shell = (steps: Json[]) => [{ id: 'syncAndGo', commands: [{ type: 'Flow', data: { v: 1, steps } }] }];

test('a menu leaf whose action carries a Flow is a flow that waits', () => {
  assert.equal(menuLeafWaitingFlow(leaf, shell([]), [])?.actionId, 'syncAndGo');
  assert.equal(menuLeafWaitingFlow(leaf, [{ id: 'syncAndGo', commands: [{ type: 'NavigateTo', data: 'x' }] }], []), undefined);
});

test('a menu flow waits for the app action, then goes on with onSuccess (reading appState)', async () => {
  const actions = shell([{ type: 'RunAction', actionId: 'sync', onSuccess: [
    { type: 'Navigate', route: 'customers', when: "appState.tenant === 't1'" },
  ], onError: [{ type: 'Navigate', route: 'help' }] }]);
  const { s, effects, ran } = surface(['ok'], { actions });
  const flow = menuLeafWaitingFlow(leaf, actions, [])!;
  assert.equal(await runShellFlow(flow.actionId, flow.flow, s), 'ok');
  assert.deepEqual(ran, ['sync']);
  assert.deepEqual(effects, [{ kind: 'navigate', route: 'customers' }]);
});

test('a failed app action runs onError', async () => {
  const actions = shell([{ type: 'RunAction', actionId: 'sync', onSuccess: [{ type: 'Emit', event: 'never' }], onError: [{ type: 'Emit', event: 'failed' }] }]);
  const { s, effects } = surface(['error'], { actions });
  const flow = menuLeafWaitingFlow(leaf, actions, [])!;
  assert.equal(await runShellFlow(flow.actionId, flow.flow, s), 'error');
  assert.deepEqual(effects.map((e) => e.kind === 'event' && e.eventName), ['failed']);
});

test('a menu flow has no page state: a page value is missing, the step is skipped', async () => {
  const actions = shell([{ type: 'Emit', event: 'never', when: 'state.total > 0' }, { type: 'Emit', event: 'shown' }]);
  const { s, effects } = surface([], { actions });
  const warn = console.warn;
  console.warn = () => {};
  try {
    const flow = menuLeafWaitingFlow(leaf, actions, [])!;
    assert.equal(await runShellFlow(flow.actionId, flow.flow, s), 'ok');
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(effects.map((e) => e.kind === 'event' && e.eventName), ['shown']);
});

test('a RunAction to another shell flow runs it in the app; a rejected app action is an error', async () => {
  const actions = [
    ...shell([{ type: 'RunAction', actionId: 'inner', onSuccess: [{ type: 'Emit', event: 'after' }] }]),
    { id: 'inner', commands: [{ type: 'DispatchEvent', data: { eventName: 'inner' } }] },
  ];
  const { s, effects, ran } = surface([], { actions });
  const flow = menuLeafWaitingFlow(leaf, actions, [])!;
  assert.equal(await runShellFlow(flow.actionId, flow.flow, s), 'ok');
  assert.deepEqual(ran, []);
  assert.deepEqual(effects.map((e) => e.kind === 'event' && e.eventName), ['inner', 'after']);

  const failing = surface([], { actions: shell([{ type: 'RunAction', actionId: 'sync' }]), runAppAction: () => Promise.reject(new Error('x')) });
  assert.equal(await runShellFlow('syncAndGo', { v: 1, steps: [{ type: 'RunAction', actionId: 'sync' }] } as never, failing.s), 'error');
});
