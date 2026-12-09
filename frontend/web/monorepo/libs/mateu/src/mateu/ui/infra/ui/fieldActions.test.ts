import { describe, expect, it } from 'vitest'
import { fieldActionName, fieldActionRequest, fieldActionsOf } from './fieldActions'
import { actionOriginOf } from './actionOrigin'

describe('fieldActions', () => {
    it('reads the declared actions, dropping the ones with no id or nothing to show', () => {
        const field = {
            fieldActions: [
                { actionId: 'fieldaction-description-review', label: 'Review', icon: 'vaadin:eye' },
                { actionId: 'fieldaction-description-cleanUp', label: 'Clean up' },
                { actionId: '', label: 'No id' },
                { actionId: 'x', label: ' ' },
                null as never,
            ],
        }
        expect(fieldActionsOf(field).map(a => a.actionId))
            .toEqual(['fieldaction-description-review', 'fieldaction-description-cleanUp'])
    })

    it('a field without actions (or no field) has none', () => {
        expect(fieldActionsOf(undefined)).toEqual([])
        expect(fieldActionsOf({})).toEqual([])
        expect(fieldActionsOf({ fieldActions: null })).toEqual([])
    })

    it('a press carries the field id and the value the field holds now', () => {
        expect(fieldActionRequest({ actionId: 'review', label: 'Review' }, 'description', 'draft text'))
            .toEqual({ actionId: 'review', parameters: { _fieldId: 'description', _value: 'draft text' } })
    })

    it('an empty field sends null, never undefined (JSON would drop the key)', () => {
        expect(fieldActionRequest({ actionId: 'review', label: 'Review' }, 'description', undefined).parameters)
            .toEqual({ _fieldId: 'description', _value: null })
    })

    it('a multilingual field also says which language', () => {
        expect(fieldActionRequest({ actionId: 't', label: 'T' }, 'name', 'Hola', 'es').parameters._language).toBe('es')
    })

    it('the name is the label, else the action id', () => {
        expect(fieldActionName({ actionId: 'a', label: 'Review' })).toBe('Review')
        expect(fieldActionName({ actionId: 'a', label: '', icon: 'vaadin:eye' })).toBe('a')
    })

    it('the origin of a press names the button and the field', () => {
        const button = { id: '', getAttribute: (k: string) => (k === 'data-action-id' ? 'review' : null), parentNode: null } as unknown as Element
        const detail = fieldActionRequest({ actionId: 'review', label: 'Review' }, 'description', 'x')
        expect(actionOriginOf(detail, button, 150, { kind: 'pointer', at: 100 }))
            .toEqual({ kind: 'click', controlId: 'review', fieldId: 'description' })
        expect(actionOriginOf(detail, button, 150, { kind: 'keyboard', at: 100 }))
            .toEqual({ kind: 'shortcut', controlId: 'review', fieldId: 'description' })
    })
})
