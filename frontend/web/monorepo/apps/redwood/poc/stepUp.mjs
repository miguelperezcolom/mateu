// Step-up authentication in the Redwood renderer — the port of libs/mateu `infra/http/stepUp.ts`
// (keep them in step). The server holds a @StepUp action until the request carries a proof it
// issued: callMateu reads the challenge off the answer, asks the user (askStepUp, a dialog drawn
// with Redwood's tokens), sends what they typed to `_step-up-verify` and repeats the request with
// the proof in `X-Mateu-Step-Up`. The client decides nothing: the server checks the proof again.
//
// The verifiers (3.4) add three things to the challenge, all optional and additive on the wire:
//  - `digits`: the answer is a numeric code of that length (a TOTP) — the field becomes a one-time
//    code field (numeric keypad, the OS's code autofill, maxlength);
//  - `enrolment`: the caller has no authenticator yet — the dialog first shows the QR code, a link
//    that opens the authenticator app (on a phone) and the key to type by hand;
//  - input `redirect` + `url`: the user re-authenticates at the identity provider in a popup; the
//    renderer, loaded in that popup at the redirect URI, posts the IdP's answer back to this page
//    (relayStepUpCallback) and it is sent to `_step-up-verify` exactly like a typed code.
import { chromeText } from './i18n.mjs'
import { announce } from './a11y.mjs'

export const STEP_UP_HEADER = 'X-Mateu-Step-Up'
export const STEP_UP_VERIFY_ACTION = '_step-up-verify'
export const MAX_STEP_UP_ATTEMPTS = 6
/** The message the callback page posts to its opener (input `redirect`). */
export const STEP_UP_CALLBACK_MESSAGE = 'mateu-step-up-callback'
/** Every state the OIDC verifier issues starts with it: how the callback page knows it is one. */
export const STEP_UP_STATE_PREFIX = 'msu.'
/** The popup's window name: a second Continue reuses it instead of piling up windows. */
export const STEP_UP_POPUP_NAME = 'mateu-step-up'
const STEP_UP_POPUP_FEATURES = 'popup,width=520,height=680'

/**
 * The verifiers' extras, each kept only when well formed — the same rules as libs/mateu
 * `stepUpExtrasOf` (keep them in step): a code length worth a numeric field (4–10), an enrolment
 * only when complete (it ends up in an <a href> and an <img src>: the link must be an `otpauth:`
 * URI, never `javascript:`, and the picture an image data URL, never a fetch to elsewhere — in an
 * <img> even an SVG runs no script) and an IdP URL only http(s) (window.open of a `javascript:` URL
 * would run it here).
 */
function digitsOf(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 4 && value <= 10 ? value : undefined
}
function enrolmentOf(value) {
  if (!value || typeof value !== 'object') return undefined
  const { uri, secret, qr } = value
  if (typeof uri !== 'string' || !uri.toLowerCase().startsWith('otpauth://')) return undefined
  if (typeof secret !== 'string' || !secret) return undefined
  if (typeof qr !== 'string' || !qr.toLowerCase().startsWith('data:image/')) return undefined
  return { uri, secret, qr }
}
function popupUrlOf(value) {
  if (typeof value !== 'string' || !value) return undefined
  try {
    const protocol = new URL(value).protocol
    return protocol === 'https:' || protocol === 'http:' ? value : undefined
  } catch (e) {
    return undefined
  }
}

/** The challenge an answer carries (a `StepUpRequired` command), if any. */
export function stepUpChallengeOf(increment) {
  const command = (increment?.commands || []).find(c => c?.type === 'StepUpRequired')
  const data = command?.data
  if (!data || typeof data.challenge !== 'string' || !data.challenge) return undefined
  const digits = digitsOf(data.digits), enrolment = enrolmentOf(data.enrolment), url = popupUrlOf(data.url)
  return {
    challenge: data.challenge,
    method: typeof data.method === 'string' ? data.method : '',
    input: typeof data.input === 'string' ? data.input : 'code',
    prompt: typeof data.prompt === 'string' ? data.prompt : undefined,
    actionId: typeof data.actionId === 'string' ? data.actionId : undefined,
    ...(digits ? { digits } : {}),
    ...(enrolment ? { enrolment } : {}),
    ...(url ? { url } : {}),
  }
}

