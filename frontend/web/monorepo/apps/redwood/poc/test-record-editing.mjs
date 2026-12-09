// Record editing across levels (design/backoffice-components.md A2/A5, conformance cases lazy-tab,
// bound-dialog, record-edit-in-place): what the Redwood renderer does on its own side of the wire —
// a BOUND dialog/drawer's Apply/Cancel answered in the browser, ONE Save posting the loaded host-save
// islands as `_islands`, and a lazy tab's level island loaded only when its tab is shown.
// Run: node test-record-editing.mjs (npm test runs it with the other suites).
import './test-locale.mjs'
import assert from 'node:assert/strict'
import {
  reduceContexts, HOST_ID, islandContentOf, subresourceIslandOf, pendingSubresourcesOf, withSubresources,
  dialogOverlayOf, collectIslands,
} from './reduceContexts.mjs'
import {
  boundOverlayAnswerOf, hostSaveIslandsOf, hostSaveKeyOf, pageDirtyAfterAction, fieldEditLeavesUnsavedChanges,
  surfaceFieldEditOf, BOUND_APPLY, BOUND_CANCEL,
} from './shellFlows.mjs'
import { outboundActionOf } from './actionPlan.mjs'
import { hostContentOf } from './reduceContexts.mjs'
import { pageIslandBlocksOf } from './reproject.mjs'

let passed = 0
const test = (name, fn) => {
  fn()
  passed++
  console.log('  ✓ ' + name)
}
const node = (metadata, children = [], id = '') => ({ type: 'ClientSide', id: id || metadata.id || '', metadata, children })
const field = (fieldId, dataType = 'integer') => node({ type: 'FormField', fieldId, label: fieldId, dataType })
const button = (actionId, label, extra = {}) => node({ type: 'Button', actionId, label, ...extra })

// the record page (W1Hotel): a tracked form, its Save validated
const hostTree = (children = []) => ({
  type: 'ServerSide', id: 'hotel', serverSideType: 'W1Hotel', confirmOnNavigationIfDirty: true,
  actions: [{ id: 'save', validationRequired: true }, { id: 'nested-form-action-prices-editRates' }],
  triggers: [], children,
})
const pageReg = (children = [], state = { id: '42', name: 'Hotel 42', 'prices-season': 'High' }) => reduceContexts(
  { contexts: {}, stack: [], effects: {} },
  { commands: [], messages: [], fragments: [{ targetComponentId: '', action: 'Replace', component: hostTree(children), state }] })

// the Prices level's editRates answer: a Dialog bound to `prices-roomRates`, its content a form of
// its own (ModelViewComponent → ServerSide) and the server's Cancel / Apply in its footer
const boundDialog = (path = 'prices-roomRates') => ({
  commands: [], messages: [],
  fragments: [{
    targetComponentId: '', action: 'Add',
    component: node({
      type: 'Dialog', id: 'edit-rates', headerTitle: 'Edit rates', boundStatePath: path,
      content: {
        type: 'ServerSide', id: 'rates', serverSideType: 'W1RoomRates', actions: [], triggers: [],
        initialData: { doubleRoom: 120, singleRoom: 90, _hidden: 'x' },
        children: [node({ type: 'FormLayout' }, [field('doubleRoom'), field('singleRoom')])],
      },
      footer: node({ type: 'HorizontalLayout' }, [button(BOUND_CANCEL, 'Cancel'), button(BOUND_APPLY, 'Apply', { buttonStyle: 'primary' })]),
    }, [], 'edit-rates'),
  }],
})

// ── A2: bound overlays ────────────────────────────────────────────────────────────────────────

test('a bound dialog that embeds a form still shows its footer: Cancel and Apply', () => {
  const reg = reduceContexts(pageReg(), boundDialog())
  const dialog = dialogOverlayOf(reg)
  assert.deepEqual(dialog.actions.map((a) => a.actionId), [BOUND_CANCEL, BOUND_APPLY])
  assert.equal(dialog.actions[1].chroming, 'callToAction')
})

