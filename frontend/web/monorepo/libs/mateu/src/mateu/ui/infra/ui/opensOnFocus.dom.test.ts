// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { opensOnFocus } from './opensOnFocus'

describe('a control whose focus opens a calendar', () => {
    it('is found in the field that wraps it', () => {
        const field = document.createElement('div')
        const picker = document.createElement('div') as HTMLDivElement & { _noInput?: boolean }
        field.attachShadow({ mode: 'open' }).appendChild(picker)
        expect(opensOnFocus(field)).toBe(false)
        picker._noInput = true
        expect(opensOnFocus(field)).toBe(true)
    })
})
