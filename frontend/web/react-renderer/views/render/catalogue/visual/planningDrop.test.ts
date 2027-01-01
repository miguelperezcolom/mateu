import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dropOf, isDrag, type Drag } from './planningDrop.ts'

import { planningAxis } from '../../../../../monorepo/libs/mateu/src/mateu/ui/infra/ui/planningAxis.ts'

const days = planningAxis({ from: '2026-12-01', to: '2026-12-14' }, [])!
const board = { count: days.count, dayWidth: 36, startAt: days.startAt, endAt: days.endAt }
const drag = (o: Partial<Drag> = {}): Drag => ({ mode: 'move', blockId: 'b1', resourceId: 'g1', target: 'g1', x0: 0, y0: 0, startIdx: 3, endIdx: 4, dx: 0, ...o })

test('a block dragged straight down is a drag: another lane, the same days', () => {
  assert.equal(isDrag('move', 0, 32), true)
  assert.deepEqual(dropOf(drag({ target: 'g2' }), board), { action: 'moveActionId', params: { _blockId: 'b1', _resourceId: 'g2', _start: '2026-12-04', _end: '2026-12-05' } })
})

test('a press that barely wanders is a click; a resize and a range only look at the days', () => {
  assert.equal(isDrag('move', 3, 3), false)
  assert.equal(isDrag('resize', 0, 40), false)
  assert.equal(isDrag('range', 0, 40), false)
  assert.equal(isDrag('range', 40, 0), true)
})

test('a block dropped where it was runs nothing; one dragged past the window stays inside', () => {
  assert.equal(dropOf(drag({ dx: 10 }), board), null)
  assert.equal(dropOf(drag({ dx: 5000 }), board)?.params['_end'], '2026-12-14')
})

test('a resize never ends before its start, a range reads in either direction', () => {
  assert.equal(dropOf(drag({ mode: 'resize', dx: -500 }), board)?.params['_end'], '2026-12-04')
  assert.deepEqual(dropOf(drag({ mode: 'range', dx: -72, endIdx: 3 }), board)?.params, { _resourceId: 'g1', _start: '2026-12-02', _end: '2026-12-04' })
})

test('a board by hours tells the actions the local date and time, and keeps the minutes of a block', () => {
  const hours = planningAxis({ slotMinutes: 30, dayStart: '06:00', dayEnd: '14:00', from: '2027-01-05', to: '2027-01-05' }, [])!
  const by = { count: hours.count, dayWidth: 32, startAt: hours.startAt, endAt: hours.endAt }
  const block = drag({ startIdx: hours.startOf('2027-01-05T08:10'), endIdx: hours.endOf('2027-01-05T09:40'), dx: 64 })
  assert.deepEqual(dropOf(block, by)?.params, { _blockId: 'b1', _resourceId: 'g1', _start: '2027-01-05T09:10', _end: '2027-01-05T10:40' })
})
