import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_TOKEN_KEY, authHeaders, authTokenLocation, authTokenStorage, configureAuthToken, getAuthToken,
    resetAuthTokenConfig, setTokenCookieJar, resolveAuthToken, SESSION_ID_KEY, sessionId, setAuthToken, setAuthTokenProvider } from './authToken'

const memoryStorage = (): Storage => {
    const m = new Map<string, string>()
    return {
        get length() { return m.size },
        clear: () => m.clear(),
        getItem: (k) => m.get(k) ?? null,
        setItem: (k, v) => { m.set(k, String(v)) },
        removeItem: (k) => { m.delete(k) },
        key: (i) => [...m.keys()][i] ?? null,
    }
}

let local: Storage
let session: Storage

beforeEach(() => {
    resetAuthTokenConfig()
    local = memoryStorage()
    session = memoryStorage()
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
})
afterEach(() => vi.unstubAllGlobals())

describe('the Bearer token', () => {
    it('defaults to memory, and still reads (with one warning) a token someone left in localStorage', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        expect(authTokenStorage()).toBe('memory')
        local.setItem(AUTH_TOKEN_KEY, 'abc')
        expect(getAuthToken()).toBe('abc')
        expect(authHeaders()).toEqual({ Authorization: 'Bearer abc' })
        expect(warn).toHaveBeenCalledTimes(1)
        expect(String(warn.mock.calls[0][0])).toContain('deprecated')
        warn.mockRestore()
    })

    it('moves a leftover script-readable token to memory and DELETES it there', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const jar = { value: `${AUTH_TOKEN_KEY}=from-cookie`, read() { return this.value },
            write(c: string) { if (/Max-Age=0|expires=Thu, 01 Jan 1970/i.test(c)) this.value = '' }, enabled: () => true, secure: () => false }
        setTokenCookieJar(jar)
        session.setItem(AUTH_TOKEN_KEY, 'stale-session')
        expect(getAuthToken()).toBe('from-cookie')
        expect(jar.value).toBe('')
        expect(session.getItem(AUTH_TOKEN_KEY)).toBeNull()
        expect(authTokenLocation()).toBe('memory')
        expect(getAuthToken()).toBe('from-cookie')
        // a page that writes it there again (its own refresh) wins, and is moved again
        local.setItem(AUTH_TOKEN_KEY, 'refreshed')
        expect(getAuthToken()).toBe('refreshed')
        expect(local.getItem(AUTH_TOKEN_KEY)).toBeNull()
        expect(warn).toHaveBeenCalledTimes(2)
        warn.mockRestore()
    })

    it('by default a token is written nowhere a script could read later, and replaces a legacy copy', () => {
        local.setItem(AUTH_TOKEN_KEY, 'old')
        setAuthToken('fresh')
        expect(getAuthToken()).toBe('fresh')
        expect(local.getItem(AUTH_TOKEN_KEY)).toBeNull()
        expect(session.getItem(AUTH_TOKEN_KEY)).toBeNull()
        expect(authTokenLocation()).toBe('memory')
    })

    it('a deprecated storage still works when configured, with one warning', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        configureAuthToken({ storage: 'localStorage' })
        setAuthToken('l1')
        expect(local.getItem(AUTH_TOKEN_KEY)).toBe('l1')
        expect(getAuthToken()).toBe('l1')
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
    })

    it('an async provider is awaited by resolveAuthToken and remembered for sync readers', async () => {
        let n = 0
        setAuthTokenProvider(async () => 'async-' + (++n))
        expect(await resolveAuthToken()).toBe('async-1')
        expect(getAuthToken()).toBe('async-1')
        expect(local.getItem(AUTH_TOKEN_KEY)).toBeNull()
        setAuthTokenProvider(async () => { throw new Error('idp down') })
        expect(await resolveAuthToken()).toBeNull()
        setAuthTokenProvider(null)
    })

    it('can live in sessionStorage or only in memory', () => {
        configureAuthToken({ storage: 'sessionStorage' })
        setAuthToken('s1')
        expect(session.getItem(AUTH_TOKEN_KEY)).toBe('s1')
        expect(local.getItem(AUTH_TOKEN_KEY)).toBeNull()

        configureAuthToken({ storage: 'memory' })
        setAuthToken('m1')
        expect(getAuthToken()).toBe('m1')
        expect(local.getItem(AUTH_TOKEN_KEY)).toBeNull()
        setAuthToken(null)
        expect(getAuthToken()).toBeNull()
        expect(authHeaders()).toEqual({})
    })

    it('a provider wins over storage, and a failing provider is "no token"', () => {
        local.setItem(AUTH_TOKEN_KEY, 'stored')
        configureAuthToken({ provider: () => 'live' })
        expect(getAuthToken()).toBe('live')
        configureAuthToken({ provider: () => { throw new Error('x') } })
        expect(getAuthToken()).toBeNull()
        expect(authHeaders()).toEqual({})
        // clearing the provider hands the decision back to the storage
        configureAuthToken({ provider: null })
        expect(getAuthToken()).toBe('stored')
    })

    it('a configured provider is authoritative: "no session" never revives a stored token', () => {
        // the previous user's token is still in storage (logout through the OIDC library, which
        // never knew about Mateu's key): the provider saying "nobody" must be believed
        local.setItem(AUTH_TOKEN_KEY, 'previous-user-token')
        session.setItem(AUTH_TOKEN_KEY, 'previous-user-token')
        for (const answer of [null, undefined, '']) {
            for (const storage of ['localStorage', 'sessionStorage', 'memory'] as const) {
                configureAuthToken({ storage, provider: () => answer as string | null | undefined })
                setAuthToken('previous-user-token')
                expect(getAuthToken()).toBeNull()
                expect(authHeaders()).toEqual({})
            }
        }
    })

    it('never throws when storage is blocked', () => {
        const boom = () => { throw new Error('SecurityError') }
        vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom })
        expect(getAuthToken()).toBeNull()
        expect(() => setAuthToken('x')).not.toThrow()
    })

    it('with no document (no cookies) a configured cookie store keeps the token in sessionStorage, never drops it', () => {
        configureAuthToken({ storage: 'cookie' })
        setAuthToken('t1')
        expect(session.getItem(AUTH_TOKEN_KEY)).toBe('t1')
        expect(getAuthToken()).toBe('t1')
    })

    it('a web storage that refuses the token hands it to memory', () => {
        const boom = () => { throw new Error('QuotaExceededError') }
        vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: boom, removeItem: () => undefined })
        configureAuthToken({ storage: 'sessionStorage' })
        setAuthToken('kept')
        expect(getAuthToken()).toBe('kept')
    })
})

describe('the session id', () => {
    it('is created once per tab and reused', () => {
        const a = sessionId()
        expect(a).toBeTruthy()
        expect(session.getItem(SESSION_ID_KEY)).toBe(a)
        expect(sessionId()).toBe(a)
    })

    it('is kept in memory when sessionStorage is blocked, and is not created on read-only calls', () => {
        expect(sessionId(false)).toBeNull()
        const boom = () => { throw new Error('SecurityError') }
        vi.stubGlobal('sessionStorage', { getItem: boom, setItem: boom, removeItem: boom })
        const a = sessionId()
        expect(a).toBeTruthy()
        expect(sessionId()).toBe(a)
    })
})
