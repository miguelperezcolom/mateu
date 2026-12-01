import { describe, expect, it } from 'vitest'
import { forgetKeys, keysFor, secureRandom, webCodec } from './webCrypto.ts'
import type { IdbKv } from './idbKv.ts'

const memoryKv = (): IdbKv & { map: Map<string, unknown> } => {
    const map = new Map<string, unknown>()
    return { map, get: async <T>(k: string) => map.get(k) as T | undefined, set: async (k, v) => { map.set(k, v) }, delete: async (k) => { map.delete(k) } }
}

describe('web encryption at rest', () => {
    it('keys are made once per database, non-extractable, and forgotten with it', async () => {
        const kv = memoryKv()
        const keys = await keysFor('db1', kv)
        expect(keys.aes.extractable).toBe(false)
        expect(keys.hmac.extractable).toBe(false)
        expect(await keysFor('db1', kv)).toBe(keys)
        await forgetKeys('db1', kv)
        expect(kv.map.size).toBe(0)
    })

    it('seals every value with its own IV, opens it back; plain text written before is read as it is', async () => {
        const codec = webCodec(await keysFor('db', memoryKv()))
        const a = await codec.seal('{"title":"Fix pump"}')
        const b = await codec.seal('{"title":"Fix pump"}')
        expect(a.startsWith('e1:')).toBe(true)
        expect(a).not.toBe(b)
        expect(a).not.toContain('pump')
        expect(await codec.open(a)).toBe('{"title":"Fix pump"}')
        expect(await codec.open('{"plain":1}')).toBe('{"plain":1}')
    })

    it('another database\'s keys cannot open it', async () => {
        const kv = memoryKv()
        const mine = webCodec(await keysFor('a', kv))
        const theirs = webCodec(await keysFor('b', kv))
        await expect(theirs.open(await mine.seal('secret'))).rejects.toBeTruthy()
    })

    it('index keys are deterministic per database and say nothing of the value', async () => {
        const kv = memoryKv()
        const a = webCodec(await keysFor('a', kv))
        const b = webCodec(await keysFor('b', kv))
        expect(await a.indexKey('"OPEN"')).toBe(await a.indexKey('"OPEN"'))
        expect(await a.indexKey('"OPEN"')).not.toBe(await a.indexKey('"DONE"'))
        expect(await a.indexKey('"OPEN"')).not.toBe(await b.indexKey('"OPEN"'))
        expect(await a.indexKey('"OPEN"')).not.toContain('OPEN')
    })

    it('a long value (a photo) round-trips', async () => {
        const codec = webCodec(await keysFor('big', memoryKv()))
        const text = 'x'.repeat(200_000)
        expect(await codec.open(await codec.seal(text))).toBe(text)
        expect(secureRandom(new Uint8Array(8)).length).toBe(8)
    })
})
