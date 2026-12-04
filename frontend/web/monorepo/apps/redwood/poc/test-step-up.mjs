// Step-up authentication on the Redwood renderer (stepUp.mjs + transport.callMateu): a held answer
// is turned into a question, what the user types goes to `_step-up-verify`, and the SAME request is
// repeated once with the proof the server issued — or nothing runs when the user cancels.
// Run: node test-step-up.mjs (npm test runs it).
import assert from 'node:assert/strict'
import { callMateu } from './transport.mjs'
import {
  STEP_UP_HEADER, confirmStepUp, setStepUpAsker, stepUpChallengeOf, stepUpVerdictOf, withoutStepUpNotice,
} from './stepUp.mjs'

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