/** The Base32 key in groups of four ("JBSW Y3DP …"): what a person can copy by hand. */
export function groupedSecret(secret) {
  return String(secret || '').replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')
}

/** Whether the challenge is answered at the identity provider, in a popup (input `redirect`). */
export function isRedirectStepUp(challenge) {
  return challenge?.input === 'redirect'
}

/**
 * The callback side of input `redirect`, run at boot BEFORE anything of the app (the jar page's
 * first deferred script, and loadMateuShell before the sign-in): this page was opened by the
 * step-up popup and the IdP sent it back with our `state` → hand the query string to the opener
 * (same origin only: the target origin is our own) and close. True when it did — the caller must
 * not boot the app then. Self-contained on purpose: scripts/index-page.mjs inlines its source.
 * `__mateuInitialSearch` is the query the page was opened with (the VB router drops it).
 */
export function relayStepUpCallback(win) {
  try {
    if (!win || !win.opener || win.opener === win) return false
    const search = typeof win.__mateuInitialSearch === 'string' && win.__mateuInitialSearch ? win.__mateuInitialSearch : win.location.search
    const state = new URLSearchParams(search).get('state')
    if (!state || state.indexOf('msu.') !== 0) return false
    win.opener.postMessage({ type: 'mateu-step-up-callback', response: String(search).replace(/^\?/, '') }, win.location.origin)
    win.close()
    return true
  } catch (e) {
    return false
  }
}

/** The answer once the renderer asks itself: no command, no notice meant for renderers that cannot. */
export function withoutStepUpNotice(increment) {
  return { ...increment, commands: (increment?.commands || []).filter(c => c?.type !== 'StepUpRequired'), messages: [] }
}

/** The proof or the error `_step-up-verify` answered. */
export function stepUpVerdictOf(increment) {
  for (const fragment of increment?.fragments || []) {
    const value = fragment?.data?._stepUp
    if (value && typeof value === 'object') {
      if (typeof value.proof === 'string' && value.proof) return { proof: value.proof }
      if (typeof value.error === 'string' && value.error) return { error: value.error }
    }
  }
  return {}
}

/** Whether the challenge asks for ANOTHER user's id and secret (a supervisor override). */
export function isSupervisorOverride(challenge) {
  return challenge?.input === 'credentials'
}

/**
 * The parameters `_step-up-verify` is sent: the challenge, what was typed and — an override — the
 * approver's user id. Built for the one request, never kept.
 */
export function stepUpVerifyParameters(challenge, answer) {
  return answer.user != null && isSupervisorOverride(challenge)
    ? { challenge: challenge.challenge, user: answer.user, response: answer.response }
    : { challenge: challenge.challenge, response: answer.response }
}

/**
 * Asks until the server gives a proof (returned) or the user cancels (null). The asker answers a
 * string (the one field) or `{ user, response }` (a supervisor override); verify gets the latter.
 */
export async function confirmStepUp(challenge, ask, verify, failedText) {
  let error
  for (let attempt = 0; attempt < MAX_STEP_UP_ATTEMPTS; attempt++) {
    const typed = await ask(challenge, error)
    if (typed == null) return null
    const answer = typeof typed === 'string' ? { response: typed } : typed
    let verdict
    try { verdict = await verify(answer) } catch (e) { verdict = { error: failedText } }
    if (verdict.proof) return verdict.proof
    error = verdict.error || failedText
  }
  return null
}

let stepUpAskerFn = typeof document !== 'undefined' ? (challenge, error) => askStepUp(challenge, error) : undefined

/** How this page asks (tests install their own; none = the server's notice is shown). */
export function setStepUpAsker(next) { stepUpAskerFn = next }
export function stepUpAsker() { return stepUpAskerFn }

