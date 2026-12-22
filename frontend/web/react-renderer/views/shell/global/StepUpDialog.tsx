import React, { useEffect, useState } from 'react'
import { Dialog, FormControl, TextInput } from '@kit'
import { isSupervisorOverride, setStepUpAsker, type StepUpAnswer, type StepUpChallenge } from '@rn/core/stepUp'
import { announceLive } from '@rn/a11y/a11y'
import { tx } from '@mr/i18n/texts'

type Pending = { challenge: StepUpChallenge; error?: string; resolve: (value: string | StepUpAnswer | null) => void }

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
 */
export function StepUpDialog() {
  const [pending, setPending] = useState<Pending | null>(null)
  const [value, setValue] = useState('')
  const [user, setUser] = useState('')
  useEffect(() => {
    setStepUpAsker((challenge, error) => new Promise((resolve) => {
      setValue('')
      setUser('')
      if (error) announceLive(error, true)
      setPending({ challenge, error, resolve })
    }))
    return () => setStepUpAsker(undefined)
  }, [])
  if (!pending) return null
  const finish = (answer: string | StepUpAnswer | null) => {
    pending.resolve(answer)
    setPending(null)
    // what was typed does not linger once handed over
    setValue('')
    setUser('')
  }
  const { challenge, error } = pending
  const typed = value.trim()
  const override = isSupervisorOverride(challenge)
  const approver = user.trim()
  const ready = !!typed && (!override || !!approver)
  const submit = () => { if (ready) finish(override ? { user: approver, response: typed } : typed) }
  const prompt = challenge.prompt || tx(challenge.input === 'password' ? 'stepUpPasswordPrompt'
    : challenge.input === 'text' ? 'stepUpTextPrompt' : override ? 'stepUpCredentialsPrompt' : 'stepUpCodePrompt')
  const password = challenge.input === 'password'
  const code = challenge.input === 'code'
  return (
    <Dialog
      title={tx(override ? 'stepUpOverrideTitle' : 'stepUpTitle')}
      onClose={() => finish(null)}
      footerButtons={[
        { content: tx('stepUpCancel'), onClick: () => finish(null) },
        { content: tx('stepUpConfirm'), buttonType: 'primary', disabled: !ready, onClick: submit },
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
                type="password"
                autoComplete="one-time-code"
                maxLength={1024}
                validationStatus={error ? 'error' : undefined}
                {...IGNORED_BY_PASSWORD_MANAGERS}
              />
              {error && <FormControl.Validation variant="error">{error}</FormControl.Validation>}
            </FormControl>
          </>
        ) : (
          <FormControl required>
            <FormControl.Label>{prompt}</FormControl.Label>
            <TextInput
              autoFocus
              block
              value={value}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value)}
              type={password ? 'password' : 'text'}
              autoComplete={password ? 'current-password' : code ? 'one-time-code' : 'off'}
              maxLength={1024}
              validationStatus={error ? 'error' : undefined}
            />
            {error && <FormControl.Validation variant="error">{error}</FormControl.Validation>}
          </FormControl>
        )}
        {/* Enter submits (the kit's footer buttons sit outside the form) */}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  )
}
