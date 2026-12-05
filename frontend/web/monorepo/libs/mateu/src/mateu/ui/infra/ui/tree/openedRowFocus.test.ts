import { describe, expect, it } from 'vitest'
import { hasOpenedRow, rememberOpenedRow, takeOpenedRow } from './openedRowFocus'

describe('openedRowFocus', () => {
    it('hands the opened row back once, to the same listing, while it is fresh', () => {
        rememberOpenedRow('/cd#collection', 'berlin', 1000)
        expect(takeOpenedRow('/other#collection', 1001)).toBeUndefined()
        expect(hasOpenedRow('/cd#collection', 1002)).toBe(true)
        expect(takeOpenedRow('/cd#collection', 1002)).toBe('berlin')
        expect(takeOpenedRow('/cd#collection', 1003)).toBeUndefined()
    })

    it('forgets a stale one', () => {
        rememberOpenedRow('/cd#collection', 'berlin', 0)
        expect(takeOpenedRow('/cd#collection', 60_000)).toBeUndefined()
    })
})