/** The prompt the dialog shows: the provider's own, else ours for the input kind. */
export function stepUpPromptOf(challenge) {
  if (challenge.prompt) return challenge.prompt
  return chromeText(challenge.input === 'password' ? 'stepUpPasswordPrompt'
    : challenge.input === 'text' ? 'stepUpTextPrompt'
      : isRedirectStepUp(challenge) ? 'stepUpRedirectPrompt'
        : isSupervisorOverride(challenge) ? 'stepUpCredentialsPrompt' : 'stepUpCodePrompt')
}

/**
 * A field that takes a numeric one-time code (input `code`, or an override's secret when the
 * challenge says `digits`): a plain text field — a `number` field would drop leading zeros and
 * show spinners — with the numeric keypad, the OS's code autofill and, when known, the length.
 */
function asCodeField(input, digits) {
  input.setAttribute('type', 'text')
  input.setAttribute('inputmode', 'numeric')
  input.setAttribute('pattern', '[0-9]*')
  input.setAttribute('autocomplete', 'one-time-code')
  input.setAttribute('spellcheck', 'false')
  input.classList.add('mateu-step-up-code')
  if (digits) input.setAttribute('maxlength', String(digits))
}

/**
 * The enrolment block (the caller has no authenticator yet), drawn above the code field: the QR
 * to scan, a link that opens the authenticator app with the same otpauth: URI (on a phone the user
 * cannot scan their own screen) and the key in groups of four to type by hand — its aria-label
 * reads the plain key, not the groups. It lives in the dialog only: gone with it on close.
 */
function enrolmentBlock(enrolment) {
  const block = document.createElement('div')
  block.className = 'mateu-step-up-enrol'
  block.innerHTML = `
    <h3 id="mateu-su-enrol-title" class="oj-typography-heading-xs"></h3>
    <p id="mateu-su-enrol-prompt" class="oj-typography-body-md"></p>
    <img class="mateu-step-up-qr" width="180" height="180">
    <p class="mateu-step-up-open-app oj-typography-body-md"><a class="oj-link"></a></p>
    <p class="mateu-step-up-manual oj-typography-body-sm"></p>
    <code class="mateu-step-up-secret"></code>`
  block.querySelector('h3').textContent = chromeText('stepUpEnrolTitle')
  block.querySelector('#mateu-su-enrol-prompt').textContent = chromeText('stepUpEnrolPrompt')
  const img = block.querySelector('img')
  if (enrolment.qr) {
    img.setAttribute('src', enrolment.qr)
    img.setAttribute('alt', chromeText('stepUpEnrolQrAlt'))
  } else img.remove()
  const link = block.querySelector('a')
  if (enrolment.uri) {
    link.setAttribute('href', enrolment.uri)
    link.textContent = chromeText('stepUpEnrolOpenApp')
  } else block.querySelector('.mateu-step-up-open-app').remove()
  block.querySelector('.mateu-step-up-manual').textContent = chromeText('stepUpEnrolManual')
  const secret = block.querySelector('code')
  secret.textContent = groupedSecret(enrolment.secret)
  secret.setAttribute('aria-label', enrolment.secret)
  return block
}

/** The window the popup is opened from (tests install a fake one). */
let stepUpWindowRef = typeof window !== 'undefined' ? window : undefined
export function setStepUpWindow(next) { stepUpWindowRef = next }

/**
 * The dialog: a modal with ONE field and Cancel / Confirm, built from plain elements styled with
 * Redwood's tokens (no VB page owns it — a request may come from any chain). role="dialog" +
 * aria-modal, labelled and described; focus on the field, Tab kept inside, Escape cancels.
 *
 * A supervisor override (input `credentials`) gets two labelled fields — the approver's user id
 * and their PIN / password — kept away from the signed-in clerk's password manager: user
 * `autocomplete="off"`, secret `one-time-code` with the 1Password / LastPass ignore hints.
 * Input `redirect` has no field: its Continue opens the identity provider (askRedirect).
 */
