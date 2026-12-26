// Step-up authentication on the Redwood renderer (stepUp.mjs + transport.callMateu): a held answer
// is turned into a question, what the user types goes to `_step-up-verify`, and the SAME request is
// repeated once with the proof the server issued — or nothing runs when the user cancels.
// Run: node test-step-up.mjs (npm test runs it).
import assert from 'node:assert/strict'
import { makeDom, FakeEvent } from './test-harness-dom.mjs'

// a page: the module installs its own dialog as the asker when it loads with a document
const { doc } = makeDom()
globalThis.document = doc
const { callMateu, runMateuAction, runMateuActionSse } = await import('./transport.mjs')
const { startPolling, setPollingRunner } = await import('./polling.mjs')
const {
  STEP_UP_HEADER, confirmStepUp, setStepUpAsker, stepUpAsker, stepUpChallengeOf, stepUpPromptOf,
  stepUpVerdictOf, withoutStepUpNotice,
  unconfirmedStepUpOf,
} = await import('./stepUp.mjs')
const { answerOutcomeOf } = await import('./actionOutcome.mjs')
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
    assert.equal(answerOutcomeOf(answer), 'cancelled', 'nothing ran, and it is not a failure')
    assert.equal(JSON.stringify(answer).includes('mateuStepUp'), false, 'a mark of ours, not of the wire')
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
  }
})

/** Runs `pay` (held until a proof comes, only 123456 accepted) on a screen that chains on it, and tells
 *  the requests sent and the follow-ups that ran. */
const whatFollows = async (asker, actionId = 'pay', embeddedChrome) => {
  const realFetch = globalThis.fetch
  const tree = { type: 'ServerSide', id: 'p', serverSideType: 'x.Pay', actions: [{ id: 'charge', restAction: { source: { url: '/payments', method: 'POST', proxy: true }, successMessage: 'Charged' } }], children: [], triggers: [
    { type: 'OnSuccess', actionId: 'receipt', calledActionId: 'pay' },
    { type: 'OnError', actionId: 'recover', calledActionId: 'pay' },
  ] }
  const ctx = { id: '__host__', tree, state: {}, data: {}, outbound: { route: '/pay', serverSideType: 'x.Pay', embeddedChrome } }
  const ran = []
  const requests = serve((rq) => {
    if (rq.body.actionId !== '_step-up-verify') return rq.headers[STEP_UP_HEADER] === 'PROOF' ? done : held
    return { fragments: [{ data: { _stepUp: rq.body.parameters.response === '123456' ? { proof: 'PROOF' } : { error: 'Wrong' } } }] }
  })
  try {
    setPollingRunner((id) => ran.push(id))
    startPolling(ctx)
    setStepUpAsker(asker)
    const answer = await runMateuAction('', ctx, '/pay', actionId, {})
    await new Promise((r) => setTimeout(r, 30))
    if (actionId !== 'pay') return answer.messages.map((m) => m.text)
    return { ran, sent: requests.map((r) => r.body.actionId) }
  } finally {
    globalThis.fetch = realFetch
    setPollingRunner(null)
    setStepUpAsker(undefined)
  }
}

test('what follows a step-up: OnSuccess once it is confirmed, nothing after a no, OnError when every attempt is refused', async () => {
  assert.deepEqual(await whatFollows(async () => '123456'), { ran: ['receipt'], sent: ['pay', '_step-up-verify', 'pay'] })
  assert.deepEqual(await whatFollows(async () => null), { ran: [], sent: ['pay'] })
  const answers = ['000000']
  assert.deepEqual(await whatFollows(async () => answers.shift() ?? null), { ran: [], sent: ['pay', '_step-up-verify'] })
  assert.deepEqual((await whatFollows(async () => '000000')).ran, ['recover'])
})

test('a REST action whose source asks for it says it worked only when it did, in an embedded screen too', async () => {
  for (const chrome of [undefined, 'NONE']) {
    assert.deepEqual(await whatFollows(async () => '123456', 'charge', chrome), ['Charged'])
    assert.deepEqual(await whatFollows(async () => null, 'charge', chrome), [])
    assert.deepEqual(await whatFollows(async () => '000000', 'charge', chrome), ['Request failed'])
  }
})

