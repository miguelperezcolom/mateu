// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement'
import { REMEMBERED_KEY, offlineAnswererFor, offlineAppOf, rememberOfflineApp, setOfflineStarter, viaOffline, type OfflineAnswerer, type OfflineCall } from './offlineHook.ts'

const call = (over: Partial<OfflineCall> = {}): OfflineCall => ({ route: '/workOrders', consumedRoute: '', actionId: '', serverSideType: null, initiatorComponentId: 'ux', componentState: {}, parameters: {}, ...over })
const shell = { fragments: [{ component: { metadata: { type: 'App', offline: true, rootRoute: '/field', serverSideType: 'Shell' } } }] } as unknown as UIIncrement
const plain = { fragments: [] } as unknown as UIIncrement
const local = { fragments: [{ local: true }] } as unknown as UIIncrement

const answerer = (over: Partial<OfflineAnswerer> = {}): OfflineAnswerer & { observed: OfflineCall[] } => {
    const observed: OfflineCall[] = []
    return {
        observed,
        covers: () => true,
        offlineNow: () => false,
        observe: async (c, inc) => { observed.push(c); return inc },
        answer: async () => local,
        ...over,
    }
}
const unreachable = (e: unknown) => (e as Error).message === 'offline'

afterEach(() => {
    setOfflineStarter(null)
    localStorage.clear()
})

describe('the web\'s offline choke point', () => {
    it('an app that never said it works offline: straight to the network, nothing loaded', async () => {
        let started = 0
        setOfflineStarter(async () => { started++; return null })
        expect(await viaOffline('', call(), async () => plain, unreachable)).toBe(plain)
        await expect(viaOffline('', call(), async () => { throw new Error('offline') }, unreachable)).rejects.toThrow('offline')
        expect(started).toBe(0)
        expect(await offlineAnswererFor('')).toBeNull()
    })

    it('an answer whose App declares offline data starts it (remembered for the next open) and hands it the answer', async () => {
        const a = answerer()
        setOfflineStarter(async () => a)
        expect(await viaOffline('/field', call({ consumedRoute: '_empty' }), async () => shell, unreachable)).toBe(shell)
        await new Promise((r) => setTimeout(r, 0))
        expect(a.observed).toHaveLength(1)
        expect(JSON.parse(localStorage.getItem(REMEMBERED_KEY)!)).toEqual({ '/field': { route: '/field', serverSideType: 'Shell' } })
        // from now on every answer is observed
        await viaOffline('/field', call(), async () => plain, unreachable)
        expect(a.observed).toHaveLength(2)
    })

    it('remembered: the first load of a page opened with no network is answered on the device', async () => {
        rememberOfflineApp('/field', { route: '/field', serverSideType: 'Shell' })
        setOfflineStarter(async () => answerer({ offlineNow: () => true }))
        expect(await viaOffline('/field', call(), async () => { throw new Error('never sent') }, unreachable)).toBe(local)
    })

    it('online, a covered request the server cannot answer is answered locally; any other failure stands', async () => {
        setOfflineStarter(async () => answerer())
        rememberOfflineApp('', { route: '', serverSideType: null })
        expect(await viaOffline('', call(), async () => { throw new Error('offline') }, unreachable)).toBe(local)
        await expect(viaOffline('', call(), async () => { throw new Error('403') }, unreachable)).rejects.toThrow('403')
    })

    it('not covered, or nothing to answer with: the failure stands; the sync\'s own calls never go through it', async () => {
        setOfflineStarter(async () => answerer({ covers: () => false }))
        rememberOfflineApp('', { route: '', serverSideType: null })
        await expect(viaOffline('', call(), async () => { throw new Error('offline') }, unreachable)).rejects.toThrow('offline')
        setOfflineStarter(async () => answerer({ answer: async () => null, offlineNow: () => true }))
        rememberOfflineApp('', { route: '', serverSideType: null })
        await expect(viaOffline('', call(), async () => { throw new Error('offline') }, unreachable)).rejects.toThrow('offline')
        expect(await viaOffline('', call({ actionId: '_offline-pull' }), async () => plain, unreachable)).toBe(plain)
    })

    it('an observer that fails never fails the answer', async () => {
        setOfflineStarter(async () => answerer({ observe: async () => { throw new Error('x') } }))
        rememberOfflineApp('', { route: '', serverSideType: null })
        expect(await viaOffline('', call(), async () => plain, unreachable)).toBe(plain)
    })

    it('a starter that fails leaves the app online; it is tried again later', async () => {
        let n = 0
        setOfflineStarter(async () => { n++; throw new Error('boom') })
        rememberOfflineApp('', { route: '', serverSideType: null })
        expect(await offlineAnswererFor('')).toBeNull()
        expect(await offlineAnswererFor('')).toBeNull()
        expect(n).toBe(2)
    })

    it('reads the App of an answer; forgets an app; blocked storage is no memory', () => {
        expect(offlineAppOf(shell)).toEqual({ route: '/field', serverSideType: 'Shell' })
        expect(offlineAppOf({ fragments: [{ component: { metadata: { type: 'App', offline: true } } }] })).toEqual({ route: '', serverSideType: null })
        expect(offlineAppOf(plain)).toBeNull()
        expect(offlineAppOf(null)).toBeNull()
        rememberOfflineApp('/a', { route: '', serverSideType: null })
        rememberOfflineApp('/a', null)
        expect(JSON.parse(localStorage.getItem(REMEMBERED_KEY)!)).toEqual({})
        localStorage.setItem(REMEMBERED_KEY, '[1]')
        rememberOfflineApp('/b', { route: '', serverSideType: null })
        localStorage.setItem(REMEMBERED_KEY, '{bad')
        setOfflineStarter(async () => answerer())
        return offlineAnswererFor('/b').then((a) => expect(a).toBeNull())
    })
})
