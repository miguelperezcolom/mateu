import { describe, expect, it } from 'vitest'
import { chromeTextf } from '@infra/ui/chromeTexts.ts'
import { UnknownRestSourceError } from './restSourceCatalogue'
import { ExternalRestError } from './serviceMessage'
import {
    fieldErrorsFrom,
    ProxiedRestError,
    proxiedFailureOf,
    restFailureDuration,
    restFailureText,
} from './restFailure'

describe('restFailureText', () => {
    it('names the missing source for UnknownRestSourceError', () => {
        expect(restFailureText(new UnknownRestSourceError('orders'))).toBe(
            chromeTextf('unknownRestSource', { name: 'orders' }),
        )
    })

    it('uses detail or HTTP status for ExternalRestError', () => {
        expect(restFailureText(new ExternalRestError(502, 'Bad gateway'))).toBe('Bad gateway')
        expect(restFailureText(new ExternalRestError(502, undefined))).toBe(
            chromeTextf('requestFailed', { status: ' (HTTP 502)' }),
        )
    })

    it('uses detail, positive status, or statusless fallback for ProxiedRestError', () => {
        expect(restFailureText(new ProxiedRestError(422, 'Validation failed'))).toBe('Validation failed')
        expect(restFailureText(new ProxiedRestError(500, undefined))).toBe(
            chromeTextf('requestFailed', { status: ' (HTTP 500)' }),
        )
        expect(restFailureText(new ProxiedRestError(0, undefined))).toBe(
            chromeTextf('requestFailed', { status: '' }),
        )
    })

    it('returns generic fallback for unknown errors', () => {
        expect(restFailureText(new Error('boom'))).toBe(chromeTextf('requestFailed', { status: '' }))
        expect(restFailureText('boom')).toBe(chromeTextf('requestFailed', { status: '' }))
    })
})

describe('restFailureDuration', () => {
    it('keeps configuration mistakes visible (0) and auto-dismisses runtime failures (3000)', () => {
        expect(restFailureDuration(new UnknownRestSourceError('orders'))).toBe(0)
        expect(restFailureDuration(new ExternalRestError(500, undefined))).toBe(3000)
        expect(restFailureDuration(new ProxiedRestError(502, 'Oops'))).toBe(3000)
        expect(restFailureDuration(new Error('other'))).toBe(3000)
    })
})

describe('proxiedFailureOf', () => {
    it('returns undefined when appData or _restfetchError is missing', () => {
        expect(proxiedFailureOf(undefined)).toBeUndefined()
        expect(proxiedFailureOf({})).toBeUndefined()
        expect(proxiedFailureOf({ appData: {} })).toBeUndefined()
    })

    it('extracts status, non-blank detail, and text fieldErrors', () => {
        const err = proxiedFailureOf({
            appData: {
                _restfetchError: {
                    status: 400,
                    detail: 'Bad input',
                    fieldErrors: { email: 'Required', count: 123, empty: '   ' },
                },
            },
        })
        expect(err).toBeInstanceOf(ProxiedRestError)
        expect(err?.status).toBe(400)
        expect(err?.detail).toBe('Bad input')
        expect(err?.fieldErrors).toEqual({ email: 'Required' })
    })

    it('defaults non-numeric status to 0 and blank detail to undefined', () => {
        const err = proxiedFailureOf({
            appData: {
                _restfetchError: {
                    status: '500',
                    detail: '   ',
                },
            },
        })
        expect(err).toBeInstanceOf(ProxiedRestError)
        expect(err?.status).toBe(0)
        expect(err?.detail).toBeUndefined()
        expect(err?.fieldErrors).toBeUndefined()
    })
})

describe('fieldErrorsFrom', () => {
    it('returns undefined for non-objects, arrays, or objects without non-blank string entries', () => {
        expect(fieldErrorsFrom(null)).toBeUndefined()
        expect(fieldErrorsFrom('oops')).toBeUndefined()
        expect(fieldErrorsFrom(['a'])).toBeUndefined()
        expect(fieldErrorsFrom({ a: 1, b: '  ' })).toBeUndefined()
    })
})
