import { describe, expect, it } from 'vitest'
import { needsItsColumns, sortChoices } from './narrowCards'

describe('a listing on a phone', () => {
    it('is cards unless it needs its columns', () => {
        expect(needsItsColumns({}, [{ id: 'a' }])).toBe(false)
        expect(needsItsColumns({}, [{ id: 'a', editable: true }])).toBe(true)
        expect(needsItsColumns({}, [{ id: 'a', aggregate: 'sum' }])).toBe(true)
        expect(needsItsColumns({ groupBy: 'hotel' }, [{ id: 'a' }])).toBe(true)
        expect(needsItsColumns({ detailPath: 'notes' }, [{ id: 'a' }])).toBe(true)
    })

    it('offers the order of its sortable columns', () => {
        const choices = sortChoices([{ id: 'name', sortable: true }, { id: 'room' }, { id: 'total', sortable: true, sortingProperty: 'amount' }], c => c.id!)
        expect(choices.map(c => c.value)).toEqual(['name:ascending', 'name:descending', 'amount:ascending', 'amount:descending'])
    })
})
