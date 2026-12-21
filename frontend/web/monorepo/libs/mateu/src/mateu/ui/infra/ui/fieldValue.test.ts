import { describe, it, expect } from 'vitest'
import { numericCommitValue, isNoOpCommit, colorInputValue } from './fieldValue'

describe('numericCommitValue', () => {

    it('commits nothing for an empty field, rather than NaN', () => {
        // The whole point: NaN in state is unrecoverable, because it compares unequal to itself and
        // to the value that produced it, so nothing downstream can ever decide it has settled.
        expect(numericCommitValue('', true)).toBe(null)
        expect(numericCommitValue('   ', true)).toBe(null)
        expect(numericCommitValue(null, true)).toBe(null)
        expect(numericCommitValue(undefined, true)).toBe(null)
    })

    it('commits nothing for input that is not a number', () => {
        expect(numericCommitValue('abc', true)).toBe(null)
        expect(numericCommitValue('abc', false)).toBe(null)
    })

    it('parses as the control that produced it does', () => {
        expect(numericCommitValue('7', true)).toBe(7)
        expect(numericCommitValue('7.5', false)).toBe(7.5)
        expect(numericCommitValue('-3', true)).toBe(-3)
        expect(numericCommitValue('0', true)).toBe(0)
    })

    it('keeps zero, which is a value and not an absence', () => {
        // The distinction the nullable type exists for: unset means "inherit the default", zero
        // means zero. Collapsing them would be the same bug wearing better clothes.
        expect(numericCommitValue(0, true)).toBe(0)
        expect(numericCommitValue('0', false)).toBe(0)
    })
})

describe('isNoOpCommit', () => {

    it('treats blank and absent as the same fact', () => {
        expect(isNoOpCommit('', undefined)).toBe(true)
        expect(isNoOpCommit('', null)).toBe(true)
        expect(isNoOpCommit(null, '')).toBe(true)
    })

    it('still sees a real edit', () => {
        expect(isNoOpCommit('3', null)).toBe(false)
        expect(isNoOpCommit('', 'something')).toBe(false)
        expect(isNoOpCommit('4', 3)).toBe(false)
    })

    it('keeps the loose comparison a control and its state need', () => {
        // The control reports a string; state may hold the number the server sent.
        expect(isNoOpCommit('5', 5)).toBe(true)
    })

    it('clearing a field that holds ZERO (or false) is an edit', () => {
        // '' == 0 and '' == false in JavaScript: the cleared control showed nothing while the
        // state kept the 0, so what the user saw and what was saved disagreed
        expect(isNoOpCommit('', 0)).toBe(false)
        expect(isNoOpCommit('  ', 0)).toBe(false)
        expect(isNoOpCommit('', false)).toBe(false)
        expect(isNoOpCommit(null, 0)).toBe(false)
        // …and choosing the option whose value is 0 over an empty state is one too
        expect(isNoOpCommit(0, '')).toBe(false)
        expect(isNoOpCommit(0, undefined)).toBe(false)
        expect(isNoOpCommit(false, '')).toBe(false)
        // the same zero is still no edit
        expect(isNoOpCommit('0', 0)).toBe(true)
        expect(isNoOpCommit(0, 0)).toBe(true)
    })
})

describe('colorInputValue', () => {
    it('passes a #rrggbb value through, lowercased', () => {
        expect(colorInputValue('#FF0000')).toBe('#ff0000')
        expect(colorInputValue(' #00ff00 ')).toBe('#00ff00')
    })
    it('expands three-digit hex', () => {
        expect(colorInputValue('#f0a')).toBe('#ff00aa')
    })
    it('falls back to black for what the control cannot show', () => {
        expect(colorInputValue(undefined)).toBe('#000000')
        expect(colorInputValue('red')).toBe('#000000')
        expect(colorInputValue(12)).toBe('#000000')
    })
})
