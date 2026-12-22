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
  stepUpVerdictOf, stepUpVerifyParameters, withoutStepUpNotice, groupedSecret, isRedirectStepUp,
  relayStepUpCallback, setStepUpWindow,
} = await import('./stepUp.mjs')
const { chromeText } = await import('./i18n.mjs')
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

test('the verifiers\' additions are read off the wire, and nothing unsafe gets through', () => {
  const of = (data) => stepUpChallengeOf({ commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'totp', input: 'code', ...data } }] })
  const enrolment = { uri: 'otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP&issuer=Mateu', secret: 'JBSWY3DPEHPK3PXP', qr: 'data:image/svg+xml;base64,PHN2Zy8+' }
  const read = of({ digits: 6, enrolment })
  assert.equal(read.digits, 6)
  assert.deepEqual(read.enrolment, enrolment)
  assert.equal(of({}).digits, undefined)
  assert.equal(of({}).enrolment, undefined)
  assert.equal(of({ digits: '6' }).digits, undefined, 'a number, or nothing')
  assert.equal(of({ digits: 3 }).digits, undefined, 'below 4: no numeric field')
  assert.equal(of({ digits: 11 }).digits, undefined)
  assert.equal(of({ digits: 6.5 }).digits, undefined)
  // an enrolment is all or nothing: a link that is not otpauth:, a QR that is not an image data URL,
  // no secret — dropped whole (the same rules as libs/mateu stepUpExtrasOf)
  assert.equal(of({ enrolment: { ...enrolment, uri: 'javascript:alert(1)' } }).enrolment, undefined)
  assert.equal(of({ enrolment: { ...enrolment, qr: 'https://evil.example/x.svg' } }).enrolment, undefined)
  assert.equal(of({ enrolment: { ...enrolment, secret: '' } }).enrolment, undefined)
  assert.equal(of({ enrolment: 'otpauth://x' }).enrolment, undefined)
  const redirect = of({ method: 'oidc', input: 'redirect', url: 'https://idp.example/authorize?state=msu.x' })
  assert.ok(isRedirectStepUp(redirect))
  assert.equal(redirect.url, 'https://idp.example/authorize?state=msu.x')
  assert.equal(of({ input: 'redirect', url: 'javascript:alert(1)' }).url, undefined)
  assert.equal(of({ input: 'redirect', url: 'not a url' }).url, undefined)
  assert.equal(groupedSecret('JBSWY3DPEHPK3PXP'), 'JBSW Y3DP EHPK 3PXP')
  assert.equal(groupedSecret('ABCDEF'), 'ABCD EF')
  assert.equal(stepUpPromptOf(redirect), chromeText('stepUpRedirectPrompt'))
})

test('enrolment: the QR, the link to the authenticator app and the key in groups, above a code field', async () => {
  try {
    const challenge = {
      challenge: 'C', method: 'totp', input: 'code', digits: 6,
      enrolment: { uri: 'otpauth://totp/Mateu:ana?secret=JBSWY3DPEHPK3PXP', secret: 'JBSWY3DPEHPK3PXP', qr: 'data:image/svg+xml;base64,PHN2Zy8+' },
    }
    const asked = askStepUp(challenge)
    const host = doc.querySelector('.mateu-step-up')
    const enrol = host.querySelector('.mateu-step-up-enrol')
    assert.ok(enrol, 'the enrolment block is drawn')
    assert.equal(enrol.querySelector('h3').textContent, chromeText('stepUpEnrolTitle'))
    assert.equal(enrol.querySelector('#mateu-su-enrol-prompt').textContent, chromeText('stepUpEnrolPrompt'))
    const img = enrol.querySelector('img')
    assert.equal(img.getAttribute('src'), challenge.enrolment.qr)
    assert.equal(img.getAttribute('alt'), chromeText('stepUpEnrolQrAlt'))
    assert.equal(img.getAttribute('width'), '180')
    const link = enrol.querySelector('a')
    assert.equal(link.getAttribute('href'), challenge.enrolment.uri)
    assert.equal(link.textContent, chromeText('stepUpEnrolOpenApp'))
    assert.equal(enrol.querySelector('.mateu-step-up-manual').textContent, chromeText('stepUpEnrolManual'))
    const secret = enrol.querySelector('.mateu-step-up-secret')
    assert.equal(secret.textContent, 'JBSW Y3DP EHPK 3PXP')
    assert.equal(secret.getAttribute('aria-label'), 'JBSWY3DPEHPK3PXP', 'a screen reader reads the plain key')
    // the block comes before the code field, and the dialog is described by both texts
    const form = host.querySelector('form')
    assert.ok(form.children.indexOf(enrol) < form.children.indexOf(host.querySelector('input')))
    assert.equal(form.getAttribute('aria-describedby'), 'mateu-su-enrol-prompt mateu-su-prompt')
    // the code field
    const input = host.querySelector('input')
    assert.equal(input.getAttribute('type'), 'text')
    assert.equal(input.getAttribute('inputmode'), 'numeric')
    assert.equal(input.getAttribute('pattern'), '[0-9]*')
    assert.equal(input.getAttribute('autocomplete'), 'one-time-code')
    assert.equal(input.getAttribute('maxlength'), '6')
    input.value = '123456'
    input.dispatchEvent(new FakeEvent('input', { bubbles: true }))
    form.dispatchEvent(new FakeEvent('submit', { bubbles: true }))
    assert.equal(await asked, '123456')
    assert.equal(doc.querySelector('.mateu-step-up-enrol'), null, 'nothing of the enrolment stays')
  } finally {
    setStepUpAsker(undefined)
  }
})

