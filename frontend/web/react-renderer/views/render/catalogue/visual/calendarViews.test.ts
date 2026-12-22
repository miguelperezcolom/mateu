import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// The React Calendar draws the RN core's model (calendar.ts, unit-tested there); these pin the
// wiring of the year / rolling / past views that the model alone cannot see.
const source = readFileSync(new URL('./time.tsx', import.meta.url), 'utf8')
const calendar = source.slice(source.indexOf('// ── Calendar'), source.indexOf('// ── Gantt'))
const between = (from: string, to: string) => calendar.slice(calendar.indexOf(from), calendar.indexOf(to))

test('every view has a switcher label from the chrome catalogue (with the span count)', () => {
  for (const key of ['calendarMonth', 'calendarWeek', 'calendarDay', 'calendarList', 'calendarYear']) {
    assert.ok(calendar.includes(`tx('${key}')`), key)
  }
  assert.match(calendar, /tx\('calendarRolling', \{ count: rollingDaysOf\(m\) \}\)/)
  assert.match(calendar, /tx\('calendarPast', \{ count: pastDaysOf\(m\) \}\)/)
  assert.match(calendar, /tx\('calendarMore', \{ count: hidden\.length \}\)/)
})

test('the year view drills down and never fires dayActionId', () => {
  const mini = between('const miniMonth', 'let body')
  assert.ok(mini.length > 0)
  assert.ok(!mini.includes('pressDay') && !mini.includes('dayProps('), 'no day action in a mini-month')
  assert.ok(mini.includes("drillFor('day', date)") && mini.includes("drillFor('month', first)"))
})

test('a rolling/past cell fires dayActionId, and its "+N more" drills to the day without bubbling', () => {
  const strip = between('const stripCell', 'const miniMonth')
  assert.ok(strip.includes("dayProps(date, 'mv-cal-day mv-cal-strip-day')"))
  assert.ok(strip.includes("drillFor('day', date)"))
  assert.match(strip, /ev\.stopPropagation\(\); openDay\(\)/)
})

test('drill-downs go through the core rule: viewActionId → runAction, else a local view + anchor', () => {
  const drill = between('const drillFor', 'const eventChip')
  assert.ok(drill.includes('drillOf(m, target, date)'))
  assert.ok(drill.includes('controller.runAction(d.actionId, { ...d.parameters })'))
  assert.ok(drill.includes('setLocalAnchor(d.date)') && drill.includes('setView(d.view)'))
})
