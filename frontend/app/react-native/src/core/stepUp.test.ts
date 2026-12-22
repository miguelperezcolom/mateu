import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_STEP_UP_TEXTS, confirmStepUp, groupedSecret, isRedirectStepUp, isSupervisorOverride, MAX_STEP_UP_ATTEMPTS,
  stepUpCallbackResponse, stepUpChallengeOf, stepUpExtrasOf, stepUpPrompt, stepUpRedirectTarget, stepUpTexts,
  stepUpVerdictOf, stepUpVerifyParameters, svgOfDataUrl, withoutStepUpNotice,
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

  const enrolment = { uri: 'otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP&issuer=Mateu', secret: 'JBSWY3DPEHPK3PXP', qr: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"/>') };
  const withData = (data: Record<string, unknown>) =>
    stepUpChallengeOf({ commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'totp', input: 'code', ...data } }] })!;

  it('reads the verifiers’ extras (digits, enrolment, url), validated like libs/mateu stepUpExtrasOf', () => {
    const read = withData({ digits: 6, enrolment });
    assert.equal(read.digits, 6);
    assert.deepEqual(read.enrolment, enrolment);
    // a code length worth a numeric field: integers 4–10 only
    for (const digits of [3, 11, 6.5, '6', null]) assert.equal(withData({ digits }).digits, undefined, String(digits));
    for (const digits of [4, 10]) assert.equal(withData({ digits }).digits, digits);
    // an enrolment is all or nothing: otpauth: link, image data: QR, a secret
    assert.equal(withData({ enrolment: { ...enrolment, uri: 'javascript:alert(1)' } }).enrolment, undefined);
    assert.equal(withData({ enrolment: { ...enrolment, qr: 'https://evil.example/qr.svg' } }).enrolment, undefined);
    assert.equal(withData({ enrolment: { ...enrolment, secret: '' } }).enrolment, undefined);
    assert.equal(withData({ enrolment: 'otpauth://x' }).enrolment, undefined);
    // the IdP URL: http(s) only
    const oidc = withData({ method: 'oidc', input: 'redirect', url: 'https://idp.example/authorize?state=msu.x' });
    assert.equal(oidc.url, 'https://idp.example/authorize?state=msu.x');
    assert.ok(isRedirectStepUp(oidc));
    for (const url of ['javascript:alert(1)', 'not a url', 42]) assert.equal(withData({ input: 'redirect', url }).url, undefined);
    // without extras the challenge reads exactly as before (no undefined keys)
    assert.deepEqual(Object.keys(stepUpChallengeOf(held)!), ['challenge', 'method', 'input', 'prompt', 'actionId']);
    assert.deepEqual(stepUpExtrasOf(null), { digits: undefined, enrolment: undefined, url: undefined });
  });

  it('groups the key by four, and reads the QR’s SVG off its data URL', () => {
    assert.equal(groupedSecret('JBSWY3DPEHPK3PXP'), 'JBSW Y3DP EHPK 3PXP');
    assert.equal(groupedSecret('ABCD EF'), 'ABCD EF');
    assert.equal(svgOfDataUrl(enrolment.qr), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    assert.equal(svgOfDataUrl('data:image/svg+xml;utf8,%3Csvg%2F%3E'), '<svg/>');
    assert.equal(svgOfDataUrl('data:image/png;base64,iVBORw0KGgo='), undefined);
    assert.equal(svgOfDataUrl('data:image/svg+xml;base64,@@@'), undefined);
    assert.equal(svgOfDataUrl(undefined), undefined);
  });

  it('input redirect: an auth session only toward one of the app’s schemes, and only our state answers', () => {
    const at = (redirect: string) => ({ challenge: 'C', method: 'oidc', input: 'redirect',
      url: 'https://idp.example/authorize?client_id=x&redirect_uri=' + encodeURIComponent(redirect) + '&state=msu.abc' });
    assert.equal(stepUpRedirectTarget(at('mateu://step-up'), ['mateu']), 'mateu://step-up');
    assert.equal(stepUpRedirectTarget(at('MyApp://cb'), ['myapp']), 'MyApp://cb');
    // the web app's page (the usual setting), another app's scheme, no URL at all: not catchable here
    assert.equal(stepUpRedirectTarget(at('https://app.example/'), ['mateu', 'https']), undefined);
    assert.equal(stepUpRedirectTarget(at('other://cb'), ['mateu']), undefined);
    assert.equal(stepUpRedirectTarget({ challenge: 'C', method: 'oidc', input: 'redirect' }, ['mateu']), undefined);
    assert.equal(stepUpRedirectTarget({ challenge: 'C', method: 'oidc', input: 'redirect', url: 'https://idp.example/a' }, ['mateu']), undefined);
    assert.equal(stepUpCallbackResponse('mateu://step-up?state=msu.abc&code=xyz'), 'state=msu.abc&code=xyz');
    assert.equal(stepUpCallbackResponse('mateu://step-up?state=msu.abc&error=access_denied#x'), 'state=msu.abc&error=access_denied');
    assert.equal(stepUpCallbackResponse('mateu://step-up?state=other&code=xyz'), undefined);
    assert.equal(stepUpCallbackResponse('mateu://step-up'), undefined);
    assert.equal(stepUpCallbackResponse(null), undefined);
  });

  it('says the redirect prompt, and why the app cannot, in six languages', () => {
    const oidc = { challenge: 'C', method: 'oidc', input: 'redirect' };
    assert.equal(stepUpPrompt(oidc, stepUpTexts('en')), stepUpTexts('en').redirectPrompt);
    assert.equal(stepUpTexts('en').redirectUnsupported, 'This confirmation needs a web browser. Use the web app for this action.');
    const unsupported = new Set(Object.values(ALL_STEP_UP_TEXTS).map((t) => t.redirectUnsupported));
    assert.equal(unsupported.size, 6, 'translated, not copied');
    assert.equal(stepUpTexts('de').enrolOpenApp, 'In der Authenticator-App öffnen');
  });
});
