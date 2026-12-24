import { describe, expect, it } from 'vitest'
import { createLeader } from './leader.ts'
import { STALE_MS } from '@infra/ui/liveUpdates.ts'

const storage = () => {
    const map = new Map<string, string>()
    return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) }, removeItem: (k: string) => { map.delete(k) } }
}

describe('the offline leader tab', () => {
    it('the first tab leads; a second one does not until the first goes silent or stops', () => {
        const s = storage()
        let now = 1000
        const quiet = { every: () => 0, stopEvery: () => undefined, now: () => now }
        const a = createLeader({ key: 'k', storage: s, tabId: 'a', ...quiet })
        const b = createLeader({ key: 'k', storage: s, tabId: 'b', ...quiet })
        expect(a.isLeader()).toBe(true)
        expect(b.isLeader()).toBe(false)
        now += STALE_MS + 1
        expect(b.tick()).toBe(true)
        expect(a.tick()).toBe(false)
        b.stop()
        expect(s.map.has('k')).toBe(false)
        expect(a.tick()).toBe(true)
    })

    it('tells when the heartbeat takes over from a tab that died, once, and only the tab that took over', () => {
        const s = storage()
        let now = 1000
        s.map.set('k', JSON.stringify({ tab: 'killed', at: now })) // killed: nothing removed its record
        const beats: (() => void)[] = []
        const timers = { every: (work: () => void) => { beats.push(work); return 0 }, stopEvery: () => undefined, now: () => now }
        const took: string[] = []
        for (const tab of ['a', 'b']) createLeader({ key: 'k', storage: s, tabId: tab, ...timers }).onLead(() => took.push(tab))
        const beat = () => beats.forEach((work) => work())
        beat()
        expect(took).toEqual([]) // it may still be alive
        now += STALE_MS + 1
        beat()
        beat()
        expect(took).toEqual(['a'])
    })

    it('no storage: every tab on its own; a broken record is no leader', () => {
        expect(createLeader({ key: 'k', storage: null, tabId: 'a', every: () => 0, stopEvery: () => undefined }).isLeader()).toBe(true)
        const s = storage()
        s.map.set('k', '{not json')
        const leader = createLeader({ key: 'k', storage: s, tabId: 'a', every: () => 0, stopEvery: () => undefined })
        expect(leader.isLeader()).toBe(true)
        const blocked = { getItem: () => null, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('x') } }
        const l2 = createLeader({ key: 'k', storage: blocked, tabId: 'a', every: () => 0, stopEvery: () => undefined })
        expect(l2.isLeader()).toBe(false)
        l2.stop()
    })

    it('the heartbeat keeps the lead (default timers)', () => {
        const leader = createLeader({ key: 'k', storage: storage(), tabId: 'a' })
        expect(leader.isLeader()).toBe(true)
        leader.stop()
        expect(leader.isLeader()).toBe(false)
    })
})
