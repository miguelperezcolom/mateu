// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatMoneyNumber, formatMoneyValue, moneyEditText, parseMoneyText, uiLocale } from './moneyFormat'

describe('moneyFormat — money follows the UI locale, an Amount its own', () => {
    afterEach(() => {
        document.documentElement.lang = ''
        vi.unstubAllGlobals()
    })

    it('reads the page language first (the app\'s AppDto.locale), then the browser\'s', () => {
        vi.stubGlobal('navigator', { language: 'fr-FR' })
        expect(uiLocale()).toBe('fr-FR')
        document.documentElement.lang = 'en-GB'
        expect(uiLocale()).toBe('en-GB')
    })

    it('writes a number declared money with two decimals in an English app — not de-DE', () => {
        document.documentElement.lang = 'en'
        expect(formatMoneyValue(89.5)).toBe('89.50')
        expect(formatMoneyValue(1234.5)).toBe('1,234.50')
        expect(formatMoneyValue('39.9')).toBe('39.90')
    })

    it('groups the way the UI locale does', () => {
        document.documentElement.lang = 'de-DE'
        expect(formatMoneyValue(1234.5)).toBe('1.234,50')
        expect(formatMoneyNumber(1234.5, 'en-US')).toBe('1,234.50')
    })

    it('lets an Amount keep its own locale and currency', () => {
        document.documentElement.lang = 'en'
        expect(formatMoneyValue({ value: 89.5, currency: 'EUR', locale: 'de-DE' })).toBe('89,50 €')
        // only a currency: the UI's locale writes it
        expect(formatMoneyValue({ value: 89.5, currency: 'EUR' })).toBe('€89.50')
        // only a locale: its grouping, no symbol
        expect(formatMoneyValue({ value: 1234.5, locale: 'de-DE' })).toBe('1.234,50')
    })

    it('never breaks a page on odd input', () => {
        expect(formatMoneyValue(null)).toBe('')
        expect(formatMoneyValue(undefined)).toBe('')
        expect(formatMoneyValue('n/a')).toBe('n/a')
        expect(formatMoneyNumber(Number.NaN)).toBe('')
        expect(formatMoneyNumber(5, 'en_GB')).toBe('5.00')
        expect(formatMoneyValue({ value: 5, currency: 'NOT-A-CODE' })).toMatch(/^5[.,]00 NOT-A-CODE$/)
    })
})

