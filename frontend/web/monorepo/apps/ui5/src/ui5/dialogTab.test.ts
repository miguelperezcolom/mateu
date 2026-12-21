import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { opensDialog } from './dialogTab.ts'

test('a cards group is a tab with the arrow, announced as opening a dialog, still pressable in the overflow', () => {
  class Tab { get isSingleClickArea() { return false } get _ariaHasPopup() { return undefined } get overflowState() { return 'Inactive' } }
  const tab = new Tab()
  opensDialog(tab)
  assert.deepEqual([tab.isSingleClickArea, tab._ariaHasPopup, tab.overflowState], [true, 'dialog', 'Active'])
  assert.equal(new Tab().isSingleClickArea, false)
  opensDialog(null)
})

test("the installed UI5 tab still reads the members this relies on", () => {
  const dist = new URL('../../node_modules/@ui5/webcomponents/dist/', import.meta.url)
  const tab = readFileSync(new URL('Tab.js', dist), 'utf8')
  for (const name of ['isSingleClickArea', '_ariaHasPopup', 'overflowState']) assert.ok(tab.includes(`get ${name}()`), name)
  const strip = readFileSync(new URL('TabInStripTemplate.js', dist), 'utf8')
  assert.ok(strip.includes('this.isSingleClickArea &&') && strip.includes('this._ariaHasPopup'))
})