test('Apply writes the dialog\'s form (what was typed in it included, `_` keys left out) into the host under the path, and closes it', () => {
  const reg = reduceContexts(pageReg(), boundDialog())
  const answer = boundOverlayAnswerOf(reg, BOUND_APPLY, { draft: { name: 'Hotel 42 bis' }, drawerDraft: { doubleRoom: 135 } })
  assert.ok(answer && answer.bound, 'answered in the browser')
  assert.equal(answer.marksDirty, true, 'the record page asks before it is left: now it has unsaved changes')
  const after = reduceContexts(reg, answer)
  assert.deepEqual(after.stack, [], 'the dialog closed')
  const state = after.contexts[HOST_ID].state
  assert.equal(state['prices-roomRates-doubleRoom'], 135)
  assert.equal(state['prices-roomRates-singleRoom'], 90)
  assert.equal(state['prices-roomRates-_hidden'], undefined)
  assert.equal(state.name, 'Hotel 42 bis', 'the page\'s typed values are kept with it (the draft is folded in)')
  assert.equal(state['prices-season'], 'High', 'the rest of the host state untouched')
  assert.deepEqual(after.effects.events || [], [], 'no event: Apply is not a server CloseModal with a result')
  // the chain keeps the page dirty across the repaint (runMateuAction → pageDirtyAfterAction)
  assert.equal(pageDirtyAfterAction({ wasDirty: false, draft: {}, hostBefore: null, hostAfter: null, bound: answer }), true)
})

test('Apply keeps a nested copy of the bound sub-tree consistent when the host state holds one', () => {
  const reg = reduceContexts(pageReg([], { id: '42', prices: { season: 'High', roomRates: { doubleRoom: 120, singleRoom: 90 } } }), boundDialog())
  const after = reduceContexts(reg, boundOverlayAnswerOf(reg, BOUND_APPLY, { drawerDraft: { singleRoom: 80 } }))
  const state = after.contexts[HOST_ID].state
  assert.deepEqual(state.prices, { season: 'High', roomRates: { doubleRoom: 120, singleRoom: 80 } })
  assert.equal(state['prices-roomRates-singleRoom'], 80)
})

test('Cancel closes the bound dialog and changes nothing', () => {
  const reg = reduceContexts(pageReg(), boundDialog())
  const answer = boundOverlayAnswerOf(reg, BOUND_CANCEL, { drawerDraft: { doubleRoom: 999 } })
  const after = reduceContexts(reg, answer)
  assert.deepEqual(after.stack, [])
  assert.equal(after.contexts[HOST_ID].state['prices-roomRates-doubleRoom'], undefined)
  assert.equal(answer.marksDirty, undefined)
  assert.equal(pageDirtyAfterAction({ wasDirty: false, draft: {}, bound: answer }), false)
})

test('a bound DRAWER does the same; the reserved ids on an unbound overlay (or none) still go to the server', () => {
  const drawer = boundDialog('prices-season')
  drawer.fragments[0].component.metadata.type = 'Drawer'
  const reg = reduceContexts(pageReg(), drawer)
  const after = reduceContexts(reg, boundOverlayAnswerOf(reg, BOUND_APPLY, { drawerDraft: { doubleRoom: 1 } }))
  assert.equal(after.contexts[HOST_ID].state['prices-season-doubleRoom'], 1)
  const unbound = boundDialog('')
  assert.equal(boundOverlayAnswerOf(reduceContexts(pageReg(), unbound), BOUND_APPLY), null)
  assert.equal(boundOverlayAnswerOf(pageReg(), BOUND_APPLY), null)
  assert.equal(boundOverlayAnswerOf(reg, 'save'), null)
})

test('on a page that does not ask before it is left, Apply does not make it ask', () => {
  const reg = reduceContexts(pageReg(), boundDialog())
  reg.contexts[HOST_ID] = { ...reg.contexts[HOST_ID], tree: { ...reg.contexts[HOST_ID].tree, confirmOnNavigationIfDirty: false } }
  const answer = boundOverlayAnswerOf(reg, BOUND_APPLY, {})
  assert.equal(answer.marksDirty, false)
  assert.equal(pageDirtyAfterAction({ wasDirty: false, draft: {}, bound: answer }), false)
})

// ── A5: lazy tabs and their level islands ─────────────────────────────────────────────────────

// a lazy tab's level, as LazyTabs/EmbeddedOrchestratorFieldBuilder.lazyLevel send it
const levelIsland = () => ({
  type: 'ServerSide', id: 'hotel_level_allotment', serverSideType: 'W1Allotment',
  initialData: { released: 3, _embeddedMediator: true, _level: true, _hostSave: 'allotment' },
  actions: [], triggers: [],
  children: [node({
    type: 'App', variant: 'MEDIATOR',
    homeRoute: '/_level/W1Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment',
    homeConsumedRoute: '/_level/W1Hotel/allotment', homeServerSideType: 'W1Allotment',
  })],
})
const tabs = () => node({ type: 'TabLayout' }, [
  node({ type: 'Tab', label: 'Prices' }, [node({ type: 'FormLayout' }, [field('prices-season', 'string')])]),
  node({ type: 'Tab', label: 'Allotment', lazy: true }, [levelIsland()]),
])

