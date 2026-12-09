import React, { useEffect, useState } from 'react'
import { Dialog, FormControl, TextInput } from '@kit'
import { setStepUpAsker, type StepUpChallenge } from '@rn/core/stepUp'
import { announceLive } from '@rn/a11y/a11y'
import { tx } from '@mr/i18n/texts'

type Pending = { challenge: StepUpChallenge; error?: string; resolve: (value: string | null) => void }

/**
 * "Confirm it's you" (step-up authentication) as the kit's dialog: ONE field — a one-time code, a
 * password or a text, as the server's provider asks. It installs itself as the api client's asker
 * (@rn/core/stepUp); the server checks what was typed and issues the proof.
 */
export function StepUpDialog() {
  const [pending, setPending] = useState<Pending | null>(null)
  const [value, setValue] = useState('')
  useEffect(() => {
    setStepUpAsker((challenge, error) => new Promise((resolve) => {
      setValue('')
      if (error) announceLive(error, true)
      setPending({ challenge, error, resolve })
    }))
    return () => setStepUpAsker(undefined)
  }, [])
  if (!pending) return null
  const finish = (answer: string | null) => {
    pending.resolve(answer)
    setPending(null)
  }
  const { challenge, error } = pending
  const typed = value.trim()
  const prompt = challenge.prompt || tx(challenge.input === 'password' ? 'stepUpPasswordPrompt'
    : challenge.input === 'text' ? 'stepUpTextPrompt' : 'stepUpCodePrompt')
  const password = challenge.input === 'password'
  const code = challenge.input === 'code'
  return (
    <Dialog
      title={tx('stepUpTitle')}
      onClose={() => finish(null)}
      footerButtons={[
        { content: tx('stepUpCancel'), onClick: () => finish(null) },
        { content: tx('stepUpConfirm'), buttonType: 'primary', disabled: !typed, onClick: () => finish(typed) },
      ]}
    >
      <form onSubmit={(e) => { e.preventDefault(); if (typed) finish(typed) }}>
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
      </form>
    </Dialog>
  )
}
