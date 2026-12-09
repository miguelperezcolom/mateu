import { describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { idbKv } from './idbKv.ts'

describe('idbKv', () => {
    it('keeps structured-clone values by key; delete forgets them', async () => {
        const kv = idbKv('t1', new IDBFactory())!
        expect(await kv.get('a')).toBeUndefined()
        await kv.set('a', { n: 1, bytes: new Uint8Array([1, 2]) })
        expect(await kv.get('a')).toEqual({ n: 1, bytes: new Uint8Array([1, 2]) })
        await kv.set('a', 'x')
        expect(await kv.get('a')).toBe('x')
        await kv.delete('a')
        expect(await kv.get('a')).toBeUndefined()
    })

    it('null when the browser has no IndexedDB', () => {
        expect(idbKv('t2', undefined)).toBeNull()
    })

    it('a failed open is tried again on the next call', async () => {
        const factory = new IDBFactory()
        let fail = true
        const flaky = {
            open: (name: string, version?: number) => {
                if (!fail) return factory.open(name, version)
                fail = false
                const request = { onsuccess: null, onerror: null, onupgradeneeded: null, error: new Error('blocked') } as unknown as IDBOpenDBRequest
                setTimeout(() => (request.onerror as (() => void) | null)?.())
                return request
            },
        } as unknown as IDBFactory
        const kv = idbKv('t3', flaky)!
        await expect(kv.get('a')).rejects.toThrow('blocked')
        await kv.set('a', 1)
        expect(await kv.get('a')).toBe(1)
    })
})
