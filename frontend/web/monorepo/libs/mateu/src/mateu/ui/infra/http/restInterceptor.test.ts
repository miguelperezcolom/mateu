import { afterEach, describe, expect, it } from 'vitest'
import { fetchExternalJson, proxiedCallOf } from './externalOptions'
import { hasRestSourceInterceptor, interceptRestSource, registerRestSourceInterceptor, type RestSourceCall } from './restInterceptor'
import { setRestSourceCatalogue } from './restSourceCatalogue'
import { templateResolver } from '../ui/interpolation'

const ok = (body: unknown) => Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) } as unknown as Response)

afterEach(() => {
    registerRestSourceInterceptor(null)
    setRestSourceCatalogue([])
})

describe('the REST source interceptor', () => {
    it('is absent by default: a call is made as always', async () => {
        expect(hasRestSourceInterceptor()).toBe(false)
        expect(await interceptRestSource({ ref: 'x', method: 'GET', state: {}, proxied: false }, () => Promise.resolve(1))).toBe(1)
    })

    it('sees every direct call of a catalogue source, with the state it is resolved with', async () => {
        setRestSourceCatalogue([{ name: 'parts', source: { url: '/api/parts?q=${state.searchText}', itemsPath: 'content' }, totalPath: 'total' } as never])
        const calls: RestSourceCall[] = []
        registerRestSourceInterceptor(async (call, online) => { calls.push(call); return call.state['local'] ? 'local' : online() })
        expect(await fetchExternalJson({ ref: 'parts' } as never, templateResolver({ searchText: 'pump' }), () => ok({ content: [] }))).toEqual({ content: [] })
        expect(calls[0]).toMatchObject({
            ref: 'parts', method: 'GET', url: '/api/parts?q=pump', state: { searchText: 'pump' },
            itemsPath: 'content', totalPath: 'total', proxied: false, template: { url: '/api/parts?q=${state.searchText}' },
        })
        expect(await fetchExternalJson({ ref: 'parts' } as never, templateResolver({ local: true }), () => Promise.reject(new Error('no network')))).toBe('local')
    })

    it('does not see an inline source (no name to bind)', async () => {
        const calls: RestSourceCall[] = []
        registerRestSourceInterceptor(async (call, online) => { calls.push(call); return online() })
        await fetchExternalJson({ url: '/x' } as never, templateResolver({}), () => ok({}))
        expect(calls).toEqual([])
    })

    it('describes a proxied call by the catalogue entry', () => {
        setRestSourceCatalogue([{ name: 'p', source: { url: '/p/${state.id}', method: 'delete', body: 'b', proxy: true } } as never])
        expect(proxiedCallOf({ ref: 'p' } as never, undefined, { id: 1 })).toEqual({
            ref: 'p', method: 'DELETE', url: '', state: { id: 1 }, itemsPath: undefined, totalPath: null, proxied: true,
            template: { url: '/p/${state.id}', body: 'b' },
        })
        expect(proxiedCallOf({ ref: 'p' } as never, 'get', {}).method).toBe('GET')
    })
})
