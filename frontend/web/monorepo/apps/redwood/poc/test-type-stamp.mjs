// data-mateu-type / data-mateu-id on Redwood (typeStamp.mjs + the projection's wire types): every
// component of the catalogue Redwood paints itself carries its wire type (and id) on the element it
// is painted as — the renderer-neutral hook tests and recordings find a component by, held to the
// same catalogue as Lumo/Aura (libs/mateu dataMateuType.conformance.test.ts) and the React renderers.
// Run: node test-type-stamp.mjs (npm test runs it with the other suites).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import { islandContentOf, setWireTypeTags } from './reduceContexts.mjs'
import { stampMateuTypes, installTypeStamping } from './typeStamp.mjs'
import { REDWOOD_COVERAGE } from './coverage.mjs'
import { makeDom } from './test-harness-dom.mjs'

let passed = 0
const test = (name, fn) => { fn(); passed++; console.log('ok - ' + name) }
const node = (metadata, children = [], id = '') => ({ type: 'ClientSide', id, metadata, children })
const text = (t, id = '') => node({ type: 'Text', text: t }, [], id)

/** Every object of a projection (atoms, blocks, cards, fields, buttons…), depth first. */
const objectsOf = (v, out = [], seen = new Set()) => {
  if (!v || typeof v !== 'object' || seen.has(v)) return out
  seen.add(v)
  if (!Array.isArray(v)) out.push(v)
  for (const x of Array.isArray(v) ? v : Object.values(v)) objectsOf(x, out, seen)
  return out
}
const project = (tree) => { setWireTypeTags(true); try { return islandContentOf({ tree, state: {}, data: {} }) } finally { setWireTypeTags(false) } }

test('off by default: the suites\' exact projections carry no wire type', () => {
  const blocks = islandContentOf({ tree: node({ type: 'VerticalLayout' }, [text('Hello', 't1')]), state: {}, data: {} })
  assert.ok(!JSON.stringify(blocks).includes('mateuType'))
})

test('on: a projected object carries the type and id of the wire node it was made from', () => {
  const blocks = project(node({ type: 'VerticalLayout' }, [
    text('Hello', 't1'),
    node({ type: 'Card' }, [text('inside')], 'c1'),
    node({ type: 'Badge', text: 'VIP' }, [], 'b1'),
  ]))
  const all = objectsOf(blocks)
  const hello = all.find((o) => o.isText && o.text === 'Hello')
  assert.equal(hello.mateuType, 'Text'); assert.equal(hello.mateuId, 't1')
  const card = all.find((o) => o.mateuType === 'Card')
  assert.equal(card.mateuId, 'c1')
  const inside = all.find((o) => o.text === 'inside')
  assert.equal(inside.mateuType, 'Text'); assert.equal(inside.mateuId, undefined)
  assert.ok(all.some((o) => o.mateuType === 'Badge' && o.mateuId === 'b1'))
})

// The minimum some types need to have something to paint.
const MINIMAL = {
  Text: { text: 'x' }, Badge: { text: 'x' }, Anchor: { text: 'x', url: '/x' }, Button: { label: 'Go', actionId: 'go' },
  Image: { src: '/x.png' }, Icon: { icon: 'vaadin:check' }, Markdown: { markdown: '# x' }, Avatar: { name: 'Ana Ruiz' },
  ProgressBar: { value: 0.5 }, Notice: { text: 'x' }, MetricCard: { title: 'x', value: 1 }, Stat: { label: 'x', value: 1 },
  Meter: { value: 1, max: 2 }, Chart: { chartType: 'bar', data: { labels: ['a'], datasets: [{ data: [1] }] } },
}
// The children a container needs to paint an element of its own (with trivial children most of
// them hand their children to the page flow, which is right: no element, nothing to stamp).
const field = (id) => node({ type: 'FormField', fieldId: id, dataType: 'string', label: id }, [], 'f-' + id)
const tab = (label, kids) => node({ type: 'Tab', label }, kids)
const CHILDREN = {
  SplitLayout: [text('master'), text('detail')],
  MasterDetailLayout: [text('master'), text('detail')],
  TabLayout: [tab('One', [text('a')]), tab('Two', [text('b')])],
  FormLayout: [field('name'), field('email')],
  FormField: [],
  Scoreboard: [node({ type: 'MetricCard', title: 'Revenue', value: 1 })],
  CarouselLayout: [node({ type: 'Image', src: '/a.png' }), node({ type: 'Image', src: '/b.png' })],
  ResponsiveGrid: [node({ type: 'Card' }, [text('a')]), node({ type: 'Card' }, [text('b')])],
  FoldoutLayout: [{ ...text('a'), slot: 'panel-0' }, { ...text('b'), slot: 'panel-1' }],
}
// Painted as an element of its own inside a card (at the page's top level it IS the page: columns
// of the page grid, or the page's own not-found state).
const IN_A_CARD = new Set(['NotFound', 'ResponsiveGrid', 'FoldoutLayout'])
Object.assign(MINIMAL, {
  FormField: { fieldId: 'name', dataType: 'string', label: 'Name' },
  Faq: { items: [{ question: 'Why?', answer: 'Because.' }] },
  NotFound: { title: 'Nothing here' },
  FoldoutLayout: { panels: [{ title: 'One' }, { title: 'Two' }] },
  VirtualList: { page: { content: Array.from({ length: 300 }, (_, i) => ({ name: 'row ' + i })) } },
})
// A type whose own element this unit projection does not reach: each with the reason. A new entry
// needs one.
const NOT_PROJECTED_HERE = {
  App: 'the shell: projected by shellNav.mjs, painted by the oj-sp shell page itself',
  Page: 'the page header: pageProjection.mjs (oj-sp header variables), not the content templates',
  Crud: 'the listing page: listing.mjs / pageProjection.mjs (oj-table + smart search)',
  Form: 'the form page: pageProjection.mjs (oj-form-layout of the page), not the island content',
  Dialog: 'an overlay surface: drawers.mjs / the page\'s dialog variables',
  Drawer: 'an overlay surface: drawers.mjs',
  MasterDetailLayout: 'its panes are columns of the page grid (projectColumns), each pane its child\'s; the layout has no element',
}

