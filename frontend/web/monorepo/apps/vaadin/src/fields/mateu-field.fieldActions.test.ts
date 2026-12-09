// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-field'
import type { MateuField } from './mateu-field'

/**
 * @FieldAction: a field's own buttons, after its control. A press is the standard
 * `action-requested` (bubbles + composed, from the button) with `_fieldId` and the value the field
 * holds now; the owning mateu-component claims it because the view advertises the id.
 */
const actions = [
    { actionId: 'fieldaction-description-review', label: 'Review', icon: 'vaadin:eye' },
    { actionId: 'fieldaction-description-cleanUp', label: 'Clean up' },
]

const mount = async (over: Record<string, unknown>, state: Record<string, unknown> = {}) => {
    const el = document.createElement('mateu-field') as MateuField
    el.field = {
        fieldId: 'description', dataType: 'string', stereotype: 'regular', label: 'Description',
        required: false, disabled: false, readOnly: false, fieldActions: actions, ...over,
    } as never
    el.state = state
    el.data = {}
    const requested: { actionId: string, parameters: Record<string, unknown> }[] = []
    document.body.addEventListener('action-requested', (e) => requested.push((e as CustomEvent).detail))
    document.body.appendChild(el)
    await el.updateComplete
    return { el, root: el.shadowRoot!, requested }
}

afterEach(() => { document.body.innerHTML = '' })

describe('mateu-field @FieldAction buttons', () => {
    it('draws one tertiary button per action after the control, on its row', async () => {
        const { root } = await mount({})
        const group = root.querySelector('[data-field-actions]') as HTMLElement
        expect(group).not.toBeNull()
        expect(group.getAttribute('role')).toBe('group')
        // the control's wrapper comes first in the row, the buttons after it
        expect(group.previousElementSibling?.querySelector('vaadin-text-field')).not.toBeNull()
        const buttons = [...group.querySelectorAll('vaadin-button')]
        expect(buttons.map(b => b.getAttribute('data-action-id'))).toEqual(actions.map(a => a.actionId))
        expect(buttons.every(b => (b.getAttribute('theme') ?? '').includes('tertiary'))).toBe(true)
    })

    it('an action with an icon shows the icon and is named by its label; one without shows the label', async () => {
        const { root } = await mount({})
        const [withIcon, withLabel] = [...root.querySelectorAll('[data-field-actions] vaadin-button')]
        expect(withIcon.querySelector('vaadin-icon')?.getAttribute('icon')).toBe('vaadin:eye')
        expect(withIcon.getAttribute('aria-label')).toBe('Review')
        expect(withIcon.getAttribute('title')).toBe('Review')
        expect(withLabel.querySelector('vaadin-icon')).toBeNull()
        expect(withLabel.textContent?.trim()).toBe('Clean up')
    })

    it('a press requests the action with the field id and the value it holds now', async () => {
        const { el, root, requested } = await mount({}, { description: 'first draft' })
        el.state = { description: 'second draft' }
        await el.updateComplete
        ;(root.querySelector('[data-action-id="fieldaction-description-cleanUp"]') as HTMLElement).click()
        expect(requested).toEqual([{
            actionId: 'fieldaction-description-cleanUp',
            parameters: { _fieldId: 'description', _value: 'second draft' },
        }])
    })

    it('an empty field sends a null value', async () => {
        const { root, requested } = await mount({})
        ;(root.querySelector('[data-action-id="fieldaction-description-review"]') as HTMLElement).click()
        expect(requested[0].parameters).toEqual({ _fieldId: 'description', _value: null })
    })

    it('a read-only field keeps its actions', async () => {
        const { root, requested } = await mount({ readOnly: true }, { description: 'kept' })
        const button = root.querySelector('[data-action-id="fieldaction-description-cleanUp"]') as HTMLElement
        expect(button).not.toBeNull()
        button.click()
        expect(requested[0].parameters._value).toBe('kept')
    })

    it('the request is composed, so it leaves the field\'s shadow root', async () => {
        const { root } = await mount({})
        let composed: boolean | undefined
        root.addEventListener('action-requested', (e) => { composed = e.composed && e.bubbles })
        ;(root.querySelector('[data-field-actions] vaadin-button') as HTMLElement).click()
        expect(composed).toBe(true)
    })

    it('a field without actions draws no group', async () => {
        const { root } = await mount({ fieldActions: undefined })
        expect(root.querySelector('[data-field-actions]')).toBeNull()
    })
})
