// The client conformance corpus (conformance/client/*.json) run against THIS core — the same
// files the web (libs/mateu), React Native and IntelliJ suites run. A case's `expected` is the web
// reference; `overrides.redwood` is a divergence stated (with its reason) in the corpus itself.
// Redwood's evaluator never throws (a broken rule must not break the screen): an expected error
// is read here as `undefined`.

import assert from 'node:assert/strict'
import { tabBadgeOf } from './core/display.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { evaluateExpression, conditionOutcome } from './rules.mjs'
import { flowOfCommands, runFlow } from './core/flowSteps.mjs'
import { resolveFlowCommands } from './shellFlows.mjs'
import { isoText } from './i18n.mjs'
import { trendLook } from './core/trendLook.mjs'
import { barGeometry } from './core/barCell.mjs'
import { __setBundleForTests, applyQueryParams, applyRouteParams, matchBundledTemplate, toSyncPath } from './bundle.mjs'
import { interpolateRestUrl, serviceFieldErrorsOf, serviceMessageOf } from './restSources.mjs'
import { rowRouteOf, isExternalRoute } from './core/content.mjs'
import { rowLinesOf, rowLinesSplit } from './core/listing.mjs'
import { landingOf, sidewaysOf } from './core/sideways.mjs'
import { kanbanCardsFromRows, kanbanMovedColumns, kanbanMoveParametersOf } from './core/kanban.mjs'
import { foldoutOpenStates } from './foldouts.mjs'
import { signInConfigOf, signInPlanOf, signInRequiredAtBoot } from './signIn.mjs'
import { keyFigureText } from './i18n.mjs'
import { confirmationAskedOf, confirmationTextsOf } from './confirmation.mjs'
import { isBlankRow, rowErrors, rowsStacked } from './core/gridRows.mjs'
import { actionState, menuEntries, overflowSplit, selectionOf } from './actionTree.mjs'
import { effectivePageSize, pageSizeOptionsOf, pageSizeUrlParamOf, quickFiltersSplitOf, LISTING_PAGE_SIZE_FALLBACK, LISTING_PAGE_SIZE_MAX, STANDARD_PAGE_SIZES } from './listingControls.mjs'
import { filterDescriptorOf, filterChipsOf } from './core/listing.mjs'
import { tabPathIndex, tabPathRoute } from './core/reducer.mjs'
import { trailCrumbs } from './breadcrumbs.mjs'
import {
  matrixCellKey, matrixEmptySelection, matrixSelectClick, matrixSelectToggle, matrixSelectExtend, matrixSelectDrag,
  matrixSelectionEntries, matrixAcceptValue, matrixPasteAnchor, matrixPasteEdits, matrixWithEdit, matrixToneByRules, matrixRowsMatchingFilter,
} from './matrixModel.mjs'
import {
  matrixLayersOf, matrixVisibleLayers, matrixToggleLayer, matrixLayeredGrid, matrixDrawnEdits, matrixEditsByLayer,
  matrixCellActionParameters, matrixSelectionOfRows, matrixSelectionOnDrawnRows, matrixWindowParameters,
} from './matrixLayers.mjs'
import { cellIconOf, cellToneOf, groupSpanMarksOf, rowToneByRulesOf } from './core/cellRules.mjs'
import { effectiveDensity } from './density.mjs'
import { busyPresentation } from './busy.mjs'
import { typedValue } from './core/freeValues.mjs'
import { HOST_ID, islandContentOf, setUiValue, reduceContexts } from './reduceContexts.mjs'
import { levelKeyOf, siblingsOf, switchableLevels, switcherEntries, switchTarget, withRecent } from './core/levelSwitcher.mjs'

const corpusFile = (name) => fileURLToPath(new URL('../../../../../../conformance/client/' + name, import.meta.url))
const isMarker = (v, key) => !!v && typeof v === 'object' && v[key] === true