test('the backends\' "no id" placeholder (fieldId) gives no mateuId', () => {
  const all = objectsOf(project(node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'x' }, [], 'fieldId')])))
  const t = all.find((o) => o.mateuType === 'Text')
  assert.ok(t)
  assert.equal(t.mateuId, undefined)
})

test('a node projected as several objects is ONE component: only the first carries its type', () => {
  const all = objectsOf(project(node({ type: 'VerticalLayout' }, [node({ type: 'Meter', value: 1, max: 2, label: 'Load' }, [], 'm1')])))
  assert.equal(all.filter((o) => o.mateuType === 'Meter').length, 1)
})

test('every component of the catalogue Redwood paints itself carries its wire type', () => {
  const painted = Object.entries(REDWOOD_COVERAGE).filter(([, c]) => c.status === 'full' || c.status === 'partial').map(([t]) => t)
  const missing = []
  for (const type of painted) {
    if (type in NOT_PROJECTED_HERE) continue
    let all
    const own = node({ type, ...MINIMAL[type] }, CHILDREN[type] ?? [text('child')], 'n1')
    try { all = objectsOf(project(node({ type: 'VerticalLayout' }, [IN_A_CARD.has(type) ? node({ type: 'Card' }, [own]) : own]))) }
    catch (e) { missing.push(`${type} (throws: ${String(e).slice(0, 60)})`); continue }
    if (!all.some((o) => o.mateuType === type)) missing.push(type)
  }
  assert.deepEqual(missing, [])
})

test('stampMateuTypes: the outermost element of a tagged object gets the attributes, its own descendants do not', () => {
  const { doc, el } = makeDom()
  const bound = new Map()
  const card = { mateuType: 'Card', mateuId: 'c1' }, inner = { mateuType: 'Text' }
  const cardEl = el('oj-panel'), titleEl = el('h3'), textEl = el('span'), plain = el('div')
  cardEl.appendChild(titleEl); cardEl.appendChild(textEl)
  doc.body.appendChild(cardEl); doc.body.appendChild(plain)
  bound.set(cardEl, card); bound.set(titleEl, card); bound.set(textEl, inner)
  const count = stampMateuTypes(doc.body, (e) => bound.get(e))
  assert.equal(count, 2)
  assert.equal(cardEl.getAttribute('data-mateu-type'), 'Card')
  assert.equal(cardEl.getAttribute('data-mateu-id'), 'c1')
  assert.equal(titleEl.hasAttribute('data-mateu-type'), false)
  assert.equal(textEl.getAttribute('data-mateu-type'), 'Text')
  assert.equal(textEl.hasAttribute('data-mateu-id'), false)
  assert.equal(plain.hasAttribute('data-mateu-type'), false)
  // a template re-uses the element for an untagged object: the stale attribute goes
  bound.set(textEl, { text: 'plain' })
  stampMateuTypes(doc.body, (e) => bound.get(e))
  assert.equal(textEl.hasAttribute('data-mateu-type'), false)
})

test('stampMateuTypes: an object drawn as several sibling elements is stamped once, on the first', () => {
  const { doc, el } = makeDom()
  const meter = { mateuType: 'Meter' }
  const label = el('span'), bar = el('oj-meter-bar')
  doc.body.appendChild(label); doc.body.appendChild(bar)
  const bound = new Map([[label, meter], [bar, meter]])
  assert.equal(stampMateuTypes(doc.body, (e) => bound.get(e)), 1)
  assert.equal(label.getAttribute('data-mateu-type'), 'Meter')
  assert.equal(bar.hasAttribute('data-mateu-type'), false)
})

test('installTypeStamping: needs a resolver, installs once', () => {
  assert.equal(installTypeStamping({ document: {} }, null), null)
  const frames = []
  let observed = 0
  const win = { document: { body: { children: [] } }, requestAnimationFrame: (fn) => frames.push(fn),
    MutationObserver: class { constructor(fn) { this.fn = fn } observe() { observed++ } } }
  assert.ok(installTypeStamping(win, () => undefined))
  assert.equal(installTypeStamping(win, () => undefined), null)
  assert.equal(observed, 1)
  frames.forEach((f) => f())
})

console.log(`${passed} tests passed`)
