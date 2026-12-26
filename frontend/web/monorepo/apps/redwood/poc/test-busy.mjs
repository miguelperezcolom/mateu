// The busy button on the painted page (busy.mjs + a11y.mjs markPressedControlBusy): the spinner
// inside the pressed control, the busy label swapped in and the original put back exactly, the width
// kept, the busy label announced once, no page-wide veil for a pressed control's run, and a control
// that left the screen while busy restored without errors. The pure rule (busyPresentation) is
// pinned by conformance/client/busy-button.json in test-conformance.mjs.
// Usage: node test-busy.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { makeDom } from './test-harness-dom.mjs'
import { busyPresentation, busyActionOf, busyControlLabel, showBusyControl, restoreBusyControl } from './busy.mjs'
import { installAnnouncer, trackPressedControls, markPressedControlBusy, clearPressedControlBusy, reattachBusyControls } from './a11y.mjs'

let passed = 0
const tests = []
const test = (name, fn) => tests.push({ name, fn })

// one fake document for the whole file: a11y.mjs keeps its live regions and its click listener
const { doc, win, el, fire } = makeDom()
globalThis.document = doc
// the computed position is the inline one (enough to tell a positioned control from a static one)
win.getComputedStyle = (e) => ({ position: (e.style && e.style.position) || 'static' })
installAnnouncer()
// the browser's MutationObserver, as far as this file needs it: the callback is kept and called by hand
let observed = null
globalThis.MutationObserver = class { constructor(cb) { this.cb = cb } observe(target, opts) { observed = { target, opts, cb: this.cb } } }
trackPressedControls()
trackPressedControls() // once: a second call adds no second observer
delete globalThis.MutationObserver
const polite = () => doc.querySelector('[data-mateu-live-region="polite"]')
const text = (t) => doc.createTextNode(t)
const registry = (actions) => ({ contexts: { _host: { tree: { actions } }, island: { tree: { actions: [] } } } })

/** A JET oj-button as it is once upgraded: the label painted in .oj-button-label. */
const ojButton = (label, attrs = {}) => el('oj-button', attrs,
  el('button', { class: 'oj-button-button' },
    el('div', { class: 'oj-button-label' }, el('span', { class: 'oj-button-text' }, text(label)))))

test('a pressed action: spinner + busy label inside the control, original content kept for the accessible name', () => {
  const save = ojButton('Save', { box: { width: 96 } })
  doc.body.appendChild(save)
  polite().textContent = ''
  fire(save.querySelector('span'), 'click')
  const shown = markPressedControlBusy({ actionId: 'save', registry: registry([{ id: 'save', busyLabel: 'Saving…' }]) })
  assert.deepEqual(shown, { busy: true, text: 'Saving…', announce: 'Saving…', veil: 'hidden' })
  assert.equal(save.getAttribute('aria-busy'), 'true')
  assert.ok(save.hasAttribute('data-mateu-pending'))
  assert.ok(save.hasAttribute('data-mateu-busy'))
  const inner = save.querySelector('.oj-button-button')
  const label = save.querySelector('.oj-button-label')
  const face = inner.querySelector(':scope > .mateu-busy-face')
  assert.ok(face, 'the face covers the inner <button>, padding included')
  assert.ok(face.querySelector('.mateu-busy-spinner'), 'a real element inside the button, not ::after')
  assert.equal(face.getAttribute('aria-hidden'), 'true')
  assert.equal(face.querySelector('.mateu-busy-text').textContent, 'Saving…')
  assert.equal(inner.style.position, 'relative', 'the overlay is placed over the inner button')
  // the label stays in place, transparent: it holds the width (no layout jump) and the accessible name
  assert.equal(label.style.opacity, '0')
  assert.equal(label.querySelector('.oj-button-text').textContent, 'Save')
  assert.equal(label.parentNode, inner)
  assert.equal(polite().textContent, 'Saving…', 'the busy label is announced politely')
  clearPressedControlBusy({ actionId: 'save', failure: null })
  assert.equal(inner.childNodes.length, 1)
  assert.equal(label.style.opacity, '', 'the label as it was')
  assert.equal(inner.style.position, '')
  assert.equal(save.querySelector('.mateu-busy-face'), null)
  assert.equal(save.hasAttribute('aria-busy'), false)
  assert.equal(save.hasAttribute('data-mateu-busy'), false)
  assert.equal(polite().textContent, 'Saving…', 'the end is not announced (the result speaks for itself)')
  save.remove()
})