test('a streamed action the server holds did not run (a stream asks for nothing): nothing follows it, the notice says why', async () => {
  const realFetch = globalThis.fetch
  const ctx = { id: '__host__', state: {}, data: {}, outbound: { route: '/pay', serverSideType: 'x.Pay' },
    tree: { type: 'ServerSide', id: 'p', serverSideType: 'x.Pay', actions: [], children: [], triggers: [{ type: 'OnSuccess', actionId: 'receipt', calledActionId: 'import' }] } }
  const ran = []
  globalThis.fetch = async () => new Response(`data:${JSON.stringify(held)}\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
  try {
    setPollingRunner((id) => ran.push(id))
    startPolling(ctx)
    const increments = await runMateuActionSse('', ctx, '/pay', 'import', {})
    await new Promise((r) => setTimeout(r, 30))
    assert.deepEqual(ran, [])
    assert.deepEqual(increments.flatMap((i) => i.messages.map((m) => m.title)), ["Confirm it's you"])
    // nor one that reports an error or that the user cancelled; one cut in the middle of an answer breaks
    const ended = (state) => ({ messages: [], fragments: [], commands: [{ type: 'Progress', data: { taskId: 't1', title: 'Import', state } }] })
    const stream = async (text) => {
      globalThis.fetch = async () => new Response(text, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      return runMateuActionSse('', ctx, '/pay', 'import', {})
    }
    await stream(`data:${JSON.stringify({ messages: [{ variant: 'error', text: 'Row 2' }] })}\n\n`)
    await stream(`data:${JSON.stringify(ended('cancelled'))}\n\n`)
    await assert.rejects(stream('data:{"messa'))
    await new Promise((r) => setTimeout(r, 30))
    assert.deepEqual(ran, [])
  } finally {
    globalThis.fetch = realFetch
    setPollingRunner(null)
  }
})

test('an approver who cancels is a cancel too; attempts never accepted are a failure', async () => {
  const realFetch = globalThis.fetch
  const overridden = { ...held, commands: [{ type: 'StepUpRequired', data: { ...held.commands[0].data, input: 'credentials' } }] }
  serve((rq) => (rq.body.actionId === '_step-up-verify' ? { fragments: [{ data: { _stepUp: { error: 'Wrong' } } }] } : overridden))
  try {
    setStepUpAsker(async () => null)
    assert.equal(answerOutcomeOf(await callMateu('', { route: '/transfer', actionId: 'transfer' })), 'cancelled')
    let asked = 0
    setStepUpAsker(async () => { asked++; return '000000' })
    const refused = await callMateu('', { route: '/transfer', actionId: 'transfer' })
    assert.equal(unconfirmedStepUpOf(refused), 'failed')
    assert.equal(answerOutcomeOf(refused), 'error')
    assert.ok(asked > 1)
    // wrong first, then closed: closed is what the user did last
    asked = 0
    setStepUpAsker(async () => (asked++ ? null : '000000'))
    assert.equal(answerOutcomeOf(await callMateu('', { route: '/transfer', actionId: 'transfer' })), 'cancelled')
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
  }
})

test('a stream ends as its task did: failed, cancelled, or fine', () => {
  const task = (state) => ({ messages: [], commands: [{ type: 'Progress', data: { taskId: 't1', state } }] })
  assert.equal(answerOutcomeOf([task('running'), task('failed')]), 'error')
  assert.equal(answerOutcomeOf([task('running'), task('cancelled')]), 'cancelled')
  assert.equal(answerOutcomeOf([task('running'), task('done')]), 'ok')
})

test('an action the user did not confirm runs neither its OnSuccess nor its OnError', async () => {
  const realFetch = globalThis.fetch
  const { runMateuAction } = await import('./transport.mjs')
  const { startPolling, setPollingRunner, stopPolling } = await import('./polling.mjs')
  const ran = []
  const ctx = { id: 'c1', state: {}, tree: { id: 'c1', serverSideType: 'x.Transfer', triggers: [
    { type: 'OnSuccess', actionId: 'refresh', calledActionId: 'transfer', timeoutMillis: 1 },
    { type: 'OnError', actionId: 'apologise', calledActionId: 'transfer', timeoutMillis: 1 }] } }
  setPollingRunner((id) => ran.push(id))
  startPolling(ctx)
  let answer = held
  serve(() => answer)
  const transfer = async () => {
    await runMateuAction('', ctx, '/transfer', 'transfer', {})
    await new Promise((r) => setTimeout(r, 20))
    return ran.splice(0)
  }
  try {
    setStepUpAsker(async () => null)
    assert.deepEqual(await transfer(), [])
    answer = done
    assert.deepEqual(await transfer(), ['refresh'])
    answer = { ...done, messages: [{ variant: 'error', text: 'No funds' }] }
    assert.deepEqual(await transfer(), ['apologise'])
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
    setPollingRunner(null)
    if (stopPolling) stopPolling()
  }
})

test('with nobody to ask, the server\'s notice is shown as it came', async () => {
  const realFetch = globalThis.fetch
  setStepUpAsker(undefined)
  serve(() => held)
  try {
    const answer = await callMateu('', { route: '/transfer', actionId: 'transfer' })
    assert.equal(answer.messages.length, 1)
    assert.equal(answerOutcomeOf(answer), 'error', 'still held: it did not run')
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
