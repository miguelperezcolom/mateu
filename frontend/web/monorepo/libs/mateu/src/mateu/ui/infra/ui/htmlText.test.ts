import { describe, expect, it } from 'vitest'
import { isHtmlText } from './htmlText'

describe('isHtmlText', () => {
    it('markup or entities in a div, or with no container, are HTML', () => {
        expect(isHtmlText('div', '<p>Hi</p>')).toBe(true)
        expect(isHtmlText(undefined, 'a &amp; b')).toBe(true)
    })
    it('any other container is plain text', () => {
        for (const container of ['p', 'span', 'h2']) expect(isHtmlText(container, '<b>x</b>')).toBe(false)
    })
    it('a text without markup is left as it is', () => {
        expect(isHtmlText('div', 'a < b & c')).toBe(false)
    })
})