test('no busy label: the same words beside the spinner, nothing announced; a plain <button> keeps its own text node', () => {
  const go = el('button', { box: { width: 60 } }, text('Search'))
  go.style.position = 'absolute' // a FAB-like control keeps its own positioning
  doc.body.appendChild(go)
  polite().textContent = 'before'
  fire(go, 'click')
  const original = go.childNodes[0]
  const shown = markPressedControlBusy({ actionId: 'search', registry: registry([{ id: 'search' }]) })
  assert.equal(shown.text, 'Search')
  assert.equal(shown.announce, null)
  assert.equal(go.querySelector('.mateu-busy-text').textContent, 'Search')
  assert.equal(go.style.position, 'absolute', 'a positioned control is not repositioned for the overlay')
  const kept = go.querySelector(':scope > .mateu-busy-kept')
  assert.equal(kept.childNodes[0], original, 'the text node stays in flow, wrapped')
  assert.equal(kept.getAttribute('style'), 'opacity:0', 'transparent, never display:none: width and accessible name kept')
  assert.equal(polite().textContent, 'before', 'nothing said: aria-busy is enough')
  clearPressedControlBusy({ actionId: 'search' })
  assert.equal(go.childNodes.length, 1)
  assert.equal(go.childNodes[0], original)
  assert.equal(go.querySelector('.mateu-busy-kept'), null)
  assert.equal(go.style.position, 'absolute', 'its own positioning untouched')
  go.remove()
})

test('an icon-only control: the spinner alone (its width kept), the busy label still announced', () => {
  const refresh = ojButton('Refresh', { display: 'icons' })
  doc.body.appendChild(refresh)
  fire(refresh, 'click')
  const shown = markPressedControlBusy({ actionId: 'refresh', registry: registry([{ id: 'refresh', busyLabel: 'Refreshing…' }]) })
  assert.deepEqual(shown, { busy: true, text: null, announce: 'Refreshing…', veil: 'hidden' })
  assert.ok(refresh.querySelector('.mateu-busy-spinner'))
  assert.equal(refresh.querySelector('.mateu-busy-text'), null)
  assert.equal(polite().textContent, 'Refreshing…')
  clearPressedControlBusy({ actionId: 'refresh' })
  assert.equal(refresh.querySelector('.mateu-busy-spinner'), null)
  refresh.remove()
})

test('oj-c-button: the label attribute swapped and restored, the spinner in the start icon slot', () => {
  const c = el('oj-c-button', { label: 'Save' })
  doc.body.appendChild(c)
  fire(c, 'click')
  markPressedControlBusy({ actionId: 'save', registry: registry([{ id: 'save', busyLabel: 'Saving…' }]) })
  assert.equal(c.getAttribute('label'), 'Saving…')
  assert.equal(c.querySelector('.mateu-busy-spinner').getAttribute('slot'), 'startIcon')
  clearPressedControlBusy({ actionId: 'save' })
  assert.equal(c.getAttribute('label'), 'Save')
  assert.equal(c.querySelector('.mateu-busy-spinner'), null)
  c.remove()
  // a blank label attribute reads as icon-only and is removed again as it was not there
  const blank = el('oj-c-button', { label: ' ' })
  assert.equal(busyControlLabel(blank), null)
  assert.equal(showBusyControl(blank, 'Saving…'), true)
  assert.equal(blank.getAttribute('label'), 'Saving…')
  restoreBusyControl(blank)
  assert.equal(blank.getAttribute('label'), ' ')
})

test('a run with no pressed control (a shortcut): no spinner, the veil comes, the busy label is announced', () => {
  const realNow = Date.now
  const save = ojButton('Save')
  doc.body.appendChild(save)
  fire(save, 'click')
  Date.now = () => realNow() + 1000 // past the grace window: not this click's request
  let shown
  try { shown = markPressedControlBusy({ actionId: 'save', registry: registry([{ id: 'save', busyLabel: 'Saving…' }]) }) } finally { Date.now = realNow }
  assert.deepEqual(shown, { busy: false, text: null, announce: 'Saving…', veil: 'shown' })
  assert.equal(save.hasAttribute('aria-busy'), false)
  assert.equal(save.querySelector('.mateu-busy-spinner'), null)
  clearPressedControlBusy({ actionId: 'save' })
  save.remove()
})