function askStepUp(challenge, error) {
  if (isSupervisorOverride(challenge)) return askOverride(challenge, error)
  if (isRedirectStepUp(challenge)) return askRedirect(challenge, error)
  return new Promise(resolve => {
    const previous = document.activeElement
    const host = document.createElement('div')
    host.className = 'mateu-step-up'
    host.innerHTML = `
      <div class="mateu-step-up-backdrop"></div>
      <form class="mateu-step-up-dialog" role="dialog" aria-modal="true" aria-labelledby="mateu-su-title" aria-describedby="mateu-su-prompt">
        <h2 id="mateu-su-title" class="oj-typography-heading-sm"></h2>
        <p id="mateu-su-prompt" class="oj-typography-body-md"></p>
        <input name="response" maxlength="1024" aria-labelledby="mateu-su-prompt">
        <p id="mateu-su-error" class="mateu-step-up-error oj-typography-body-sm" hidden></p>
        <div class="mateu-step-up-buttons">
          <button type="button" class="mateu-step-up-cancel"></button>
          <button type="submit" class="mateu-step-up-confirm" disabled></button>
        </div>
      </form>`
    const form = host.querySelector('form')
    const input = host.querySelector('input')
    const confirm = host.querySelector('.mateu-step-up-confirm')
    host.querySelector('h2').textContent = chromeText('stepUpTitle')
    host.querySelector('#mateu-su-prompt').textContent = stepUpPromptOf(challenge)
    host.querySelector('.mateu-step-up-cancel').textContent = chromeText('stepUpCancel')
    confirm.textContent = chromeText('stepUpConfirm')
    // a first use: set the authenticator up, then type its first code in the same dialog
    if (challenge.enrolment) {
      form.insertBefore(enrolmentBlock(challenge.enrolment), host.querySelector('#mateu-su-prompt'))
      form.setAttribute('aria-describedby', 'mateu-su-enrol-prompt mateu-su-prompt')
    }
    const masked = challenge.input === 'password', code = challenge.input === 'code'
    if (code) asCodeField(input, challenge.digits)
    else {
      input.type = masked ? 'password' : 'text'
      input.autocomplete = masked ? 'current-password' : 'off'
    }
    if (error) {
      const shown = host.querySelector('#mateu-su-error')
      shown.textContent = error
      shown.hidden = false
      input.setAttribute('aria-invalid', 'true')
      input.setAttribute('aria-describedby', 'mateu-su-error')
      announce(error, { politeness: 'assertive' })
    }
    const done = (value) => {
      document.removeEventListener('keydown', onKey, true)
      input.value = ''
      host.remove()
      try { previous?.focus?.() } catch (e) { /* the opener may be gone */ }
      resolve(value)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); return }
      if (e.key !== 'Tab') return
      const link = host.querySelector('.mateu-step-up-open-app a')
      const tabbables = [link, input, host.querySelector('.mateu-step-up-cancel'), confirm].filter(b => b && !b.disabled)
      const at = tabbables.indexOf(document.activeElement)
      const next = (at + (e.shiftKey ? -1 : 1) + tabbables.length) % tabbables.length
      e.preventDefault()
      tabbables[next].focus()
    }
    input.addEventListener('input', () => { confirm.disabled = !input.value.trim() })
    host.querySelector('.mateu-step-up-cancel').addEventListener('click', () => done(null))
    form.addEventListener('submit', (e) => { e.preventDefault(); const typed = input.value.trim(); if (typed) done(typed) })
    document.addEventListener('keydown', onKey, true)
    document.body.appendChild(host)
    input.focus()
  })
}

