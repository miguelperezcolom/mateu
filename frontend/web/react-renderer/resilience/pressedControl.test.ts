import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ServerActivity } from '../../../app/react-native/src/core/serverActivity.ts'
import { controlShowsWait, ownIndicatorShown, resetOwnIndicators } from './waitIndicators.ts'

/**
 * The busy button on the web (pressedControl.ts): the pressed control is marked busy, the design
 * system's spinner and the action's busy label are drawn inside it, the busy bar stays away — on a
 * tiny fake DOM (node's test runner has none).
 */

type Listener = (e: unknown) => void

class FakeEl {
  localName: string
  attrs = new Map<string, string>()
  children: FakeEl[] = []
  parent: FakeEl | null = null
  connected = true
  text = ''
  className = ''
  style: Record<string, string> = { minWidth: '' }
  natural = 50
  clientWidth = 0
  scrollWidth = 0
  getBoundingClientRect() { return { width: this.natural } }
  ownerDocument: unknown
  constructor(tag: string) { this.localName = tag; this.ownerDocument = fakeDocument }
  get isConnected() { return this.connected }
  get textContent(): string { return this.text + this.children.map((c) => c.textContent).join('') }
  set textContent(v: string) { this.text = v }
  setAttribute(k: string, v: string) { this.attrs.set(k, v) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  removeAttribute(k: string) { this.attrs.delete(k) }
  hasAttribute(k: string) { return this.attrs.has(k) }
  closest(sel: string) { return sel.split(',').map((s) => s.trim()).includes(this.localName) ? this : null }
  appendChild(c: FakeEl) { c.parent = this; this.children.push(c); if (c.className === 'mateu-busy-text') { c.scrollWidth = c.text.length > 4 ? 40 : 0; c.clientWidth = 10 } return c }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null }
}

const listeners = new Map<string, Set<Listener>>()
const fakeDocument = {
  addEventListener: (type: string, l: Listener) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(l) },
  removeEventListener: (type: string, l: Listener) => { listeners.get(type)?.delete(l) },
  createElement: (tag: string) => new FakeEl(tag),
  defaultView: { getComputedStyle: () => ({ color: 'rgb(1, 2, 3)' }), requestAnimationFrame: (f: () => void) => f() },
}
const g = globalThis as Record<string, unknown>
g.document = fakeDocument
g.Element = FakeEl
g.HTMLElement = FakeEl

const { busyOverlay, labelOf, trackPressedControls } = await import('./pressedControl.ts')

const press = (el: FakeEl, type = 'click', key?: string) => listeners.get(type)?.forEach((l) => l({ target: el, key }))
const button = (label = 'Save') => { const b = new FakeEl('button'); b.text = label; return b }

function setup() {
  resetOwnIndicators()
  const activity = new ServerActivity()
  const drawn: { el: FakeEl; text: string | null }[] = []
  const undone: FakeEl[] = []
  const off = trackPressedControls(activity, 'button', (el, text) => {
    drawn.push({ el: el as unknown as FakeEl, text })
    return () => { undone.push(el as unknown as FakeEl) }
  })
  return { activity, drawn, undone, off }
}

test('a press, then its action goes out: busy, the busy label drawn inside, the bar held back', () => {
  const { activity, drawn, undone, off } = setup()
  const save = button(' Save ')
  press(save)
  activity.noteAction({ id: 'save', busyLabel: 'Saving…' })
  const end = activity.begin()
  assert.equal(save.getAttribute('aria-busy'), 'true')
  assert.equal(save.hasAttribute('data-mateu-pending'), true)
  assert.deepEqual(drawn.map((d) => d.text), ['Saving…'])
  assert.equal(ownIndicatorShown(), true, 'the busy bar stays away: the rest of the screen stays usable')
  assert.equal(controlShowsWait(), true, 'no "Loading…" on top of it')
  end()
  assert.equal(save.hasAttribute('aria-busy'), false)
  assert.equal(save.hasAttribute('data-mateu-pending'), false)
  assert.deepEqual(undone, [save])
  assert.equal(ownIndicatorShown(), false)
  off()
})

test('a request no action was noted for (a route button): the control\'s own label; Enter counts as a press', () => {
  const { activity, drawn, off } = setup()
  const open = button('Open')
  press(open, 'keydown', 'Enter')
  const end = activity.begin()
  assert.deepEqual(drawn.map((d) => d.text), ['Open'])
  end()
  off()
})

test('a background action shows nothing, nor does the request that follows it', () => {
  const { activity, drawn, off } = setup()
  const save = button()
  press(save)
  activity.noteAction({ id: 'autosave', background: true, busyLabel: 'Saving…' })
  const end = activity.begin()
  assert.deepEqual(drawn, [])
  assert.equal(save.hasAttribute('aria-busy'), false)
  assert.equal(ownIndicatorShown(), false, 'nothing held')
  end()
  off()
})

