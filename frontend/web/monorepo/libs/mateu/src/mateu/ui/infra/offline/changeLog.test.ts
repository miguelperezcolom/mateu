import { describe, expect, it } from 'vitest'
import {
    appendAction, appendChange, applyAccepted, backToPending, blockDataset, discardEntry, discardRecord,
    hasPendingFor, logCounts, markConflict, markRejected, markSending, nextToSend, replaceEntry, retryEntry, toWireChange,
} from './changeLog'
import type { LogEntry } from './types'

const idsFrom = () => {
    let n = 0
    let t = 1000
    return { newId: () => `id-${++n}`, now: () => t++ }
}

const action = { route: '/x', actionId: 'approve' }

describe('changeLog append + coalescing', () => {
    it('appends in order with increasing seq and fresh changeIds', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'create', record: { id: 'a', t: 1 } }, ids)
        log = appendChange(log, { dataset: 'd', key: 'b', op: 'create', record: { id: 'b' } }, ids)
        expect(log.map((e) => [e.seq, e.key, e.changeId, e.status])).toEqual([[1, 'a', 'id-1', 'pending'], [2, 'b', 'id-2', 'pending']])
        expect(log[0].changedFields).toBeNull()
    })

    it('update after create → the create with the newer record', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'create', record: { id: 'a', t: 1 } }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', record: { id: 'a', t: 2 }, changedFields: { t: 2 } }, ids)
        expect(log).toHaveLength(1)
        expect(log[0]).toMatchObject({ op: 'create', record: { id: 'a', t: 2 }, changeId: 'id-1', changedFields: null })
    })

    it('update after update → merged changed fields, first baseVersion kept', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'update', changedFields: { t: 1, u: 1 }, baseVersion: 3 }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', changedFields: { u: 2 }, baseVersion: 4 }, ids)
        expect(log).toHaveLength(1)
        expect(log[0]).toMatchObject({ op: 'update', changedFields: { t: 1, u: 2 }, baseVersion: 3, record: { u: 2 } })
    })

    it('delete after create → both dropped', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'b', op: 'update', changedFields: { x: 1 } }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'create', record: { id: 'a' } }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'delete' }, ids)
        expect(log.map((e) => e.key)).toEqual(['b'])
    })

    it('delete after update → a delete with the update baseVersion', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 1 }, baseVersion: 7 }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'delete', baseVersion: 9 }, ids)
        expect(log).toHaveLength(1)
        expect(log[0]).toMatchObject({ op: 'delete', baseVersion: 7, changedFields: null })
    })

    it('never across an action entry', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 1 } }, ids)
        log = appendAction(log, action, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 2 } }, ids)
        expect(log.map((e) => e.kind)).toEqual(['change', 'action', 'change'])
        expect(log[1].action).toEqual(action)
    })

    it('an action before the earlier change does not prevent coalescing', () => {
        const ids = idsFrom()
        let log = appendAction([], action, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 1 } }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 2 } }, ids)
        expect(log).toHaveLength(2)
    })

    it('never into an entry that was sent (its body is fixed for idempotent retries)', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 1 } }, ids)
        log = backToPending(markSending(log, 'id-1'), 'id-1')
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 2 } }, ids)
        expect(log).toHaveLength(2)
        expect(log[0].changedFields).toEqual({ x: 1 })
    })

    it('never after a delete, nor into a rejected entry, nor for a create', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'delete' }, ids)
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'create', record: {} }, ids)
        expect(log).toHaveLength(2)
        let log2 = appendChange([], { dataset: 'd', key: 'b', op: 'update', changedFields: { x: 1 } }, ids)
        log2 = markRejected(log2, log2[0].changeId, { message: 'no' })
        log2 = appendChange(log2, { dataset: 'd', key: 'b', op: 'update', changedFields: { x: 2 } }, ids)
        expect(log2).toHaveLength(2)
    })
})

