/**
 * Tests' OfflineSession for the web's offline UI and controller: the session's public surface with
 * its status and screen driven by the test.
 */
import type { OfflineScreen, OfflineSession, OfflineStatus } from '../mateu/ui/infra/offline/offlineSession.ts'
import { offlineTexts } from '../mateu/ui/infra/offline/offlineTexts.ts'
import type { LogEntry } from '../mateu/ui/infra/offline/types.ts'

export interface FakeSession {
    status: OfflineStatus
    entries: LogEntry[]
    calls: string[]
    setStatus(patch: Partial<OfflineStatus>): void
    setScreen(screen: OfflineScreen | null): void
    asSession(): OfflineSession
}

export const fakeOfflineSession = (over: Record<string, unknown> = {}): FakeSession => {
    const listeners = new Set<(s: OfflineStatus) => void>()
    const screens = new Set<(s: OfflineScreen | null) => void>()
    let screen: OfflineScreen | null = null
    const kept = new Map<string, unknown>()
    const fake: FakeSession = {
        status: { active: true, syncing: false, pending: 0, attention: 0, datasets: [], legacyDamaged: false, legacyRecovered: false, lastOutcome: null },
        entries: [],
        calls: [],
        setStatus(patch) {
            fake.status = { ...fake.status, ...patch }
            for (const l of [...listeners]) l(fake.status)
        },
        setScreen(next) {
            screen = next
            for (const l of [...screens]) l(next)
        },
        asSession: () => session as unknown as OfflineSession,
    }
    const session = {
        get active() { return fake.status.active },
        get status() { return fake.status },
        get texts() { return offlineTexts('en') },
        subscribe(l: (s: OfflineStatus) => void) { listeners.add(l); l(fake.status); return () => listeners.delete(l) },
        subscribeScreen(l: (s: OfflineScreen | null) => void) { screens.add(l); l(screen); return () => screens.delete(l) },
        screenLine: (s: OfflineScreen | null, online: boolean) => (s && !online ? { kind: 'stale', text: 'Offline — data from 5 min ago' } : null),
        offlineLine: () => null,
        sync: async () => { fake.calls.push('sync'); return null },
        refresh: async () => { fake.calls.push('refresh') },
        covers: () => true,
        observe: async (_r: unknown, inc: unknown) => { fake.calls.push('observe'); return inc },
        answer: async (r: { actionId: string }) => { fake.calls.push(`answer ${r.actionId}`); return r.actionId === 'nothing' ? null : { fragments: [] } },
        noteScreen: async (route: string, local: boolean) => { fake.calls.push(`screen ${route} ${local}`) },
        entries: async () => fake.entries,
        packOfDataset: () => ({ route: '/workOrders', titleField: 'title' }),
        packOf: () => null,
        offlineRoutes: () => ['/workOrders', '/inspections'],
        keyFieldOf: () => 'id',
        keepStructure: async (k: string, v: unknown) => { kept.set(k, v); fake.calls.push(`keep ${k}`) },
        keptStructure: async (k: string) => kept.get(k) ?? null,
        conflictView: async () => ({ type: 'ClientSide', id: 'c', metadata: { type: 'RecordMerge', title: 'T', records: [{ id: 'mine', label: 'Mine' }, { id: 'theirs', label: 'Theirs' }], fields: [{ fieldId: 'title', label: 'Title', values: ['a', 'b'], differs: true, chosen: 'mine' }], mergeActionId: '_offline-resolve', mergeLabel: 'Keep', parameters: { changeId: 'c1' } } }),
        resolve: async (p: Record<string, unknown>) => { fake.calls.push(`resolve ${JSON.stringify(p)}`) },
        retry: async (id: string) => { fake.calls.push(`retry ${id}`) },
        discard: async (id: string) => { fake.calls.push(`discard ${id}`) },
        download: async (name: string) => { fake.calls.push(`download ${name}`) },
        ...over,
    }
    return fake
}
