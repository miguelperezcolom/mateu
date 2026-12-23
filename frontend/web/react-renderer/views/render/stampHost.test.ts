import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstHostElement, stampHost, type FiberLike } from './stampHost.ts'

class FakeElement {
  nodeType = 1
  attrs = new Map<string, string>()
  name: string
  constructor(name: string) { this.name = name }
  setAttribute(k: string, v: string) { this.attrs.set(k, v) }
  getAttribute(k: string) { return this.attrs.get(k) ?? null }
  hasAttribute(k: string) { return this.attrs.has(k) }
  removeAttribute(k: string) { this.attrs.delete(k) }
}
const STAMP = function Stamp() {}
const el = (name: string) => new FakeElement(name)
const host = (e: FakeElement, child?: FiberLike): FiberLike => ({ tag: 5, stateNode: e, child })
const comp = (child?: FiberLike, sibling?: FiberLike): FiberLike => ({ tag: 0, type: () => null, child, sibling })
const text: FiberLike = { tag: 6, stateNode: { nodeType: 3 } }

test('the root is the first host element under the stamp, through function components and fragments', () => {
  const root = el('div')
  const self: FiberLike = { tag: 1, type: STAMP, child: comp(comp({ ...text, sibling: host(root) })) }
  assert.equal(firstHostElement(self, STAMP), root)
})

test('a portal or a later sibling is reached when nothing comes before it', () => {
  const dialog = el('dialog')
  const self: FiberLike = { tag: 1, type: STAMP, child: comp(undefined, { tag: 4, child: host(dialog) }) }
  assert.equal(firstHostElement(self, STAMP), dialog)
})

test('the innermost component wins: an outer stamp whose first element is a nested component\'s root carries nothing', () => {
  const shared = el('div')
  const inner: FiberLike = { tag: 1, type: STAMP, child: host(shared) }
  const outer: FiberLike = { tag: 1, type: STAMP, child: comp(inner) }
  assert.equal(firstHostElement(outer, STAMP), null)
  assert.equal(stampHost(inner, STAMP, 'Text', 't1'), shared)
  assert.equal(shared.getAttribute('data-mateu-type'), 'Text')
  assert.equal(shared.getAttribute('data-mateu-id'), 't1')
})

test('an outer component with its own root keeps it; its children are found inside', () => {
  const card = el('section'), badge = el('span')
  const inner: FiberLike = { tag: 1, type: STAMP, child: host(badge) }
  const outer: FiberLike = { tag: 1, type: STAMP, child: host(card, inner) }
  stampHost(outer, STAMP, 'Card', 'c'); stampHost(inner, STAMP, 'Badge', undefined)
  assert.equal(card.getAttribute('data-mateu-type'), 'Card')
  assert.equal(badge.getAttribute('data-mateu-type'), 'Badge')
  assert.equal(badge.hasAttribute('data-mateu-id'), false)
})

test('a re-render that hands the element to a component without an id drops the old id', () => {
  const root = el('div')
  const self: FiberLike = { tag: 1, type: STAMP, child: host(root) }
  stampHost(self, STAMP, 'Badge', 'a')
  stampHost(self, STAMP, 'Text', undefined)
  assert.equal(root.getAttribute('data-mateu-type'), 'Text')
  assert.equal(root.hasAttribute('data-mateu-id'), false)
})

test('nothing painted: nothing stamped', () => {
  assert.equal(stampHost({ tag: 1, type: STAMP, child: comp() }, STAMP, 'Dialog', 'd'), null)
  assert.equal(stampHost(undefined, STAMP, 'Dialog', 'd'), null)
})

test('the fiber the instance kept may be the previous tree: the root still in the document wins', () => {
  const old = el('div'), now = el('div')
  ;(old as unknown as { isConnected: boolean }).isConnected = false
  const current: FiberLike = { tag: 1, type: STAMP, child: host(now) }
  const kept: FiberLike = { tag: 1, type: STAMP, child: host(old), alternate: current }
  assert.equal(stampHost(kept, STAMP, 'Stat', 's'), now)
  assert.equal(now.getAttribute('data-mateu-type'), 'Stat')
  assert.equal(old.hasAttribute('data-mateu-type'), false)
})