test('a code field takes the length it is told, and only then; a dialog handed a partial enrolment still shows the key', async () => {
  let asked = askStepUp({ challenge: 'C', method: 'pin', input: 'code' })
  let host = doc.querySelector('.mateu-step-up')
  assert.equal(host.querySelector('input').getAttribute('maxlength'), '1024', 'no digits: the generic limit')
  assert.equal(host.querySelector('input').getAttribute('autocomplete'), 'one-time-code')
  assert.equal(host.querySelector('.mateu-step-up-enrol'), null)
  host.querySelector('.mateu-step-up-cancel').click()
  assert.equal(await asked, null)
  asked = askStepUp({ challenge: 'C', method: 'totp', input: 'code', digits: 8, enrolment: { secret: 'ABCDEFGH' } })
  host = doc.querySelector('.mateu-step-up')
  assert.equal(host.querySelector('input').getAttribute('maxlength'), '8')
  assert.equal(host.querySelector('.mateu-step-up-enrol img'), null)
  assert.equal(host.querySelector('.mateu-step-up-enrol a'), null)
  assert.equal(host.querySelector('.mateu-step-up-secret').textContent, 'ABCD EFGH')
  host.querySelector('.mateu-step-up-cancel').click()
  assert.equal(await asked, null)
})

test('an override with digits: the approver\'s secret is a code field, still away from password managers', async () => {
  const asked = askStepUp({ challenge: 'C', method: 'supervisor-totp', input: 'credentials', digits: 6 })
  const host = doc.querySelector('.mateu-step-up')
  const secret = host.querySelector('#mateu-su-secret')
  assert.equal(secret.getAttribute('type'), 'text')
  assert.equal(secret.getAttribute('inputmode'), 'numeric')
  assert.equal(secret.getAttribute('autocomplete'), 'one-time-code')
  assert.equal(secret.getAttribute('maxlength'), '6')
  assert.ok(secret.hasAttribute('data-1p-ignore'))
  assert.equal(secret.getAttribute('data-lpignore'), 'true')
  const user = host.querySelector('#mateu-su-user')
  user.value = 'ana'
  secret.value = '654321'
  secret.dispatchEvent(new FakeEvent('input', { bubbles: true }))
  host.querySelector('form').dispatchEvent(new FakeEvent('submit', { bubbles: true }))
  assert.deepEqual(await asked, { user: 'ana', response: '654321' })
})

/** A window to open the popup from: records open(), dispatches message events, a popup to close. */
function fakeWindow({ blocked = false } = {}) {
  const listeners = new Map()
  const win = {
    location: { origin: 'https://app.example' },
    opened: [],
    popup: null,
    open(url, name, features) {
      win.opened.push([url, name, features])
      if (blocked) return null
      win.popup = { closed: false, closeCalls: 0, close() { this.closed = true; this.closeCalls++ } }
      return win.popup
    },
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) || []), fn]) },
    removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn)) },
    post(event) { for (const fn of listeners.get('message') || []) fn(event) },
    listening() { return (listeners.get('message') || []).length },
  }
  return win
}

