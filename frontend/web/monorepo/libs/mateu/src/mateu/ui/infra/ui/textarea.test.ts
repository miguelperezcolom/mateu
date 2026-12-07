import { describe, expect, it } from 'vitest'
import { rendersAsTextarea } from './textarea'

describe('rendersAsTextarea', () => {
    it('is the declared textarea stereotype', () => {
        expect(rendersAsTextarea({ stereotype: 'textarea' })).toBe(true)
    })
    it('is a multiline field that names no other widget', () => {
        expect(rendersAsTextarea({ multiline: true })).toBe(true)
        expect(rendersAsTextarea({ multiline: true, stereotype: 'regular' })).toBe(true)
    })
    it('leaves other widgets and plain text alone', () => {
        expect(rendersAsTextarea({ multiline: true, stereotype: 'plainText' })).toBe(false)
        expect(rendersAsTextarea({ multiline: true, stereotype: 'richText' })).toBe(false)
        expect(rendersAsTextarea({ stereotype: 'regular' })).toBe(false)
        expect(rendersAsTextarea({})).toBe(false)
        expect(rendersAsTextarea(undefined)).toBe(false)
    })
})
