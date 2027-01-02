import { describe, expect, it } from 'vitest'
import { splitListOf, splitMoveOf } from './splitRecord'

const lists = new Map([['/inbox', 'inbox']])

describe('splitListOf', () => {
    it('a record of a split list has the list to go back to', () => {
        expect(splitListOf(lists, '/inbox/c1')).toEqual({ route: '/inbox', list: 'inbox', record: true })
        expect(splitListOf(lists, '/inbox/c1?x=1')?.record).toBe(true)
    })
    it('the list itself is not a record, whatever its query', () => {
        expect(splitListOf(lists, '/inbox')?.record).toBe(false)
        expect(splitListOf(lists, '/inbox?page=2')?.record).toBe(false)
    })
    it('another route is no split list', () => {
        expect(splitListOf(lists, '/inboxes/1')).toBeUndefined()
        expect(splitListOf(lists, undefined)).toBeUndefined()
    })
})

describe('splitMoveOf', () => {
    it('Back from a record to its list, and between records, stays on the split', () => {
        expect(splitMoveOf('/inbox/c1', '/inbox', '/inbox')).toBe('')
        expect(splitMoveOf('/inbox', '/inbox/c1', '/inbox')).toBe('/c1')
        expect(splitMoveOf('/app/inbox/c2', '/app/inbox/c1', '/inbox')).toBe('/c1')
    })
    it('a move to or from another screen does not', () => {
        expect(splitMoveOf('/inbox/c1', '/compose', '/inbox')).toBeUndefined()
        expect(splitMoveOf('/compose', '/inbox', '/inbox')).toBeUndefined()
        expect(splitMoveOf('/inbox', '/inbox', '/inbox')).toBeUndefined()
        expect(splitMoveOf('/inboxes/1', '/inbox', '/inbox')).toBeUndefined()
    })
})
