import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { backTo, sameSpot, typingSpot } from './typingSpot.ts'

/**
 * Where the user goes on typing after an answer drew the view again: the ids are new, the labels are the same. On a tiny
 * fake DOM (node's test runner has none).
 */

class FakeEl {
  attrs: Record<string, string>
  tagName: string
  value: string
  textContent: string
  selectionStart = 0
  selectionEnd = 0
  shadowRoot: { activeElement: FakeEl | null } | null = null
  constructor(tagName: string, attrs: Record<string, string>, value = '', textContent = '') {
    this.tagName = tagName; this.attrs = attrs; this.value = value; this.textContent = textContent
  }
  get id() { return this.attrs['id'] ?? '' }
  contains(e: FakeEl) { return e === this }
  getAttribute(name: string) { return this.attrs[name] ?? null }
  matches() { return this.tagName === 'INPUT' && !['button', 'checkbox'].includes(this.attrs['type'] ?? '') }
}

class FakeRoot {
  all: FakeEl[]
  constructor(all: FakeEl[]) { this.all = all }
  contains(e: FakeEl) { return this.all.includes(e) }
  getElementsByTagName(tag: string) { return this.all.filter((e) => e.tagName === tag) }
  querySelectorAll() { return this.all.filter((e) => 'for' in e.attrs) }
}

const doc = { activeElement: null as FakeEl | null, getElementById: () => null }
;(globalThis as Record<string, unknown>)['document'] = doc
let ids = 0
beforeEach(() => { doc.activeElement = null })

/** A drawing of these fields; `tag` other than INPUT is a web component with its input inside. */
const draw = (fields: [label: string, value: string][], tag = 'INPUT') => {
  const root = new FakeRoot(fields.flatMap(([label, value]) => {
    const id = `f${ids++}`, field = new FakeEl(tag, { id }, value)
    if (tag !== 'INPUT') field.shadowRoot = { activeElement: new FakeEl('INPUT', {}, value) }
    return [new FakeEl('LABEL', { for: id }, '', label), field]
  }))
  return { root: root as unknown as Element, field: (n: number) => root.getElementsByTagName(tag)[n] as unknown as HTMLElement }
}
const typing = (drawn: ReturnType<typeof draw>, n: number) => {
  doc.activeElement = drawn.field(n) as unknown as FakeEl
  return typingSpot(drawn.root)!
}

for (const tag of ['INPUT', 'UI5-INPUT']) {
  test(`${tag}: the same field, with a row form open that has fields of its own`, () => {
    const spot = typing(draw([['Id', '1'], ['Name', 'Bob']], tag), 1)
    const next = draw([['Id', '1'], ['Name', 'Bob'], ['Product', 'nail'], ['Note', '']], tag)
    assert.equal(sameSpot(next.root, spot), next.field(1))
  })
}

test('the same field, with others drawn before it', () => {
  const spot = typing(draw([['Name', 'Bob']]), 0)
  const next = draw([['Reason', ''], ['Name', 'Bob']])
  assert.equal(sameSpot(next.root, spot), next.field(1))
})

test('several with one label: the same one of as many', () => {
  const spot = typing(draw([['Name', 'a'], ['Name', 'a']]), 1)
  const next = draw([['Name', 'a'], ['Name', 'a']])
  assert.equal(sameSpot(next.root, spot), next.field(1))
})

test('one more with the same label: the one that says what was typed', () => {
  const spot = typing(draw([['Name', 'Bob']]), 0)
  const next = draw([['Name', 'nail'], ['Name', 'Bob']])
  assert.equal(sameSpot(next.root, spot), next.field(1))
})

test('none when it is gone or cannot be told', () => {
  const spot = typing(draw([['Name', 'Bob']]), 0)
  assert.equal(sameSpot(draw([['Product', 'Bob']]).root, spot), null)
  assert.equal(sameSpot(draw([['Name', 'Bob'], ['Name', 'Bob']]).root, spot), null)
})

test('a box to tick is not typing', () => {
  const box = new FakeEl('INPUT', { type: 'checkbox' })
  doc.activeElement = box
  assert.equal(typingSpot(new FakeRoot([box]) as unknown as Element), null)
})

test('a web component that says its label a frame after it is drawn gets the focus then', () => {
  const frames: (() => void)[] = []
  ;(globalThis as Record<string, unknown>)['requestAnimationFrame'] = (f: () => void) => frames.push(f)
  const spot = typing(draw([['Id', '1'], ['Name', 'Bob']], 'UI5-INPUT'), 1)
  const next = draw([['Id', '1'], ['Name', 'Bob'], ['Product', 'nail']], 'UI5-INPUT')
  const labels = (next.root as unknown as FakeRoot).all.filter((e) => e.tagName === 'LABEL')
  const said = labels.map((l) => l.attrs)
  labels.forEach((l) => { l.attrs = {} })
  doc.activeElement = null
  const name = next.field(1) as unknown as FakeEl & { focus: () => void }
  name.focus = () => { doc.activeElement = name }
  backTo(next.root, spot)
  assert.equal(doc.activeElement, null)
  labels.forEach((l, n) => { l.attrs = said[n]! })
  frames.shift()?.()
  assert.equal(doc.activeElement, name)
})

test('nobody is taken from the field they went to meanwhile', () => {
  const frames: (() => void)[] = []
  ;(globalThis as Record<string, unknown>)['requestAnimationFrame'] = (f: () => void) => frames.push(f)
  const spot = typing(draw([['Name', 'Bob']]), 0)
  const next = draw([['Name', 'Bob'], ['Product', '']])
  doc.activeElement = next.field(1) as unknown as FakeEl
  backTo(next.root, spot)
  assert.equal(doc.activeElement, next.field(1))
  assert.equal(frames.length, 0)
})

test('the caret is left alone once the user goes on typing', () => {
  const frames: (() => void)[] = []
  ;(globalThis as Record<string, unknown>)['requestAnimationFrame'] = (f: () => void) => frames.push(f)
  const before = draw([['Name', 'Bob']], 'UI5-INPUT')
  const field = before.field(0) as unknown as FakeEl
  field.shadowRoot!.activeElement!.selectionStart = field.shadowRoot!.activeElement!.selectionEnd = 3
  const spot = typing(before, 0)
  const next = draw([['Name', 'Bob']], 'UI5-INPUT')
  const name = next.field(0) as unknown as FakeEl & { focus: () => void }
  const input = name.shadowRoot!.activeElement! as FakeEl & { setSelectionRange: (start: number) => void }
  const carets: number[] = []
  input.setSelectionRange = (start) => carets.push(start)
  name.shadowRoot!.activeElement = null
  doc.activeElement = null
  name.focus = () => { doc.activeElement = name }
  backTo(next.root, spot)
  name.shadowRoot!.activeElement = input
  input.value = name.value = 'Bob '
  frames.shift()?.()
  assert.deepEqual(carets, [])
  assert.equal(frames.length, 0)
})