test('redirect: Continue opens the IdP in a popup, and only the popup\'s own message of our origin answers', async () => {
  const win = fakeWindow()
  setStepUpWindow(win)
  try {
    const challenge = { challenge: 'C', method: 'oidc', input: 'redirect', url: 'https://idp.example/authorize?state=msu.x' }
    const asked = askStepUp(challenge)
    const host = doc.querySelector('.mateu-step-up')
    assert.equal(host.querySelector('input'), null, 'no field')
    assert.equal(host.querySelector('#mateu-su-prompt').textContent, chromeText('stepUpRedirectPrompt'))
    const go = host.querySelector('.mateu-step-up-continue')
    assert.equal(go.textContent, chromeText('stepUpRedirectButton'))
    assert.equal(doc.activeElement, go, 'focus on Continue')
    go.click()
    assert.deepEqual(win.opened, [[challenge.url, 'mateu-step-up', 'popup,width=520,height=680']])
    const good = { type: 'mateu-step-up-callback', response: 'state=msu.x&code=abc' }
    // another origin, another window, another type, a response that is no string: all ignored
    win.post({ origin: 'https://evil.example', source: win.popup, data: good })
    win.post({ origin: 'https://app.example', source: {}, data: good })
    win.post({ origin: 'https://app.example', source: win.popup, data: { ...good, type: 'other' } })
    win.post({ origin: 'https://app.example', source: win.popup, data: { ...good, response: 42 } })
    win.post({ origin: 'https://app.example', source: win.popup, data: null })
    assert.ok(doc.querySelector('.mateu-step-up'), 'still asking')
    win.post({ origin: 'https://app.example', source: win.popup, data: good })
    assert.equal(await asked, 'state=msu.x&code=abc')
    assert.equal(doc.querySelector('.mateu-step-up'), null)
    assert.equal(win.listening(), 0, 'the listener is gone')
  } finally {
    setStepUpWindow(undefined)
  }
})

test('redirect: a blocked popup is said and the dialog stays; Cancel closes an open popup; a closed popup leaves the dialog', async () => {
  let win = fakeWindow({ blocked: true })
  setStepUpWindow(win)
  try {
    const challenge = { challenge: 'C', method: 'oidc', input: 'redirect', url: 'https://idp.example/authorize' }
    let asked = askStepUp(challenge, 'The identity provider did not confirm it.')
    let host = doc.querySelector('.mateu-step-up')
    assert.equal(host.querySelector('#mateu-su-error').textContent, 'The identity provider did not confirm it.')
    host.querySelector('.mateu-step-up-continue').click()
    assert.equal(host.querySelector('#mateu-su-error').textContent, chromeText('stepUpPopupBlocked'))
    assert.ok(doc.querySelector('.mateu-step-up'), 'the dialog stays')
    host.querySelector('.mateu-step-up-cancel').click()
    assert.equal(await asked, null)
    assert.equal(win.listening(), 0)

    win = fakeWindow()
    setStepUpWindow(win)
    asked = askStepUp(challenge)
    host = doc.querySelector('.mateu-step-up')
    host.querySelector('.mateu-step-up-continue').click()
    // the user closes the popup without signing in: the dialog stays, Continue can open it again
    win.popup.closed = true
    await new Promise((r) => setTimeout(r, 600))
    assert.ok(doc.querySelector('.mateu-step-up'), 'the dialog stays')
    host.querySelector('.mateu-step-up-continue').click()
    assert.equal(win.opened.length, 2)
    const second = win.popup
    const esc = new FakeEvent('keydown', { bubbles: true })
    esc.key = 'Escape'
    doc.dispatchEvent(esc)
    assert.equal(await asked, null)
    assert.equal(second.closeCalls, 1, 'cancelling closes the popup')
  } finally {
    setStepUpWindow(undefined)
  }
})

test('redirect end to end: the callback\'s query string is sent as the response, like a typed code', async () => {
  const realFetch = globalThis.fetch
  const oidc = { ...held, commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'oidc', input: 'redirect', url: 'https://idp.example/a' } }] }
  setStepUpAsker(async (challenge) => (isRedirectStepUp(challenge) ? 'state=msu.x&code=abc' : null))
  const requests = serve((rq) => rq.body.actionId === '_step-up-verify'
    ? { fragments: [{ data: { _stepUp: { proof: 'PROOF' } } }] }
    : rq.headers[STEP_UP_HEADER] === 'PROOF' ? done : oidc)
  try {
    const answer = await callMateu('', { route: '/wire', actionId: 'wire' })
    assert.deepEqual(answer.messages.map(m => m.text), ['Sent'])
    assert.deepEqual(requests[1].body.parameters, { challenge: 'C', response: 'state=msu.x&code=abc' })
  } finally {
    globalThis.fetch = realFetch
    setStepUpAsker(undefined)
  }
})

