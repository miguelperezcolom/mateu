import { describe, expect, it } from 'vitest'
import { followingStart, isConversation, isMessageBox, saysHeight, scrolledTo, sendsOnKey, shownMessages } from './conversationModel.ts'

const spot = (scrollTop: number, scrollHeight = 1000) => ({ scrollTop, scrollHeight, clientHeight: 300 })

describe('conversationModel', () => {
    it('a plain list stays the design system\'s; anything only a conversation has makes it one', () => {
        expect(isConversation({ items: [{ text: 'a' }] })).toBe(false)
        expect(isConversation({ items: [{ mine: true }] })).toBe(true)
        expect(isConversation({ emptyText: 'Ask' })).toBe(true)
        expect(isMessageBox({ actionId: 'send' })).toBe(false)
        expect(isMessageBox({ actionId: 'send', attachments: true })).toBe(true)
        expect(saysHeight('margin: 0; height: 20rem')).toBe(true)
        expect(saysHeight('max-height: 20rem')).toBe(false)
    })
    it('only what is being written takes the values', () => {
        expect(shownMessages([{ text: '${state.a}' }, { text: '${state.a}', writing: true }], { state: { a: 'x' } }).map(m => m['text'])).toEqual(['${state.a}', 'x'])
    })
    it('only a person going up leaves the end', () => {
        const end = scrolledTo(followingStart, spot(700), false)
        expect(end.away).toBe(false)
        // a message got shorter for a moment: the scroll went up with it
        expect(scrolledTo(end, spot(400, 800), false).away).toBe(false)
        const up = scrolledTo(end, spot(100), false)
        expect(up.away).toBe(true)
        expect(scrolledTo(up, spot(100, 1500), false).away).toBe(true)
        expect(scrolledTo(up, spot(690), true).away).toBe(false)
    })
    it('Enter sends, Shift+Enter and an input method do not', () => {
        expect([{ key: 'Enter' }, { key: 'Enter', shiftKey: true }, { key: 'Enter', isComposing: true }].map(sendsOnKey)).toEqual([true, false, false])
    })
})
