import { describe, expect, it } from 'vitest'
import { ago, chatStateOf, conversationIdOf, formatStateValue, shownMessages, stateRows } from './chatConversations'

describe('chatConversations', () => {
    it('reads the conversation event defensively', () => {
        expect(conversationIdOf({ id: 'c-1', title: 'x' })).toBe('c-1')
        expect(conversationIdOf({ id: ' ' })).toBeUndefined()
        expect(conversationIdOf(null)).toBeUndefined()
    })

    it('reads the state event, and an unexpected shape is no state', () => {
        const state = chatStateOf({ fields: [{ name: 'nights', type: 'integer' }, { nope: 1 }], values: { nights: 3 } })
        expect(state).toEqual({ fields: [{ name: 'nights', type: 'integer' }], values: { nights: 3 } })
        expect(chatStateOf('x')).toBeUndefined()
        expect(chatStateOf({ values: [1] })).toEqual({ fields: [], values: {} })
    })

    it('shows every declared field, set or not, then values it did not declare', () => {
        const rows = stateRows({
            fields: [{ name: 'destination' }, { name: 'nights' }, { name: 'language', scope: 'user', description: 'Their language' }],
            values: { nights: 3, language: 'es', extra: ['a', 'b'] },
        })
        expect(rows.map(r => [r.name, r.value, r.set, r.user])).toEqual([
            ['destination', '—', false, false],
            ['nights', '3', true, false],
            ['language', 'es', true, true],
            ['extra', 'a, b', true, false],
        ])
    })

    it('formats values for a person', () => {
        expect(formatStateValue(true)).toBe('✓')
        expect(formatStateValue(null)).toBe('—')
        expect(formatStateValue({ a: 1 })).toBe('{"a":1}')
    })

    it('says how long ago', () => {
        const now = Date.parse('2026-12-06T12:00:00Z')
        expect(ago('2026-12-06T11:59:50Z', now, 'ahora')).toBe('ahora')
        expect(ago('2026-12-06T11:15:00Z', now)).toBe('45 min')
        expect(ago('2026-12-06T07:00:00Z', now)).toBe('5 h')
        expect(ago('2026-12-04T12:00:00Z', now)).toBe('2 d')
        expect(ago(undefined, now)).toBe('')
    })

    it('a reopened conversation shows what was said, not the state changes', () => {
        expect(shownMessages([
            { role: 'USER', text: 'hi' },
            { role: 'STATE', text: '{"nights":{"from":null,"to":3}}' },
            { role: 'ASSISTANT', text: 'hello' },
        ])).toEqual([{ text: 'hi', agent: false, created: undefined }, { text: 'hello', agent: true, created: undefined }])
    })
})