const expressions = JSON.parse(readFileSync(corpusFile('expressions.json'), 'utf8'))
const failures = []
let passed = 0
for (const c of expressions.cases) {
  const override = c.overrides && c.overrides.redwood
  const expected = override ? override.expected : c.expected
  const actual = evaluateExpression(c.expr, c.context || expressions.context)
  try {
    if (isMarker(expected, '$error') || isMarker(expected, '$undefined')) assert.equal(actual, undefined)
    else assert.deepEqual(actual, expected)
    passed++
  } catch (e) {
    failures.push(`${c.name} — ${c.expr}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

// ── route params of a statically served load (conformance/client/route-params.json) ──────────
const routeParams = JSON.parse(readFileSync(corpusFile('route-params.json'), 'utf8'))
for (const c of routeParams.cases) {
  const increment = structuredClone(c.increment)
  const templates = c.template
    ? [{ regex: new RegExp(c.template.routePattern), paramNames: c.template.paramNames, increment }]
    : []
  __setBundleForTests(undefined, templates, c.routes)
  try {
    const routed = c.template ? matchBundledTemplate(c.syncPath) : applyRouteParams(c.syncPath, increment)
    const out = c.query ? applyQueryParams(c.syncPath, routed, c.query) : routed
    if (c.expected.untouched) {
      assert.equal(out, increment, 'the same reference')
    } else {
      assert.deepEqual(out.appState, 'appState' in c.expected ? c.expected.appState : c.increment.appState, 'appState')
      assert.equal(out.fragments.length, c.expected.fragments.length, 'fragments')
      c.expected.fragments.forEach((f, i) => {
        const actual = out.fragments[i]
        assert.deepEqual(actual.state, f.state, 'state of fragment ' + i)
        assert.deepEqual(actual.data, f.data, 'data of fragment ' + i)
        if (f.initialData) assert.deepEqual(actual.component && actual.component.initialData, f.initialData, 'initialData of fragment ' + i)
      })
    }
    passed++
  } catch (e) {
    failures.push(`route params: ${c.name}: ${e.message}`)
  } finally {
    __setBundleForTests(undefined)
  }
}
for (const s of routeParams.syncPaths) {
  try {
    assert.equal(toSyncPath(s.route), s.expected)
    passed++
  } catch (e) {
    failures.push(`sync path of '${s.route}': ${e.message}`)
  }
}

// ── a source's URL template, the direct leg (conformance/client/source-templates.json) ──────────
const sourceTemplates = JSON.parse(readFileSync(corpusFile('source-templates.json'), 'utf8'))
for (const c of sourceTemplates.cases) {
  try {
    // the route scope reaches a view the way the server sends it: its data's `_routeParams`
    assert.equal(interpolateRestUrl(c.template, { state: c.state, data: c.route ? { _routeParams: c.route } : {} }), c.expected)
    passed++
  } catch (e) {
    failures.push(`source template: ${c.name}: ${e.message}`)
  }
}

// ── where a click on a listing row goes (conformance/client/row-routes.json) ──────────────────
const rowRoutes = JSON.parse(readFileSync(corpusFile('row-routes.json'), 'utf8'))
for (const c of rowRoutes.cases) {
  try {
    const route = rowRouteOf(c.template, c.row, { state: c.state, data: c.data, route: c.route }, c.current)
    const actual = route === '' ? null : isExternalRoute(route) ? route : route.replace(/^\/+/, '')
    assert.equal(actual, c.expected)
    passed++
  } catch (e) {
    failures.push(`row route: ${c.name}: ${e.message}`)
  }
}

// ── a listing row's extra lines, @Line (conformance/client/listing-lines.json) ─────────────────
const listingLines = JSON.parse(readFileSync(corpusFile('listing-lines.json'), 'utf8'))
for (const c of listingLines.cases) {
  try {
    const lines = rowLinesOf(c.row, rowLinesSplit(c.columns).extra)
    assert.deepEqual(lines.map((pairs) => pairs.map(({ id, label, text }) => ({ id, label, text }))), c.expected)
    // every pair carries its whole «Label: value» as the tooltip (the value is cut on screen)
    lines.flat().forEach((p) => assert.equal(p.title, p.label + ': ' + p.text))
    passed++
  } catch (e) {
    failures.push(`listing lines: ${c.name}: ${e.message}`)
  }
}

// ── the automatic previous / next of a record opened from a collection (conformance/client/sideways.json)
const sideways = JSON.parse(readFileSync(corpusFile('sideways.json'), 'utf8'))
for (const c of sideways.sideways) {
  try {
    assert.deepEqual(sidewaysOf(c.collection, c.current), c.expected)
    passed++
  } catch (e) {
    failures.push(`sideways: ${c.name}: ${e.message}`)
  }
}
for (const c of sideways.landings) {
  try {
    const landing = landingOf(c.collection, c.current, c.step, c.fetched)
    assert.equal(landing ? landing.route : null, c.expected)
    passed++
  } catch (e) {
    failures.push(`sideways landing: ${c.name}: ${e.message}`)
  }
}

// ── the breadcrumb's level switcher (conformance/client/level-switcher.json) ──────────────────
const levelSwitcher = JSON.parse(readFileSync(corpusFile('level-switcher.json'), 'utf8'))
const levelCase = (kind, c, check) => {
  try {
    check()
    passed++
  } catch (e) {
    failures.push(`level switcher ${kind}: ${c.name}: ${e.message}`)
  }
}
for (const c of levelSwitcher.switchable) levelCase('switchable', c, () => assert.deepEqual(switchableLevels(c.trail), c.expected))
for (const c of levelSwitcher.targets) levelCase('target', c, () => assert.equal(switchTarget(c.trail, c.index, c.chosen), c.expected))
for (const c of levelSwitcher.siblings) levelCase('siblings', c, () => assert.deepEqual(siblingsOf(c.page, c.levelRoute), c.expected))
for (const c of levelSwitcher.entries) {
  levelCase('entries', c, () => assert.deepEqual(switcherEntries({
    current: c.current, declared: c.declared, siblings: c.siblings, recents: c.recents, query: c.query,
  }), c.expected))
}
for (const c of levelSwitcher.recents) levelCase('recents', c, () => assert.deepEqual(withRecent(c.recents, c.visited, c.max == null ? undefined : c.max), c.expected))
for (const c of levelSwitcher.levelKeys) levelCase('level key', c, () => assert.equal(levelKeyOf(c.trail, c.index), c.expected))
const levelSwitcherCount = levelSwitcher.switchable.length + levelSwitcher.targets.length + levelSwitcher.siblings.length
  + levelSwitcher.entries.length + levelSwitcher.recents.length + levelSwitcher.levelKeys.length

// ── the breadcrumb drawn from the server's trail (conformance/client/trail-crumbs.json) ────────
const trailCorpus = JSON.parse(readFileSync(corpusFile('trail-crumbs.json'), 'utf8'))
for (const c of trailCorpus.cases) {
  try {
    assert.deepEqual(trailCrumbs(c.trail, { title: c.pageTitle }, c.seen || {}), c.expected)
    passed++
  } catch (e) {
    failures.push(`trail crumbs: ${c.name}: ${e.message}`)
  }
}

// ── a live Kanban board's orderField (conformance/client/kanban-order.json) ────────────────────
const kanbanOrder = JSON.parse(readFileSync(corpusFile('kanban-order.json'), 'utf8'))
const kanbanBoardOf = (orderField) => ({ columns: kanbanOrder.columns.map((id) => ({ id, title: id })), orderField })
for (const c of kanbanOrder.sort) {
  try {
    const columns = kanbanCardsFromRows(kanbanBoardOf(c.orderField), c.rows)
    assert.deepEqual(Object.fromEntries(columns.map((col) => [col.id, col.cards.map((card) => card.id)])), c.expected)
    passed++
  } catch (e) {
    failures.push(`kanban order (sort): ${c.name}: ${e.message}`)
  }
}
for (const c of kanbanOrder.move) {
  try {
    const columns = kanbanCardsFromRows(kanbanBoardOf(c.orderField), c.rows || kanbanOrder.rows)
    const card = columns.find((col) => col.id === c.move.fromColumnId).cards.find((x) => x.id === c.move.cardId)
    const parameters = kanbanMoveParametersOf(card, c.move, c.orderField, kanbanMovedColumns(columns, c.move))
    assert.equal(parameters._toOrder, c.expectedOrder)
    assert.equal(parameters[c.orderField], c.expectedOrder)
    passed++
  } catch (e) {
    failures.push(`kanban order (move): ${c.name}: ${e.message}`)
  }
}

// ── which foldout panels open on first paint (conformance/client/foldout-auto.json) ───────────
const foldoutAuto = JSON.parse(readFileSync(corpusFile('foldout-auto.json'), 'utf8'))
for (const c of foldoutAuto.cases) {
  try {
    assert.deepEqual(foldoutOpenStates(c.panels, c.available, { ...foldoutAuto.defaults, ...c.options }), c.expected)
    passed++
  } catch (e) {
    failures.push(`foldout auto-open: ${c.name}: ${e.message}`)
  }
}

// ── what the page's <meta name="mateu-auth"> shows (conformance/client/sign-in-flow.json) ──────
const signInFlow = JSON.parse(readFileSync(corpusFile('sign-in-flow.json'), 'utf8'))
const shownOf = (plan) => (plan.show === 'provider' ? 'provider:' + plan.provider.id : plan.show)
for (const c of signInFlow.cases) {
  try {
    const config = signInConfigOf(c.auth)
    assert.deepEqual(config ? config.providers.map((p) => [p.id, p.type, p.label, p.icon]) : null, c.expected.providers)
    assert.equal(config ? config.loginOnStart : null, c.expected.loginOnStart)
    assert.equal(shownOf(signInPlanOf(config, signInRequiredAtBoot(config, c.session))), c.expected.atBoot)
    assert.equal(shownOf(signInPlanOf(config, true, true)), c.expected.afterFailure)
    passed++
  } catch (e) {
    failures.push(`sign-in flow: ${c.name}: ${e.message}`)
  }
}

// ── a failed call's error body: message + fields (conformance/client/service-errors.json) ─────
const serviceErrors = JSON.parse(readFileSync(corpusFile('service-errors.json'), 'utf8'))
for (const c of serviceErrors.cases) {
  try {
    assert.equal(serviceMessageOf(c.body) ?? null, c.message)
    assert.deepEqual(serviceFieldErrorsOf(c.body) ?? null, c.fieldErrors)
    passed++
  } catch (e) {
    failures.push(`service errors: ${c.name}: ${e.message}`)
  }
}

// ── hierarchical actions: enablement, menus, overflow (conformance/client/action-enablement.json) ──
const actionEnablement = JSON.parse(readFileSync(corpusFile('action-enablement.json'), 'utf8'))
const menuShape = (entries) => entries.map((e) => {
  if (e.kind !== 'item') return e.kind === 'heading' ? { kind: e.kind, label: e.label } : { kind: e.kind }
  const out = { kind: 'item', label: e.label, enabled: e.enabled }
  if (e.reason) out.reason = e.reason
  if (e.confirm) out.confirm = e.confirm
  if (e.children) out.children = menuShape(e.children)
  return out
})
const actionCases = [
  ...actionEnablement.selectionOf.map((c) => ['selectionOf', c, () => assert.equal(selectionOf(c.state, c.listingId).length, c.expectedCount)]),
  ...actionEnablement.enablement.map((c) => ['enablement', c, () => assert.deepEqual(actionState(c.button, c.scope), c.expected)]),
  ...actionEnablement.menus.map((c) => ['menus', c, () => assert.deepEqual(menuShape(menuEntries(c.items, c.scope)), c.expected)]),
  ...actionEnablement.overflow.map((c) => ['overflow', c, () => {
    const { inline, overflow } = overflowSplit(c.buttons, c.capacity)
    assert.deepEqual({ inline: inline.map((b) => b.label), overflow: overflow.map((b) => b.label) }, c.expected)
  }]),
]
for (const [group, c, run] of actionCases) {
  try { run(); passed++ } catch (e) { failures.push(`action enablement (${group}): ${c.name}: ${e.message}`) }
}

// ── a page's key figures: dates and money in the UI's locale (key-figures.json) ──────────────────
const keyFigureCorpus = JSON.parse(readFileSync(corpusFile('key-figures.json'), 'utf8'))
for (const c of keyFigureCorpus.cases) {
  try { assert.equal(keyFigureText(c.figure, c.locale), c.expected); passed++ }
  catch (e) { failures.push(`key figure: ${c.name}: ${e.message}`) }
}

// ── the question before an action that demands a confirmation (confirmation-texts.json) ──────────
const confirmationCorpus = JSON.parse(readFileSync(corpusFile('confirmation-texts.json'), 'utf8'))
const confirmationCount = confirmationCorpus.asked.length + confirmationCorpus.texts.length
for (const c of confirmationCorpus.asked) {
  try { assert.deepEqual(confirmationAskedOf(c.action, c.actionId, c.tree, c.state, c.parameters), c.expected); passed++ }
  catch (e) { failures.push(`confirmation (asked): ${c.name}: ${e.message}`) }
}
for (const c of confirmationCorpus.texts) {
  const { header: title, message, confirmationText: confirmText, denialText: denyText, destructive } = c.expected
  try { assert.deepEqual(confirmationTextsOf(c.action, c.asked, c.lang), { title, message, confirmText, denyText, destructive }); passed++ }
  catch (e) { failures.push(`confirmation (texts): ${c.name}: ${e.message}`) }
}

// ── page size + quick filters of a listing (conformance/client/listing-controls.json) ────────────
const listingControls = JSON.parse(readFileSync(corpusFile('listing-controls.json'), 'utf8'))
const lcPage = listingControls.pageSize
const lcCount = 1 + lcPage.effective.length + lcPage.options.length + lcPage.urlParam.length + 2 * listingControls.quickFilters.cases.length
try {
  assert.equal(LISTING_PAGE_SIZE_FALLBACK, lcPage.fallback)
  assert.equal(LISTING_PAGE_SIZE_MAX, lcPage.max)
  assert.deepEqual(STANDARD_PAGE_SIZES, lcPage.standardOptions)
  passed++
} catch (e) {
  failures.push(`listing controls: constants: ${e.message}`)
}
for (const c of lcPage.effective) {
  try {
    assert.equal(effectivePageSize({ asked: c.asked, url: c.url, declared: c.declared, served: c.served, max: lcPage.max }), c.expected)
    passed++
  } catch (e) {
    failures.push(`page size: ${c.name}: ${e.message}`)
  }
}
for (const c of lcPage.options) {
  try {
    assert.deepEqual(pageSizeOptionsOf({ declared: c.declared, current: c.current, max: lcPage.max }), c.expected)
    passed++
  } catch (e) {
    failures.push(`page size options ${JSON.stringify(c)}: ${e.message}`)
  }
}
for (const c of lcPage.urlParam) {
  try {
    assert.equal(pageSizeUrlParamOf(c.size, c.declared), c.expected)
    passed++
  } catch (e) {
    failures.push(`page size url param ${JSON.stringify(c)}: ${e.message}`)
  }
}
const idsOf = (list) => list.map((f) => f.fieldId)
for (const c of listingControls.quickFilters.cases) {
  // the corpus's wire FormFields as they are, and as the projected descriptors the bar draws from
  for (const shape of ['wire', 'descriptor']) {
    try {
      const filters = shape === 'wire' ? c.filters : c.filters.map((f) => filterDescriptorOf(f))
      const split = quickFiltersSplitOf(filters, c.state)
      assert.deepEqual(idsOf(split.inline), c.inline, 'inline')
      assert.deepEqual(idsOf(split.panel), c.panel, 'panel')
      assert.deepEqual(idsOf(split.chips), c.chips, 'chips')
      if (c.inlineKeys) assert.deepEqual(split.inlineKeys, c.inlineKeys, 'inlineKeys')
      // the chips the bar really draws (filterChipsOf over the panel's descriptors) agree
      if (shape === 'descriptor') {
        assert.deepEqual(filterChipsOf(split.panel, c.state).filter((x) => x.applied).map((x) => x.fieldId), c.chips, 'drawn chips')
      }
      passed++
    } catch (e) {
      failures.push(`quick filters (${shape}): ${c.name}: ${e.message}`)
    }
  }
}

// ── app-wide density (conformance/client/density.json) ──────────────────────────────────────────
const densityCorpus = JSON.parse(readFileSync(corpusFile('density.json'), 'utf8'))
for (const c of densityCorpus.cases) {
  try {
    assert.equal(effectiveDensity(c.appDensity, c.densityToggle, c.stored), c.expected)
    passed++
  } catch (e) {
    failures.push(`density: ${c.name}: ${e.message}`)
  }
}

// ── ISO texts in the UI's locale (conformance/client/iso-text.json) ─────────────────────────────
const isoTexts = JSON.parse(readFileSync(corpusFile('iso-text.json'), 'utf8'))
for (const c of isoTexts.cases) {
  try {
    assert.deepEqual(isoText(c.value, c.locale), c.expected)
    passed++
  } catch (e) {
    failures.push(`iso text: ${c.name}: ${e.message}`)
  }
}

// ── KPI trends (conformance/client/kpi-trend.json) ──────────────────────────────────────────────
const kpiTrend = JSON.parse(readFileSync(corpusFile('kpi-trend.json'), 'utf8'))
for (const c of kpiTrend.cases) {
  try {
    assert.deepEqual(trendLook(c.trend, c.label, c.lowerIsBetter, c.delta), c.expected)
    passed++
  } catch (e) {
    failures.push(`kpi trend: ${c.name}: ${e.message}`)
  }
}

// ── bar cells (conformance/client/bar-cells.json) ───────────────────────────────────────────────
const barCells = JSON.parse(readFileSync(corpusFile('bar-cells.json'), 'utf8'))
for (const c of barCells.cases) {
  try {
    assert.deepEqual(barGeometry(c.value), c.expected)
    passed++
  } catch (e) {
    failures.push(`bar cells: ${c.name}: ${e.message}`)
  }
}

// ── cell tone, row tone, cell icon (conformance/client/tone-rules.json) ─────────────────────────
const toneRules = JSON.parse(readFileSync(corpusFile('tone-rules.json'), 'utf8'))
for (const c of toneRules.cells) {
  try {
    assert.equal(cellToneOf(c.column, c.row), c.expected.tone, 'tone')
    assert.deepEqual(cellIconOf(c.column, c.row), c.expected.icon, 'icon')
    passed++
  } catch (e) {
    failures.push(`tone rules (cell): ${c.name}: ${e.message}`)
  }
}
for (const c of toneRules.rows) {
  try {
    assert.equal(rowToneByRulesOf(c.listing, c.row), c.expected)
    passed++
  } catch (e) {
    failures.push(`tone rules (row): ${c.name}: ${e.message}`)
  }
}

// ── parent-span grouping (conformance/client/group-span.json) ────────────────────────────────────
const groupSpan = JSON.parse(readFileSync(corpusFile('group-span.json'), 'utf8'))
for (const c of groupSpan.cases) {
  try {
    assert.deepEqual(groupSpanMarksOf(c.rows, c.groupBy, c.groupColumns), c.expected)
    passed++
  } catch (e) {
    failures.push(`group span: ${c.name}: ${e.message}`)
  }
}

// matrix selection + editing (wave 2 MatrixGrid): the same files libs/mateu's matrixModel runs
const matrixSelection = JSON.parse(readFileSync(corpusFile('matrix-selection.json'), 'utf8'))
const matrixEditing = JSON.parse(readFileSync(corpusFile('matrix-editing.json'), 'utf8'))
let matrixCount = 0
{
  const ref = (pair) => ({ rowId: pair[0], columnId: pair[1] })
  const shape = {
    rows: matrixSelection.shape.rows,
    columns: matrixSelection.shape.columns,
    disabled: new Set(matrixSelection.shape.disabled.map(([r, c]) => matrixCellKey(r, c))),
  }
  const check = (name, fn) => {
    matrixCount++
    try { fn(); passed++ } catch (e) { failures.push(`matrix ${name}: ${e.message}`) }
  }
  for (const c of matrixSelection.cases) {
    check(`selection: ${c.name}`, () => {
      let state = matrixEmptySelection()
      for (const g of c.gestures) {
        if (g.type === 'click') state = matrixSelectClick(shape, c.mode, state, ref(g.cell))
        else if (g.type === 'toggle') state = matrixSelectToggle(shape, c.mode, state, ref(g.cell))
        else if (g.type === 'extend') state = matrixSelectExtend(shape, c.mode, state, ref(g.cell))
        else if (g.type === 'drag') state = matrixSelectDrag(shape, c.mode, state, ref(g.from), ref(g.to))
        else if (g.type === 'clear') state = matrixEmptySelection()
      }
      assert.deepEqual(matrixSelectionEntries(shape, state), c.expected)
    })
  }
  for (const c of matrixEditing.accept) check(`accept: ${c.name}`, () => assert.deepEqual(matrixAcceptValue(c.editor, c.input), { ok: c.ok, value: c.value }))
  for (const c of matrixEditing.paste.cases) {
    check(`paste: ${c.name}`, () => assert.deepEqual(matrixPasteEdits(matrixEditing.paste.rows, matrixEditing.paste.columns, ref(c.anchor), c.text, c.edits), c.expected))
  }
  for (const c of matrixEditing.anchor) check(`anchor: ${c.name}`, () => assert.deepEqual(matrixPasteAnchor(c.selected, c.focus && ref(c.focus)), c.expected && ref(c.expected)))
  for (const c of matrixEditing.edit) check(`edit: ${c.name}`, () => assert.deepEqual(matrixWithEdit(c.edits, c.rowId, c.columnId, c.value, c.original), c.expected))
  for (const c of matrixEditing.tones.cases) {
    check(`tone: ${c.name}`, () => assert.equal(matrixToneByRules(matrixEditing.tones.rules, c.value, c.row, c.column, c.fallback), c.expected))
  }
  for (const c of matrixEditing.filter.cases) {
    check(`filter: ${c.name}`, () => assert.deepEqual([...matrixRowsMatchingFilter(matrixEditing.filter.rows, c.text)].sort((a, b) => a.localeCompare(b)), [...c.expected].sort((a, b) => a.localeCompare(b))))
  }
}

// matrix layers + window paging (3.4): the file libs/mateu's matrixLayers runs
const matrixLayersCorpus = JSON.parse(readFileSync(corpusFile('matrix-layers.json'), 'utf8'))
{
  const L = matrixLayersCorpus
  const check = (name, fn) => {
    matrixCount++
    try { fn(); passed++ } catch (e) { failures.push(`matrix layers ${name}: ${e.message}`) }
  }
  const flatten = (rows) => rows.flatMap((r) => [r, ...flatten(r.children || [])])
  for (const c of L.visible) check(`visible: ${c.name}`, () => assert.deepEqual(matrixVisibleLayers(L.layers, c.stored), c.expected))
  check('visible: all hidden shows the first', () => assert.deepEqual(matrixVisibleLayers(L.allHidden.layers, null), L.allHidden.expected))
  for (const c of L.toggle) check(`toggle: ${c.name}`, () => assert.deepEqual(matrixToggleLayer(L.layers, c.visible, c.layer), c.expected))
  for (const c of L.layered) {
    check(`layered: ${c.name}`, () => {
      const view = matrixLayeredGrid(L.grid, c.visible)
      const rows = flatten(view.grid.sections[0].rows).map((r) => {
        const out = { id: r.id, label: r.label, editable: !!r.editable, editor: (r.editor && r.editor.type) || null,
          values: (r.cells || []).map((cell) => (cell && cell.value != null ? cell.value : null)) }
        if (r.layerId !== undefined) out.layerId = r.layerId
        if (r.layerLabel !== undefined) { out.layerLabel = r.layerLabel; out.layerFirst = r.layerFirst; out.children = (r.children || []).map((ch) => ch.id) }
        return out
      })
      assert.deepEqual(rows, c.rows)
      assert.deepEqual(view.refs, c.refs)
    })
  }
  check('edits: drawn from each shown layer', () => {
    const view = matrixLayeredGrid(L.grid, L.edits.visible)
    assert.deepEqual(matrixDrawnEdits(view.refs, (k) => L.edits.state[k], L.edits.gridId), L.edits.drawn)
  })
  for (const c of L.edits.byLayer) {
    check(`edits: ${c.name}`, () => assert.deepEqual(matrixEditsByLayer(matrixLayeredGrid(L.grid, L.edits.visible).refs, c.edits), c.expected))
  }
  for (const c of L.parameters) {
    check(`parameters: ${c.name}`, () => {
      const grid = c.visible ? L.grid : { ...L.grid, layers: [] }
      const view = matrixLayeredGrid(grid, c.visible || [])
      assert.deepEqual(matrixCellActionParameters(view.refs, c.row, c.column, c.value), c.expected)
    })
  }
  for (const c of L.selection.travels) {
    check(`selection: ${c.name}`, () => assert.deepEqual(matrixSelectionOfRows(matrixLayeredGrid(L.grid, L.selection.visible).refs, c.entries), c.expected))
  }
  for (const c of L.selection.restores) {
    check(`selection: ${c.name}`, () => assert.deepEqual(matrixSelectionOnDrawnRows(matrixLayeredGrid(L.grid, L.selection.visible).refs, c.entries), c.expected))
  }
  for (const c of L.window) check(`window: ${c.name}`, () => assert.deepEqual(matrixWindowParameters(c.grid, c.direction), c.expected))
  check('layers: ids repeated or blank are ignored', () => assert.deepEqual(
    matrixLayersOf({ layers: [{ id: 'a' }, { id: '' }, { id: 'a' }, { id: 'b' }] }).map((l) => l.id), ['a', 'b']))
}

// ── tab strips whose tabs are URLs, at any depth (conformance/client/tab-paths.json) ────────────
const tabPaths = JSON.parse(readFileSync(corpusFile('tab-paths.json'), 'utf8'))
for (const c of tabPaths.selected) {
  try {
    assert.equal(tabPathIndex(c.path, c.ancestors, c.keys), c.expected)
    passed++
  } catch (e) {
    failures.push(`tab paths (selected): ${c.name}: ${e.message}`)
  }
}
for (const c of tabPaths.paths) {
  try {
    assert.equal(tabPathRoute(c.path, c.ancestors, c.keys, c.key), c.expected)
    passed++
  } catch (e) {
    failures.push(`tab paths (path): ${c.name}: ${e.message}`)
  }
}

const total = expressions.cases.length + routeParams.cases.length + routeParams.syncPaths.length
  + sourceTemplates.cases.length + rowRoutes.cases.length + sideways.sideways.length + sideways.landings.length + kanbanOrder.sort.length + kanbanOrder.move.length + foldoutAuto.cases.length + signInFlow.cases.length + serviceErrors.cases.length
  + levelSwitcherCount + actionCases.length + confirmationCount + lcCount + matrixCount
  + tabPaths.selected.length + tabPaths.paths.length
  + densityCorpus.cases.length + toneRules.cells.length + toneRules.rows.length + groupSpan.cases.length
if (failures.length) {
  console.error(failures.map((f) => '  ✗ ' + f).join('\n'))
  console.error(`${failures.length} of ${total} client conformance cases FAILED`)
  process.exit(1)
}
console.log(`${passed} client conformance cases OK (expressions, route params, source templates, row routes, sideways, kanban order, listing lines, foldout auto-open, sign-in flow, service errors, trail crumbs, level switcher, listing controls, action enablement, confirmations, tab paths, density, tone rules, iso texts, kpi trends, group span, matrix selection/editing, bar cells, matrix selection/editing/layers)`)

// ── the rows of a grid edited in its cells (grid-rows.json) ─────────────────────────────────────
{
  const gridRowsCorpus = JSON.parse(readFileSync(corpusFile('grid-rows.json'), 'utf8'))
  // the conditions are the servers' own, read with the row as `state` (Redwood's CSP-safe evaluator)
  const evaluateRow = (condition, row) => evaluateExpression(condition, { state: row, data: {} })
  let n = 0
  for (const c of gridRowsCorpus.blank) { assert.equal(isBlankRow(c.row), c.blank, `grid rows, blank — ${c.name}`); n++ }
  for (const c of gridRowsCorpus.errors) { assert.deepEqual(rowErrors(c.rows, c.validations, c.columns, evaluateRow), c.expected, `grid rows, errors — ${c.name}`); n++ }
  for (const c of gridRowsCorpus.stacked) { assert.equal(rowsStacked(c.width, c.columns), c.stacked, `grid rows, stacked — ${c.name}`); n++ }
  console.log(`grid rows: ${n} corpus cases`)
}

// ── the busy button: spinner, busy label, announcement, veil (busy-button.json) ─────────────────
{
  const busyCorpus = JSON.parse(readFileSync(corpusFile('busy-button.json'), 'utf8'))
  for (const c of busyCorpus.cases) assert.deepEqual(busyPresentation(c.asked), c.expected, `busy button — ${c.name}`)
  console.log(`busy button: ${busyCorpus.cases.length} corpus cases`)
}

// ── the badge of a tab: its count and its warning sign (tab-badge.json) ─────────────────────────
{
  const badgeCorpus = JSON.parse(readFileSync(corpusFile('tab-badge.json'), 'utf8'))
  for (const c of badgeCorpus.tabBadge) assert.equal(tabBadgeOf(c), c.text, `tab badge — ${c.badge} in ${c.tone}`)
  console.log(`tab badge: ${badgeCorpus.tabBadge.length} corpus cases`)
}

// ── the declared flows that wait: their `when:` conditions and their runs (flow-steps.json) ─────
{
  const flowCorpus = JSON.parse(readFileSync(corpusFile('flow-steps.json'), 'utf8'))
  for (const c of flowCorpus.conditions) {
    const decided = conditionOutcome(c.expr, flowCorpus.contexts[c.context])
    assert.deepEqual(decided.ok ? !!decided.value : { $unknown: true }, c.expected, `flow condition — ${c.name}: ${c.expr}`)
  }
  for (const c of flowCorpus.flows) {
    const trace = []
    const state = { ...(c.state || {}) }
    const runs = {}
    const started = []
    const hosts = {}
    // other hosts of the case share its trace, state and answers, but own their flows and overlay
    const hostOf = (owner, { flows, overlay, closeKills }) => {
      let alive = true
      const scope = () => ({ state: c.menu ? {} : { ...state, ...(c.parameters || {}) }, data: {}, appState: c.appState || {}, appData: c.appData || {}, route: c.route || {} })
      const token = (command) => {
        const data = command.data
        switch (command.type) {
          case 'NavigateTo': return 'navigate ' + resolveFlowCommands([command], scope())[0].data
          case 'DispatchEvent': return 'emit ' + data.eventName
          case 'CloseModal': return data ? 'close ' + data.eventName : 'close'
          case 'MarkAsClean': return 'clean'
          case 'MarkAsDirty': return 'dirty'
          default: return 'command ' + command.type
        }
      }
      const flowOf = (id) => ((flows || {})[id] ? { v: 1, steps: flows[id] } : flowOfCommands((c.plainFlows || {})[id]))
      const applied = (command) => {
          const t = token(command)
          if (c.applyRejects === t) throw new Error('the command failed')
          trace.push(t)
          if (c.leavesAfterCommand === t) alive = false
          const fired = command.type === 'DispatchEvent' && (c.triggers || {})[command.data.eventName]
          const at = fired && fired.flow ? { host: hosts[fired.host], flow: fired.flow } : { host, flow: fired }
          if (fired) started.push(runFlow(at.host.flowOf(at.flow), at.host, { id: at.flow }))
          if (command.type !== 'CloseModal' || !overlay) return 'stay'
          if (closeKills) alive = false
          return 'closed'
      }
      const host = {
        owner,
        // the chains apply a command now and answer later
        apply: (command) => (c.asyncApply ? (async () => applied(command))() : applied(command)),
        async run(actionId, parameters, run) {
          trace.push('run ' + actionId + (parameters ? ' ' + JSON.stringify(parameters) : ''))
          const n = runs[actionId] || 0
          runs[actionId] = n + 1
          for (const command of (c.plainFlows || {})[actionId] || []) {
            const id = command.type === 'RunAction' && command.data.actionId
            if (!id) host.apply(command, run)
            else if (flowOf(id)) await runFlow(flowOf(id), host, { id, within: run })
            else await host.run(id, undefined, run)
          }
          const answer = ((c.actions || {})[actionId] || [])[n]
          assert.ok(answer, `${c.name}: the case scripts no answer #${n + 1} for ${actionId}`)
          Object.assign(state, answer.state || {})
          if (c.leavesAfter === actionId) alive = false
          if (answer.rejects) throw new Error('the network failed')
          if (!answer.closes) return answer.outcome
          if (closeKills) alive = false
          return { outcome: answer.outcome, closed: true }
        },
        flowOf,
        condition: (expr) => conditionOutcome(expr, scope()),
        alive: () => alive,
        warn: () => { trace.push('warn') },
        fail: (code) => { trace.push('fail ' + code) },
      }
      return host
    }
    const host = hostOf('main', c)
    for (const [name, spec] of Object.entries(c.hosts || {})) hosts[name] = hostOf(name, spec)
    const outcome = await runFlow(c.noVersion ? { steps: c.steps } : { v: c.version ?? 1, steps: c.steps }, host, { id: c.id })
    await Promise.all(started)
    const label = `flow — ${c.name}`
    assert.equal(outcome, c.expected.outcome, label)
    if (c.expected.trace) assert.deepEqual(trace, c.expected.trace, label)
    for (const [name, count] of Object.entries(c.expected.traceCount || {})) assert.equal(trace.filter((t) => t === name).length, count, `${label}: ${name}`)
    if (c.expected.traceEnd) assert.deepEqual(trace.slice(-c.expected.traceEnd.length), c.expected.traceEnd, label)
  }
  console.log(`flows that wait: ${flowCorpus.conditions.length} conditions and ${flowCorpus.flows.length} runs of the corpus`)
}