test('no press, a stale press, a disabled or detached control, another key: nothing marked (the bar as before)', () => {
  const { activity, drawn, off } = setup()
  activity.noteAction({ id: 'save', busyLabel: 'Saving…' })
  let end = activity.begin()
  end()
  const stale = button()
  const realNow = Date.now
  press(stale)
  Date.now = () => realNow() + 10_000
  try {
    end = activity.begin()
    end()
  } finally {
    Date.now = realNow
  }
  const disabled = button()
  disabled.setAttribute('disabled', '')
  press(disabled)
  end = activity.begin()
  end()
  const gone = button()
  press(gone)
  gone.connected = false
  end = activity.begin()
  end()
  press(button(), 'keydown', 'Tab')
  end = activity.begin()
  end()
  listeners.get('click')?.forEach((l) => l({ target: 'not an element' }))
  end = activity.begin()
  end()
  assert.deepEqual(drawn, [])
  off()
})

test('navigation away while busy: undoing on a control that is gone never throws; disposing stops listening', () => {
  resetOwnIndicators()
  const activity = new ServerActivity()
  const off = trackPressedControls(activity, 'button', () => () => { throw new Error('detached') })
  const save = button()
  press(save)
  activity.noteAction({ id: 'save' })
  const end = activity.begin()
  save.connected = false
  assert.doesNotThrow(() => end())
  off()
  assert.equal(listeners.get('click')?.size ?? 0, 0)
  assert.equal(listeners.get('keydown')?.size ?? 0, 0)
})

test('a drawing that fails still marks the control busy; without a drawer it only pulses', () => {
  resetOwnIndicators()
  const activity = new ServerActivity()
  const off = trackPressedControls(activity, 'button', () => { throw new Error('no spinner') })
  const save = button()
  press(save)
  const end = activity.begin()
  assert.equal(save.getAttribute('aria-busy'), 'true')
  end()
  off()
  const plain = trackPressedControls(activity)
  const other = new FakeEl('button')
  press(other)
  const end2 = activity.begin()
  assert.equal(other.getAttribute('aria-busy'), 'true')
  end2()
  plain()
})

test('busyOverlay: an aria-hidden overlay after React\'s nodes — spinner host + words in the control\'s ink; undone cleanly', () => {
  const mounted: FakeEl[] = []
  let unmounted = 0
  const draw = busyOverlay((host) => { mounted.push(host as unknown as FakeEl); return () => { unmounted++ } })
  const save = button('Save')
  const undo = draw(save as unknown as HTMLElement, 'Saving…')
  const overlay = save.children[0]!
  assert.equal(overlay.className, 'mateu-busy-overlay')
  assert.equal(overlay.getAttribute('aria-hidden'), 'true')
  assert.equal(overlay.style.color, 'rgb(1, 2, 3)')
  assert.equal(save.getAttribute('data-mateu-busy'), 'overlay')
  assert.deepEqual(overlay.children.map((c) => c.className), ['mateu-busy-spinner', 'mateu-busy-text'])
  assert.equal(overlay.children[1]!.textContent, 'Saving…')
  assert.equal(mounted[0], overlay.children[0])
  undo()
  assert.equal(save.children.length, 0)
  assert.equal(save.hasAttribute('data-mateu-busy'), false)
  assert.equal(unmounted, 1)
  assert.equal(save.textContent, 'Save', 'React\'s text was never touched')
})

test('busyOverlay: the width never moves — busy words are cut, the own label that does not fit gives way to the spinner', () => {
  const save = button('Save')
  save.style.minWidth = '2rem'
  const undo = busyOverlay(() => undefined)(save as unknown as HTMLElement, 'Saving changes…')
  assert.equal(save.style.minWidth, '2rem', 'no widening')
  assert.equal(save.children[0]!.children[1]!.textContent, 'Saving changes…', 'busy words kept, cut by CSS')
  undo()
  assert.equal(save.style.minWidth, '2rem')
  const tight = button('Publish')
  busyOverlay(() => undefined)(tight as unknown as HTMLElement, 'Publish')
  assert.deepEqual(tight.children[0]!.children.map((c) => c.className), ['mateu-busy-spinner'], 'its own label did not fit')
  const fits = button('Go')
  busyOverlay(() => undefined)(fits as unknown as HTMLElement, 'Go')
  assert.equal(fits.children[0]!.children[1]!.textContent, 'Go')
})

test('busyOverlay: icon-only shows the spinner alone; a spinner that fails leaves the words', () => {
  const icon = new FakeEl('button')
  const undo = busyOverlay(() => undefined)(icon as unknown as HTMLElement, null)
  assert.deepEqual(icon.children[0]!.children.map((c) => c.className), ['mateu-busy-spinner'])
  undo()
  const save = button()
  const undo2 = busyOverlay(() => { throw new Error('no spinner') })(save as unknown as HTMLElement, 'Saving…')
  assert.equal(save.children[0]!.children[1]!.textContent, 'Saving…')
  undo2()
  assert.equal(save.children.length, 0)
})

test('labelOf: the words a control shows, collapsed; null for an icon-only control', () => {
  assert.equal(labelOf(button('  Save \n draft ') as unknown as Element), 'Save draft')
  assert.equal(labelOf(new FakeEl('button') as unknown as Element), null)
})