describe('changeLog sending', () => {
    const three = (): LogEntry[] => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'create', record: { id: 'a' } }, ids)
        log = appendChange(log, { dataset: 'e', key: 'b', op: 'update', changedFields: { x: 1 } }, ids)
        return appendChange(log, { dataset: 'd', key: 'c', op: 'update', changedFields: { y: 1 } }, ids)
    }

    it('nextToSend answers the head, then is blocked by a rejected or conflicted head', () => {
        let log = three()
        expect(nextToSend(log)).toEqual({ kind: 'send', entry: log[0] })
        log = markSending(log, 'id-1')
        expect(nextToSend(log)).toMatchObject({ kind: 'send', entry: { changeId: 'id-1', status: 'sending', attempts: 1 } })
        log = markRejected(log, 'id-1', { message: 'Required', fieldErrors: { t: 'Required' } })
        expect(nextToSend(log)).toMatchObject({ kind: 'blocked', entry: { changeId: 'id-1' } })
        log = retryEntry(log, 'id-1')
        expect(nextToSend(log)).toMatchObject({ kind: 'send', entry: { changeId: 'id-1', status: 'pending', error: undefined } })
        log = markConflict(log, 'id-1', { current: { id: 'a' }, currentVersion: 2 })
        expect(nextToSend(log).kind).toBe('blocked')
        expect(logCounts(log)).toEqual({ pending: 2, attention: 1 })
        expect(nextToSend([]).kind).toBe('empty')
        expect(nextToSend([{ ...log[0], status: 'done' }]).kind).toBe('empty')
    })

    it('blocked datasets leave the flow; the others go on', () => {
        const log = blockDataset(three(), 'd')
        expect(log.map((e) => e.status)).toEqual(['blocked', 'pending', 'blocked'])
        expect(nextToSend(log)).toMatchObject({ kind: 'send', entry: { key: 'b' } })
    })

    it('accepting rebases the later changes of the same record', () => {
        const ids = idsFrom()
        let log = appendChange([], { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 1 }, baseVersion: 1 }, ids)
        log = markSending(log, 'id-1')
        log = appendChange(log, { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 2 }, baseVersion: 1 }, ids)
        log = appendChange(log, { dataset: 'd', key: 'z', op: 'update', changedFields: { x: 2 }, baseVersion: 1 }, ids)
        log = applyAccepted(log, 'id-1', 2, 'a2')
        expect(log.map((e) => [e.key, e.baseVersion])).toEqual([['a2', 2], ['z', 1]])
        expect(applyAccepted(log, 'missing')).toEqual(log)
        expect(applyAccepted(log, log[0].changeId).map((e) => e.key)).toEqual(['z'])
    })

    it('replaceEntry gives a new changeId in place; discard helpers', () => {
        const ids = idsFrom()
        let log = three()
        log = markConflict(log, 'id-2', { current: {} })
        log = replaceEntry(log, 'id-2', { baseVersion: 5 }, { ...ids, newId: () => 'new' })
        expect(log[1]).toMatchObject({ changeId: 'new', status: 'pending', baseVersion: 5, attempts: 0, conflict: undefined })
        expect(discardEntry(log, 'new').map((e) => e.key)).toEqual(['a', 'c'])
        expect(discardRecord(log, 'd', 'a').map((e) => e.key)).toEqual(['b', 'c'])
        expect(hasPendingFor(log, 'd', 'a')).toBe(true)
        expect(hasPendingFor(log, 'd', 'b')).toBe(false)
    })

    it('toWireChange speaks the push wire', () => {
        const [e] = appendChange([], { dataset: 'd', key: 'a', op: 'update', changedFields: { x: 1 }, baseVersion: 3, madeAt: 0 }, idsFrom())
        expect(toWireChange(e)).toEqual({ key: 'a', op: 'update', record: null, changedFields: { x: 1 }, baseVersion: 3, madeAt: '1970-01-01T00:00:00.000Z', changeId: 'id-1' })
        expect(toWireChange({ seq: 1, changeId: 'c', kind: 'change', dataset: 'd', key: 'k', madeAt: 0, status: 'pending' }))
            .toMatchObject({ op: 'update', record: null, changedFields: null, baseVersion: null })
    })
})
