import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { followNavigation, isPlainClick, wantsNewTab } from './newTab.ts'

// The new-tab gesture corpus (conformance/client/new-tab-gestures.json): the React web renderers
// (Primer, UI5, SLDS) read a click the same way as every Mateu web renderer — the rule is libs/mateu's
// newTab.ts, re-exported by shell/newTab.ts, and the click rule of every anchor the views draw
// (followNavigation) agrees with it.
interface Case {
  name: string
  event: Record<string, unknown>
  link: 'app' | 'browser'
  action: 'newTab' | 'here'
}
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../conformance/client/new-tab-gestures.json', import.meta.url)), 'utf8',
)) as { cases: Case[] }

for (const c of corpus.cases) {
  test(`new-tab gestures: ${c.name}`, () => {
    assert.equal(isPlainClick(c.event) ? 'app' : 'browser', c.link)
    assert.equal(wantsNewTab(c.event) ? 'newTab' : 'here', c.action)
  })

  test(`new-tab gestures on an app anchor: ${c.name}`, () => {
    // a real anchor: the app takes exactly the clicks the corpus calls `app`; the browser the rest
    let navigated = false
    let prevented = false
    const anchor = { closest: (s: string) => (s === 'a[href]' ? anchor : null) }
    const e = { type: 'click', button: 0, ...c.event, currentTarget: anchor, preventDefault: () => { prevented = true } }
    // a click someone already handled never reaches the default: the corpus' `browser` there means
    // "not the app's", which an anchor whose default is gone can only honour by not navigating in place
    if (c.event['defaultPrevented']) return
    const taken = followNavigation(e, '/app/orders/5', () => { navigated = true })
    assert.equal(taken, c.link)
    assert.equal(navigated, c.link === 'app')
    assert.equal(prevented, c.link === 'app')
  })
}
