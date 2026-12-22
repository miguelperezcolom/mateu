// Step-up authentication on the Redwood renderer (stepUp.mjs + transport.callMateu): a held answer
// is turned into a question, what the user types goes to `_step-up-verify`, and the SAME request is
// repeated once with the proof the server issued — or nothing runs when the user cancels.
// Run: node test-step-up.mjs (npm test runs it).
import assert from 'node:assert/strict'
import { makeDom, FakeEvent } from './test-harness-dom.mjs'

// a page: the module installs its own dialog as the asker when it loads with a document
const { doc } = makeDom()
globalThis.document = doc
const { callMateu } = await import('./transport.mjs')
const {
  STEP_UP_HEADER, confirmStepUp, setStepUpAsker, stepUpAsker, stepUpChallengeOf, stepUpPromptOf,
  stepUpVerdictOf, stepUpVerifyParameters, withoutStepUpNotice,
} = await import('./stepUp.mjs')
const askStepUp = stepUpAsker()

let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })

const held = {
  commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'totp', input: 'code', prompt: null, actionId: 'transfer' } }],
  messages: [{ variant: 'warning', title: "Confirm it's you", text: '…', duration: 0 }],
  fragments: [],
}
const done = { commands: [], messages: [{ variant: 'success', title: '', text: 'Sent', duration: 3000 }], fragments: [] }

const serve = (answer) => {
  const requests = []
  globalThis.fetch = async (url, init) => {
    requests.push({ url, body: JSON.parse(init.body), headers: init.headers })
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => answer(requests.at(-1)) }
  }
  return requests
}

test('the pure pieces read the challenge and the verdict, and drop the notice', async () => {
  assert.equal(stepUpChallengeOf(held).challenge, 'C')
  assert.equal(stepUpChallengeOf(done), undefined)
  assert.deepEqual(stepUpVerdictOf({ fragments: [{ data: { _stepUp: { proof: 'P' } } }] }), { proof: 'P' })
  assert.deepEqual(withoutStepUpNotice(held).messages, [])
  assert.equal(await confirmStepUp(stepUpChallengeOf(held), async () => null, async () => ({ proof: 'P' }), 'x'), null)
})

test('a held action is asked, verified and repeated once with the proof', async () => {
  const realFetch = globalThis.fetch
  const asked = []
  setStepUpAsker(async (challenge, error) => { asked.push([challenge.method, error]); return asked.length === 1 ? '000000' : '123456' })
  const requests = serve((rq) => {
    if (rq.body.actionId === '_step-up-verify') {
      return rq.body.parameters.response === '123456'
        ? { fragments: [{ data: { _stepUp: { proof: 'PROOF' } } }] }
        : { fragments: [{ data: { _stepUp: { error: 'Wrong' } } }] }
    }
    return rq.headers[STEP_UP_HEADER] === 'PROOF' ? done : held
  })
  try {
    const answer = await callMateu('', { route: '/transfer', actionId: 'transfer', componentState: { amount: 100 } })
    assert.deepEqual(answer.messages.map(m => m.text), ['Sent'])
    assert.deepEqual(asked, [['totp', undefined], ['totp', 'Wrong']])
    assert.deepEqual(requests.map(r => r.body.actionId), ['transfer', '_step-up-verify', '_step-up-verify', 'transfer'])
    assert.equal(requests[1].body.parameters.challenge, 'C')
    assert.deepEqual(requests[3].body.componentState, { amount: 100 })
    assert.equal(requests[3].headers[STEP_UP_HEADER], 'PROOF')
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
  }
})

test('cancelling runs nothing and shows nothing', async () => {
  const realFetch = globalThis.fetch
  setStepUpAsker(async () => null)
  const requests = serve(() => held)
  try {
    const answer = await callMateu('', { route: '/transfer', actionId: 'transfer' })
    assert.deepEqual(answer.messages, [])
    assert.deepEqual(answer.commands, [])
    assert.equal(requests.length, 1)
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
  }
})

test('with nobody to ask, the server\'s notice is shown as it came', async () => {
  const realFetch = globalThis.fetch
  setStepUpAsker(undefined)
  serve(() => held)
  try {
    const answer = await callMateu('', { route: '/transfer', actionId: 'transfer' })
    assert.equal(answer.messages.length, 1)
  } finally {
    globalThis.fetch = realFetch
  }
})