test('a lazy tab\'s level is an island loaded when shown (like a @Subresource), a surface of its own', () => {
  const sub = subresourceIslandOf(levelIsland())
  assert.equal(sub.id, 'hotel_level_allotment')
  assert.equal(sub.lazy, true)
  assert.equal(sub.level, true)
  assert.equal(sub.surface, true, 'its fields edit ITS state, not the host draft')
  assert.equal(sub.serverSideType, 'W1Allotment')
  assert.equal(sub.componentState._hostSave, 'allotment')
  assert.equal(sub.componentState.released, 3)
  assert.deepEqual(collectIslands(hostTree([tabs()])), [], 'not the page\'s mediator island (no eager two-step load)')
})

test('a lazy tab draws nothing of its panel until it is shown — then its level comes into view and loads', () => {
  const host = { id: HOST_ID, tree: hostTree([tabs()]), state: {}, data: {} }
  const closed = islandContentOf(host)
  const bar = closed.flatMap((b) => b.items).find((a) => a.isTabs)
  assert.deepEqual(bar.tabs.map((t) => t.lazy), [false, true])
  assert.deepEqual(pendingSubresourcesOf(closed, {}), [], 'the closed lazy tab asks nothing')
  const open = islandContentOf(host, { activeTabs: { [bar.stripKey]: bar.tabs[1].id } })
  const pending = pendingSubresourcesOf(open, {})
  assert.deepEqual(pending.map((s) => s.id), ['hotel_level_allotment'])
})

test('a loaded level is painted in its place with its actions and atoms routed to it', () => {
  const host = { id: HOST_ID, tree: hostTree([tabs()]), state: {}, data: {} }
  const bar = islandContentOf(host).flatMap((b) => b.items).find((a) => a.isTabs)
  const open = islandContentOf(host, { activeTabs: { [bar.stripKey]: bar.tabs[1].id } })
  const contexts = {
    hotel_level_allotment: {
      id: 'hotel_level_allotment', kind: 'island', state: { released: 3 }, data: {},
      tree: { type: 'ServerSide', id: 'hotel_level_allotment', actions: [], triggers: [], children: [
        node({ type: 'Form' }, [node({ type: 'FormLayout' }, [field('released')]), button('recalculate', 'Recalculate')]),
      ] },
    },
  }
  const filled = withSubresources(open, contexts).flatMap((b) => b.items)
  assert.ok(!filled.some((a) => a.isSubresource), 'the hole is filled')
  const surfaced = filled.filter((a) => a.surfaceId === 'hotel_level_allotment')
  assert.ok(surfaced.some((a) => a.isFormLayout && a.fields.some((f) => f.fieldId === 'released' && f.value === 3)),
    'its form is painted with its values, routed to the level (its edits go to ITS state)')
})

// ── A2/A5: one Save across levels ────────────────────────────────────────────────────────────

const withIslands = (reg, extra) => ({ ...reg, contexts: { ...reg.contexts, ...extra } })

test('the host\'s Save posts every LOADED host-save island\'s own state as _islands; overlays and others are left out', () => {
  const reg = withIslands(pageReg(), {
    // a lazy level, loaded (its edits went to its state)
    hotel_level_allotment: { id: 'hotel_level_allotment', kind: 'island', state: { released: 7 }, data: {},
      tree: { type: 'ServerSide', id: 'hotel_level_allotment' },
      outbound: { route: '/_level/W1Hotel/allotment?_embeddedMediator=1&_lazy=1&_level=1&_hostSave=allotment' } },
    // the page's orchestrator island (@Inline(participatesInHostSave)), typed values in its draft
    _offers: { id: '_offers', kind: 'island', state: { headline: 'Early booking' }, data: {},
      tree: { type: 'ServerSide', id: '_offers' },
      outbound: { route: '/_re/offers?_embeddedMediator=1&_inline=1&_hostSave=offers' } },
    // a plain island and one never loaded
    _note: { id: '_note', kind: 'island', state: { text: 'x' }, tree: { type: 'ServerSide' }, outbound: { route: '/note?_embeddedMediator=1' } },
    _lazy: { id: '_lazy', kind: 'island', state: { _hostSave: 'conditions' } },
  })
  const island = { id: '_offers', draft: { headline: 'Late booking' }, seed: JSON.stringify({ _embeddedMediator: true, _hostSave: 'offers', stayId: 9 }) }
  const plan = outboundActionOf(reg, 'save', { draft: { name: 'Hotel 42 bis' }, island })
  assert.equal(plan.componentState.name, 'Hotel 42 bis')
  assert.deepEqual(plan.componentState._islands, {
    allotment: { released: 7 },
    offers: { headline: 'Late booking', _embeddedMediator: true, _hostSave: 'offers', stayId: 9 },
  })
  // an action that is not validated (a toolbar button) carries none
  assert.equal(outboundActionOf(reg, 'nested-form-action-prices-editRates', { island }).componentState._islands, undefined)
  // a page with no such island: nothing added
  assert.equal(outboundActionOf(pageReg(), 'save', {}).componentState._islands, undefined)
})

