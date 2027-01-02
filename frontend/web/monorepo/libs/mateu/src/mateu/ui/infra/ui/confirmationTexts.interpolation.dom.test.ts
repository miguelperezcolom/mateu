// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import type Action from '@mateu/shared/apiClients/dtos/componentmetadata/Action'

/** `${state.x}` in an action's confirmationTexts: the one place a cancel fee must be said. */
describe('the question before an action', () => {
    afterEach(() => { document.body.innerHTML = '' })

    it('interpolates its title, message and buttons against the page', () => {
        const element = document.createElement('mateu-component') as unknown as MateuComponent
        element.component = { type: 'ClientSide', id: 'p', metadata: { type: 'Div' }, children: [] } as never
        element.state = { code: 'MRD-1', cancelText: 'Free until Friday', fee: '0 €' }
        element.data = { nights: 2 }
        element.callAfterConfirmation({
            id: 'cancel', confirmationRequired: true, confirmationTexts: {
                title: 'Cancel ${state.code}', message: '${state.cancelText}. ${data.nights} nights.',
                confirmationText: 'Cancel for ${state.fee}', denialText: 'Keep ${state.code}',
            },
        } as unknown as Action, () => {})
        const dialog = document.querySelector('[role=alertdialog]')!
        expect(dialog.querySelector('h3')!.textContent).toBe('Cancel MRD-1')
        expect(dialog.textContent).toContain('Free until Friday. 2 nights.')
        expect(dialog.querySelector('.mateu-confirm-accept')!.textContent).toBe('Cancel for 0 €')
        expect(dialog.querySelector('.mateu-confirm-deny')!.textContent).toBe('Keep MRD-1')
    })
})
