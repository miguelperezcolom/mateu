import { describe, expect, it } from 'vitest'
import { planningAxis, stacked } from './planningAxis'

const block = (start: string, end: string) => ({ start, end })

describe('the columns of a planning board', () => {
    it('are days, the last one of a block included', () => {
        const axis = planningAxis({ from: '2027-01-04', to: '2027-01-10' }, [])!
        expect([axis.count, axis.byHours]).toEqual([7, false])
        expect([axis.startOf('2027-01-05'), axis.endOf('2027-01-07')]).toEqual([1, 3])
        expect([axis.startAt(2), axis.endAt(4)]).toEqual(['2027-01-06', '2027-01-08'])
    })

    it('are the days its blocks need when it says none, and nothing with no blocks', () => {
        expect(planningAxis({}, [block('2027-01-06', '2027-01-07'), block('2027-01-04', '2027-01-04')])!.count).toBe(4)
        expect(planningAxis({}, [])).toBeUndefined()
        expect(planningAxis({ from: '2027-01-10', to: '2027-01-04' }, [])).toBeUndefined()
    })

    it('are pieces of an hour, and a block starts and ends where it says', () => {
        const axis = planningAxis({ from: '2027-01-04', to: '2027-01-04', slotMinutes: 30, dayStart: '06:00', dayEnd: '22:00' }, [])!
        expect([axis.count, axis.perDay, axis.hours.length, axis.hours[0]]).toEqual([32, 32, 16, { minutes: 360, span: 2 }])
        const start = axis.startOf('2027-01-04T08:10'), end = axis.endOf('2027-01-04T08:55')
        expect(start).toBeCloseTo(4.333, 2)
        expect(end - start + 1).toBeCloseTo(1.5, 5)
        // one column later it keeps its minutes and how long it takes
        expect([axis.startAt(start + 1), axis.endAt(end + 1)]).toEqual(['2027-01-04T08:40', '2027-01-04T09:25'])
        expect(axis.endAt(31)).toBe('2027-01-04T22:00')
    })

    it('a day by hours is the whole day when it says no hours, and needs only one date', () => {
        const axis = planningAxis({ from: '2027-01-04', slotMinutes: 60 }, [])!
        expect([axis.count, axis.endAt(23), axis.startAt(0)]).toEqual([24, '2027-01-05T00:00', '2027-01-04T00:00'])
    })

    it('several days by hours: what is out of hours goes to the edge, and a day ends at its last hour', () => {
        const axis = planningAxis({ from: '2027-01-04', to: '2027-01-05', slotMinutes: 60, dayStart: '08:00', dayEnd: '20:00' }, [])!
        expect(axis.count).toBe(24)
        expect([axis.startOf('2027-01-04T22:00'), axis.startOf('2027-01-05T07:00'), axis.startOf('2027-01-05T09:00')]).toEqual([12, 12, 13])
        expect([axis.endAt(11), axis.startAt(12)]).toEqual(['2027-01-04T20:00', '2027-01-05T08:00'])
    })

    it('knows where this moment is', () => {
        const axis = planningAxis({ from: '2027-01-04', slotMinutes: 30, dayStart: '06:00', dayEnd: '22:00' }, [])!
        expect(axis.now(new Date(2027, 0, 4, 7, 15))).toBe(2.5)
        expect(axis.now(new Date(2027, 0, 4, 23, 0))).toBeUndefined()
        expect(axis.now(new Date(2027, 0, 5, 7, 0))).toBeUndefined()
    })
})

describe('blocks at the same time', () => {
    it('go one under another, in the first free line', () => {
        expect(stacked([{ start: 0, end: 3 }, { start: 2, end: 5 }, { start: 4, end: 6 }, { start: 3, end: 3 }])).toEqual({ line: [0, 1, 0, 2], lines: 3 })
        expect(stacked([])).toEqual({ line: [], lines: 1 })
    })
})
