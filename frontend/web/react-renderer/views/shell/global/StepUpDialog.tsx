import React, { useEffect, useRef, useState } from 'react'
import { Dialog, FormControl, Link, TextInput } from '@kit'
import { isSupervisorOverride, setStepUpAsker, type StepUpAnswer, type StepUpChallenge } from '@rn/core/stepUp'
import {
  groupedSecret, openStepUpPopup, stepUpExtrasOf, type StepUpEnrolment, type StepUpExtras, type StepUpPopup,
} from '@infra/http/stepUp.ts'
import { announceLive } from '@rn/a11y/a11y'
import { tx } from '@mr/i18n/texts'

type Pending = { challenge: StepUpChallenge; error?: string; resolve: (value: string | StepUpAnswer | null) => void }

/**
 * The challenge as the React Native core parsed it, plus the 3.4 extras. They are re-checked with
 * the web lib's stepUpExtrasOf before drawing: a URL that ends up in window.open / an href / an img
 * src is only ever an http(s) IdP URL, an `otpauth:` link and an image `data:` URL.
 */
type WireChallenge = StepUpChallenge & { digits?: unknown; enrolment?: unknown; url?: unknown }

/** A fixed-length numeric code (TOTP): the numeric keypad and no more characters than it has. */
const NUMERIC_CODE = { inputMode: 'numeric', pattern: '[0-9]*' } as Record<string, unknown>

/** The code field's look: the digits spaced out, aligned (the kits take a style on the input). */
const CODE_STYLE: React.CSSProperties = { letterSpacing: '0.3em', fontVariantNumeric: 'tabular-nums' }

/** Password managers: the supervisor's fields are ANOTHER user's, never the signed-in clerk's. */
const IGNORED_BY_PASSWORD_MANAGERS = { 'data-1p-ignore': true, 'data-lpignore': 'true' } as Record<string, unknown>

/** A user id is typed as is: no capital letter, no spelling correction (not every kit types these). */
const PLAIN_TEXT = { autoCapitalize: 'none', spellCheck: false } as Record<string, unknown>

/**
 * "Confirm it's you" (step-up authentication) as the kit's dialog: ONE field — a one-time code, a
 * password or a text, as the server's provider asks. A supervisor override (input `credentials`)
 * gets two labelled fields instead — the approver's user id (autocomplete off) and their PIN /
 * password (masked, `one-time-code`), so the clerk's saved credentials are neither offered nor
 * saved over. It installs itself as the api client's asker (@rn/core/stepUp); the server checks
 * what was typed and issues the proof.
 *
 * 3.4 verifiers (the same behaviour as libs/mateu's mateu-step-up-dialog):
 * - `digits`: the code field (or the override's secret field — an approver's TOTP code, visible:
 *   worthless once used) is a numeric one-time-code field with maxLength = digits;
 * - `enrolment`: the QR code to scan, an `otpauth://` link (opens the app on a phone) and the key
 *   in groups of 4, above the code field — the challenge's, gone with it on close;
 * - input `redirect`: no field; Continue opens the IdP in a popup (openStepUpPopup) and the
 *   callback's answer is sent as if typed. A blocked popup is said here; a popup closed without an
 *   answer leaves the dialog open; cancelling closes the popup.
 */