describe('moneyFormat — an amount being edited', () => {
    it('shows every digit, ungrouped, with the locale\'s decimal mark', () => {
        expect(moneyEditText(12450.5, 'en')).toBe('12450.5')
        expect(moneyEditText(12450.5, 'es-ES')).toBe('12450,5')
        expect(moneyEditText(0, 'en')).toBe('0')
        for (const none of [null, undefined, '', 'x']) expect(moneyEditText(none, 'en')).toBe('')
    })

    it('reads an amount typed or pasted in either notation', () => {
        for (const [text, locale, value] of [
            ['98765.4', 'en', 98765.4], ['1,234.50', 'en', 1234.5], ['1.234,50', 'en', 1234.5],
            ['1,234', 'en', 1234], ['1.234', 'en', 1.234], ['12,5', 'en', 12.5], ['1,234,567', 'en', 1234567],
            ['12450,5', 'es-ES', 12450.5], ['1.234', 'es-ES', 1234], ['1,234', 'es-ES', 1.234], ['0.125', 'es-ES', 0.125],
            ['1 234,50', 'fr-FR', 1234.5], ['-12.5', 'en', -12.5], ['12.', 'en', 12], ['.5', 'en', 0.5],
        ] as [string, string, number][]) expect(parseMoneyText(text, locale), `${text} in ${locale}`).toBe(value)
        for (const none of ['', '  ', '-', '.', 'abc', '1-2']) expect(parseMoneyText(none, 'en'), none).toBeNull()
    })

    it('refuses what is not one amount, instead of making another of it', () => {
        for (const [text, locale] of [
            ['12.3.4', 'en'], ['12,3,4', 'es-ES'], ['1,23,4', 'en'], ['1,2345,678', 'en'], ['1.23.456', 'es-ES'], ['1,234,56', 'en'],
            ['12,34,567', 'en'], ['1,234.5.6', 'en'], ['1.234,56,7', 'es-ES'], ['1,234.56,7', 'en'], ['1,234 567', 'en'],
            ['12.50x', 'en'], ['x12', 'en'], ['1e5', 'en'], ['12 3 4', 'fr-FR'], ["1'2", 'de-CH'], ['12.5 0', 'en'], ['12€50', 'en'],
            ['1234,567', 'en'], ['12,3456', 'en'], ['1234.567', 'es-ES'], ['0,123,456', 'en'], ['12-', 'en'], ['--12', 'en'], ['-$-5', 'en'],
            ['9007199254740993', 'en'], ['€', 'en'], ['$ 5 €', 'en'],
        ]) expect(parseMoneyText(text, locale), `${text} in ${locale}`).toBeNull()
    })

    it('reads the amounts of each locale as they are written', () => {
        for (const locale of ['en', 'en-IN', 'es-ES', 'de-DE', 'de-AT', 'de-CH', 'fr-FR', 'fr-CH', 'it-IT', 'pt-PT', 'pt-BR', 'pl-PL', 'sv-SE', 'nb-NO']) {
            for (const n of [0, 0.05, 1.5, 999.99, 1234.5, 12345.67, 1234567.89, 123456789.01, -1234.5]) {
                expect(parseMoneyText(formatMoneyNumber(n, locale), locale), `${formatMoneyNumber(n, locale)} in ${locale}`).toBe(n)
                for (const currency of ['EUR', 'USD', 'CHF', 'PLN', 'SEK']) {
                    const text = formatMoneyValue({ value: n, currency, locale })
                    expect(parseMoneyText(text, locale, currency), `${text} in ${locale}`).toBe(n)
                }
            }
        }
        expect(parseMoneyText('12,34,567.50', 'en-IN')).toBe(1234567.5)
        expect(parseMoneyText('0,125', 'en')).toBe(0.125)
        expect(parseMoneyText('1.2345', 'en')).toBe(1.2345)
    })

    it('a pasted currency is read when it is the field\'s own', () => {
        for (const text of ['€12.50', '12.50 €', 'EUR 12.50', '12.50 eur', ' € 12.50 ']) expect(parseMoneyText(text, 'en', 'EUR'), text).toBe(12.5)
        expect(parseMoneyText('-€12.50', 'en', 'EUR')).toBe(-12.5)
        expect(parseMoneyText('1.234,56 €', 'es-ES', 'EUR')).toBe(1234.56)
        // dollars are not euros
        for (const text of ['$12.50', '12.50 USD']) expect(parseMoneyText(text, 'en', 'EUR'), text).toBeNull()
        // a number with no currency of its own takes any
        for (const text of ['$12.50', '12.50 USD', 'US$12.50']) expect(parseMoneyText(text, 'en'), text).toBe(12.5)
    })

    it('what a user types on the way to an amount is that amount or nothing', () => {
        const typing = (text: string, locale: string) => [...text].map((_, i) => parseMoneyText(text.slice(0, i + 1), locale))
        expect(typing('1,234.5', 'en')).toEqual([1, 1, 1.2, 1.23, 1234, 1234, 1234.5])
        expect(typing('1.234,5', 'es-ES')).toEqual([1, 1, 1.2, 1.23, 1234, 1234, 1234.5])
        expect(typing('1,234,567', 'en')).toEqual([1, 1, 1.2, 1.23, 1234, null, null, null, 1234567])
        expect(typing('-.5', 'en')).toEqual([null, null, -0.5])
    })

    it('what it shows for editing reads back as the same number', () => {
        for (const locale of ['en', 'es-ES', 'fr-FR', 'de-CH']) {
            for (const n of [0, 1.234, 1234, 12450.5, -0.05]) expect(parseMoneyText(moneyEditText(n, locale), locale)).toBe(n)
        }
    })
})