/** The supervisor-override variant of the dialog: answers `{ user, response }` or null. */
function askOverride(challenge, error) {
  return new Promise(resolve => {
    const previous = document.activeElement
    const host = document.createElement('div')
    host.className = 'mateu-step-up'
    host.innerHTML = `
      <div class="mateu-step-up-backdrop"></div>
      <form class="mateu-step-up-dialog" role="dialog" aria-modal="true" aria-labelledby="mateu-su-title" aria-describedby="mateu-su-prompt" autocomplete="off">
        <h2 id="mateu-su-title" class="oj-typography-heading-sm"></h2>
        <p id="mateu-su-prompt" class="oj-typography-body-md"></p>
        <label for="mateu-su-user" class="mateu-step-up-label oj-typography-body-sm"></label>
        <input id="mateu-su-user" name="mateu-approver" type="text" maxlength="256" autocomplete="off" autocapitalize="none" spellcheck="false" data-1p-ignore data-lpignore="true">
        <label for="mateu-su-secret" class="mateu-step-up-label oj-typography-body-sm"></label>
        <input id="mateu-su-secret" name="mateu-approver-secret" type="password" maxlength="1024" autocomplete="one-time-code" data-1p-ignore data-lpignore="true">
        <p id="mateu-su-error" class="mateu-step-up-error oj-typography-body-sm" hidden></p>
        <div class="mateu-step-up-buttons">
          <button type="button" class="mateu-step-up-cancel"></button>
          <button type="submit" class="mateu-step-up-confirm" disabled></button>
        </div>
      </form>`
    const form = host.querySelector('form')
    const user = host.querySelector('#mateu-su-user')
    const secret = host.querySelector('#mateu-su-secret')
    const confirm = host.querySelector('.mateu-step-up-confirm')
    const cancel = host.querySelector('.mateu-step-up-cancel')
    host.querySelector('h2').textContent = chromeText('stepUpOverrideTitle')
    host.querySelector('#mateu-su-prompt').textContent = stepUpPromptOf(challenge)
    host.querySelector('label[for="mateu-su-user"]').textContent = chromeText('stepUpUserLabel')
    host.querySelector('label[for="mateu-su-secret"]').textContent = chromeText('stepUpSecretLabel')
    cancel.textContent = chromeText('stepUpCancel')
    confirm.textContent = chromeText('stepUpConfirm')
    // the approver answers with the code of THEIR authenticator (supervisor-totp): a code field —
    // a one-time code is no secret worth masking, and the keypad matters on a tablet at the desk.
    // The password-manager ignore hints stay: it is still not the clerk's credential.
    if (challenge.digits) asCodeField(secret, challenge.digits)
    if (error) {
      const shown = host.querySelector('#mateu-su-error')
      shown.textContent = error
      shown.hidden = false
      for (const field of [user, secret]) {
        field.setAttribute('aria-invalid', 'true')
        field.setAttribute('aria-describedby', 'mateu-su-error')
      }
      announce(error, { politeness: 'assertive' })
    }
    const done = (value) => {
      document.removeEventListener('keydown', onKey, true)
      // what was typed does not stay in the page once handed over
      user.value = ''
      secret.value = ''
      host.remove()
      try { previous?.focus?.() } catch (e) { /* the opener may be gone */ }
      resolve(value)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); return }
      if (e.key !== 'Tab') return
      const tabbables = [user, secret, cancel, confirm].filter(b => !b.disabled)
      const at = tabbables.indexOf(document.activeElement)
      const next = (at + (e.shiftKey ? -1 : 1) + tabbables.length) % tabbables.length
      e.preventDefault()
      tabbables[next].focus()
    }
    const ready = () => { confirm.disabled = !(user.value || '').trim() || !(secret.value || '').trim() }
    user.addEventListener('input', ready)
    secret.addEventListener('input', ready)
    cancel.addEventListener('click', () => done(null))
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const id = (user.value || '').trim(), typed = (secret.value || '').trim()
      if (id && typed) done({ user: id, response: typed })
    })
    document.addEventListener('keydown', onKey, true)
    document.body.appendChild(host)
    user.focus()
  })
}

/**
 * Input `redirect` (the OIDC verifier): the prompt and Continue / Cancel, no field. Continue opens
 * the IdP's authorization URL in a popup — from the click itself, or the browser blocks it (then
 * the dialog says so and stays). The answer is the callback page's query string, accepted ONLY
 * from a message of our own origin, sent by that very popup, of our type: any other window that
 * posts here is ignored. The popup closed without answering leaves the dialog open (retry or
 * cancel); Cancel, Escape and a received answer close the popup too. Answers the string or null.
 */