test('the dialog: asks, shows the reason of a refusal, submits what was typed, Escape and Cancel cancel', async () => {
  try {
    const opener = doc.createElement('button')
    doc.body.appendChild(opener)
    opener.focus()
    const challenge = { challenge: 'C', method: 'totp', input: 'code' }
    assert.ok(stepUpPromptOf(challenge))
    assert.equal(stepUpPromptOf({ ...challenge, prompt: 'Your PIN' }), 'Your PIN')
    assert.ok(stepUpPromptOf({ ...challenge, input: 'password' }))
    assert.ok(stepUpPromptOf({ ...challenge, input: 'text' }))

    // a refusal is shown, the field marked; typing enables Confirm; submit answers what was typed
    let asked = askStepUp(challenge, 'Wrong code')
    let host = doc.querySelector('.mateu-step-up')
    assert.ok(host, 'the dialog is drawn')
    assert.equal(host.querySelector('form').getAttribute('role'), 'dialog')
    const error = host.querySelector('.mateu-step-up-error')
    assert.equal(error.textContent, 'Wrong code')
    const input = host.querySelector('input')
    assert.equal(input.getAttribute('aria-invalid'), 'true')
    assert.equal(doc.activeElement, input, 'focus on the field')
    const confirm = host.querySelector('.mateu-step-up-confirm')
    input.value = ' 123456 '
    input.dispatchEvent(new FakeEvent('input', { bubbles: true }))
    assert.equal(confirm.disabled, false)
    // Tab stays inside the dialog
    const tab = new FakeEvent('keydown', { bubbles: true })
    tab.key = 'Tab'
    doc.dispatchEvent(tab)
    host.querySelector('form').dispatchEvent(new FakeEvent('submit', { bubbles: true }))
    assert.equal(await asked, '123456')
    assert.equal(doc.querySelector('.mateu-step-up'), null, 'the dialog is gone')
    assert.equal(doc.activeElement, opener, 'focus back on the opener')

    // Cancel and Escape answer null
    asked = askStepUp({ ...challenge, input: 'password' })
    host = doc.querySelector('.mateu-step-up')
    assert.equal(host.querySelector('input').type, 'password')
    host.querySelector('.mateu-step-up-cancel').click()
    assert.equal(await asked, null)
    asked = askStepUp({ ...challenge, input: 'text' })
    const esc = new FakeEvent('keydown', { bubbles: true })
    esc.key = 'Escape'
    doc.dispatchEvent(esc)
    assert.equal(await asked, null)
  } finally {
    setStepUpAsker(undefined)
  }
})

test('a supervisor override: two labelled fields, password-manager-safe, answered as { user, response }', async () => {
  try {
    const challenge = { challenge: 'C', method: 'supervisor', input: 'credentials' }
    assert.ok(stepUpPromptOf(challenge))
    const asked = askStepUp(challenge, 'Those credentials cannot approve this action.')
    const host = doc.querySelector('.mateu-step-up')
    const user = host.querySelector('#mateu-su-user')
    const secret = host.querySelector('#mateu-su-secret')
    assert.ok(host.querySelector('label[for="mateu-su-user"]').textContent)
    assert.ok(host.querySelector('label[for="mateu-su-secret"]').textContent)
    assert.equal(user.getAttribute('autocomplete'), 'off')
    assert.equal(secret.getAttribute('type'), 'password')
    assert.equal(secret.getAttribute('autocomplete'), 'one-time-code')
    assert.equal(secret.getAttribute('aria-invalid'), 'true')
    assert.equal(doc.activeElement, user, 'focus on the user field')
    const confirm = host.querySelector('.mateu-step-up-confirm')
    secret.value = '4321'
    secret.dispatchEvent(new FakeEvent('input', { bubbles: true }))
    assert.equal(confirm.disabled, true, 'the user id is still missing')
    user.value = ' ana '
    user.dispatchEvent(new FakeEvent('input', { bubbles: true }))
    assert.equal(confirm.disabled, false)
    host.querySelector('form').dispatchEvent(new FakeEvent('submit', { bubbles: true }))
    assert.deepEqual(await asked, { user: 'ana', response: '4321' })
  } finally {
    setStepUpAsker(undefined)
  }
})

test('an override sends the approver to _step-up-verify, and a user id only when asked for', async () => {
  const realFetch = globalThis.fetch
  const override = { ...held, commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'supervisor', input: 'credentials' } }] }
  setStepUpAsker(async () => ({ user: 'ana', response: '4321' }))
  const requests = serve((rq) => rq.body.actionId === '_step-up-verify'
    ? { fragments: [{ data: { _stepUp: { proof: 'PROOF' } } }] }
    : rq.headers[STEP_UP_HEADER] === 'PROOF' ? done : override)
  try {
    await callMateu('', { route: '/price', actionId: 'overridePrice' })
    assert.deepEqual(requests[1].body.parameters, { challenge: 'C', user: 'ana', response: '4321' })
    assert.deepEqual(stepUpVerifyParameters(stepUpChallengeOf(held), { user: 'x', response: '1' }), { challenge: 'C', response: '1' })
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
  }
})

test('the asker can be replaced', () => {
  const previous = stepUpAsker()
  const mine = async () => 'x'
  setStepUpAsker(mine)
  assert.equal(stepUpAsker(), mine)
  setStepUpAsker(previous)
})

for (const { name, fn } of queue) {
  try {
    await fn()
    passed++
  } catch (e) {
    console.error('✗ ' + name)
    console.error(e)
    process.exit(1)
  }
}
console.log(`test-step-up: ${passed} OK`)
