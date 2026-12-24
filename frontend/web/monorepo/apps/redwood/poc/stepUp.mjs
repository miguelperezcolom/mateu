// Step-up authentication in the Redwood renderer — the port of libs/mateu `infra/http/stepUp.ts`
// (keep them in step). The server holds a @StepUp action until the request carries a proof it
// issued: callMateu reads the challenge off the answer, asks the user (askStepUp, a dialog drawn
// with Redwood's tokens), sends what they typed to `_step-up-verify` and repeats the request with
// the proof in `X-Mateu-Step-Up`. The client decides nothing: the server checks the proof again.
import { chromeText } from './i18n.mjs'
import { announce } from './a11y.mjs'

export const STEP_UP_HEADER = 'X-Mateu-Step-Up'
export const STEP_UP_VERIFY_ACTION = '_step-up-verify'
export const MAX_STEP_UP_ATTEMPTS = 6

/** The challenge an answer carries (a `StepUpRequired` command), if any. */
export function stepUpChallengeOf(increment) {
  const command = (increment?.commands || []).find(c => c?.type === 'StepUpRequired')
  const data = command?.data
  if (!data || typeof data.challenge !== 'string' || !data.challenge) return undefined
  return {
    challenge: data.challenge,
    method: typeof data.method === 'string' ? data.method : '',
    input: typeof data.input === 'string' ? data.input : 'code',
    prompt: typeof data.prompt === 'string' ? data.prompt : undefined,
    actionId: typeof data.actionId === 'string' ? data.actionId : undefined,
  }
}

/** The answer once the renderer asks itself: no command, no notice meant for renderers that cannot. */
export function withoutStepUpNotice(increment) {
  return { ...increment, commands: (increment?.commands || []).filter(c => c?.type !== 'StepUpRequired'), messages: [] }
}

/** {@link withoutStepUpNotice} of an action that did not run: 'cancelled' (the user closed the
 *  question) or 'failed' (no attempt was accepted). Marked by this client, never read off the wire. */
export function unconfirmedStepUpAnswer(increment, why) {
  return Object.defineProperty(withoutStepUpNotice(increment), '__mateuStepUp', { value: why, enumerable: false })
}

/** Why the step-up of this answer gave no proof ('cancelled' | 'failed'), or undefined. */
export function unconfirmedStepUpOf(increment) {
  return increment ? increment.__mateuStepUp : undefined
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

/** Asks until the server gives a proof (returned) or the user cancels (null). */
export async function confirmStepUp(challenge, ask, verify, failedText) {
  let error
  for (let attempt = 0; attempt < MAX_STEP_UP_ATTEMPTS; attempt++) {
    const response = await ask(challenge, error)
    if (response == null) return null
    let verdict
    try { verdict = await verify(response) } catch (e) { verdict = { error: failedText } }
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
    : challenge.input === 'text' ? 'stepUpTextPrompt' : 'stepUpCodePrompt')
}

/**
 * The dialog: a modal with ONE field and Cancel / Confirm, built from plain elements styled with
 * Redwood's tokens (no VB page owns it — a request may come from any chain). role="dialog" +
 * aria-modal, labelled and described; focus on the field, Tab kept inside, Escape cancels.
 */
function askStepUp(challenge, error) {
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
    const masked = challenge.input === 'password', code = challenge.input === 'code'
    input.type = masked ? 'password' : 'text'
    if (code) input.inputMode = 'numeric'
    input.autocomplete = masked ? 'current-password' : code ? 'one-time-code' : 'off'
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
      host.remove()
      try { previous?.focus?.() } catch (e) { /* the opener may be gone */ }
      resolve(value)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(null); return }
      if (e.key !== 'Tab') return
      const tabbables = [input, host.querySelector('.mateu-step-up-cancel'), confirm].filter(b => !b.disabled)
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