// ── what the back-office cases added (custom-values / fixed-rows / focus-command / tree-row-action) ──
{
  const corpus = (name) => JSON.parse(readFileSync(corpusFile(name), 'utf8'))
  const node = (metadata, extra = {}) => ({ type: 'ClientSide', metadata, ...extra })
  const atomsOf = (children, state = {}) => (islandContentOf({ id: HOST_ID, state, data: {}, tree: node({ type: 'VerticalLayout' }, { children }) }) || []).flatMap((b) => b.items)

  const custom = corpus('custom-values.json').cases
  for (const c of custom) assert.deepEqual(typedValue(c.options, c.value, c.multiple, c.allow, c.typed), c.expected, `custom value — ${c.name}`)

  // a list of the form, in both the ways it is edited: its rows in place, or a row at a time in a dialog
  const fixed = corpus('fixed-rows.json').cases
  for (const c of fixed) {
    for (const how of [{ inlineEditing: true }, { formPosition: 'modal' }]) {
      const m = { type: 'FormField', fieldId: 'lines', dataType: 'array', columns: [{ id: 'name', label: 'Name' }], ...how, ...c.field }
      const atom = atomsOf([node(m, { id: 'lines' })], { lines: [{ _rowNumber: 0, name: 'x' }] }).find((a) => a.isGrid || a.isRowsInPlace)
      const remove = atom.rows[0].__removeActionId ?? atom.rows[0].removeActionId ?? atom.removeActionId
      assert.deepEqual({ add: !!atom.addActionId, delete: !!remove }, c.expected, `fixed rows — ${c.name} (${Object.keys(how)[0]})`)
    }
  }

  const focus = corpus('focus-command.json').cases
  for (const c of focus) {
    const { effects } = reduceContexts({ contexts: {}, stack: [] }, { commands: c.commands, messages: [], fragments: [] })
    assert.equal(effects.focus ?? null, c.expected, `focus — ${c.name}`)
  }

  const tree = corpus('tree-row-action.json')
  const gridOf = (rows) => atomsOf([node({ type: 'Grid', tree: true, content: [{ ...tree.column, type: 'GridColumn' }], page: { content: rows } }, { id: 'files' })]).find((a) => a.isGrid)
  const open = (rows, ids) => {
    for (const id of ids) {
      const row = gridOf(rows).rows.find((r) => r.id === id)
      setUiValue(row.__uiKey, true)
    }
    return gridOf(rows)
  }
  for (const c of tree.press) {
    const grid = open(tree.rows, ['src'])
    const cell = grid.rows.find((r) => r.id === c.row)[grid.columns[0].field]
    assert.deepEqual({ actionId: cell.actionId, parameters: cell.parameters }, c.expected, `tree row action — ${c.name}`)
  }
  for (const c of tree.open) {
    open(tree.rows, c.open)
    assert.deepEqual(gridOf(c.nextRows).rows.map((r) => r.id), c.expected, `tree row action — ${c.name}`)
  }
  console.log(`cases added: ${custom.length} free values, ${fixed.length} fixed rows, ${focus.length} focus, ${tree.press.length + tree.open.length} tree rows of the corpus`)
}

