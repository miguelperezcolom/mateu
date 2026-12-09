import { describe, expect, it, beforeEach } from 'vitest'
import { actionOriginOf, controlIdOf, fieldIdOf, kindOfInput, resetActionOrigin, withOriginKind, INPUT_WINDOW_MS } from './actionOrigin'

const el = (attrs: Record<string, string>, extra: Record<string, unknown> = {}) => ({
    id: attrs.id ?? '',
    getAttribute: (k: string) => attrs[k] ?? null,
    parentNode: null,
    ...extra,
}) as unknown as Element

describe('actionOrigin', () => {
    beforeEach(() => resetActionOrigin())

    it('a click just before is a click, a key with no click after it a shortcut', () => {
        expect(kindOfInput({ kind: 'pointer', at: 100 }, 150)).toBe('click')
        expect(kindOfInput({ kind: 'keyboard', at: 100 }, 150)).toBe('shortcut')
    })

    it('an input too long ago (or none) tells nothing', () => {
        expect(kindOfInput({ kind: 'pointer', at: 100 }, 100 + INPUT_WINDOW_MS + 1)).toBeUndefined()
        expect(kindOfInput(undefined, 100)).toBeUndefined()
    })

    it('the control is known by its id, else by the action it carries', () => {
        expect(controlIdOf(el({ id: 'save' }))).toBe('save')
        expect(controlIdOf(el({ 'data-action-id': 'translate' }))).toBe('translate')
        expect(controlIdOf(undefined)).toBeUndefined()
    })

    it('the field is the declared _fieldId, else the nearest field host', () => {
        expect(fieldIdOf({ _fieldId: 'description' }, undefined)).toBe('description')
        const field = { field: { fieldId: 'name' }, parentNode: null }
        const button = el({ id: 'b' }, { parentNode: field })
        expect(fieldIdOf({}, button)).toBe('name')
    })

    it('an explicit _origin wins over the last input', () => {
        expect(actionOriginOf({ _origin: { kind: 'trigger', fieldId: 'qty' } }, el({ id: 'x' }), 150, { kind: 'pointer', at: 100 }))
            .toEqual({ kind: 'trigger', fieldId: 'qty' })
    })

    it('a click carries the control and its field', () => {
        expect(actionOriginOf({ parameters: { _fieldId: 'description' } }, el({ id: 'translate-btn' }), 150, { kind: 'pointer', at: 100 }))
            .toEqual({ kind: 'click', controlId: 'translate-btn', fieldId: 'description' })
    })

    it('inside an agent scope every action is the agent\'s', () => {
        const origin = withOriginKind('agent', () => actionOriginOf({}, el({ id: 'save' }), 150, { kind: 'pointer', at: 100 }))
        expect(origin).toEqual({ kind: 'agent', controlId: 'save' })
        expect(actionOriginOf({}, el({ id: 'save' }), 150, undefined)).toBeUndefined()
    })
})