test('the host-save key: from the state, the seed or the route it was loaded from', () => {
  assert.equal(hostSaveKeyOf({ state: { _hostSave: 'a' } }), 'a')
  assert.equal(hostSaveKeyOf({ state: {} }, { _hostSave: 'b' }), 'b')
  assert.equal(hostSaveKeyOf({ state: {}, outbound: { route: '/x?_level=1&_hostSave=conditions-allotment' } }), 'conditions-allotment')
  assert.equal(hostSaveKeyOf({ state: {}, outbound: { route: '/x?_embeddedMediator=1' } }), '')
  assert.equal(hostSaveIslandsOf({ contexts: {}, stack: [] }), null)
})

test('an edit inside a host-save island is an unsaved change of the PAGE', () => {
  const level = { id: 'lvl', kind: 'island', state: { released: 3 }, data: {}, tree: { type: 'ServerSide', id: 'lvl' },
    outbound: { route: '/_level/W1Hotel/allotment?_level=1&_hostSave=allotment' } }
  const reg = withIslands(pageReg(), { lvl: level })
  const edit = surfaceFieldEditOf(reg, 'lvl', 'released', 5)
  assert.equal(edit.registry.contexts.lvl.state.released, 5)
  assert.equal(edit.marksDirty, true)
  assert.equal(surfaceFieldEditOf(reg, 'lvl', 'released', 3).marksDirty, false, 'no change, nothing unsaved')
  // the page's merged orchestrator island (islandFieldEdited / hostInputChanged fromNested)
  assert.equal(fieldEditLeavesUnsavedChanges(reg, { islandId: 'lvl' }), true)
  // a plain island in a page that asks keeps its own rule
  const plain = withIslands(pageReg(), { p: { ...level, id: 'p', outbound: { route: '/p' } } })
  assert.equal(fieldEditLeavesUnsavedChanges(plain, { islandId: 'p' }), false)
  assert.equal(surfaceFieldEditOf(plain, 'p', 'released', 5).marksDirty, false)
})

// ── the island in a sub-tab of the record (HotelConditions › Offers, @Inline(participatesInHostSave)) ──

// the record as the server sends it: a card with the outer strip, Conditions holding the inner strip
// whose Offers tab holds the orchestrator island (a ServerSide wrapping a MEDIATOR App)
const offersIsland = () => ({
  type: 'ServerSide', id: '_conditions-offers', serverSideType: 'HotelOffersView',
  initialData: { _embeddedMediator: true, _inline: true, _hostSave: 'conditions-offers' }, actions: [], triggers: [],
  children: [node({ type: 'App', variant: 'MEDIATOR',
    homeRoute: '/backoffice/hotel-offers?_embeddedMediator=1&_inline=1&_hostSave=conditions-offers',
    homeServerSideType: 'HotelOffersView' }, [], '_conditions-offers_app')],
})
const recordTree = () => hostTree([node({ type: 'Card' }, [node({ type: 'VerticalLayout' }, [
  node({ type: 'TabLayout' }, [
    node({ type: 'Tab', label: 'General' }, [node({ type: 'FormLayout' }, [field('name', 'string')])]),
    node({ type: 'Tab', label: 'Conditions', active: true }, [node({ type: 'TabLayout' }, [
      node({ type: 'Tab', label: 'Prices' }, [node({ type: 'FormLayout' }, [field('conditions-prices-season', 'string')])]),
      node({ type: 'Tab', label: 'Offers', active: true }, [node({ type: 'CustomField' }, [offersIsland()])]),
    ], 'conditions-_tabs')]),
  ], '_tabs'),
])], 'card-1')])
const offersCtx = () => ({ id: '_conditions-offers', kind: 'island', state: { headline: 'Early booking' }, data: {},
  tree: { type: 'ServerSide', id: '_conditions-offers', actions: [], triggers: [], children: [
    node({ type: 'Form' }, [node({ type: 'FormLayout' }, [field('id', 'string'), field('headline', 'string')])]),
  ] } })