// what the cases added: infinite rows, emptied sections, context defaults, figures with a unit
{
  const { listingNextRows } = await import('./core/listing.mjs')
  const { withContextDefaults } = await import('./core/shellNav.mjs')
  const { isSectionEmptied } = (await import('./vendor/bundleResolver.mjs')).mateuBundleResolver
  const { meterAtomOf } = await import('./core/content.mjs')
  const cases = (name) => JSON.parse(readFileSync(corpusFile(name), 'utf8')).cases
  for (const c of cases('infinite-scrolling.json')) {
    const md = { infiniteScrolling: c.infiniteScrolling }
    const page = { pageNumber: c.pageNumber, totalElements: c.totalElements, content: Array.from({ length: c.loaded }, () => ({})) }
    assert.equal(listingNextRows(md, page), c.expected, `infinite rows — ${c.name}`)
  }
  for (const c of cases('hidden-sections.json')) assert.equal(isSectionEmptied(c.component, c.data), c.expected, `hidden sections — ${c.name}`)
  for (const c of cases('app-context-default.json')) {
    const state = withContextDefaults(c.picked, c.selectors)
    assert.deepEqual(state, { ...c.picked, ...Object.fromEntries(c.expected.map((e) => [e.fieldName, e.value])) }, `context default — ${c.name}`)
  }
  // (a meter without a unit reads `value / max`, its own rule; the comma is another locale's)
  for (const c of cases('meter-unit.json').filter((c) => c.unit && c.unit !== '€' && !c.number.includes(','))) {
    assert.equal(meterAtomOf({ value: Number(c.number), unit: c.unit }).valueText, c.expected, `meter unit — ${c.number} ${c.unit}`)
  }
  console.log('cases added: infinite rows, hidden sections, context defaults and meter units of the corpus')
}
