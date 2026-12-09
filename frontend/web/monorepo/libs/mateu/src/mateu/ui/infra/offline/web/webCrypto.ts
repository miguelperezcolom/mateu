/**
 * Encryption at rest of the web's offline copy (offline-sync.md §10.1). A browser has no SQLCipher
 * and no keychain: each database gets two NON-EXTRACTABLE WebCrypto keys, generated in the browser
 * and kept in IndexedDB (the script can USE them, never read their bytes):
 *
 *  - AES-GCM 256 seals every stored value — the record, its base, the server's copy, the change
 *    log, the metadata — each with its own random 96-bit IV (`e1:` + base64(iv ‖ ciphertext));
 *  - HMAC-SHA-256 replaces an INDEXED value (the pack's `indexFields`, e.g. a status) by a keyed
 *    digest (`h1:` + base64), so the index still answers equality without holding the value.
 *    What it still tells: which records share a value of an indexed field — nothing about the value.
 *
 * What it does NOT protect against: anyone who can run script in this origin, or who uses the same
 * browser profile — the keys are usable by the page. A shared computer is not a safe place for
 * offline data (the docs say so); the server-side rules (`wipeOnSignOut`) are the tool for that.
 */
import type { StoreCodec } from '../sqliteOfflineStore.ts'
import type { IdbKv } from './idbKv.ts'

export interface CodecKeys {
    aes: CryptoKey
    hmac: CryptoKey
}

const SEALED = 'e1:'
const HASHED = 'h1:'
const keysKey = (name: string): string => `keys:${name}`

const toBase64 = (bytes: Uint8Array): string => {
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(binary)
}

const fromBase64 = (text: string): Uint8Array => {
    const binary = atob(text)
    const out = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
    return out
}

/** Fills `bytes` from the browser's CSPRNG. */
export const secureRandom = (bytes: Uint8Array): Uint8Array => {
    globalThis.crypto.getRandomValues(bytes as Uint8Array<ArrayBuffer>)
    return bytes
}

/** The keys of the database `name`, generated (non-extractable) and kept on first use. */
export const keysFor = async (name: string, kv: IdbKv, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<CodecKeys> => {
    const kept = await kv.get<CodecKeys>(keysKey(name))
    if (kept?.aes && kept?.hmac) return kept
    const keys: CodecKeys = {
        aes: await subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) as CryptoKey,
        hmac: await subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) as CryptoKey,
    }
    await kv.set(keysKey(name), keys)
    return keys
}

/** Deleting a database deletes its keys: whatever is left of its copy can no longer be read. */
export const forgetKeys = (name: string, kv: IdbKv): Promise<void> => kv.delete(keysKey(name))

/** The store codec of a database. */
export const webCodec = (keys: CodecKeys, subtle: SubtleCrypto = globalThis.crypto.subtle,
                         random: (bytes: Uint8Array) => Uint8Array = secureRandom): StoreCodec => {
    const encoder = new TextEncoder()
    const decoder = new TextDecoder()
    return {
        async seal(text) {
            const iv = random(new Uint8Array(12))
            const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, keys.aes, encoder.encode(text)))
            const out = new Uint8Array(iv.length + sealed.length)
            out.set(iv)
            out.set(sealed, iv.length)
            return SEALED + toBase64(out)
        },
        async open(text) {
            // a value written before encryption existed is not ours to refuse: it is read as it is
            if (!text.startsWith(SEALED)) return text
            const bytes = fromBase64(text.slice(SEALED.length))
            const plain = await subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) as BufferSource }, keys.aes, bytes.subarray(12) as BufferSource)
            return decoder.decode(plain)
        },
        async indexKey(text) {
            return HASHED + toBase64(new Uint8Array(await subtle.sign('HMAC', keys.hmac, encoder.encode(text))))
        },
    }
}
