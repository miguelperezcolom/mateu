import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_STEP_UP_TEXTS, confirmStepUp, isSupervisorOverride, MAX_STEP_UP_ATTEMPTS, stepUpChallengeOf, stepUpPrompt,
  stepUpTexts, stepUpVerdictOf, stepUpVerifyParameters, withoutStepUpNotice,
} from './stepUp.ts';

const held = {
  commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'totp', input: 'code', prompt: null, actionId: 'transfer' } }],
  messages: [{ variant: 'warning', title: "Confirm it's you", text: '…', duration: 0 }],
  fragments: [],
};

describe('step-up on the native client (mirror of libs/mateu stepUp.ts)', () => {
  it('reads the challenge, and nothing off an ordinary answer', () => {
    assert.deepEqual(stepUpChallengeOf(held), { challenge: 'C', method: 'totp', input: 'code', prompt: undefined, actionId: 'transfer' });
    assert.equal(stepUpChallengeOf({ commands: [{ type: 'NavigateTo' }] }), undefined);
    assert.equal(stepUpChallengeOf(null), undefined);
  });

  it('drops the command and the notice once the client asks', () => {
    assert.deepEqual(withoutStepUpNotice(held), { ...held, commands: [], messages: [] });
  });

  it('reads the verdict', () => {
    assert.deepEqual(stepUpVerdictOf({ fragments: [{ data: { _stepUp: { proof: 'P' } } }] }), { proof: 'P' });
    assert.deepEqual(stepUpVerdictOf({ fragments: [{ data: { _stepUp: { error: 'No' } } }] }), { error: 'No' });
  });

  it('asks again with the server’s words, stops on cancel and after a bound', async () => {
    const errors: (string | undefined)[] = [];
    const answers = ['1', '2'];
    const proof = await confirmStepUp(stepUpChallengeOf(held)!, async (_c, e) => { errors.push(e); return answers.shift() ?? null; },
      async ({ response }) => (response === '2' ? { proof: 'P' } : { error: 'Wrong' }), 'Failed');
    assert.equal(proof, 'P');
    assert.deepEqual(errors, [undefined, 'Wrong']);
    let asked = 0;
    assert.equal(await confirmStepUp(stepUpChallengeOf(held)!, async () => { asked++; return 'x'; }, async () => { throw new Error('net'); }, 'Failed'), null);
    assert.equal(asked, MAX_STEP_UP_ATTEMPTS);
  });

  it('speaks six languages, and the provider’s prompt wins', () => {
    for (const texts of Object.values(ALL_STEP_UP_TEXTS)) for (const v of Object.values(texts)) assert.ok(v.length > 0);
    assert.equal(stepUpTexts('es-ES').confirm, 'Confirmar');
    assert.equal(stepUpPrompt({ challenge: 'C', method: 'totp', input: 'password' }, stepUpTexts('en')), 'Enter your password.');
    assert.equal(stepUpPrompt({ challenge: 'C', method: 'x', input: 'code', prompt: 'Code from SMS' }, stepUpTexts('en')), 'Code from SMS');
  });

  it('a supervisor override sends the approver’s user id with the secret, a user id only when asked for', async () => {
    const override = { challenge: 'C', method: 'supervisor', input: 'credentials' };
    assert.equal(isSupervisorOverride(override), true);
    const sent: Record<string, string>[] = [];
    const proof = await confirmStepUp(override, async () => ({ user: 'ana', response: '4321' }),
      async (answer) => { sent.push(stepUpVerifyParameters(override, answer)); return { proof: 'P' }; }, 'Failed');
    assert.equal(proof, 'P');
    assert.deepEqual(sent, [{ challenge: 'C', user: 'ana', response: '4321' }]);
    assert.deepEqual(stepUpVerifyParameters(stepUpChallengeOf(held)!, { user: 'x', response: '1' }), { challenge: 'C', response: '1' });
    assert.equal(stepUpPrompt(override, stepUpTexts('en')), stepUpTexts('en').credentialsPrompt);
  });
});
