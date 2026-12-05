import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ExternalRestError, fieldErrorsOf, fieldErrorTarget, serviceMessageOf } from './serviceMessage'
import { fetchExternalJson } from './externalOptions'
import { fieldErrorsFrom, proxiedFailureOf } from './restFailure'

/**
 * The direct leg of conformance/client/service-errors.json: what a failed call's body says — the
 * toast's message and the fields it names — read as the proxy reads it (Java ServiceFieldErrors).
 */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/service-errors.json', import.meta.url)), 'utf8',
)) as { cases: { name: string, body: string, message: string | null, fieldErrors: Record<string, string> | null }[] }

describe('service-errors corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            expect(serviceMessageOf(c.body) ?? null).toBe(c.message)
            expect(fieldErrorsOf(c.body) ?? null).toEqual(c.fieldErrors)
        })
    }
})

describe('fields of a failed call', () => {
    it('lands a service field name on the form field it names', () => {
        const ids = ['name', 'homeworldId', 'address-street']
        expect(fieldErrorTarget('name', ids)).toBe('name')
        expect(fieldErrorTarget('HomeworldId', ids)).toBe('homeworldId')
        expect(fieldErrorTarget('address.street', ids)).toBe('address-street')
        expect(fieldErrorTarget('missing', ids)).toBeUndefined()
    })

    it('a direct call that fails carries the fields its body names', async () => {
        const fetchImpl = vi.fn(async () => ({
            ok: false, status: 400,
            text: async () => '{"detail":"Validation failed","errors":[{"pointer":"/name","detail":"must not be blank"}]}',
        })) as unknown as typeof fetch
        const failure = await fetchExternalJson({ url: 'https://api.example.com/people', method: 'POST' } as any,
            (t?: string) => t ?? "", fetchImpl).catch((e: unknown) => e) as ExternalRestError
        expect(failure).toBeInstanceOf(ExternalRestError)
        expect(failure.detail).toBe('Validation failed')
        expect(failure.fieldErrors).toEqual({ name: 'must not be blank' })
    })

    it('a proxied failure keeps only the text entries the server sent', () => {
        expect(fieldErrorsFrom({ name: 'required', n: 3, blank: ' ' })).toEqual({ name: 'required' })
        expect(fieldErrorsFrom(['x'])).toBeUndefined()
        const failure = proxiedFailureOf({ appData: { _restfetchError: { status: 422, detail: 'Invalid', fieldErrors: { email: 'taken' } } } })
        expect(failure?.fieldErrors).toEqual({ email: 'taken' })
    })
})