export function StepUpDialog() {
  const [pending, setPending] = useState<Pending | null>(null)
  const [value, setValue] = useState('')
  const [user, setUser] = useState('')
  /** Input `redirect`: the IdP's popup while it is open; a local error (the popup was blocked). */
  const popup = useRef<StepUpPopup | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [localError, setLocalError] = useState<string | undefined>()
  useEffect(() => {
    setStepUpAsker((challenge, error) => new Promise((resolve) => {
      setValue('')
      setUser('')
      setWaiting(false)
      setLocalError(undefined)
      if (error) announceLive(error, true)
      setPending({ challenge, error, resolve })
    }))
    return () => {
      setStepUpAsker(undefined)
      popup.current?.close()
      popup.current = null
    }
  }, [])
  if (!pending) return null
  const finish = (answer: string | StepUpAnswer | null) => {
    // cancelling while the IdP's popup is open closes it too (its answer would go nowhere)
    popup.current?.close()
    popup.current = null
    setWaiting(false)
    setLocalError(undefined)
    pending.resolve(answer)
    setPending(null)
    // what was typed does not linger once handed over
    setValue('')
    setUser('')
  }
  const { challenge } = pending
  const error = localError ?? pending.error
  const { digits, enrolment, url }: StepUpExtras = stepUpExtrasOf(challenge as WireChallenge)
  const redirect = challenge.input === 'redirect'
  // inside the Continue click (a user gesture: the browser allows the popup)
  const continueAtProvider = () => {
    if (!url || popup.current) return
    const opened = openStepUpPopup(url)
    if (!opened) {
      const blocked = tx('stepUpPopupBlocked')
      setLocalError(blocked)
      announceLive(blocked, true)
      return
    }
    setLocalError(undefined)
    popup.current = opened
    setWaiting(true)
    void opened.result.then((response) => {
      if (popup.current !== opened) return // cancelled meanwhile
      popup.current = null
      setWaiting(false)
      // closed without an answer: stay, the user may retry or cancel
      if (response != null) finish(response)
    })
  }
  const typed = value.trim()
  const override = isSupervisorOverride(challenge)
  const approver = user.trim()
  const ready = redirect ? !!url && !waiting : !!typed && (!override || !!approver)
  const submit = () => {
    if (redirect) continueAtProvider()
    else if (ready) finish(override ? { user: approver, response: typed } : typed)
  }
  const prompt = challenge.prompt || tx(challenge.input === 'password' ? 'stepUpPasswordPrompt'
    : challenge.input === 'text' ? 'stepUpTextPrompt' : override ? 'stepUpCredentialsPrompt'
      : redirect ? 'stepUpRedirectPrompt' : enrolment ? 'stepUpEnrolPrompt' : 'stepUpCodePrompt')
  const password = challenge.input === 'password'
  const code = challenge.input === 'code'
  const codeDigits = code ? digits : undefined
  return (
    <Dialog
      title={tx(override ? 'stepUpOverrideTitle' : enrolment ? 'stepUpEnrolTitle' : 'stepUpTitle')}
      onClose={() => finish(null)}
      footerButtons={[
        { content: tx('stepUpCancel'), onClick: () => finish(null) },
        { content: tx(redirect ? 'stepUpRedirectButton' : 'stepUpConfirm'), buttonType: 'primary', disabled: !ready, onClick: submit },
      ]}
    >
      <form autoComplete={override ? 'off' : undefined} onSubmit={(e) => { e.preventDefault(); submit() }}>
        {override ? (
          <>
            <p>{prompt}</p>
            <FormControl required>
              <FormControl.Label>{tx('stepUpUserLabel')}</FormControl.Label>
              <TextInput
                autoFocus
                block
                name="mateu-approver"
                value={user}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUser(e.target.value)}
                type="text"
                autoComplete="off"
                maxLength={256}
                validationStatus={error ? 'error' : undefined}
                {...PLAIN_TEXT}
                {...IGNORED_BY_PASSWORD_MANAGERS}
              />
            </FormControl>
            <FormControl required>
              <FormControl.Label>{tx('stepUpSecretLabel')}</FormControl.Label>
              <TextInput
                block
                name="mateu-approver-secret"
                value={value}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
                type={digits ? 'text' : 'password'}
                autoComplete="one-time-code"
                maxLength={digits ?? 1024}
                validationStatus={error ? 'error' : undefined}
                style={digits ? CODE_STYLE : undefined}
                {...(digits ? NUMERIC_CODE : {})}
                {...IGNORED_BY_PASSWORD_MANAGERS}
              />
              {error && <FormControl.Validation variant="error">{error}</FormControl.Validation>}
            </FormControl>
          </>
        ) : redirect ? (
          <>
            <p>{prompt}</p>
            {error && <p role="alert" style={{ color: 'var(--fgColor-danger)' }}>{error}</p>}
          </>
        ) : (
          <>
            {enrolment && <Enrolment enrolment={enrolment} />}
            <FormControl required>
              <FormControl.Label>{prompt}</FormControl.Label>
              <TextInput
                autoFocus
                block
                value={value}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
                type={password ? 'password' : 'text'}
                autoComplete={password ? 'current-password' : code ? 'one-time-code' : 'off'}
                maxLength={codeDigits ?? 1024}
                validationStatus={error ? 'error' : undefined}
                style={codeDigits ? CODE_STYLE : undefined}
                {...(code ? { inputMode: 'numeric' } as Record<string, unknown> : {})}
                {...(codeDigits ? NUMERIC_CODE : {})}
              />
              {error && <FormControl.Validation variant="error">{error}</FormControl.Validation>}
            </FormControl>
          </>
        )}
        {/* Enter submits (the kit's footer buttons sit outside the form) */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  )
}

/**
 * Setting the authenticator up: the QR code, a link that opens the app (on a phone) and the key in
 * groups of 4 — selectable, read out as the plain key (groups would be read as words).
 */
function Enrolment({ enrolment }: { enrolment: StepUpEnrolment }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--base-size-8)', marginBottom: 'var(--base-size-16)' }}>
      <img src={enrolment.qr} alt={tx('stepUpEnrolQrAlt')} width={180} height={180}
        style={{ background: '#fff', padding: 'var(--base-size-4)', borderRadius: 'var(--borderRadius-medium)' }} />
      <Link href={enrolment.uri}>{tx('stepUpEnrolOpenApp')}</Link>
      <p style={{ margin: 0, textAlign: 'center' }}>
        {tx('stepUpEnrolManual')}
        <code aria-label={enrolment.secret} style={{ display: 'block', marginTop: 'var(--base-size-4)', fontFamily: 'var(--fontStack-monospace)', letterSpacing: '0.08em', userSelect: 'all', wordBreak: 'break-word' }}>
          {groupedSecret(enrolment.secret)}
        </code>
      </p>
    </div>
  )
}
