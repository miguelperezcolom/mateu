import { describe, expect, it } from 'vitest'
import { splitListOf } from './splitRecord'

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