test('a navigation set off by a click (a menu link): the control only pulses, the veil comes, as before', () => {
  const link = el('a', { href: '#/orders' }, text('Orders'))
  doc.body.appendChild(link)
  fire(link, 'click')
  const shown = markPressedControlBusy({ actionId: '__load__' })
  assert.equal(shown.veil, 'shown')
  assert.ok(link.hasAttribute('data-mateu-pending'))
  assert.equal(link.querySelector('.mateu-busy-spinner'), null)
  clearPressedControlBusy({ actionId: '__load__' })
  assert.equal(link.hasAttribute('data-mateu-pending'), false)
  link.remove()
})

test('a background action: never busy, never announced, never veiled', () => {
  const save = ojButton('Save')
  doc.body.appendChild(save)
  polite().textContent = 'x'
  fire(save, 'click')
  const shown = markPressedControlBusy({ actionId: 'autosave', registry: registry([{ id: 'autosave', background: true, busyLabel: 'Saving…' }]) })
  assert.deepEqual(shown, { busy: false, text: null, announce: null, veil: 'hidden' })
  assert.equal(save.hasAttribute('aria-busy'), false)
  assert.equal(polite().textContent, 'x')
  clearPressedControlBusy({ actionId: 'autosave' })
  save.remove()
})

test('the rest of the page stays usable: a second button\'s run ends on its own, the first stays busy', () => {
  const save = ojButton('Save')
  const other = ojButton('Print')
  doc.body.appendChild(save)
  doc.body.appendChild(other)
  const reg = registry([{ id: 'save', busyLabel: 'Saving…' }, { id: 'print' }])
  fire(save, 'click')
  markPressedControlBusy({ actionId: 'save', registry: reg })
  fire(other, 'click')
  markPressedControlBusy({ actionId: 'print', registry: reg })
  clearPressedControlBusy({ actionId: 'print' })
  assert.equal(other.hasAttribute('data-mateu-busy'), false)
  assert.ok(save.hasAttribute('data-mateu-busy'), 'the first one is still running')
  // the action's follow-up load from the same click keeps the control busy until both ended
  fire(save, 'click')
  markPressedControlBusy({ actionId: '__load__' })
  clearPressedControlBusy({ actionId: 'save' })
  assert.ok(save.hasAttribute('data-mateu-pending'))
  clearPressedControlBusy({ actionId: 'unknown' }) // nothing of it in flight: nothing happens
  clearPressedControlBusy()
  assert.equal(save.hasAttribute('data-mateu-busy'), false)
  assert.equal(save.hasAttribute('data-mateu-pending'), false)
  save.remove(); other.remove()
})

test('two runs overlap and VB repaints the toolbar when the second answers: the first keeps its busy state', () => {
  const toolbar = el('div')
  doc.body.appendChild(toolbar)
  const paint = () => {
    toolbar.textContent = ''
    const save = ojButton('Save changes', { 'data-action-id': 'saveChanges' })
    const ping = ojButton('Ping', { 'data-action-id': 'ping' })
    toolbar.appendChild(save); toolbar.appendChild(ping)
    return { save, ping }
  }
  const reg = registry([{ id: 'saveChanges', busyLabel: 'Saving…' }, { id: 'ping' }])
  const first = paint()
  fire(first.save.querySelector('span'), 'click')
  markPressedControlBusy({ actionId: 'saveChanges', registry: reg })
  fire(first.ping.querySelector('span'), 'click')
  markPressedControlBusy({ actionId: 'ping', registry: reg })
  clearPressedControlBusy({ actionId: 'ping' }) // Ping answers…
  assert.ok(first.save.hasAttribute('data-mateu-busy'), 'Save is still running')
  // …and its answer repaints the toolbar: new oj-buttons, the old Save is gone from the page
  const second = paint()
  assert.equal(observed.target, doc.body)
  assert.deepEqual(observed.opts, { childList: true, subtree: true })
  observed.cb([])
  assert.equal(second.save.getAttribute('aria-busy'), 'true', 'the busy state moved to the repainted Save')
  assert.ok(second.save.hasAttribute('data-mateu-pending'))
  assert.equal(second.save.querySelector('.mateu-busy-text').textContent, 'Saving…')
  assert.equal(second.ping.hasAttribute('aria-busy'), false, 'Ping\'s run is over')
  assert.equal(first.save.hasAttribute('data-mateu-busy'), false, 'the detached one was put back')
  observed.cb([]) // nothing left on the page to move: a no-op
  assert.equal(toolbar.querySelectorAll('.mateu-busy-face').length, 1)
  clearPressedControlBusy({ actionId: 'saveChanges' }) // Save answers: its own end
  assert.equal(second.save.hasAttribute('aria-busy'), false)
  assert.equal(second.save.querySelector('.mateu-busy-face'), null)
  observed.cb([]) // nothing busy: the observer does nothing
  toolbar.remove()
})

