import { describe, expect, it } from 'vitest'
import { initialPicks, mergeParameters } from '../ui/recordMerge'
import { appendChange, markConflict } from './changeLog'
import { conflictRecordMerge, MINE, OFFLINE_RESOLVE_ACTION, resolveConflict, resolveFromMerge, THEIRS } from './conflicts'
import { InMemoryOfflineStore } from './offlineStore'
import type { LogEntry, StoredRecord } from './types'

const base = { id: 'a', title: 'A', notes: 'n', status: 'OPEN', version: 1 }
const local: StoredRecord = { dataset: 'wo', key: 'a', record: { ...base, title: 'Mine', notes: 'mine' }, base, version: 1, localStatus: 'conflict' }

const conflictedLog = (): LogEntry[] => {
    const log = appendChange([], { dataset: 'wo', key: 'a', op: 'update', record: local.record, changedFields: { title: 'Mine', notes: 'mine' }, baseVersion: 1 }, { newId: () => 'c1', now: () => 1 })
    return markConflict(log, 'c1', { current: { ...base, notes: 'theirs', status: 'DONE', version: 2 }, currentVersion: 2 })
}

describe('conflictRecordMerge', () => {
    it('builds a RecordMerge (wire RecordMergeDto) mine vs theirs, picking what the merge would', () => {
        const view = conflictRecordMerge(conflictedLog()[0], local, { labels: { title: 'Title' }, ignore: ['id', 'version'], lang: 'es' })
        expect(view?.type).toBe('ClientSide')
        const m = view!.metadata
        expect(m.type as string).toBe('RecordMerge')
        expect(m.records.map((r) => r.id)).toEqual([MINE, THEIRS])
        expect(m.records[0].label).toBe('Tu versión')
        expect(m.mergeActionId).toBe(OFFLINE_RESOLVE_ACTION)
        expect(m.parameters).toEqual({ dataset: 'wo', key: 'a', changeId: 'c1' })
        expect(m.differencesOnly).toBe(true)
        const byId = Object.fromEntries(m.fields.map((f) => [f.fieldId, f]))
        expect(Object.keys(byId)).toEqual(['title', 'notes', 'status'])
        expect(byId.title).toMatchObject({ label: 'Title', values: ['Mine', 'A'], chosen: MINE, differs: true })
        expect(byId.notes).toMatchObject({ label: 'notes', chosen: MINE }) // both changed: mine first
        expect(byId.status).toMatchObject({ values: ['OPEN', 'DONE'], chosen: THEIRS })
        // the shared RecordMerge model starts from those picks
        expect(initialPicks(m)).toEqual({ title: MINE, notes: MINE, status: THEIRS })
    })

    it('null for an entry that holds no conflict; mine from changedFields when the entry has no record', () => {
        const log = appendChange([], { dataset: 'wo', key: 'a', op: 'update', changedFields: { t: 1 } }, { newId: () => 'x', now: () => 1 })
        expect(conflictRecordMerge(log[0], null)).toBeNull()
        const c = markConflict(log, 'x', {})[0]
        expect(conflictRecordMerge(c, null)?.metadata.fields).toEqual([{ fieldId: 't', label: 't', values: [1, null], differs: true, chosen: MINE }])
    })
})

describe('resolveConflict', () => {
    it('the decision becomes a new pending change on the current version', async () => {
        const store = new InMemoryOfflineStore()
        await store.putRecord(local)
        await store.writeLog(conflictedLog())
        const view = conflictRecordMerge(conflictedLog()[0], local, { ignore: ['id', 'version'] })!
        const params = mergeParameters(view.metadata, { title: MINE, notes: THEIRS, status: THEIRS }, {})
        const entry = await resolveFromMerge({ store, newId: () => 'c2', clock: { now: () => 9 } }, params)
        expect(entry).toMatchObject({ changeId: 'c2', status: 'pending', baseVersion: 2, record: { title: 'Mine', notes: 'theirs', status: 'DONE', version: 2 }, changedFields: { title: 'Mine' } })
        expect(await store.getRecord('wo', 'a')).toMatchObject({ localStatus: 'pending', version: 2, base: { notes: 'theirs' } })
        expect(await resolveConflict({ store }, 'c2', {})).toBeUndefined() // not a conflict any more
    })

    it('a conflicted create becomes an update; works without a stored record', async () => {
        const store = new InMemoryOfflineStore()
        let log = appendChange([], { dataset: 'wo', key: 'n', op: 'create', record: { id: 'n', t: 1 } }, { newId: () => 'c1', now: () => 1 })
        log = markConflict(log, 'c1', { current: { id: 'n', t: 2 }, currentVersion: 5 })
        await store.writeLog(log)
        const entry = await resolveConflict({ store }, 'c1', { t: 1 })
        expect(entry).toMatchObject({ op: 'update', baseVersion: 5 })
        expect(await store.getRecord('wo', 'n')).toMatchObject({ record: { id: 'n', t: 1 } })
        expect(await resolveFromMerge({ store }, {})).toBeUndefined()
    })
})
