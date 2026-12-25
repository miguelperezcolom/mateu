import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterToggle, wireOpen } from './accordion.ts'

test('the active panel starts open, the first one when several say so; none marked: all closed', () => {
  assert.equal(wireOpen([{}, { active: true }, { active: true }]), 1)
  assert.equal(wireOpen([{ active: false }, {}]), null)
})

test('opening a panel closes the open one; closing it leaves none', () => {
  let open = wireOpen([{ active: true }, {}, {}])
  open = afterToggle(open, 1, true)
  assert.equal(open, 1)
  // the panel that was open reports that it closed: the new one stays
  open = afterToggle(open, 0, false)
  assert.equal(open, 1)
  assert.equal(afterToggle(open, 1, false), null)
})