test('a repaint: a JET button not yet upgraded waits, a control with no identity stays where it was', () => {
  const bar = el('div')
  doc.body.appendChild(bar)
  const reg = registry([{ id: 'go', busyLabel: 'Going…' }])
  const go = el('button', { id: 'go-btn' }, text('Go'))
  const lone = el('button', {}, text('Lone'))
  bar.appendChild(go); bar.appendChild(lone)
  fire(go, 'click')
  markPressedControlBusy({ actionId: 'go', registry: reg })
  fire(lone, 'click')
  markPressedControlBusy({ actionId: '__load__' })
  // the action's follow-up load from the same press shares the control and moves with it
  fire(go, 'click')
  markPressedControlBusy({ actionId: '__load__' })
  go.remove(); lone.remove()
  const fresh = el('oj-button', { id: 'go-btn' }) // JET has not painted its label yet
  bar.appendChild(fresh)
  reattachBusyControls()
  assert.equal(fresh.hasAttribute('aria-busy'), false, 'not before JET paints it')
  fresh.appendChild(el('button', { class: 'oj-button-button' }, el('div', { class: 'oj-button-label' }, text('Go'))))
  reattachBusyControls()
  assert.equal(fresh.getAttribute('aria-busy'), 'true', 'by its id when it has no action id')
  assert.equal(fresh.querySelector('.mateu-busy-text').textContent, 'Going…')
  clearPressedControlBusy({ actionId: 'go' })
  assert.ok(fresh.hasAttribute('data-mateu-pending'), 'its load is still in flight')
  clearPressedControlBusy()
  assert.equal(fresh.hasAttribute('data-mateu-pending'), false)
  const before = globalThis.document
  delete globalThis.document
  try { assert.doesNotThrow(() => reattachBusyControls()) } finally { globalThis.document = before }
  bar.remove()
})

test('navigating away while busy: the detached control is restored without errors', () => {
  const save = ojButton('Save')
  doc.body.appendChild(save)
  fire(save, 'click')
  markPressedControlBusy({ actionId: 'save', registry: registry([{ id: 'save', busyLabel: 'Saving…' }]) })
  save.remove() // the screen was replaced while the action ran
  assert.doesNotThrow(() => clearPressedControlBusy({ actionId: 'save' }))
  assert.equal(save.querySelector('.oj-button-text').textContent, 'Save')
  assert.equal(save.hasAttribute('data-mateu-busy'), false)
  // the content was torn down by somebody else: nothing to put back, still no error
  const torn = el('button', {}, text('Go'))
  showBusyControl(torn, 'Going…')
  torn.querySelector('.mateu-busy-kept').remove()
  assert.doesNotThrow(() => restoreBusyControl(torn))
  // a style-less control: nothing to set, still restorable
  const bare = el('button', {}, text('Go'))
  bare.style = undefined
  assert.equal(showBusyControl(bare, null), true)
  assert.equal(restoreBusyControl(bare), true)
  // a JET label whose inner button is gone: the face goes on the control itself
  const lone = el('oj-button')
  const lbl = el('div', { class: 'oj-button-label' }, text('Go'))
  lone.querySelector = (sel) => (sel === '.oj-button-label' ? lbl : null)
  assert.equal(showBusyControl(lone, 'Going…'), true)
  assert.ok(lone.childNodes.some((n) => n.getAttribute && n.getAttribute('class') === 'mateu-busy-face'))
  assert.equal(restoreBusyControl(lone), true)
  // restoring throws nowhere, even when an element refuses to be touched
  const stubborn = el('button', {}, text('Go'))
  showBusyControl(stubborn, null)
  stubborn.removeAttribute = () => { throw new Error('gone') }
  assert.doesNotThrow(() => restoreBusyControl(stubborn))
})