/** The popup at the redirect URI: an opener, a query, postMessage and close recorded. */
function callbackWindow(search, { opener = true, initial } = {}) {
  const posted = []
  const win = {
    location: { origin: 'https://app.example', search },
    opener: opener ? { postMessage: (data, origin) => posted.push([data, origin]) } : null,
    closed: false,
    close() { win.closed = true },
    posted,
  }
  if (initial !== undefined) win.__mateuInitialSearch = initial
  return win
}

test('the callback page hands the IdP\'s answer to its opener, same origin only, and closes', () => {
  let win = callbackWindow('?state=msu.abc&code=xyz')
  assert.equal(relayStepUpCallback(win), true)
  assert.deepEqual(win.posted, [[{ type: 'mateu-step-up-callback', response: 'state=msu.abc&code=xyz' }, 'https://app.example']])
  assert.equal(win.closed, true)
  // the IdP's refusal travels too: the server turns it into the error shown
  win = callbackWindow('?state=msu.abc&error=access_denied')
  assert.equal(relayStepUpCallback(win), true)
  assert.equal(win.posted[0][0].response, 'state=msu.abc&error=access_denied')
  // the VB router dropped the query: the one the page was opened with is used
  win = callbackWindow('', { initial: '?state=msu.q&code=1' })
  assert.equal(relayStepUpCallback(win), true)
  assert.equal(win.posted[0][0].response, 'state=msu.q&code=1')
  // not ours: a sign-in callback (another state), no opener, no state — the app boots as usual
  for (const other of [callbackWindow('?state=abc&code=xyz'), callbackWindow('?state=msu.abc&code=1', { opener: false }), callbackWindow('?code=1'), undefined]) {
    assert.equal(relayStepUpCallback(other), false)
    if (other) assert.deepEqual(other.posted, [])
  }
})

test('the jar\'s page relays the callback before Visual Builder: its first parked script, and the rest emptied', async () => {
  const { indexPage, readBuildFacts } = await import('../scripts/index-page.mjs')
  const build = `<html><head><link rel="stylesheet" href="https://cdn.example/jet/1.0/theme.css"/></head><body>
<script>window.vbInitConfig = { JET_URL: 'https://cdn.example/jet/1.0', APP_PATH: 'webApps/app' }</script>
<script src="https://cdn.example/jet/1.0/require/require.js"></script>
<script id="cfg">require.config({"bundles":{}})</script>
<script src="https://cdn.example/vb/1.0/visual-runtime.js"></script></body></html>`
  const page = indexPage(readBuildFacts(build), { appDir: '_redwood', hash: 'h' })
  const span = page.slice(page.indexOf('<!-- AQUIJS -->'))
  const first = /<script type="text\/mateu-deferred">([\s\S]*?)<\/script>/.exec(span)[1]
  assert.match(first, /relayStepUpCallback/)
  const parked = [0, 1, 2].map(() => {
    const el = { attrs: { 'data-src': 'x' }, textContent: 'boot()', removeAttribute(n) { delete this.attrs[n] } }
    return el
  })
  const fakeDoc = { querySelectorAll: (sel) => (sel === 'script[type="text/mateu-deferred"]' ? parked : []) }
  const win = callbackWindow('?state=msu.abc&code=xyz')
  new Function('window', 'document', first)(win, fakeDoc)
  assert.equal(win.posted.length, 1)
  assert.equal(win.closed, true)
  assert.ok(parked.every((el) => !('data-src' in el.attrs) && el.textContent === ''), 'nothing more of the boot runs')
  // an ordinary visit: nothing posted, the boot left alone
  const visit = callbackWindow('?q=1')
  const untouched = [{ attrs: { 'data-src': 'x' }, textContent: 'boot()', removeAttribute(n) { delete this.attrs[n] } }]
  new Function('window', 'document', first)(visit, { querySelectorAll: () => untouched })
  assert.deepEqual(visit.posted, [])
  assert.equal(untouched[0].textContent, 'boot()')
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