test('an island in the shown sub-tab sits INSIDE its panel: both tab strips stay on screen', () => {
  const host = { id: HOST_ID, tree: recordTree(), state: {}, data: {} }
  const vars = { mateuRegistry: { contexts: { [HOST_ID]: host, '_conditions-offers': offersCtx() }, stack: [] }, mateuIslandId: '_conditions-offers' }
  const atoms = hostContentOf(host, pageIslandBlocksOf(vars, { headline: 'Spring offer' })).flatMap((b) => b.items)
  const strips = atoms.filter((a) => a.isTabs)
  assert.deepEqual(strips.map((s) => s.tabs.map((t) => t.label)), [['General', 'Conditions'], ['Prices', 'Offers']],
    'the Conditions strip is drawn (it used to be dropped with everything else the island\'s block held)')
  const form = atoms.find((a) => a.isFormLayout && a.fromNested)
  assert.ok(form, 'the island\'s form is merged, routed to the island')
  assert.equal(form.fields.find((f) => f.fieldId === 'headline').value, 'Spring offer', 'what was typed in it is shown again')
  assert.ok(atoms.indexOf(form) > atoms.indexOf(strips[1]), 'after the strip that holds it')
  // another sub-tab: the island is not on screen, the strips are
  const bar = strips[1]
  const prices = hostContentOf(host, pageIslandBlocksOf(vars), { activeTabs: { [bar.stripKey]: bar.tabs[0].id } }).flatMap((b) => b.items)
  assert.equal(prices.filter((a) => a.isTabs).length, 2)
  assert.ok(!prices.some((a) => a.fromNested))
  assert.ok(prices.some((a) => a.isFormLayout && a.fields.some((f) => f.fieldId === 'conditions-prices-season')))
  assert.equal(pageIslandBlocksOf({ mateuRegistry: { contexts: {} } }), null)
})

test('the record\'s Save posts the island typed in a sub-tab no longer shown (its key from its seed)', () => {
  const reg = withIslands(pageReg(), { '_conditions-offers': { ...offersCtx(), outbound: { route: '/backoffice/hotel-offers' } } })
  const seed = JSON.stringify(offersIsland().initialData)
  const plan = outboundActionOf(reg, 'save', { island: { id: '_conditions-offers', draft: { headline: 'Spring offer' }, seed } })
  assert.equal(plan.componentState._islands['conditions-offers'].headline, 'Spring offer')
})

test('the host-save key ignores a blank or `true` marker, an unnamed pair and a route without a query', () => {
  assert.equal(hostSaveKeyOf(null), '')
  assert.equal(hostSaveKeyOf({ state: { _hostSave: true } }), '')
  assert.equal(hostSaveKeyOf({ state: { _hostSave: '' } }, { _hostSave: '' }), '')
  assert.equal(hostSaveKeyOf({ state: {}, outbound: { route: '/x' } }), '')
  assert.equal(hostSaveKeyOf({ state: {}, outbound: { route: '/x?_hostSave=&flag', consumedRoute: '/y?=a&_hostSave=z' } }), 'z')
})

test('host-save islands: none without a registry, none loaded, and a string seed fills what the state lacks', () => {
  assert.equal(hostSaveIslandsOf(null), null)
  assert.equal(hostSaveIslandsOf({ contexts: { [HOST_ID]: { tree: {} } } }), null)
  const reg = { contexts: { isl: { tree: { id: 'isl' }, state: { _hostSave: 'k', a: null } } }, stack: [] }
  assert.deepEqual(hostSaveIslandsOf(reg, { id: 'isl', seed: '{"a":1,"b":2}', draft: { c: 3 } }).k, { _hostSave: 'k', a: 1, b: 2, c: 3 })
  assert.deepEqual(hostSaveIslandsOf(reg, { id: 'isl', seed: 'not json' }).k, { _hostSave: 'k', a: null })
})

test('the page island: none without its context or tree; without a draft it is projected as loaded', () => {
  assert.equal(pageIslandBlocksOf(null), null)
  assert.equal(pageIslandBlocksOf({ mateuIslandId: 'x', mateuRegistry: { contexts: { x: {} } } }), null)
  const ctx = { tree: node({ type: 'VerticalLayout' }, [field('n')]), state: { n: 1 } }
  const vars = { mateuIslandId: 'x', mateuRegistry: { contexts: { x: ctx } } }
  assert.deepEqual(pageIslandBlocksOf(vars, 'not an object'), pageIslandBlocksOf(vars))
})

console.log(`\n${passed} record-editing tests OK`)