test('the helpers are safe on anything: never painted twice, nothing to restore, no registry', () => {
  const b = el('button', {}, text('Go'))
  assert.equal(showBusyControl(b, 'Going…'), true)
  assert.equal(showBusyControl(b, 'Going…'), false, 'idempotent')
  assert.equal(b.querySelectorAll('.mateu-busy-spinner').length, 1)
  assert.equal(restoreBusyControl(b), true)
  assert.equal(restoreBusyControl(b), false, 'nothing left to restore')
  assert.equal(restoreBusyControl(null), false)
  assert.equal(showBusyControl(null, 'x'), false)
  const orphan = el('button')
  orphan.ownerDocument = null
  const before = globalThis.document
  delete globalThis.document
  try { assert.equal(showBusyControl(orphan, 'x'), false, 'no document to paint with') } finally { globalThis.document = before }
  assert.equal(busyControlLabel(null), null)
  assert.equal(busyControlLabel(el('oj-button', { class: 'oj-button-icon-only' }, text('Hidden'))), null)
  assert.equal(busyActionOf(null, 'save'), null)
  assert.equal(busyActionOf({ contexts: {} }, ''), null)
  assert.deepEqual(busyActionOf(registry([{ id: 'row-*', busyLabel: 'Working…' }]), 'row-7'), { id: 'row-*', busyLabel: 'Working…' })
  assert.equal(busyActionOf(registry([{ id: 'save' }]), 'other'), null)
  assert.deepEqual(busyPresentation(undefined), { busy: false, text: null, announce: null, veil: 'shown' })
})

test('app.css: the spinner is drawn, the pulse goes for a spinner control, and reduced motion stops it', () => {
  const css = readFileSync(fileURLToPath(new URL('../webApps/vbredwoodapp/resources/css/app.css', import.meta.url)), 'utf8')
  assert.match(css, /\.mateu-busy-spinner \{[^}]*currentColor[^}]*animation: mateu-busy-spin/)
  assert.match(css, /\[data-mateu-pending\]\[data-mateu-busy\] \{ animation: none; opacity: 1; \}/)
  assert.match(css, /\.mateu-busy-text \{[^}]*text-overflow: ellipsis/)
  assert.match(css, /\.mateu-busy-face \{[^}]*position: absolute;[^}]*inset: 0;/, 'an overlay: the content under it holds the width')
  const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n')
  assert.match(reduced, /\.mateu-busy-spinner \{ animation: none;/)
})

test('a flow that waits: its button stays busy between its actions, announced once, with no veil', () => {
  const go = ojButton('Save and go')
  doc.body.appendChild(go)
  const reg = registry([{ id: 'saveAndGo', busyLabel: 'Saving…' }, { id: 'save', busyLabel: 'Sending…' }, { id: 'print' }])
  fire(go.querySelector('span'), 'click')
  markPressedControlBusy({ actionId: 'saveAndGo', registry: reg, flow: true })
  polite().textContent = ''
  const realNow = Date.now
  try {
    for (const [actionId, later] of [['save', 0], ['print', 60000]]) {
      Date.now = () => realNow() + later
      assert.deepEqual(markPressedControlBusy({ actionId, registry: reg }), { busy: false, text: null, announce: null, veil: 'hidden' })
      clearPressedControlBusy({ actionId })
      assert.equal(go.getAttribute('aria-busy'), 'true', actionId + ' ended: the flow goes on')
      assert.equal(go.querySelector('.mateu-busy-text').textContent, 'Saving…')
    }
  } finally { Date.now = realNow }
  assert.equal(polite().textContent, '')
  clearPressedControlBusy({ actionId: 'saveAndGo' })
  assert.equal(go.hasAttribute('aria-busy'), false)
  go.remove()
})

for (const { name, fn } of tests) {
  try {
    await fn()
    passed++
    console.log('  ✓', name)
  } catch (e) {
    console.error('  ✗', name)
    console.error(e)
    process.exitCode = 1
  }
}
console.log(`${passed}/${tests.length} busy button DOM tests OK`)
