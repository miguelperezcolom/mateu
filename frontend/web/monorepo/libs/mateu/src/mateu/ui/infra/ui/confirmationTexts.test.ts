import { describe, it, expect } from 'vitest'
import { confirmationDialogTexts } from './confirmationTexts.ts'
import Action from "@mateu/shared/apiClients/dtos/componentmetadata/Action"

// The wording itself is the shared corpus's (confirmationTexts.conformance.test.ts).

const action = (confirmationTexts: unknown): Action =>
    ({ id: 'action-on-row-cancel', confirmationRequired: true, confirmationTexts } as unknown as Action)

describe('confirmationDialogTexts', () => {

    // The four texts travel in one record, so declaring just the message — the common case —
    // used to blank the header and leave both buttons with no label at all.
    it('keeps its own wording for the texts left undeclared next to a message', () => {
        expect(confirmationDialogTexts(action({
            title: '',
            message: 'Cancelling stops every selected process.',
            confirmationText: '',
            denialText: '',
        }), { label: 'Stop' }, 'en')).toEqual({
            header: 'Stop',
            message: 'Cancelling stops every selected process.',
            confirmationText: 'Stop',
            // "Cancel" would read as a yes to a message about cancelling
            denialText: 'Go back',
            destructive: false,
        })
    })

    it('survives an action with no confirmation block, and no action at all', () => {
        expect(confirmationDialogTexts(undefined, undefined, 'en')).toEqual({
            header: 'OK', message: 'Do you want to continue?', confirmationText: 'OK', denialText: 'Cancel', destructive: false,
        })
    })

    it('never answers Yes or No, in any language', () => {
        for (const lang of ['en', 'es', 'fr', 'de', 'pt', 'it']) {
            const t = confirmationDialogTexts(action(null), { label: 'Ship' }, lang)
            expect([t.confirmationText, t.denialText]).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(yes|no|sí|oui|non|ja|nein|sim|não|sì)$/i)]))
        }
    })
})