function askRedirect(challenge, error) {
  return new Promise(resolve => {
    const win = stepUpWindowRef
    const previous = document.activeElement
    const host = document.createElement('div')
    host.className = 'mateu-step-up'
    host.innerHTML = `
      <div class="mateu-step-up-backdrop"></div>
      <div class="mateu-step-up-dialog" role="dialog" aria-modal="true" aria-labelledby="mateu-su-title" aria-describedby="mateu-su-prompt">
        <h2 id="mateu-su-title" class="oj-typography-heading-sm"></h2>
        <p id="mateu-su-prompt" class="oj-typography-body-md"></p>
        <p id="mateu-su-error" class="mateu-step-up-error oj-typography-body-sm" role="alert" hidden></p>
        <div class="mateu-step-up-buttons">
          <button type="button" class="mateu-step-up-cancel"></button>
          <button type="button" class="mateu-step-up-confirm mateu-step-up-continue"></button>
        </div>
      </div>`
    const cancel = host.querySelector('.mateu-step-up-cancel')
    const go = host.querySelector('.mateu-step-up-continue')
    const shown = host.querySelector('#mateu-su-error')
    host.querySelector('h2').textContent = chromeText('stepUpTitle')
    host.querySelector('#mateu-su-prompt').textContent = stepUpPromptOf(challenge)
    cancel.textContent = chromeText('stepUpCancel')
    go.textContent = chromeText('stepUpRedirectButton')
    const showError = (text) => {
      shown.textContent = text
      shown.hidden = false
      shown.removeAttribute('hidden')
      host.querySelector('[role="dialog"]').setAttribute('aria-describedby', 'mateu-su-prompt mateu-su-error')
      announce(text, { politeness: 'assertive' })
    }
    if (error) showError(error)
    let popup = null, watch = null
    const stopWatching = () => { if (watch) { clearInterval(watch); watch = null } }
    const onMessage = (event) => {
      if (!popup || event.source !== popup) return
      if (event.origin !== win?.location?.origin) return
      const data = event.data
      if (!data || data.type !== STEP_UP_CALLBACK_MESSAGE || typeof data.response !== 'string') return
      done(data.response)
    }
    const done = (value) => {
      document.removeEventListener('keydown', onKey, true)
      win?.removeEventListener?.('message', onMessage)
      stopWatching()
      try { if (popup && !popup.closed) popup.close() } catch (e) { /* cross-origin while at the IdP: nothing to do */ }
      popup = null
      host.remove()
      try { previous?.focus?.() } catch (e) { /* the opener may be gone */ }
      resolve(value)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); return }
      if (e.key !== 'Tab') return
      const tabbables = [cancel, go]
      const at = tabbables.indexOf(document.activeElement)
      const next = (at + (e.shiftKey ? -1 : 1) + tabbables.length) % tabbables.length
      e.preventDefault()
      tabbables[next].focus()
    }
    go.addEventListener('click', () => {
      let opened = null
      try { opened = challenge.url && win?.open ? win.open(challenge.url, STEP_UP_POPUP_NAME, STEP_UP_POPUP_FEATURES) : null } catch (e) { opened = null }
      if (!opened) { showError(chromeText('stepUpPopupBlocked')); return }
      popup = opened
      // closed without an answer: the dialog stays, Continue opens it again. The reference is
      // kept — the callback posts its answer and THEN closes, so the message may come after this
      // notices the window gone, and it must still be recognised as the popup's
      stopWatching()
      watch = setInterval(() => {
        let closed = true
        try { closed = popup.closed } catch (e) { closed = false }
        if (closed) { stopWatching(); try { go.focus() } catch (e) { /* gone */ } }
      }, 500)
    })
    cancel.addEventListener('click', () => done(null))
    win?.addEventListener?.('message', onMessage)
    document.addEventListener('keydown', onKey, true)
    document.body.appendChild(host)
    go.focus()
  })
}
