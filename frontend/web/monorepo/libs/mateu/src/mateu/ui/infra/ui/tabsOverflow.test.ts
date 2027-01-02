// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { watchOverflow } from './tabsOverflow'

const strip = (scrollWidth: number, clientWidth: number, scrollLeft = 0) => {
    const el = document.createElement('nav')
    const size = { scrollWidth, clientWidth, scrollLeft }
    for (const key of Object.keys(size) as (keyof typeof size)[]) {
        Object.defineProperty(el, key, { get: () => size[key], configurable: true })
    }
    return { el, size }
}
const marks = (el: Element) => [el.hasAttribute('data-more-start'), el.hasAttribute('data-more-end')]

describe('a row of tabs that does not fit', () => {
    it('says nothing when it fits', () => {
        const { el } = strip(390, 390)
        watchOverflow(el)
        expect(marks(el)).toEqual([false, false])
    })

    it('says on which side there is more, and follows the scroll', () => {
        const { el, size } = strip(502, 390)
        watchOverflow(el)
        expect(marks(el)).toEqual([false, true])
        size.scrollLeft = 112
        el.dispatchEvent(new Event('scroll'))
        expect(marks(el)).toEqual([true, false])
    })
})
