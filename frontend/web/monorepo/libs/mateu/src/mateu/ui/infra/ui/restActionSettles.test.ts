import { describe, expect, it } from 'vitest'
import { restActionSettlesTheForm } from './restActionSettles'

describe('restActionSettlesTheForm', () => {
    it('settles when successRoute is set', () => {
        expect(restActionSettlesTheForm({ successRoute: 'orders' })).toBe(true)
        expect(restActionSettlesTheForm({ successRoute: 'orders' }, { validationRequired: false })).toBe(true)
    })

    it('settles when validationRequired is true', () => {
        expect(restActionSettlesTheForm({}, { validationRequired: true })).toBe(true)
        expect(restActionSettlesTheForm({ successRoute: '' }, { validationRequired: true })).toBe(true)
    })

    it('does not settle when both successRoute and validationRequired are falsy', () => {
        expect(restActionSettlesTheForm({})).toBe(false)
        expect(restActionSettlesTheForm({ successRoute: '' }, { validationRequired: false })).toBe(false)
    })
})
