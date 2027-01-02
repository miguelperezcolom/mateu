// Contract tests for what was added for the PMS challenge (OPERA Cloud on Mateu + Redwood):
// every new component or behaviour of the renderer, with real wire fixtures captured from
// demo/demo-vb-pms (poc/fixtures/pms/*.json) or, when the wire is trivial, built by hand
// with the SAME shape the backend emits (record → DTO).
// Usage: node test-pms.mjs   (npm test runs test.mjs and this one)

import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { planningAtomOf, planningActionOf, overlayOf, panelExpanded, setPanelExpanded } from './reduceContexts.mjs'
import { installStickyHeader, treeRowMarksOf, treeKeyMoveOf, currentRowIndexOf } from './tables.mjs'
import { planningNudged, planningNudgeOf, planningPendingOf, planningPendingChanged, planningApplyOf, planningPendingText, planningBlockAtContext, planningKeyNudge } from './planning.mjs'
import { actionPanelAtomOf, collectActions, linkCloudAtomOf, shortcutHintOf } from './reduceContexts.mjs'
import { shortcutMatches, parseShortcut } from './actionPanels.mjs'
import { actionsOf } from './core/tree.mjs'
import { matrixBarItemsOf } from './core/atoms.mjs'
import { matrixSelectionActionOf } from './core/rowEditor.mjs'
import { matrixSpecOf, matrixAtomOf, matrixSectionKey, matrixDisplayRows, matrixFilteredData } from './reduceContexts.mjs'
import { matrixCellParams, matrixEditChanged, matrixSelectionFromRanges, matrixStateWriteOf, matrixLayerEditWrites } from './matrix.mjs'
import { matrixCellActionParameters, matrixWindowParameters, matrixToggleLayer, matrixReadLayerChoice, matrixWriteLayerChoice, matrixBrowserStorage, matrixSelectionOfRows, MATRIX_LAYER_SEP } from './matrixLayers.mjs'
import { coverageProblems, wireTypesOf } from './parity-check.mjs'
import { coverageTable } from './coverage.mjs'
import { mapAtomOf, mapHeightOf } from './reduceContexts.mjs'
import { mapViewPlanOf, mapMarkerParams, SINGLE_MARKER_ZOOM, tileLayerOf, OSM_TILES } from './map.mjs'
import { attrSelectorValue } from './rules.mjs'
import { wizardOf, WIZARD_DONE_STEP } from './reduceContexts.mjs'
import { dashboardOf, dashboardDeclaresLayout, findAllByType, todoListOf, pageSubtitleOf } from './reduceContexts.mjs'
import { hostContentPlanOf, archetypeVarsOf as archetypeVarsOfForTest, templateOwnsHeader as templateOwnsHeaderForTest, templateHostContentOf as templateHostContentOfForTest, pageLayoutOf as pageLayoutOfForTest } from './pageProjection.mjs'
import { templatedGeneralOverviewOf, templatedCollectionDetailOf, templatedMultimediaOf, templatedGuidedProcessOf, templatedHeroSearchOf, templatedMessageOf } from './core/overviews.mjs'
import { tocOf } from './toc.mjs'
import { foldoutSummaryOf } from './core/archetypes.mjs'
import { dataManagementPageOf, collectionDetailPageOf, itemOverviewPageHeaderOf, listingOf as listingOfForCd, rowOpens, currentRowTestOf, pageListingNodeOf as pageListingNodeOfForCd, setUiValue } from './reduceContexts.mjs'
import { closeDockedPanel, dataManagementWithoutPanel } from './core/spPages.mjs'
import { safeImageSrc } from './inputs.mjs'
import { routeUnderMount, normalizeMount, baseUrlOf, routeOfPath, pathOfRoute, initMount, setMount, isPathMode, mateuBase, mateuAssetBase, urlOfRoute, currentRouteOf, currentRoutePathOf, scrollToTopOnNavigate, scrollToTopWhenReplaced, keepViewport, focusSelectorOf, keepsViewport, menuRoutesOf, pathLeavingMountOf, leftMountFor, requestPeerNavigation, spelledWithTheBase, underPublicBase, currentPublicBase, pageBackendOf, normalizePageBackend, assetRootOf } from './mount.mjs'
import { inAppRouteOfLink } from './links.mjs'
import { chartAtomOf, metricOf, gridTrackWeights, gridColClasses, panelColClass, scoreboardTrendOf, scoreboardItemOf, scoreboardAtomOf, emptyStateAtomOf } from './reduceContexts.mjs'
import { calendarAtomOf, calPeriod, calEventsOn, calAddDays, spColorKeyOf, spCalendarSpecOf, calendarPageToolbarOf, spNavActionOf, spCalendarHostClassOf, spDayCellNamedByContent, calDrillOf, calBuiltInLabel, calViewLabel } from './calendar.mjs'
import { setChromeLanguage, chromeText } from './i18n.mjs'
import { notificationsOf, notificationListOf, takeUndoToasts, undoMessageOf, toastLifetimeOf } from './notify.mjs'
import { startPolling, actionSucceeded, setPollingRunner, timedOnLoadTriggers, notePollingRegistry } from './polling.mjs'
import { onLoadTriggers, mediatorOf } from './reduceContexts.mjs'
import { assignAccessKeys, keyHint, setShortcutContext, currentShortcutActions, isFunctionKeyShortcut } from './keys.mjs'
import { hoverLinesOf } from './hover.mjs'
import { draggedIdsOf, dragTypeOfMime } from './dnd.mjs'
import { dragMimeOf, listingHeaderBlocksOf } from './reduceContexts.mjs'
import { dayIndexAtX } from './planning.mjs'
import { nestedListingAtomOf, nestedListingKeyOf, pageListingNodeOf, templateNestsListings, listingBaseOf, selectedRowsOf, rowAsArrived, valueLabelOf, LABEL_CELL_SUFFIX, isDisplayColumn, rowActionIsRows, NO_OPEN_CELL_CLASS, leafColumnsOf, isRowActionColumn, trailingRowActionColumnCount } from './core/listing.mjs'
import { applyColumnPrefs, columnChooserOf, prefsFromChooser, moveChooserItem, readColumnPrefs, writeColumnPrefs, saveView, listSavedViews, defaultView, deleteView, viewRouteOf, currentViewValues, viewsMenuOf, listingScope } from './prefs.mjs'
import { listingOf, rowClickOpensRecord, masterDetailOf, groupedRows, rowToneOf, aggregateFootersOf } from './reduceContexts.mjs'
import { reduceContexts, islandContentOf, hostContentOf, hostContentShown, summarizeHost, shellNavOf, entityHeaderOf, taskQueueOf, formSectionsOf, layoutFieldOf, HOST_ID } from './reduceContexts.mjs'
import { localMenuOptionOf, isSentinelHome } from './navTree.mjs'
import { loadMenuRouteInto, terminalMenuRouteOf, bootstrapHasApp, mediatorConsumedRoute, mediatorBaseOf, composeInnerRoute } from './transport.mjs'
import { fileDownloadOf, triggerDownload, applyDomEffects, documentUrlOf, noteDocumentBase, PRINT_CSS } from './files.mjs'
import { evaluateExpression, evaluateTemplate, computeRules, fieldFlagsOf, valueChangeActionOf, runValueChange } from './rules.mjs'
import { describeFileValue, isImageValue, captureTexts } from './inputs.mjs'
import { wireElementEvents, serializeElementEvent, setElementEventSink, elementModuleUrl, remoteOriginOf } from './elements.mjs'
import { foldoutOf } from './core/archetypes.mjs'
import { foldedPanelIndexes, isPanelFolded, unfoldPanel, resetFoldoutFolds, wirePanelIndexOf, foldoutPanelKey, fitAutoPanels, panelWheelIsNative } from './foldouts.mjs'

const here = dirname(fileURLToPath(import.meta.url))
let pass = 0
const pending = []
const test = (name, fn) => { fn(); console.log(`  ✓ ${name}`); pass++ }
const atest = (name, fn) => pending.push([name, fn])

export const fixture = (name) => {
  const f = join(here, 'fixtures', 'pms', name + '.json')
  if (!existsSync(f)) throw new Error(`falta el fixture ${f} (node capture-pms.mjs con demo-vb-pms en marcha)`)
  return JSON.parse(readFileSync(f, 'utf8'))
}
const webApp = (rel) => readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', rel), 'utf8')
const empty = () => ({ contexts: {}, stack: [], shell: null })
/** Atoms the template paints for a tree (every surface uses the same projection). */
export const atomsOf = (tree, state = {}, data = {}, opts = {}) =>
  (islandContentOf({ tree, state, data }, opts) || []).flatMap((b) => flatAtoms(b.items))
const node = (metadata, children = []) => ({ type: 'ClientSide', id: metadata.id || '', metadata, children })

// ── P0 #2: downloads and links ─────────────────────────────────────────────────────────────────────

/** A minimal DOM that records what is done with it. */
const fakeEnv = () => {
  const log = []
  const env = {
    atob: (b) => Buffer.from(b, 'base64').toString('binary'),
    Blob: class { constructor(parts, opts) { this.parts = parts; this.type = opts.type } },
    URL: { createObjectURL: (b) => { log.push(['url', b.type]); return 'blob:x' }, revokeObjectURL: (u) => log.push(['revoke', u]) },
    setTimeout: (fn) => fn(),
    document: {
      body: { appendChild: (a) => log.push(['append', a.download]) },
      createElement: () => ({ style: {}, click() { log.push(['click', this.download, this.href]) }, remove() { log.push(['remove']) } }),
    },
  }
  return { env, log }
}

// the copies of the fields OUTSIDE the atoms surfaces: the row editor, the generic form, the wizard,
// the island… and the drawer's, once per Spectra drawer template (general / create-edit / bottom)
const FIELD_COPIES_OUTSIDE_ATOMS = 9

test('DownloadFile: el reducer acumula TODOS los ficheros del increment', () => {
  const file = (n) => ({ type: 'DownloadFile', data: { filename: n, mimeType: 'text/csv', base64Content: 'YSxiCjEsMg==' } })
  const reg = reduceContexts(empty(), { commands: [file('a.csv'), file('b.csv')] })
  assert.deepEqual(reg.effects.downloads.map((d) => d.filename), ['a.csv', 'b.csv'])
  assert.equal(reg.effects.download.filename, 'b.csv') // compat: the last one
})

test('DownloadFile: se descarga como Blob con su nombre y tipo; sin contenido no hace nada', () => {
  const { env, log } = fakeEnv()
  assert.equal(triggerDownload({ filename: 'folio.pdf', mimeType: 'application/pdf', base64Content: 'JVBERi0=' }, env), 'downloaded')
  assert.deepEqual(log, [['url', 'application/pdf'], ['append', 'folio.pdf'], ['click', 'folio.pdf', 'blob:x'], ['remove'], ['revoke', 'blob:x']])
  assert.equal(fileDownloadOf({ filename: 'x' }), null)
  assert.equal(fileDownloadOf({ base64Content: 'eA==' }).filename, 'export')
  assert.equal(applyDomEffects({ downloads: [{ base64Content: 'eA==' }, {}] }, null, fakeEnv().env), 1)
})

test('Document: inline se abre en otra pestaña (sin opener); un bloqueador de popups lo convierte en descarga', () => {
  const { env, log } = fakeEnv()
  const tab = { opener: {} }
  env.open = (href, target) => { log.push(['open', href, target]); return tab }
  assert.equal(triggerDownload({ filename: 'folio.pdf', mimeType: 'application/pdf', base64Content: 'JVBERi0=', disposition: 'inline' }, env), 'opened')
  assert.deepEqual(log[1], ['open', 'blob:x', '_blank'])
  assert.equal(tab.opener, null)
  const blocked = fakeEnv()
  blocked.env.open = () => null
  assert.equal(triggerDownload({ filename: 'folio.pdf', base64Content: 'JVBERi0=', disposition: 'inline' }, blocked.env), 'downloaded')
  assert.ok(blocked.log.some((l) => l[0] === 'click'))
})

test('Document: los grandes llegan por una URL de un solo uso, resuelta contra el backend', () => {
  noteDocumentBase('http://localhost:9005')
  assert.equal(documentUrlOf('/mateu/v3/documents/tok'), 'http://localhost:9005/mateu/v3/documents/tok')
  assert.equal(documentUrlOf('javascript:alert(1)'), null)
  assert.equal(documentUrlOf('//evil.example/x'), null)
  const f = fileDownloadOf({ filename: 'big.pdf', url: '/mateu/v3/documents/tok', disposition: 'inline', print: true })
  assert.equal(f.url, 'http://localhost:9005/mateu/v3/documents/tok')
  assert.equal(f.print, true)
  assert.equal(fileDownloadOf({ filename: 'x', url: 'javascript:alert(1)' }), null)
  // print only makes sense when shown
  assert.equal(fileDownloadOf({ filename: 'x', base64Content: 'eA==', print: true }).print, false)
  noteDocumentBase('')
  const { env, log } = fakeEnv()
  env.open = (href) => { log.push(['open', href]); return {} }
  assert.equal(triggerDownload({ filename: 'big.pdf', url: '/mateu/v3/documents/tok', disposition: 'inline' }, env), 'opened')
  assert.deepEqual(log, [['open', '/mateu/v3/documents/tok']]) // ni Blob ni object URL
})

test('Document: print lo imprime en un iframe oculto, sin popup', () => {
  const log = []
  let onload
  const frame = {
    style: {}, setAttribute: (k, v) => log.push(['attr', k, v]),
    addEventListener: (ev, fn) => { onload = fn },
    contentWindow: { focus() {}, print() { log.push(['print']) } },
    remove() { log.push(['frame-removed']) },
  }
  const env = {
    atob: (b) => Buffer.from(b, 'base64').toString('binary'),
    Blob: class { constructor(parts, opts) { this.type = opts.type } },
    URL: { createObjectURL: () => 'blob:p', revokeObjectURL: () => {} },
    setTimeout: () => {},
    open: () => { log.push(['open']); return {} },
    document: { body: { appendChild: (f) => log.push(['append', f.src]) }, createElement: () => frame },
  }
  assert.equal(triggerDownload({ filename: 'f.pdf', mimeType: 'application/pdf', base64Content: 'JVBERi0=', disposition: 'inline', print: true }, env), 'printing')
  assert.deepEqual(log.find((l) => l[0] === 'append'), ['append', 'blob:p'])
  onload()
  assert.ok(log.some((l) => l[0] === 'print'))
  assert.ok(!log.some((l) => l[0] === 'open'))
})

test('Print: el reducer lo describe y applyDomEffects imprime la página sin chrome', () => {
  const reg = reduceContexts(empty(), { commands: [{ type: 'Print', data: null }] })
  assert.equal(reg.effects.print, true)
  const appended = []
  let printed = 0
  const env = {
    print: () => { printed++ },
    document: {
      head: { appendChild: (s) => appended.push(s) },
      createElement: () => ({ setAttribute() {}, textContent: '' }),
      querySelectorAll: () => [],
    },
  }
  applyDomEffects(reg.effects, null, env)
  assert.equal(printed, 1)
  assert.equal(appended.length, 1)
  assert.match(appended[0].textContent, /@media print/)
  assert.match(PRINT_CSS, /oj-sp-global-header/)
})

test('DownloadFile: TODAS las chains que reducen un increment aplican sus efectos de DOM', () => {
  for (const rel of [
    'flows/main/pages/main-start-page-chains/runMateuAction.js',
    'flows/main/pages/main-start-page-chains/runMateuIslandAction.js',
    'flows/main/pages/main-start-page-chains/runMateuNestedAction.js',
    'flows/main/pages/main-start-page-chains/runMateuSearch.js',
    'pages/shell-page-chains/onMateuNavigate.js',
    'pages/shell-page-chains/runMateuHeaderAction.js',
  ]) {
    const src = webApp(rel)
    // a reduction the chain does itself, or one the bridge does for it (the bus delivery to the
    // islands reduces their answers inside deliverBusEvents): both leave effects to apply
    const reduces = (src.match(/reg = bridge\.reduceContexts\(/g) || []).length
      + (src.match(/await bridge\.deliverBusEvents\(/g) || []).length
    const applies = (src.match(/bridge\.applyDomEffects\(reg\.effects, reg\)/g) || []).length
    assert.ok(reduces > 0, rel)
    assert.equal(applies, reduces, `${rel}: ${reduces} reducciones, ${applies} applyDomEffects`)
  }
  assert.match(readFileSync(join(here, 'make-amd.mjs'), 'utf8'), /'files\.mjs'/)
})

test('Anchor: enlace real; _blank abre otra pestaña con noopener; la url se interpola', () => {
  const atoms = atomsOf(node({ type: 'Page' }, [
    node({ type: 'Anchor', text: 'Folio en PDF', url: '/files/folio-${state.id}.pdf', target: '_blank' }),
    node({ type: 'Anchor', text: 'Reserva', url: '/reservations/${state.id}' }),
    node({ type: 'Anchor', text: 'sin url', url: '' }),
    // an Anchor declared as a form FIELD arrives wrapped in a CustomField (children)
    node({ type: 'CustomField' }, [node({ type: 'Anchor', text: 'Guía', url: 'https://docs.example', target: '_blank' })]),
  ]), { id: 'R1' })
  const links = atoms.filter((a) => a.isAnchor)
  assert.equal(links.length, 3)
  assert.equal(links[2].href, 'https://docs.example')
  assert.deepEqual(links[0], { isAnchor: true, text: 'Folio en PDF', href: '/files/folio-R1.pdf', target: '_blank', rel: 'noopener noreferrer' })
  assert.equal(links[1].target, '_self')
  assert.equal(links[1].href, '/reservations/R1')
})

test('Anchor en un formulario real (/billing): se pinta el contenido rico, no el formulario genérico', () => {
  const reg = reduceContexts(empty(), fixture('billing'))
  const blocks = hostContentOf(reg.contexts[HOST_ID], null, {})
  const items = blocks.flatMap((b) => flatAtoms(b.items))
  assert.ok(items.some((a) => a.isAnchor), 'el Anchor no se proyectó')
  assert.ok(items.some((a) => a.isFormLayout), 'los campos tienen que seguir en el oj-form-layout')
  assert.equal(hostContentShown(blocks, summarizeHost(reg)), true)
})

test('plantilla: el átomo isAnchor está en la plantilla única y expandido en todas las superficies', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  const surfaces = (page.match(/<!-- @atoms /g) || []).length
  // twice per surface: the top-level branch and its copy in the layout-box cells (CELL_ATOM_FLAGS)
  assert.equal((page.match(/\$current\.data\.isAnchor \]\]/g) || []).length, surfaces * 2)
})

// ── P0 #3: Element, the escape hatch, in full ────────────────────────────────────────────────

test('Element (/floor-plan real): el átomo lleva `on`, un id propio y su módulo; dentro de pestañas', () => {
  const reg = reduceContexts(empty(), fixture('floor-plan'))
  const items = hostContentOf(reg.contexts[HOST_ID], null, {}).flatMap((b) => flatAtoms(b.items))
  assert.ok(items.some((a) => a.isTabs), 'la barra de plantas')
  const el = items.find((a) => a.isElement)
  assert.ok(el, 'el plano de la planta activa no se proyectó')
  assert.deepEqual(el.on, { 'room-selected': 'roomSelected' })
  assert.equal(el.importUrl, '/pms/floor-plan.js')
  assert.notEqual(el.elementId, 'fieldId', 'el id de relleno del servidor no puede ser el hueco')
  assert.ok(JSON.parse(el.attributes.rooms).length === 10)
})

test('Element: dos sin id en la misma pantalla tienen huecos distintos', () => {
  const el = (n) => node({ type: 'Element', name: 'x-chart', attributes: { n }, on: {} })
  const atoms = atomsOf(node({ type: 'Page' }, [{ ...el('1'), id: 'fieldId' }, { ...el('2'), id: 'fieldId' }]))
    .filter((a) => a.isElement)
  assert.equal(atoms.length, 2)
  assert.notEqual(atoms[0].elementId, atoms[1].elementId)
})

test('Element: el evento viaja al servidor como parámetro `event` con la acción del ÚLTIMO render', () => {
  const listeners = {}
  const element = { addEventListener: (n, fn) => { (listeners[n] = listeners[n] || []).push(fn) } }
  const sent = []
  setElementEventSink((actionId, parameters, atom) => sent.push({ actionId, parameters, nested: !!atom.fromNested }))
  wireElementEvents(element, { on: { 'room-selected': 'roomSelected' } })
  // a re-render with another action does NOT add another listener: it changes the action fired
  wireElementEvents(element, { on: { 'room-selected': 'openRoom' }, fromNested: true })
  assert.equal(listeners['room-selected'].length, 1)
  listeners['room-selected'][0]({ detail: { room: '104' }, constructor: { name: 'CustomEvent' } })
  assert.deepEqual(sent, [{ actionId: 'openRoom', parameters: { event: { room: '104' } }, nested: true }])
  // an event that is not a CustomEvent travels with its primitive properties
  assert.deepEqual(serializeElementEvent({ clientX: 3, key: 'a', target: {}, fn() {} }), { clientX: 3, key: 'a' })
  setElementEventSink(null)
})

test('Element: un import relativo se carga del BACKEND (VB alojado/vb-serve son otro origen)', () => {
  // a local dev backend on plain http, as vb-serve uses it
  assert.equal(elementModuleUrl('/pms/floor-plan.js', 'http://localhost:9005/'), 'http://localhost:9005/pms/floor-plan.js') // NOSONAR
  assert.equal(elementModuleUrl('/pms/floor-plan.js', ''), '/pms/floor-plan.js')
  assert.equal(elementModuleUrl('https://cdn.example/x.js', 'http://b'), 'https://cdn.example/x.js')
})

// Same rule as libs/mateu elementRenderer (remoteOriginOf / moduleUrlFor) and the same cases as
// its tests: a root-relative module of a REMOTE screen is loaded from the remote's origin.
test('Element of a REMOTE screen: its root-relative module is loaded from the remote, not from this app', () => {
  // the EventConductor console's diagram tab, composed into a shell on another origin
  const origin = remoteOriginOf('http://localhost:8620/_workflow', '', 'http://localhost:8621') // NOSONAR
  assert.equal(origin, 'http://localhost:8620') // NOSONAR
  assert.equal(elementModuleUrl('/eventconductor/workflow-graph.js', '', origin),
    'http://localhost:8620/eventconductor/workflow-graph.js') // NOSONAR
  // this app's backend is absolute (vb-serve / hosted VB): still the remote wins for a remote screen
  assert.equal(elementModuleUrl('/eventconductor/workflow-graph.js', 'http://localhost:8621', origin), // NOSONAR
    'http://localhost:8620/eventconductor/workflow-graph.js') // NOSONAR
})

test("Element of this app's own screens: no remote origin", () => {
  // a relative screen base (a mount of this same app)
  assert.equal(remoteOriginOf('/_workflow', '', 'http://localhost:8621'), undefined) // NOSONAR
  // this app's own backend is absolute on another origin than the page (a static front end
  // calling its API): a screen from that backend is not remote
  assert.equal(remoteOriginOf('https://api.acme.com/_wf', 'https://api.acme.com', 'https://cdn.acme.com'), undefined)
  // no base known (an unloaded context, a test fixture)
  assert.equal(remoteOriginOf('', '', 'http://localhost:8621'), undefined) // NOSONAR
  assert.equal(remoteOriginOf(undefined), undefined)
  // without a remote origin the app's rule stands
  assert.equal(elementModuleUrl('/x/graph.js', '', undefined), '/x/graph.js')
  assert.equal(elementModuleUrl('/x/graph.js', 'http://localhost:9005', undefined), 'http://localhost:9005/x/graph.js') // NOSONAR
})

test('Element of a REMOTE screen: absolute, protocol-relative and relative module urls keep their rule', () => {
  const remote = 'http://localhost:8620' // NOSONAR
  assert.equal(elementModuleUrl('https://cdn.acme.com/graph.js', '', remote), 'https://cdn.acme.com/graph.js')
  assert.equal(elementModuleUrl('//cdn.acme.com/graph.js', '', remote), '//cdn.acme.com/graph.js')
  // a bare relative url is NOT re-pointed at the remote (the web leaves it to the page; here
  // that is this app's backend, as for any other Element)
  assert.equal(elementModuleUrl('graph.js', '', remote), 'graph.js')
  assert.equal(elementModuleUrl('graph.js', 'http://localhost:9005', remote), 'http://localhost:9005/graph.js') // NOSONAR
})

test('Element atom carries the backend its OWNING context was loaded from (also inside a foldout panel)', () => {
  const graph = node({ type: 'Element', name: 'wf-graph', attributes: { import: '/wf/graph.js' }, on: {} })
  const outbound = { route: '/_workflow/p/1', baseUrl: 'http://localhost:8620/_workflow' } // NOSONAR
  const atom = (islandContentOf({ tree: node({ type: 'Page' }, [graph]), state: {}, data: {}, outbound }) || [])
    .flatMap((b) => flatAtoms(b.items)).find((a) => a.isElement)
  assert.equal(atom.screenBase, 'http://localhost:8620/_workflow') // NOSONAR
  // a context without an outbound (fixtures) has none
  assert.equal(atomsOf(node({ type: 'Page' }, [graph])).find((a) => a.isElement).screenBase, '')
  // a foldout panel projects its slot through a synthetic context: it keeps the host's outbound
  const foldout = node({ type: 'FoldoutLayout', panels: [{ title: 'Graph' }] },
    [{ ...node({ type: 'VerticalLayout' }), slot: 'overview' }, { ...node({ type: 'VerticalLayout' }, [graph]), slot: 'panel-0' }])
  const f = foldoutOf({ tree: node({ type: 'Page' }, [foldout]), state: {}, data: {}, outbound })
  const inPanel = f.panels[0].blocks.flatMap((b) => flatAtoms(b.items)).find((a) => a.isElement)
  assert.equal(inPanel.screenBase, 'http://localhost:8620/_workflow') // NOSONAR
})

// ── FoldoutPanel.open = false on the page foldout (poc/foldouts.mjs) ─────────────────────────────
test('foldout: the open=false panels start folded, unfolding one keeps it unfolded until a new page', () => {
  const foldout = foldoutOf(reduceContexts(empty(), JSON.parse(readFileSync(join(here, 'fixtures', 'real', 'load-foldout.json'), 'utf8'))).contexts[HOST_ID])
  resetFoldoutFolds()
  // the BookingFoldout fixture: Payments, Guest profile open; Notes (open = false) folded
  assert.deepEqual(foldout.panels.map((p) => p.open), [true, true, false])
  assert.deepEqual(foldedPanelIndexes(foldout), [2])
  // an open panel never folds, and "unfolding" it changes nothing
  assert.equal(isPanelFolded(foldout, 0), false)
  assert.equal(unfoldPanel(foldout, 0), false)
  assert.equal(unfoldPanel(foldout, 2), true)
  assert.deepEqual(foldedPanelIndexes(foldout), [])
  assert.equal(unfoldPanel(foldout, 2), false, 'already unfolded')
  // an action re-projects the same page: a new projection object, same panels → still unfolded
  assert.deepEqual(foldedPanelIndexes({ panels: foldout.panels.map((p) => ({ ...p })) }), [])
  // a new page starts over
  resetFoldoutFolds()
  assert.deepEqual(foldedPanelIndexes(foldout), [2])
  // nothing to fold without panels, or with an unknown index
  assert.deepEqual(foldedPanelIndexes(null), [])
  assert.equal(isPanelFolded(foldout, 9), false)
  resetFoldoutFolds()
})

test('foldout: an autoOpen panel (no `open:` authored) is open while it fits the row', () => {
  // the museum exhibition: The works declared open, Loans and Budget left to the renderer
  const foldout = foldoutOf(reduceContexts(empty(), { fragments: [{ targetComponentId: HOST_ID, component: {
    type: 'ServerSide', id: 'x', serverSideType: 'Exhibition', children: [{ metadata: { type: 'FoldoutLayout', panels: [
      { title: 'The works', open: true }, { title: 'Loans', open: false, autoOpen: true }, { title: 'Budget', open: false, autoOpen: true },
    ] }, children: [] }] } }] }).contexts[HOST_ID])
  resetFoldoutFolds()
  assert.deepEqual(foldout.panels.map((p) => p.autoOpen), [false, true, true])
  // a 1408px row: Loans fits, Budget does not (25rem overview + 22rem panels + 4rem strips)
  fitAutoPanels(foldout, 1408)
  assert.deepEqual(foldedPanelIndexes(foldout), [2])
  // a phone: only what the author declared open
  fitAutoPanels(foldout, 390)
  assert.deepEqual(foldedPanelIndexes(foldout), [1, 2])
  // unfolding one by hand wins over the fit until a new page
  assert.equal(unfoldPanel(foldout, 1), true)
  fitAutoPanels(foldout, 390)
  assert.deepEqual(foldedPanelIndexes(foldout), [2])
  resetFoldoutFolds()
  fitAutoPanels(foldout, 390)
  assert.deepEqual(foldedPanelIndexes(foldout), [1, 2])
  resetFoldoutFolds()
})

test('foldout: a vertical wheel over a panel taller than the row scrolls the panel while it has room', () => {
  const panel = (scrollTop) => ({ scrollHeight: 1572, clientHeight: 854, scrollTop })
  assert.equal(panelWheelIsNative(panel(0), 0, 100), true, 'down, room below')
  assert.equal(panelWheelIsNative(panel(718), 0, 100), false, 'at the bottom: the layout takes it')
  assert.equal(panelWheelIsNative(panel(0), 0, -100), false, 'up at the top')
  assert.equal(panelWheelIsNative(panel(300), 0, -100), true, 'up, room above')
  assert.equal(panelWheelIsNative(panel(300), 200, 50), false, 'a horizontal gesture pages the row')
  assert.equal(panelWheelIsNative({ scrollHeight: 854, clientHeight: 854, scrollTop: 0 }, 0, 100), false, 'nothing to scroll')
  assert.equal(panelWheelIsNative(null, 0, 100), false)
})

test("foldout: the layout's selectedPanel counts the overview as panel 0", () => {
  assert.equal(wirePanelIndexOf(0), -1, 'the overview is never folded')
  assert.equal(wirePanelIndexOf(1), 0)
  assert.equal(wirePanelIndexOf(3), 2)
  assert.equal(wirePanelIndexOf('2'), 1)
  assert.equal(wirePanelIndexOf(undefined), -1)
  assert.equal(wirePanelIndexOf(1.5), -1)
  // orientation horizontal: the overview is the top band, not a panel — panel 0 is the first wire panel
  assert.equal(wirePanelIndexOf(0, { overviewOnTop: true }), 0)
  assert.equal(wirePanelIndexOf(2, { overviewOnTop: true }), 2)
  assert.equal(wirePanelIndexOf(1, { overviewOnTop: false }), 0)
  // a panel's identity on the same page: its position and title
  assert.equal(foldoutPanelKey({ title: 'Notes' }, 2), '2:Notes')
  assert.notEqual(foldoutPanelKey({ title: 'Notes' }, 2), foldoutPanelKey({ title: 'Notes' }, 1))
})

test('Element: contenido HTML con `${…}` se marca para sanearlo al montarlo', () => {
  const [a, b] = atomsOf(node({ type: 'Page' }, [
    node({ type: 'Element', name: 'div', content: '<b>${state.name}</b>', html: true }),
    node({ type: 'Element', name: 'div', content: '<b>fijo</b>', html: true }),
  ]), { name: '<img src=x onerror=alert(1)>' }).filter((x) => x.isElement)
  assert.equal(a.dataInContent, true)
  assert.equal(b.dataInContent, false)
})

test('Element: la shell cablea módulo y sumidero ANTES de navegar; la página escucha el evento de aplicación', () => {
  const shell = webApp('pages/shell-page-chains/loadMateuShell.js')
  assert.ok(shell.indexOf('setElementEventSink') < shell.indexOf("chain: 'onMateuNavigate'"))
  assert.match(shell, /setElementModuleBase\(assetBase\)/)
  const page = JSON.parse(webApp('flows/main/pages/main-start-page.json'))
  // application events are listened to with the `application:` prefix (without it they never arrive)
  assert.ok(page.eventListeners['application:mateuElementEvent'])
  assert.ok(page.eventListeners['application:mateuRetryAction'])
  assert.ok(!page.eventListeners.mateuRetryAction && !page.eventListeners.mateuElementEvent)
  for (const rel of ['runMateuIslandAction.js', 'runMateuNestedAction.js'])
    assert.match(webApp('flows/main/pages/main-start-page-chains/' + rel), /mountElementsSoon/, rel)
})

// ── OPERA-style shell (HAMBURGER_SECTIONS with nested sections) ──────────────────────────────

test('shell PMS real: sin home declarada arranca en la primera pantalla de la primera sección', () => {
  const reg = reduceContexts(empty(), fixture('shell'))
  assert.equal(reg.shell.homeRoute, '_no_home_route') // what the server sends
  const nav = shellNavOf(reg)
  assert.equal(nav.mode, 'sections')
  assert.equal(nav.homeRoute, '/inventory/floorPlan')
  assert.ok(isSentinelHome('_no_home_route') && isSentinelHome('/x/_page') && isSentinelHome(''))
  assert.ok(!isSentinelHome('/welcome'))
})

test('shell PMS real: una ruta del menú se carga con el serverSideType del app que la declara', () => {
  const menu = reduceContexts(empty(), fixture('shell')).shell.menu
  assert.equal(localMenuOptionOf(menu, '/inventory/floorPlan').serverSideType, 'io.mateu.mdd.demovbpms.infra.in.ui.PmsHome')
  // a sub-route (the detail of a menu crud) also belongs to the app; a route that is not in the menu does not
  assert.equal(localMenuOptionOf(menu, '/financials/billing/R1001?x=1').route, '/financials/billing')
  assert.equal(localMenuOptionOf(menu, '/floor-plan'), null)
  assert.equal(localMenuOptionOf(menu, '/inventoryX'), null)
  const nav = webApp('pages/shell-page-chains/onMateuNavigate.js')
  assert.match(nav, /bridge\.loadMenuRouteInto\(/)
})

atest('loadMenuRouteInto: compuesta + SST del app; un RouteLink de grupo cae a su terminal', async () => {
  const shell = { serverSideType: 'app.Home', menu: [
    { label: 'Gestion', route: '/gestion', serverSideType: 'app.Home', submenus: [
      { label: 'Person', route: '/gestion/person', serverSideType: 'app.Home' },
      { label: 'Island', route: '/gestion/island-host', serverSideType: 'app.Home' },
    ] },
  ] }
  assert.equal(terminalMenuRouteOf(shell.menu, '/gestion/island-host?x=1'), '/island-host?x=1')
  const notFound = { fragments: [{ targetComponentId: '', action: 'Replace', component: { type: 'ClientSide', metadata: { type: 'Text', text: 'Not found.' } } }] }
  const page = (sst) => ({ fragments: [{ targetComponentId: '', action: 'Replace', state: {}, component: { type: 'ServerSide', id: 'p', serverSideType: sst, children: [{ type: 'ClientSide', metadata: { type: 'Page' }, children: [] }] } }] })
  const sent = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    sent.push({ url: String(url), route: body.route, sst: body.serverSideType })
    const answer = body.route === '/gestion/person' ? page('app.Person')
      : body.route === '/gestion/island-host' ? notFound
        : body.route === '/island-host' ? page('app.Island') : notFound
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => answer, text: async () => JSON.stringify(answer) }
  }
  try {
    const reg0 = { contexts: {}, stack: [], shell }
    const a = await loadMenuRouteInto('', reg0, '/gestion/person')
    assert.equal(a.contexts[HOST_ID].tree.serverSideType, 'app.Person')
    assert.deepEqual(sent.map((x) => [x.route, x.sst]), [['/gestion/person', 'app.Home']])
    sent.length = 0
    const b = await loadMenuRouteInto('', reg0, '/gestion/island-host')
    assert.equal(b.contexts[HOST_ID].tree.serverSideType, 'app.Island')
    assert.deepEqual(sent.map((x) => [x.route, x.sst]), [['/gestion/island-host', 'app.Home'], ['/island-host', undefined]])
  } finally { globalThis.fetch = original }
})

// ── P0 #9: consola / maestro-detalle ─────────────────────────────────────────────────────────

test('MasterDetailLayout real (consola de la operadora): lista 5/12 a la izquierda, ficha 7/12 a la derecha', () => {
  const reg = reduceContexts(empty(), fixture('telephone-console'))
  const host = reg.contexts[HOST_ID]
  // the queue is not the page "queue mode", and the chosen item's card is not the page header
  assert.equal(taskQueueOf(host.tree), null)
  assert.equal(entityHeaderOf(host), null)
  const blocks = hostContentOf(host, null, {})
  assert.equal(blocks.length, 2)
  assert.match(blocks[0].colClass, /oj-md-5 .*mateu-split-pane/)
  assert.match(blocks[1].colClass, /oj-md-7 .*mateu-split-pane/)
  const queue = blocks[0].items.find((a) => a.isQueue)
  const card = queue.groups[0].items[0]
  assert.equal(card.actionId, 'selectGuest')
  assert.deepEqual(card.parameters, { _item: card.id })
  assert.equal(queue.groups[0].items.filter((i) => i.selected).length, 1)
  assert.ok(blocks[1].items.some((a) => a.isEntityHeader))
  assert.equal(hostContentShown(blocks, summarizeHost(reg)), true)
})

test('SplitLayout vertical o anidado: se proyecta en su sitio, sin columnas', () => {
  const pane = (text) => node({ type: 'Text', text })
  const atoms = atomsOf(node({ type: 'Page' }, [
    node({ type: 'SplitLayout', orientation: 'vertical' }, [pane('arriba'), pane('abajo')]),
  ]))
  assert.deepEqual(atoms.filter((a) => a.isText).map((a) => a.text), ['arriba', 'abajo'])
})

// ── P0 #5: field types ────────────────────────────────────────────────────────────────────────

test('tarjeta de registro real: cada estereotipo con su widget (radio, múltiple, importe, captura)', () => {
  const reg = reduceContexts(empty(), fixture('registration-card'))
  const host = reg.contexts[HOST_ID]
  const fields = formSectionsOf(host.tree, host.state, host.data).flatMap((s) => s.fields)
  const by = Object.fromEntries(fields.map((f) => [f.fieldId, f]))
  assert.ok(by.documentType.isRadio)
  assert.deepEqual(by.documentType.options.map((o) => o.value), ['PASSPORT', 'ID_CARD', 'DRIVING_LICENCE'])
  // the multiple-choice list is ONE field (before, a table or nothing) with its value as a list
  assert.ok(by.preferences.isMultiSelect)
  assert.deepEqual(by.preferences.value, ['QUIET_ROOM'])
  assert.equal(by.preferences.options.length, 6)
  // amount: a number with JET's currency converter (in Node, its specification)
  assert.ok(by.deposit.isMoney && by.deposit.value === 150)
  assert.equal(by.deposit.converter.options.style, 'currency')
  assert.deepEqual(['documentScan', 'voucher', 'photo', 'signature'].map((id) => by[id].isCapture && by[id].captureMode),
    ['camera', 'file', 'image', 'signature'])
  // no widget is left with flags set to undefined (the template evaluates all of them)
  for (const f of fields) for (const flag of ['isRadio', 'isMultiSelect', 'isCheckboxSet', 'isMoney', 'isCapture', 'isText'])
    assert.equal(typeof f[flag], 'boolean', f.fieldId + '.' + flag)
})

test('el form layout pinta los mismos widgets nuevos; una lista sin estereotipo sigue sin ser campo', () => {
  const md = (extra) => ({ type: 'FormField', fieldId: 'x', label: 'X', ...extra })
  assert.ok(layoutFieldOf(md({ dataType: 'array', stereotype: 'checkbox', options: [{ value: 'A' }] }), { x: 'A,B' }).isCheckboxSet)
  assert.deepEqual(layoutFieldOf(md({ dataType: 'array', stereotype: 'checkbox', options: [{ value: 'A' }] }), { x: 'A,B' }).value, ['A', 'B'])
  assert.ok(layoutFieldOf(md({ dataType: 'money', stereotype: 'regular' }), { x: '12.5' }).isMoney)
  assert.equal(layoutFieldOf(md({ dataType: 'array', stereotype: 'grid' }), {}), null)
})

test('plantilla: los widgets nuevos están en cada superficie de átomos y en las copias de campos de fuera', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  const surfaces = (page.match(/<!-- @atoms /g) || []).length
  // (a field's oj-checkboxset opens a line of its own; the Checklist atom's one does not)
  // the listing's quick filters (one copy per listing body) draw a multi-select of their own
  const quickFilterRows = page.split('mateu-quick-filters"').length - 1
  for (const tag of ['<oj-radioset', '<oj-select-many', '<oj-checkboxset\n', '<mateu-capture-field', '<oj-slider', '<mateu-rich-text-field', '<mateu-color-field'])
    assert.equal(page.split(tag).length - 1, surfaces + FIELD_COPIES_OUTSIDE_ATOMS + (tag === '<oj-select-many' ? quickFilterRows : 0), tag)
  // each copy keeps ITS change listener
  assert.match(page, /<oj-select-many[^>]*\n[^]*?on-value-changed="\[\[ \$listeners\.mateuRowFieldChanged \]\]"/)
  const imports = JSON.parse(webApp('flows/main/pages/main-start-page.json')).imports.components
  for (const c of ['oj-radioset', 'oj-checkboxset', 'oj-select-many', 'oj-option']) assert.ok(imports[c], c)
})

test('campo de captura: lo que enseña de un fichero y cuándo un valor es imagen', () => {
  assert.equal(describeFileValue('data:application/pdf;base64,JVBERi0xLjQK'), 'application/pdf · 9 B')
  // a file uploaded to the app's FileStorage by another renderer: its name and size
  assert.equal(describeFileValue('mateu-file:f1?name=Big%20report.pdf&size=2097152'), 'Big report.pdf · 2.0 MB')
  assert.equal(describeFileValue('mateu-file:f2'), 'f2')
  assert.ok(isImageValue('data:image/png;base64,AAAA') && isImageValue('/files/a.png'))
  assert.ok(!isImageValue('data:application/pdf;base64,AAAA'))
  assert.equal(captureTexts('es-ES').signAgain, 'Volver a firmar')
  assert.match(readFileSync(join(here, 'make-amd.mjs'), 'utf8'), /defineCaptureField\(\)/)
})

// ── P0 #4: rules and dependent fields in the browser ────────────────────────────────────────

test('evaluador de reglas sin eval (CSP de VB): lo que escriben las expresiones de Mateu', () => {
  const scope = { state: { guarantee: 'COMPANY', vip: false, nights: 3, tags: ['a', 'b'], name: 'Ana' }, data: {} }
  const ev = (e) => evaluateExpression(e, scope)
  assert.equal(ev("state.guarantee != 'CREDIT_CARD'"), true)
  assert.equal(ev("state.guarantee == 'COMPANY' && !state.vip"), true)
  assert.equal(ev('state.nights > 2 ? "long" : "short"'), 'long')
  assert.equal(ev('state.nights * 2 + 1'), 7)
  assert.equal(ev("state.tags.includes('b')"), true)
  assert.equal(ev('state.name.length'), 3)
  assert.equal(ev("state['name'].toUpperCase()"), 'ANA')
  assert.equal(ev('state.missing.deep'), undefined) // without breaking
  assert.equal(ev('alert(1)'), undefined) // ni funciones globales…
  assert.equal(ev('state.constructor.constructor("x")()'), undefined) // …nor escape through the prototype
  assert.equal(evaluateTemplate('${state.nights}', scope), 3)
  assert.equal(evaluateTemplate('${state.nights} nights', scope), '3 nights')
})

test('reglas de la nueva reserva real: @Hidden/@Disabled con expresión y un RuleSupplier', () => {
  const reg = reduceContexts(empty(), fixture('new-reservation'))
  const ctx = reg.contexts[HOST_ID]
  const flagsFor = (state) => fieldFlagsOf(computeRules(ctx.tree.rules, { state: { ...ctx.state, ...state }, data: ctx.data }).data)
  assert.deepEqual(flagsFor({ guarantee: 'NONE', vip: false }),
    { company: { disabled: true }, cardNumber: { hidden: true }, vipNotes: { hidden: true } })
  assert.deepEqual(flagsFor({ guarantee: 'CREDIT_CARD', vip: true }),
    { company: { disabled: true }, cardNumber: { hidden: false }, vipNotes: { hidden: false } })
  assert.equal(flagsFor({ guarantee: 'COMPANY' }).company.disabled, false)
  // arrival/nights fire their server action (@Trigger OnValueChange); another field does not
  assert.equal(valueChangeActionOf(ctx, 'nights', ctx.state), 'recalculate')
  assert.equal(valueChangeActionOf(ctx, 'arrival', ctx.state), 'recalculate')
  assert.equal(valueChangeActionOf(ctx, 'guest', ctx.state), null)
})

test('reglas: SetStateValue, RunAction y Stop', () => {
  const r = computeRules([
    { filter: 'state.qty > 10', action: 'SetStateValue', fieldName: 'discount', fieldAttribute: 'none', expression: '${state.qty * 2}' },
    { filter: 'true', action: 'RunAction', actionId: 'refresh', result: 'Stop' },
    { filter: 'true', action: 'SetDataValue', fieldName: 'never', fieldAttribute: 'hidden', value: true },
  ], { state: { qty: 12 } })
  assert.deepEqual(r, { state: { discount: 24 }, data: {}, actions: ['refresh'] })
})

test('a field changed while its action runs asks for it once more, in the same view only', async () => {
  let ctx = { tree: { serverSideType: 'x.Quote' }, outbound: { route: '/quote' } }
  const waits = []
  const run = () => new Promise((done) => waits.push(done))
  const settle = async () => { waits.at(-1)(); await new Promise((r) => setTimeout(r)) }
  const first = runValueChange(() => ctx, 'work-out', run)
  void runValueChange(() => ctx, 'work-out', run)
  void runValueChange(() => ctx, 'work-out', run)
  assert.equal(waits.length, 1)
  await settle()
  assert.equal(waits.length, 2, 'once more, not twice')
  await settle()
  await first
  assert.equal(waits.length, 2)
  void runValueChange(() => ctx, 'work-out', run)
  void runValueChange(() => ctx, 'work-out', run)
  ctx = { tree: { serverSideType: 'x.Other' }, outbound: { route: '/other' } }
  await settle()
  assert.equal(waits.length, 3, 'the view it was asked from is gone')
})

test('reglas: cableado — contexto tras cada reducción y tras navegar, OnValueChange en las chains', () => {
  assert.ok(/setAfterReduceHook\(\(reg\) => \{\s*setRulesContext/.test(readFileSync(join(here, 'make-amd.mjs'), 'utf8')), 'el hook de reducción fija el contexto de las reglas')
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installRules\(\)/)
  assert.match(webApp('pages/shell-page-chains/onMateuNavigate.js'), /bridge\.applyDomEffects\(null, reg\)/)
  for (const rel of ['hostInputChanged.js', 'mateuFieldEdited.js']) {
    assert.match(webApp('flows/main/pages/main-start-page-chains/' + rel), /bridge\.valueChangeActionOf\(/, rel)
    // @AutoSave too: a field of the generic form (mateuFieldEdited) never autosaved
    assert.match(webApp('flows/main/pages/main-start-page-chains/' + rel), /bridge\.autoSaveOf\(/, rel)
  }
})

// ── card menu (@Menu(display = cards)) ──────────────────────────────────────────────────────────

test('menú de tarjetas: el grupo se proyecta como tarjetas con su popup; las entradas con hijos llevan acciones', () => {
  const nav = shellNavOf({ shell: { variant: 'HAMBURGER_SECTIONS', menu: [
    { label: 'Bookings', route: '/bookings', submenus: [
      { label: 'New reservation', route: '/bookings/newReservation' },
      { label: 'Quick access', route: '/bookings/quickAccess', display: 'cards', submenus: [
        { label: 'Floor plan', route: '/bookings/quickAccess/floorPlan', description: 'Rooms by status', icon: 'vaadin:building' },
        { label: 'Check in', route: '/bookings/quickAccess/checkIn', description: 'Sign', image: '/img/c.png' },
        { label: 'Billing', route: '/bookings/quickAccess/billing', description: 'Folios', submenus: [
          { label: 'Folio', route: '/bookings/quickAccess/billing/folio' },
        ] },
      ] },
    ] },
  ] } })
  const group = nav.menuTree[0].children.find((c) => c.label === 'Quick access')
  assert.ok(group.isCards && group.popupId && group.anchorId && group.popupId !== group.anchorId)
  // stable across projections (the launcher points at the popup by id)
  const again = shellNavOf({ shell: { variant: 'HAMBURGER_SECTIONS', menu: [{ label: 'Bookings', route: '/bookings', submenus: [
    { label: 'Quick access', route: '/bookings/quickAccess', display: 'cards', submenus: [{ label: 'X', route: '/bookings/quickAccess/x' }] }] }] } })
  assert.equal(again.menuTree[0].children[0].popupId, group.popupId)
  const [plan, checkIn, billing] = group.cards
  assert.deepEqual([plan.label, plan.description, plan.navigable, plan.hasIcon, plan.hasImage], ['Floor plan', 'Rooms by status', true, true, false])
  assert.ok(plan.iconClass.startsWith('oj-ux-ico'))
  assert.deepEqual([checkIn.hasImage, checkIn.image, checkIn.hasIcon], [true, '/img/c.png', false])
  assert.equal(billing.navigable, false)
  assert.deepEqual(billing.actions, [{ id: '/bookings/quickAccess/billing/folio', label: 'Folio' }])
  // a normal group is still a dropdown
  assert.equal(nav.menuTree[0].isCards, false)
  const shell = webApp('pages/shell-page.html')
  assert.match(shell, /\$current\.data\.hasChildren && !\$current\.data\.isCards/)
  assert.match(shell, /oj-popup :id="\[\[ \$current\.data\.popupId \]\]" class="mateu-card-popup"/)
  assert.ok(JSON.parse(webApp('pages/shell-page.json')).eventListeners.cardMenuToggle)
})

// ── P0 #1: Room Diary (PlanningBoard → oj-gantt) ──────────────────────────────────────────────

test('Room Diary real: filas con sus atributos, estancias con color, ★ VIP, resumen y fin pintado al día siguiente', () => {
  const reg = reduceContexts(empty(), fixture('room-diary'))
  const atom = hostContentOf(reg.contexts[HOST_ID], null, {}).flatMap((b) => flatAtoms(b.items)).find((a) => a.isPlanning)
  assert.ok(atom, 'el tape chart no se proyectó')
  // the resources, and a header row before each resource group (the floors)
  const resourceRows = atom.rows.filter((r) => !r.isGroup)
  assert.equal(resourceRows.length, 40)
  assert.ok(atom.rows[0].isGroup && atom.rows[0].tasks.length === 0, 'the first floor heads its rooms')
  assert.match(resourceRows[0].label, /^101 · STD · (CL|IP|DI|PU|OS|OO)$/)
  assert.deepEqual([atom.dndMove, atom.taskResizable], ['enabled', 'enabled'])
  assert.deepEqual([atom.moveActionId, atom.resizeActionId, atom.openActionId, atom.rangeSelectActionId],
    ['moveStay', 'resizeStay', 'openStay', 'newStay'])
  const block = fixture('room-diary').fragments[0].component
  const task = atom.rows.flatMap((r) => r.tasks).find((t) => t.label.startsWith('★'))
  assert.ok(task, 'ninguna estancia VIP marcada')
  assert.match(task.shortDesc, /VIP/)
  assert.ok(task.svgStyle && task.svgStyle.fill)
  void block
  // the end day (inclusive in Mateu) is painted up to the next day
  const m = { resources: [{ id: '101', label: '101' }], blocks: [{ id: 'b', resourceId: '101', start: '2026-10-12', end: '2026-10-13' }], from: '2026-10-11', to: '2026-10-24' }
  const one = planningAtomOf(m, 'x').rows[0].tasks[0]
  assert.deepEqual([one.start, one.end], ['2026-10-12T00:00:00', '2026-10-14T00:00:00'])
  assert.equal(planningAtomOf(m, 'x').end, '2026-10-25T00:00:00')
})

test('Planning/Gantt: degenerate dates never give oj-gantt a negative length', () => {
  // end BEFORE start → a single day at the start; missing / unparseable dates → not drawn; a
  // date-time keeps its day; an inverted from/to window is read the other way round
  const p = planningAtomOf({ from: '2026-10-07', to: '2026-10-01', resources: [{ id: 'r', label: 'R' }], blocks: [
    { id: 'inv', resourceId: 'r', start: '2026-10-05', end: '2026-10-03' },
    { id: 'noEnd', resourceId: 'r', start: '2026-10-02' },
    { id: 'bad', resourceId: 'r', start: 'soon', end: '2026-10-03' },
    { id: 'dt', resourceId: 'r', start: '2026-10-02T10:00:00', end: '2026-10-03T08:00:00Z' },
  ] }, 'x')
  assert.deepEqual([p.start, p.end], ['2026-10-01T00:00:00', '2026-10-08T00:00:00'])
  const tasks = Object.fromEntries(p.rows[0].tasks.map((t) => [t.id, [t.start, t.end]]))
  assert.deepEqual(tasks, {
    inv: ['2026-10-05T00:00:00', '2026-10-06T00:00:00'],
    dt: ['2026-10-02T00:00:00', '2026-10-04T00:00:00'],
  })
  // without a window the axis spans every drawn day, the inverted task's start included
  const g = ganttAtomOf({ tasks: [
    { id: 'a', title: 'A', start: '2026-10-01', end: '2026-10-02' },
    { id: 'b', title: 'B', start: '2026-10-12', end: '2026-10-03' },
    { id: 'c', title: 'C', start: '2026-10-04' },
    { id: 'd', title: 'D', start: '2026-01-31', end: '2026-01-31' },
  ] }, 'g')
  assert.deepEqual(g.rows.map((r) => r.id), ['a', 'b', 'd'])
  assert.deepEqual([g.start, g.end], ['2026-01-31T00:00:00', '2026-10-15T00:00:00']) // two days of air after the last bar
  for (const t of g.rows.flatMap((r) => r.tasks)) assert.ok(Date.parse(t.end) > Date.parse(t.start), t.id)
  for (const t of p.rows[0].tasks) assert.ok(Date.parse(t.end) > Date.parse(t.start), t.id)
  assert.ok(Date.parse(g.end) > Date.parse(g.start) && Date.parse(p.end) > Date.parse(p.start))
  // no tasks at all: an empty, still valid axis
  const none = ganttAtomOf({ tasks: [] }, 'n')
  assert.equal(none.rows.length, 0)
  assert.ok(Date.parse(none.end) > Date.parse(none.start))
  // the layout floor: below ~160px oj-gantt draws its own chrome with negative widths
  assert.match(webApp('resources/css/app.css'), /oj-gantt\.mateu-planning \{[^}]*min-width: 12rem/)
})

test('Room Diary: los eventos de oj-gantt se traducen a la acción de Mateu (días locales, fin inclusivo)', () => {
  const atom = planningAtomOf({ moveActionId: 'move', resizeActionId: 'resize', openActionId: 'open', rangeSelectActionId: 'range', resources: [], blocks: [] }, 'x')
  const local = (y, mo, d, h) => new Date(y, mo - 1, d, h).toISOString()
  // ojMove: start/end = new bounds (value = instant under the pointer, ignored); rounded to the day
  assert.deepEqual(planningActionOf(atom, 'move', {
    taskContexts: [{ data: { id: 'R1' } }], rowContext: { rowData: { id: '104' } },
    value: local(2026, 10, 16, 9), start: local(2026, 10, 13, 9), end: local(2026, 10, 19, 9) }),
  { actionId: 'move', parameters: { _blockId: 'R1', _resourceId: '104', _start: '2026-10-13', _end: '2026-10-18' } })
  assert.deepEqual(planningActionOf(atom, 'resize', {
    taskContexts: [{ data: { id: 'R2' }, rowData: { id: '102' } }], start: local(2026, 10, 15, 0), end: local(2026, 10, 21, 1) }),
  { actionId: 'resize', parameters: { _blockId: 'R2', _resourceId: '102', _start: '2026-10-15', _end: '2026-10-20' } })
  assert.deepEqual(planningActionOf(atom, 'open', { taskId: 'R3' }), { actionId: 'open', parameters: { _blockId: 'R3' } })
  // without the declared action, nothing
  assert.equal(planningActionOf(planningAtomOf({ resources: [], blocks: [] }, 'y'), 'move', { taskContexts: [{ data: { id: 'R1' } }] }), null)
})

test('Room Diary: el día bajo el puntero sale de las etiquetas reales del eje (zoom y scroll incluidos)', () => {
  const centers = [{ x: 240, index: 0 }, { x: 322, index: 1 }, { x: 404, index: 2 }]
  assert.equal(dayIndexAtX(240, centers), 0)
  assert.equal(dayIndexAtX(280, centers), 0)
  assert.equal(dayIndexAtX(285, centers), 1)
  assert.equal(dayIndexAtX(1060, centers), 10) // beyond the measured labels: extrapolates
  assert.equal(dayIndexAtX(10, []), null)
  const tpl = readFileSync(join(here, 'templates', 'atoms.html'), 'utf8')
  assert.match(tpl, /<oj-gantt class="mateu-planning/)
  assert.match(tpl, /row-axis\.rendered="on"/)
  // a phone gives the row labels (room · type · status) half the chart: at 30% they read "101 · …"
  for (const f of ['atoms.html', 'listing-body.html']) {
    assert.match(readFileSync(join(here, 'templates', f), 'utf8'), /row-axis\.max-width="\[\[ \$application\.variables\.mateuNarrow \? '50%' : '30%' \]\]"/, f)
  }
  const page = JSON.parse(webApp('flows/main/pages/main-start-page.json'))
  for (const l of ['planningMoved', 'planningResized', 'planningDblClick']) assert.ok(page.eventListeners[l], l)
  assert.ok(page.imports.components['oj-gantt'])
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installPlanningRange\(\)/)
})

test('Drawer: el subtítulo del wire llega a la proyección del overlay', () => {
  const reg = reduceContexts(empty(), { fragments: [{ targetComponentId: '', action: 'Add', component: { type: 'ClientSide', id: 'd1',
    metadata: { type: 'Drawer', headerTitle: 'New reservation', subtitle: 'Room 102 · 12 oct → 14 oct', content: { type: 'ClientSide', metadata: { type: 'Text', text: 'x' } } } } }] })
  const o = overlayOf(reg)
  assert.equal(o.title, 'New reservation')
  assert.equal(o.subtitle, 'Room 102 · 12 oct → 14 oct')
})

// ── P0 #7: listings (groups and totals, tones, columns, views, export) ───────────────────────

const memoryStorage = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v) } } }

test('folio real agrupado por código: filas de grupo con subtotales y el total al pie', () => {
  let reg = empty()
  for (const inc of fixture('folio-seq')) reg = reduceContexts(reg, inc)
  const l = listingOf(reg.contexts[HOST_ID])
  const groups = l.rows.filter((r) => r._group)
  assert.equal(groups.length, 4)
  // the heading sits in the FIRST drawn column (the group column `code` is not the first one) and
  // names the group column
  const first = l.columns[0].field ?? l.columns[0].id
  assert.match(groups[0][first], /^[^:]+: 1000 · Accommodation \(\d+\)$/, JSON.stringify(groups[0]))
  assert.ok(groups[0].amount, 'el grupo lleva el subtotal de amount')
  assert.equal(groups[0]._tone, 'group')
  assert.ok(l.hasTotals && l.totals.amount && l.totals.tax)
  assert.ok(l.columns.some((c) => c.footerTemplate === 'footerTotal'))
  // the group row goes BEFORE its own rows
  assert.ok(!l.rows[1]._group && groups[0][first].endsWith(': ' + l.rows[1].code + ' (' + groups[0][first].match(/\((\d+)\)$/)[1] + ')'))
})

test('a group of rows with no value (the server did not list it) counts its rows, not 0', () => {
  const md = { groupBy: 'status', columns: [{ metadata: { id: 'status' } }, { metadata: { id: 'n' } }] }
  const rows = [{ status: 'OPEN', n: 1 }, { status: null, n: 2 }, { n: 3 }]
  const heads = groupedRows(rows, md, { groups: [{ value: 'OPEN', count: 1, aggregates: {} }] }).filter((r) => r._group)
  assert.deepEqual(heads.map((r) => r.status), ['OPEN (1)', ' (2)'])
})

test('a group column that is not the first: the heading sits in the first drawn column and names it', () => {
  const md = { groupBy: 'currency', columns: [
    { metadata: { id: 'ref', label: 'Ref' } }, { metadata: { id: 'note', label: 'Note', line: 2 } },
    { metadata: { id: 'amount', label: 'Amount', aggregate: 'sum', dataType: 'money' } },
    { metadata: { id: 'currency', label: 'Currency' } }] }
  const rows = [{ ref: 'A', amount: 1, currency: 'EUR' }, { ref: 'B', amount: 2, currency: 'CZK' }]
  const heads = groupedRows(rows, md, { groups: [{ value: 'EUR', count: 1, aggregates: { amount: 1 } }, { value: 'CZK', count: 1, aggregates: {} }] })
    .filter((r) => r._group)
  assert.deepEqual(heads.map((r) => [r.ref, r.currency]), [['Currency: EUR (1)', ''], ['Currency: CZK (1)', '']])
  assert.ok(heads[0].amount && !heads[1].amount, 'the subtotal stays in its own column')
})

test('tonos de fila (@RowStatus): nombre, constante de enum o Status; y la plantilla los pinta', () => {
  assert.equal(rowToneOf({ t: 'warning' }, 't'), 'warning')
  assert.equal(rowToneOf({ t: 'ERROR' }, 't'), 'danger')
  assert.equal(rowToneOf({ t: { type: 'SUCCESS' } }, 't'), 'success')
  assert.equal(rowToneOf({ t: 'purple' }, 't'), null)
  assert.equal(rowToneOf({ t: 'warning' }, ''), null)
  const md = { rowStatusField: 'tone', columns: [{ metadata: { id: 'guest' } }] }
  const reg = reduceContexts(empty(), { fragments: [{ targetComponentId: '', action: 'Replace', state: {},
    data: { crud: { page: { content: [{ guest: 'A', tone: 'warning' }, { guest: 'B', tone: null }], totalElements: 2 } } },
    component: { type: 'ServerSide', id: 'x', children: [{ type: 'ClientSide', metadata: { type: 'Crud', ...md } }] } }] })
  const rows = listingOf(reg.contexts[HOST_ID]).rows
  assert.deepEqual(rows.map((r) => r._tone || null), ['warning', null])
  const css = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'resources', 'css', 'app.css'), 'utf8')
  assert.match(css, /#mateuTable tr\.mateu-row-tone-warning > td/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installRowTones\(\)/)
})

test('selector de columnas: ocultar y reordenar, mismas claves que el renderer web, técnicas intactas', () => {
  const cols = [{ field: '_select' }, { field: 'id', headerText: 'Id' }, { field: 'guest', headerText: 'Guest' }, { field: 'room', headerText: 'Room' }, { field: 'act', template: 'cellRowActions' }]
  const store = memoryStorage()
  let items = columnChooserOf(cols, null)
  assert.deepEqual(items.map((x) => x.id), ['id', 'guest', 'room'])
  items = moveChooserItem(moveChooserItem(items, 'guest', -1), 'room', -1)
  items = items.map((x) => (x.id === 'id' ? { ...x, visible: false } : x))
  writeColumnPrefs('/r', prefsFromChooser(items), store)
  assert.deepEqual(JSON.parse(store.getItem('mateu-column-prefs'))['/r'], { hidden: ['id'], order: ['guest', 'room', 'id'] })
  assert.deepEqual(applyColumnPrefs(cols, readColumnPrefs('/r', store)).map((c) => c.field), ['_select', 'guest', 'room', 'act'])
  writeColumnPrefs('/r', null, store)
  assert.equal(readColumnPrefs('/r', store), null)
})

test('vistas guardadas: mismo formato que el web, una por defecto, se aplican por la query', () => {
  const store = memoryStorage()
  saveView('/r', { name: 'Smiths', values: currentViewValues({ status: 'IN_HOUSE' }, 'Smith') }, store)
  saveView('/r', { name: 'VIP', values: { vip: true }, isDefault: true }, store)
  assert.deepEqual(listSavedViews('/r', store).map((v) => v.name), ['Smiths', 'VIP'])
  assert.equal(defaultView('/r', store).name, 'VIP')
  assert.equal(viewRouteOf('/r?x=1', { status: 'IN_HOUSE', searchText: 'Smith', empty: '' }), '/r?status=IN_HOUSE&searchText=Smith')
  assert.deepEqual(viewsMenuOf('/r', store).map((o) => o.label), ['Smiths', '★ VIP', 'Save current view…', 'Clear filters'])
  deleteView('/r', 'VIP', store)
  assert.equal(defaultView('/r', store), null)
  assert.equal(listingScope({ hash: '#/bookings/reservations?a=1', pathname: '/' }), '/bookings/reservations')
  assert.equal(listingScope({ hash: '', pathname: '/bookings/reservations' }), '/bookings/reservations')
})

test('listado: menú de vistas con refresh, diálogos de columnas/vista y vista por defecto al abrir', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /id="mateuColumnsDialog"/)
  assert.match(page, /id="mateuSaveViewDialog"/)
  assert.match(webApp('flows/main/pages/main-start-page-chains/listingViews.js'), /menu\.refresh\(\)/)
  assert.match(webApp('pages/shell-page-chains/onMateuNavigate.js'), /await bridge\.loadSavedViews\(bridge\.listingScope\(\)\)\)\.find\(\(v\) => v\.isDefault\)/)
  assert.match(webApp('flows/main/pages/main-start-page-chains/mateuRowClicked.js'), /row\._group/)
})

// ── #6 collapsible panels, foldout inside a tab, sticky header ───────────────────────────────
const ctext = (t) => node({ type: 'Text', text: t })
test('AccordionLayout y Details se aplanan en átomos isCollapsible; plegar es estado de cliente', () => {
  const acc = { type: 'ClientSide', id: 'acc1', metadata: { type: 'AccordionLayout' }, children: [
    node({ type: 'AccordionPanel', label: 'Stay details', active: true }, [ctext('stay body')]),
    node({ type: 'AccordionPanel', label: 'Guest profile' }, [ctext('profile body')]),
  ] }
  let atoms = atomsOf(acc)
  const heads = atoms.filter((a) => a.isCollapsible)
  assert.deepEqual(heads.map((h) => [h.title, h.expanded]), [['Stay details', true], ['Guest profile', false]])
  assert.ok(atoms.some((a) => a.text === 'stay body'))
  assert.ok(!atoms.some((a) => a.text === 'profile body'), 'un panel cerrado no pinta su contenido')
  setPanelExpanded(heads[1].collapsibleKey, true)
  atoms = atomsOf(acc)
  assert.ok(atoms.some((a) => a.text === 'profile body'), 'abrirlo re-proyecta sin servidor')
  assert.equal(panelExpanded(heads[1].collapsibleKey, false), true)
  setPanelExpanded(heads[1].collapsibleKey, false)
  const det = node({ type: 'Details', summary: ctext('Alerts (1)'), content: ctext('VIP arriving'), opened: false })
  const d = atomsOf(det)
  assert.equal(d[0].isCollapsible, true)
  assert.equal(d[0].title, 'Alerts (1)')
  assert.ok(!d.some((a) => a.text === 'VIP arriving'))
})

test('FoldoutLayout dentro de una pestaña: overview en su sitio y paneles plegables (open respetado)', () => {
  const foldout = { type: 'ClientSide', id: 'windows', metadata: { type: 'FoldoutLayout', panels: [
    { title: 'Window 1 · Guest', open: true }, { title: 'Window 2 · Cash', open: false }] }, children: [
    { ...ctext('Folio balance'), slot: 'overview' },
    { ...ctext('w1 charges'), slot: 'panel-0' },
    { ...ctext('w2 charges'), slot: 'panel-1' },
  ] }
  const tree = { type: 'ClientSide', id: '_tabs', metadata: { type: 'TabLayout' }, children: [
    node({ type: 'Tab', label: 'Overview' }, [ctext('ov')]),
    node({ type: 'Tab', label: 'Billing', active: true }, [foldout]),
  ] }
  const atoms = atomsOf(tree)
  assert.ok(atoms.some((a) => a.text === 'Folio balance'))
  assert.deepEqual(atoms.filter((a) => a.isCollapsible).map((a) => [a.title, a.expanded]),
    [['Window 1 · Guest', true], ['Window 2 · Cash', false]])
  assert.ok(atoms.some((a) => a.text === 'w1 charges'))
  assert.ok(!atoms.some((a) => a.text === 'w2 charges'))
})

test('re-proyecciones del host (pestaña, panel) quitan el EntityHeader que ya pinta la banda', () => {
  assert.match(webApp('flows/main/pages/main-start-page-chains/contentTabSelected.js'), /dropEntityHeader: !!bridge\.entityHeaderOf\(host\)/)
  // panelToggled / tilesReordered / uiValueChanged share poc/reproject.mjs
  for (const chain of ['panelToggled.js', 'tilesReordered.js', 'uiValueChanged.js']) {
    assert.match(webApp('flows/main/pages/main-start-page-chains/' + chain), /bridge\.reprojectedContentOf\(/, chain)
  }
  assert.match(readFileSync(join(here, 'reproject.mjs'), 'utf8'), /dropEntityHeader: !!entityHeaderOf\(host\)/)
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /oj-collapsible/)
  assert.match(page, /mateuPageHeader\.bandClass/)
  // the header projection (sticky business card with an EntityHeader) is poc/pageProjection.mjs
  assert.match(readFileSync(join(here, 'pageProjection.mjs'), 'utf8'), /mateu-sticky-header/)
  assert.match(webApp('pages/shell-page-chains/onMateuNavigate.js'), /bridge\.pageHeaderOf\(/)
})

test('cabecera fija: body.mateu-scrolled al dejar atrás la cabecera, y sólo cuando cambia', () => {
  const listeners = {}
  const classes = new Set()
  let toggles = 0
  const win = { scrollY: 0, addEventListener: (n, f) => { listeners[n] = f },
    document: { body: { classList: { toggle: (c, on) => { toggles++; on ? classes.add(c) : classes.delete(c) } } } } }
  installStickyHeader(win)
  installStickyHeader(win)
  win.scrollY = 100; listeners.scroll()
  assert.ok(classes.has('mateu-scrolled'))
  win.scrollY = 120; listeners.scroll()
  assert.equal(toggles, 1)
  win.scrollY = 0; listeners.scroll()
  assert.ok(!classes.has('mateu-scrolled'))
})

test('cabecera fija embebida: el scroll del contenido de <mateu-ui shell> cuenta; el de una tabla no', () => {
  const listeners = {}
  const classes = new Set()
  const win = { scrollY: 0, addEventListener: (n, f) => { listeners[n] = f },
    document: { body: { classList: { toggle: (c, on) => { on ? classes.add(c) : classes.delete(c) } } } } }
  installStickyHeader(win)
  const box = (cls, scrollTop) => ({ scrollTop, classList: { contains: (c) => c === cls } })
  listeners.scroll({ target: box('oj-table-scroller', 300) })
  assert.ok(!classes.has('mateu-scrolled'), 'a table scrolling inside the page is not the page')
  listeners.scroll({ target: box('mateu-embedded-scroller', 100) })
  assert.ok(classes.has('mateu-scrolled'))
  listeners.scroll({ target: box('mateu-embedded-scroller', 0) })
  assert.ok(!classes.has('mateu-scrolled'))
})

// ── #8 «I want to…» (ActionPanel) ────────────────────────────────────────────────────────────
const apItem = (label, extra = {}) => ({ label, actionId: 'iWantTo', parameters: { what: label }, populated: false, disabled: false, ...extra })
const apWire = {
  type: 'ActionPanel', label: 'I want to…', shortcut: 'ctrl+i', maxPerCategory: 3, hideUnpopulatedToggle: true,
  categories: [
    { title: 'Modify', actions: [apItem('Check out'), apItem('Routing'), apItem('Traces', { count: 2, populated: true }), apItem('Packages'), apItem('Alerts', { count: 30, populated: true })] },
    { title: 'Create', actions: [apItem('Copy')] },
    { title: 'Empty', actions: [] },
  ],
}
test('ActionPanel: poblados primero, corte en maxPerCategory con «Show more», 25+ y columnas vacías fuera', () => {
  const a = actionPanelAtomOf(apWire, 'iWantTo')
  assert.equal(a.isActionPanel, true)
  assert.equal(a.panelId, 'mateuActionPanel-iWantTo')
  assert.equal(a.shortcut, 'ctrl+i')
  assert.equal(a.title, 'I want to…  (Ctrl+I)')
  assert.equal(a.hideToggle, true)
  assert.deepEqual(a.categories.map((c) => c.title), ['Modify', 'Create'])
  const modify = a.categories[0]
  assert.deepEqual(modify.actions.map((x) => x.label), ['Traces (2)', 'Alerts (25+)', 'Check out', 'Routing', 'Packages'])
  assert.deepEqual(modify.actions.map((x) => x.itemClass.includes('mateu-ap-extra')), [false, false, false, true, true])
  assert.ok(modify.actions[0].itemClass.includes('mateu-ap-populated'))
  assert.ok(modify.actions[2].itemClass.includes('mateu-ap-unpopulated'))
  assert.equal(modify.hasMore, true)
  assert.equal(modify.moreLabel, 'Show more (2)')
  // what «Show more» hides is only empty ones → with «hide empty» it goes too
  assert.ok(modify.moreClass.includes('mateu-ap-unpopulated'))
  assert.ok(a.categories[1].columnClass.includes('mateu-ap-column-unpopulated'))
  assert.deepEqual(modify.actions[0].parameters, { what: 'Traces' })
  assert.equal(actionPanelAtomOf({ categories: [] }, '').label, 'I want to…')
})

test('ActionPanel: atajo por e.key o e.code (independiente del teclado) y sin modificadores de más', () => {
  assert.deepEqual(parseShortcut('Ctrl+Shift+I'), { ctrl: true, alt: false, shift: true, meta: false, key: 'i' })
  assert.equal(shortcutMatches('ctrl+i', { ctrlKey: true, key: 'i', code: 'KeyI' }), true)
  assert.equal(shortcutMatches('ctrl+i', { ctrlKey: true, key: '¡', code: 'KeyI' }), true)
  assert.equal(shortcutMatches('ctrl+i', { ctrlKey: true, shiftKey: true, key: 'I', code: 'KeyI' }), false)
  assert.equal(shortcutMatches('ctrl+i', { key: 'i', code: 'KeyI' }), false)
  assert.equal(shortcutMatches('alt+1', { altKey: true, key: '¡', code: 'Digit1' }), true)
  assert.equal(shortcutHintOf('ctrl+shift+i'), 'Ctrl+Shift+I')
})

test('ActionPanel: la plantilla usa oj-dialog + oj-switch de JET y el atajo se instala desde la shell', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /isActionPanel/)
  assert.match(page, /<oj-dialog :id="\[\[ \$current\.data\.panelId \]\]"/)
  assert.match(page, /oj-switch data-ap-hide="true"[^>]*label-edge="inside"/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installActionPanels\(\)/)
  const css = webApp('resources/css/app.css')
  assert.match(css, /\.mateu-ap-column:not\(\.mateu-ap-showall\) \.mateu-ap-extra \{ display: none; \}/)
})

// ── inline ActionPanel: the link cloud of a record page ─────────────────────────────────────
const lcWire = {
  type: 'ActionPanel', inline: true, columns: 4, label: 'Related', maxPerCategory: 2, hideUnpopulatedToggle: true,
  categories: [
    { title: 'Activity', actions: [apItem('Changes'), apItem('Notes', { count: 3, populated: true }), apItem('Tasks')] },
    { title: 'Billing', actions: [apItem('Payments', { populated: true }), apItem('Refunds', { disabled: true })] },
    { title: 'Archive', actions: [apItem('Old orders')] },
    { title: 'Nothing', actions: [] },
  ],
}
test('link cloud: a nav of category blocks, populated first with their count, the columns asked for, empty ones marked', () => {
  const a = linkCloudAtomOf(lcWire, 'related')
  assert.equal(a.isLinkCloud, true)
  assert.equal(a.isActionPanel, undefined)
  assert.equal(a.heading, 'Related')
  assert.equal(a.ariaLabel, 'Related')
  assert.equal(a.columnsStyle, '--mateu-link-cloud-columns: 4')
  assert.equal(a.hideToggle, true)
  assert.equal(a.hideLabel, 'Hide empty')
  assert.deepEqual(a.categories.map((c) => c.title), ['Activity', 'Billing', 'Archive'])
  const activity = a.categories[0]
  assert.deepEqual(activity.links.map((l) => [l.label, l.countText]), [['Notes', '3'], ['Changes', ''], ['Tasks', '']])
  assert.ok(activity.links[0].itemClass.includes('mateu-lc-populated'))
  assert.ok(activity.links[1].itemClass.includes('mateu-lc-empty'))
  assert.ok(activity.links[2].itemClass.includes('mateu-lc-extra'))
  assert.equal(activity.moreLabel, 'Show more (1)')
  assert.ok(activity.moreClass.includes('mateu-lc-empty'), 'what it hides is only empty: «Hide empty» hides it too')
  assert.equal(activity.headingId, 'mateuLinkCloud-related-h0')
  assert.equal(a.categories[1].links[1].disabled, true)
  assert.ok(a.categories[2].blockClass.includes('mateu-lc-block-empty'))
  // no label: no heading, a generic name; 3 columns by default
  const bare = linkCloudAtomOf({ inline: true, categories: [] }, '')
  assert.equal(bare.hasHeading, false)
  assert.equal(bare.hasHead, false)
  assert.equal(bare.ariaLabel, 'Related')
  assert.equal(bare.columnsStyle, '--mateu-link-cloud-columns: 3')
})

test('link cloud: its links are not drawn again as buttons of the page', () => {
  const button = { type: 'Button', label: 'Notes', actionId: 'notes' }
  const tree = { children: [{ metadata: { type: 'ActionPanel', ...lcWire } }, { metadata: button }] }
  assert.deepEqual(collectActions(tree), [button])
})

test('link cloud: the template is a nav with a heading per block, the links go out through blockAction', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /isLinkCloud/)
  assert.match(page, /<nav class="mateu-link-cloud[^"]*" :aria-label="\[\[ \$current\.data\.ariaLabel \]\]"/)
  assert.match(page, /<section :class="\[\[ cat\.data\.blockClass \]\]" :aria-labelledby="\[\[ cat\.data\.headingId \]\]">/)
  assert.match(page, /oj-switch data-lc-hide="true"/)
  const css = webApp('resources/css/app.css')
  assert.match(css, /\.mateu-lc-hide-empty \.mateu-lc-empty,/)
  assert.match(css, /--mateu-link-cloud-columns/)
})

// ── #10 MatrixGrid → oj-data-grid ────────────────────────────────────────────────────────────
const mxCell = (value, extra = {}) => ({ value, tone: null, link: false, ...extra })
const mxWire = {
  type: 'MatrixGrid', rowHeaderLabel: 'Room type', cellActionId: 'openDay', editActionId: 'setOverbooking',
  columns: [
    { id: '2026-10-17', label: 'Sat 17', group: 'Oct 2026', tone: 'neutral' },
    { id: '2026-10-31', label: 'Sat 31', group: 'Oct 2026', tone: null },
    { id: '2026-11-01', label: 'Sun 1', group: 'Nov 2026', tone: null },
  ],
  sections: [
    { id: 'house', title: 'House', collapsed: false, rows: [
      { id: 'available', label: 'Available', emphasis: true, editable: false,
        cells: [mxCell('12', { link: true }), mxCell('-1', { tone: 'danger', link: true }), mxCell('4')] }] },
    { id: 'controls', title: 'Controls', collapsed: true, rows: [
      { id: 'ob', label: 'Overbooking', emphasis: false, editable: true, cells: [mxCell('0'), mxCell('2'), mxCell('')] }] },
    { id: 'loose', title: null, collapsed: false, rows: [
      { id: 'note', label: 'Note', emphasis: false, editable: false, cells: [mxCell('a'), mxCell('b'), mxCell('c')] }] },
  ],
}
test('MatrixGrid: árbol de secciones (nodos §), columnas c0..cN, grupos de mes en dos niveles', () => {
  const spec = matrixSpecOf(mxWire, 'availability')
  assert.equal(spec.gridId, 'availability')
  assert.deepEqual(spec.columnKeys, ['c0', 'c1', 'c2'])
  assert.deepEqual(spec.data.map((r) => r.id), ['§house', '§controls', 'loose/note'])
  assert.deepEqual(spec.data[0].children.map((r) => r.id), ['house/available'])
  // the one that does not come collapsed is open; the collapsed one, closed
  assert.deepEqual(spec.expanded, ['§house'])
  assert.deepEqual(spec.columnHeaders, [
    { data: 'Oct 2026', children: [{ data: 'Sat 17' }, { data: 'Sat 31' }] },
    { data: 'Nov 2026', children: [{ data: 'Sun 1' }] },
  ])
  const available = spec.data[0].children[0]
  assert.equal(available.c1.v, '-1')
  assert.equal(available.c1.link, true)
  assert.match(available.c1.cls, /mateu-matrix-danger/)
  assert.match(available.c0.cls, /mateu-matrix-neutral/, 'el tono de la columna (fin de semana) tiñe la celda')
  assert.match(available.c0.cls, /mateu-matrix-emphasis/)
  assert.equal(available.c0.rowId, 'available')
  assert.equal(available.c0.columnId, '2026-10-17')
  const ob = spec.data[1].children[0]
  assert.equal(ob.c0.editable, true)
  assert.equal(available.c0.editable, false)
})

test('MatrixGrid: sin cellActionId no hay enlaces, sin editActionId no hay edición; sin grupos, cabecera plana', () => {
  const spec = matrixSpecOf({ ...mxWire, cellActionId: null, editActionId: null, columns: mxWire.columns.map((c) => ({ ...c, group: null })) }, 'g')
  assert.equal(spec.data[0].children[0].c0.link, false)
  assert.equal(spec.data[1].children[0].c0.editable, false)
  assert.deepEqual(spec.columnHeaders, ['Sat 17', 'Sat 31', 'Sun 1'])
})

test('MatrixGrid: plegar es estado de cliente que sobrevive a re-proyectar; clase y edición por celda', () => {
  setPanelExpanded(matrixSectionKey('availability', 'controls'), true)
  setPanelExpanded(matrixSectionKey('availability', 'house'), false)
  const a = matrixAtomOf(mxWire, 'availability')
  assert.deepEqual(a.spec.expanded, ['§controls'])
  setPanelExpanded(matrixSectionKey('availability', 'controls'), false)
  setPanelExpanded(matrixSectionKey('availability', 'house'), true)
  assert.equal(a.isMatrix, true)
  assert.equal(a.gridId, 'mateuMatrix-availability')
  assert.equal(typeof a.gridStyle, 'object', 'el :style de JET quiere un objeto')
  const ctx = (d) => ({ data: { data: d } })
  const cell = a.spec.data[0].children[0].c1
  assert.match(a.cellClassName(ctx(cell)), /mateu-matrix-danger/)
  assert.equal(a.cellEditable(ctx(cell)), 'disable')
  assert.equal(a.cellEditable(ctx(matrixAtomOf(mxWire, 'availability').spec.data[0].children[0].c0)), 'disable')
  assert.deepEqual(matrixCellParams('ob', '2026-10-17', '3'), { _rowId: 'ob', _columnId: '2026-10-17', _value: '3' })
  assert.equal(matrixEditChanged('0', '0'), false)
  assert.equal(matrixEditChanged('0', '3'), true)
})

test('MatrixGrid: la plantilla usa oj-data-grid con cell.editable/cell.class-name y la shell instala el comportamiento', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /<oj-data-grid class="mateu-matrix/)
  assert.match(page, /cell\.editable="\[\[ \$current\.data\.cellEditable \]\]"/)
  assert.match(page, /cell\.class-name="\[\[ \$current\.data\.cellClassName \]\]"/)
  assert.match(webApp('flows/main/pages/main-start-page.json'), /"oj-data-grid": \{\s*"path": "ojs\/ojdatagrid"/)
  const shell = webApp('pages/shell-page-chains/loadMateuShell.js')
  assert.match(shell, /bridge\.installMatrixGrids\(\)/)
  assert.match(shell, /bridge\.setMatrixActionSink\(runPageAction\)/)
  assert.match(webApp('resources/js/mateu-bridge.js'), /new RowDataGridProvider\.RowDataGridProvider\(flat/)
})

// ── wave 2: the MatrixGrid drawing contract on oj-data-grid ──────────────────────────────────
const mx2Wire = {
  type: 'MatrixGrid', rowHeaderLabel: 'Month', selection: 'rowRange', editMode: 'batch',
  selectionActionId: 'selected', selectionActions: [{ actionId: 'block', label: 'Block', icon: 'vaadin:lock' }],
  toneRules: [{ when: 'value < 0', tone: 'danger' }],
  legend: [{ label: 'Closed', tone: 'neutral', kind: 'fill' }, { label: 'Today', tone: 'info', kind: 'mark' }],
  rowFilter: true, attributeColumns: [{ id: 'code', label: 'Code' }],
  addColumnActionId: 'addDay',
  columns: [
    { id: 'd1', label: '1', past: true },
    { id: 'd2', label: '2', editor: { type: 'integer', min: 0, max: 9 } },
    { id: 'd3', label: '3' },
  ],
  sections: [
    { id: 'year', title: '2027', header: '3 blocked', collapsed: false, rows: [
      { id: 'jan', label: 'January', editable: true, attributes: { code: 'J1' },
        cells: [mxCell('1'), mxCell('2', { mark: 'info', icon: 'vaadin:lock', tooltip: 'Blocked' }), mxCell('-3')],
        children: [{ id: 'jan-a', label: 'Allotment A', editable: true, attributes: { code: 'A' },
          cells: [mxCell('4'), mxCell('5'), mxCell('6')] }] },
      { id: 'feb', label: 'February', editable: true, attributes: { code: 'F2' },
        cells: [mxCell('7'), mxCell('8'), mxCell('', { disabled: true })] },
    ] },
  ],
}

test('MatrixGrid wave 2: the cell look (fill, mark ring, icon, tooltip, disabled, past) and its accessible name', () => {
  const spec = matrixSpecOf(mx2Wire, 'year-grid')
  const jan = spec.data[0].children[0]
  assert.equal(spec.data[0].label, '2027 — 3 blocked', 'the section header text sits on the section line')
  assert.match(jan.c1.cls, /mateu-matrix-mark mateu-matrix-mark-info/)
  assert.equal(jan.c1.iconClass, 'oj-ux-ico-lock')
  assert.equal(jan.c1.tooltip, 'Blocked')
  assert.match(jan.c1.label, /^January, 2: 2, Blocked/)
  assert.match(jan.c0.cls, /mateu-matrix-past/)
  assert.equal(jan.c0.editable, false, 'a past column is not edited')
  assert.match(jan.c2.cls, /mateu-matrix-danger/, 'a tone rule colours the value')
  const feb = spec.data[0].children[1]
  assert.equal(feb.c2.disabled, true)
  assert.equal(feb.c2.v, '')
  assert.match(feb.c2.cls, /mateu-matrix-disabled/)
  // the sub-row, shaded, under its parent (expanded), with the attribute column as a row-header level
  assert.equal(jan.children[0].c0.child, true)
  assert.match(jan.children[0].c0.cls, /mateu-matrix-child/)
  assert.ok(spec.expanded.includes('year/jan'))
  assert.equal(jan.a0, 'J1')
  assert.deepEqual(spec.rowHeaderKeys, ['label', 'a0'])
  assert.deepEqual(spec.rowHeaderLabels, ['Month', 'Code'])
  // editors: the column's bounds
  assert.equal(jan.c1.numeric, true)
  assert.equal(jan.c1.min, 0)
  assert.equal(jan.c1.max, 9)
  assert.equal(jan.c2.numeric, false)
})

test('MatrixGrid wave 2: batch edits from state are shown changed; the selection is read back from state', () => {
  const state = { 'year-grid_edits': { jan: { d3: '-9' } }, 'year-grid_selection': [{ rowId: 'feb', columnIds: ['d1', 'd2'] }] }
  const a = matrixAtomOf(mx2Wire, 'year-grid', (x) => x, state)
  const jan = a.spec.data[0].children[0]
  assert.equal(jan.c2.v, '-9')
  assert.equal(jan.c2.original, '-3')
  assert.match(jan.c2.cls, /mateu-matrix-changed/)
  assert.match(jan.c2.label, /changed$/)
  assert.equal(a.editMode, 'batch')
  assert.equal(a.cellSelectionMode, 'multiple')
  assert.equal(a.selectionBarHidden, false)
  assert.equal(a.selectionCountText, '2 selected')
  // JET's ranges: one per contiguous run in a row, by display index and key
  assert.deepEqual(a.initialSelection, [{ startIndex: { row: 3, column: 0 }, endIndex: { row: 3, column: 1 },
    startKey: { row: 'year/feb', column: 'c0' }, endKey: { row: 'year/feb', column: 'c1' } }])
  assert.deepEqual(a.selectionActions.map((x) => [x.actionId, x.label, x.iconClass]), [['block', 'Block', 'oj-ux-ico-lock']])
  assert.deepEqual(a.spec.selectionActions, [{ actionId: 'block', parameters: null }])
  assert.equal(a.hasFilter, true)
  assert.equal(a.filterLabel, 'Filter rows')
  assert.equal(a.addColumnLabel, 'Add column')
  assert.deepEqual(a.legendItems.map((l) => l.swatchClass), ['mateu-matrix-swatch mateu-matrix-neutral',
    'mateu-matrix-swatch mateu-matrix-ring mateu-matrix-mark mateu-matrix-mark-info'])
  // no selection → the bar is hidden; selection none → no bar, JET's selection off
  assert.equal(matrixAtomOf(mx2Wire, 'year-grid').selectionBarHidden, true)
  const none = matrixAtomOf({ ...mx2Wire, selection: null }, 'g')
  assert.equal(none.cellSelectionMode, 'none')
  assert.equal(none.hasSelectionBar, false)
})

test('MatrixGrid wave 2: JET ranges → the model per mode (rowRange in reading order, disabled cells dropped)', () => {
  const spec = matrixSpecOf(mx2Wire, 'year-grid')
  const shown = matrixDisplayRows(spec.data, (k) => spec.expanded.includes(k))
  assert.deepEqual(shown.map((r) => r.key), ['§year', 'year/jan', 'year/jan/jan-a', 'year/feb'])
  const range = { startIndex: { row: 1, column: 2 }, endIndex: { row: 3, column: 2 },
    startKey: { row: 'year/jan', column: 'c2' }, endKey: { row: 'year/feb', column: 'c2' } }
  const keys = (cells) => [...cells].map((k) => k.replace('\u0000', ':')).sort((a, b) => a.localeCompare(b))
  assert.deepEqual(keys(matrixSelectionFromRanges(spec, shown, [range], 'range').cells), ['jan-a:d3', 'jan:d3'])
  assert.deepEqual(keys(matrixSelectionFromRanges(spec, shown, [range], 'rowRange').cells),
    ['feb:d1', 'feb:d2', 'jan-a:d1', 'jan-a:d2', 'jan-a:d3', 'jan:d3'])
  assert.deepEqual(keys(matrixSelectionFromRanges(spec, shown, [range], 'cell').cells), ['jan:d3'])
  // the filter keeps a row by label or attribute, with its parent section
  assert.deepEqual(matrixDisplayRows(matrixFilteredData(spec, 'f2'), () => true).map((r) => r.key), ['§year', 'year/feb'])
  assert.deepEqual(matrixDisplayRows(matrixFilteredData(spec, 'allot'), () => true).map((r) => r.key), ['§year', 'year/jan', 'year/jan/jan-a'])
  assert.equal(matrixFilteredData(spec, ''), spec.data)
})

test('MatrixGrid wave 2: the state entry lands in the owner; a selection never dirties, a batch edit follows the one rule', () => {
  const tracked = { confirmOnNavigationIfDirty: true }
  const reg = { contexts: { __root__: { state: {}, tree: tracked }, isle: { state: {}, tree: {} }, drawer: { state: {}, tree: tracked } }, stack: [] }
  let r = matrixStateWriteOf(reg, { key: 'g_selection', value: [{ rowId: 'a', columnIds: ['x'] }], dirty: false })
  assert.deepEqual(r.reg.contexts.__root__.state.g_selection, [{ rowId: 'a', columnIds: ['x'] }])
  assert.equal(r.pageDirty, false)
  r = matrixStateWriteOf(reg, { key: 'g_edits', value: { a: { x: '1' } }, dirty: true })
  assert.equal(r.pageDirty, true, 'the host tracks unsaved changes')
  r = matrixStateWriteOf(reg, { surfaceId: 'isle', key: 'g_edits', value: {}, dirty: true })
  assert.deepEqual(r.reg.contexts.isle.state, { g_edits: {} })
  assert.equal(r.pageDirty, false, 'an island that does not track them marks nothing')
  r = matrixStateWriteOf({ ...reg, stack: ['drawer'] }, { key: 'g_edits', value: { a: {} }, dirty: true })
  assert.equal(r.reg.contexts.drawer.dirty, true, 'a drawer keeps its own scope')
  assert.equal(r.pageDirty, false)
})

test('MatrixGrid wave 2: the template draws the bars, editors and legend; the shell wires the state chain', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /selection-mode\.cell="\[\[ \$current\.data\.cellSelectionMode \]\]"/)
  assert.match(page, /role="toolbar" :aria-label="\[\[ \$current\.data\.selectionBarLabel \]\]"/)
  assert.match(page, /data-mx-clear="true"/)
  assert.match(page, /<oj-input-number[^>]*min="\[\[ cell\.item\.data\.data\.min \]\]"/)
  assert.match(page, /data-mx-filter="true"/)
  assert.match(page, /class="mateu-matrix-legend" role="list"/)
  assert.match(page, /:aria-label="\[\[ cell\.item\.data\.data\.label \]\]"/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.setMatrixStateSink\(/)
  assert.match(webApp('flows/main/pages/main-start-page.json'), /"application:mateuMatrixState"[\s\S]*?"chain": "matrixStateChanged"/)
  assert.match(webApp('app-flow.json'), /"mateuMatrixState"/)
  assert.match(webApp('flows/main/pages/main-start-page-chains/matrixStateChanged.js'), /bridge\.matrixStateWriteOf\(/)
  assert.match(webApp('resources/js/mateu-bridge.js'), /rowHeader: spec\.rowHeaderKeys/)
  assert.match(webApp('resources/css/app.css'), /\.mateu-matrix \.mateu-matrix-mark-info \{ box-shadow: inset 0 0 0 2px/)
})

// ── #11 parity.md tells the truth ─────────────────────────────────────────────────────────────
test('parity-check: detecta tipos sin clasificar, promesas sin rama, ramas sin promesa y tabla rancia', () => {
  const coverage = { Text: { status: 'full' }, Kanban: { status: 'none' }, Chart: { status: 'partial', via: "findByType(panel, 'Chart')" } }
  const source = "if (t === 'Text') {} findByType(panel, 'Chart')"
  const ok = { wireTypes: ['Text', 'Kanban', 'Chart'], coverage, source, parity: '<!-- redwood-coverage:start -->\n' + coverageTable(coverage) + '\n<!-- redwood-coverage:end -->' }
  assert.deepEqual(coverageProblems(ok), [])
  assert.match(coverageProblems({ ...ok, wireTypes: [...ok.wireTypes, 'Map'] })[0], /Map is not classified/)
  assert.match(coverageProblems({ ...ok, wireTypes: ['Text', 'Kanban'] })[0], /lists Chart, which the wire does not have/)
  assert.match(coverageProblems({ ...ok, source: "findByType(panel, 'Chart')" }).join(), /Text is claimed full but the renderer has no t === 'Text'/)
  assert.match(coverageProblems({ ...ok, source: source + " t === 'Kanban'" }).join(), /Kanban is marked none but the renderer has/)
  assert.match(coverageProblems({ ...ok, parity: '<!-- redwood-coverage:start -->\nold\n<!-- redwood-coverage:end -->' }).join(), /stale/)
  // un tipo deprecado (registrado, nadie lo produce) no se exige ni es fantasma si está clasificado
  assert.deepEqual(coverageProblems({ ...ok, wireTypes: ['Text', 'Kanban'], deprecated: ['Chart'] }), [])
})

test('parity-check: los tipos salen del wire-schema.json, los deprecados aparte', () => {
  const repo = join(here, '..', '..', '..', '..', '..', '..')
  const { produced, deprecated } = wireTypesOf(readFileSync(join(repo, 'backend/shared/uidl/wire-schema.json'), 'utf8'))
  assert.ok(produced.length >= 114)
  assert.deepEqual([...deprecated].sort(), [])
})

// ── P1 #13 dashboard and charts on any page ──────────────────────────────────────────────────
test('dashboard real (/home/dashboard): KPIs en una banda a todo el ancho y paneles con su colSpan', () => {
  const reg = fixture('dashboard').reduce((r, inc) => reduceContexts(r, inc), empty())
  const blocks = hostContentOf(reg.contexts[HOST_ID], null, { title: 'Dashboard' })
  const kpis = blocks[0].items.find((a) => a.isScoreboard)
  assert.ok(kpis, 'la banda de KPIs')
  assert.deepEqual(kpis.metrics.map((x) => x.title), ['Arrivals today', 'In house', 'Departures today', 'Occupancy tonight'])
  assert.equal(kpis.metrics[1].actionId, 'openInHouse')
  assert.match(blocks[0].blockClass, /oj-md-12/)
  const panels = blocks.slice(1)
  assert.deepEqual(panels.map((b) => (b.blockClass.match(/oj-md-(\d+)/) || [])[1]), ['8', '4', '8', '4'])
  assert.ok(panels.every((b) => b.isCard && b.items.some((a) => a.isChart)))
  const charts = panels.map((b) => b.items.find((a) => a.isChart))
  assert.deepEqual(charts.map((c) => c.chartType), ['line', 'pie', 'bar', 'pie'])
  assert.equal(charts[1].innerRadius, 0.55, 'doughnut = tarta con hueco')
  assert.equal(charts[0].legend, 'on', 'dos series → leyenda')
})

test('Chart → items de oj-chart: varias series; en tarta cada etiqueta es una porción; polar y dispersión', () => {
  const m = { chartType: 'bar', chartData: { labels: ['STD', 'SUP'], datasets: [{ label: 'Room', data: [10, 20] }, { label: 'Extras', data: [1, 2] }] } }
  const a = chartAtomOf(m, 'Chart')
  assert.deepEqual(a.items.map((i) => [i.series, i.group, i.value]), [['Room', 'STD', 10], ['Room', 'SUP', 20], ['Extras', 'STD', 1], ['Extras', 'SUP', 2]])
  assert.deepEqual(a.items.map((i) => i._rowNumber), [0, 1, 2, 3], 'clave del ArrayDataProvider')
  const pie = chartAtomOf({ ...m, chartType: 'pie', chartData: { labels: ['a', 'b'], datasets: [{ label: 'X', data: [1, 3] }] } }, 'Chart')
  assert.deepEqual(pie.items.map((i) => [i.series, i.group]), [['a', 'X'], ['b', 'X']])
  assert.equal(chartAtomOf({ ...m, chartType: 'radar' }, 'Chart').coordinateSystem, 'polar')
  assert.equal(chartAtomOf({ ...m, chartType: 'scatter' }, 'Chart').lineType, 'none')
  const trend = chartAtomOf({ title: 'Occ', values: [1, 2], labels: ['d1', 'd2'], area: true }, 'TrendChart')
  assert.equal(trend.chartType, 'area')
  assert.equal(trend.title, 'Occ')
  assert.equal(typeof trend.chartStyle, 'object')
})

test('MetricCard: tendencia con flecha y color; ResponsiveGrid: pesos de pista y auto-colocación', () => {
  const k = metricOf({ title: 'Occ', value: 53, unit: '%', trend: 'down', trendLabel: '-4 pp vs LW', actionId: 'x' })
  assert.equal(k.value, '53')
  assert.equal(k.trendText, '▼ -4 pp vs LW')
  assert.match(k.trendClass, /mateu-trend-down/)
  // a label that is not a change ("vs LW" alone) is context: no arrow, no colour (3.4)
  assert.equal(metricOf({ title: 'Occ', value: 53, trend: 'down', trendLabel: 'vs LW' }).trendText, 'vs LW')
  // timeframe: under the value and inside the accessible text; blank is not painted
  assert.equal(k.timeframe, '')
  assert.equal(k.ariaLabel, 'Occ, 53 %, -4 pp vs LW')
  const t = metricOf({ title: 'Revenue', value: '12.4k', unit: '€', timeframe: ' Last 7 days ', trendLabel: '+8%', description: 'Gross' })
  assert.equal(t.timeframe, 'Last 7 days')
  assert.equal(t.ariaLabel, 'Revenue, 12.4k €, Last 7 days, +8%, Gross')
  assert.equal(metricOf({ title: 'R', value: 1, timeframe: '   ' }).timeframe, '')
  assert.deepEqual(gridTrackWeights('repeat(3, minmax(0, 1fr))'), [1, 1, 1])
  assert.deepEqual(gridTrackWeights('64fr 36fr'), [64, 36])
  assert.deepEqual(gridTrackWeights('62% 38%'), [62, 38], 'las zonas de @Zones viajan en %')
  assert.deepEqual(gridTrackWeights('repeat(auto-fill, minmax(16rem, 1fr))'), [], 'auto-fill: lo decide el ancho, se apila')
  assert.deepEqual(gridColClasses('64fr 36fr', [], 2).map((c) => c.match(/oj-md-(\d+)/)[1]), ['8', '4'])
  // span 2 + span 2 in 3 tracks: the second does not fit → new row
  assert.deepEqual(gridColClasses('1fr 1fr 1fr', [2, 2, 1], 3).map((c) => c.match(/oj-md-(\d+)/)[1]), ['8', '8', '4'])
  assert.equal(gridColClasses('1fr', [], 2), null)
  // the gutter after each column is the wire's gap (a zoned row of property lists: 2rem), 2x when none
  assert.ok(gridColClasses('34fr 22fr 22fr 22fr', [], 4, '2rem').every((c) => c.includes('oj-sm-padding-8x-end')))
  assert.ok(gridColClasses('64fr 36fr', [], 2).every((c) => c.includes('oj-sm-padding-2x-end')))
  // the regions of a slot template (@Aside: the form and its cost summary) keep 24px between them, side by side
  assert.ok(gridColClasses('1fr 20rem', [], 2, null, true).every((c) => c.includes('oj-md-padding-6x-end') && !c.includes('oj-sm-padding')))
  assert.ok(gridColClasses('1fr 20rem', [], 2, '2rem', true).every((c) => c.includes('oj-sm-padding-8x-end')))
  assert.ok(gridColClasses('64fr 36fr', [], 2, 'var(--x)').every((c) => c.includes('oj-sm-padding-2x-end')))
  assert.match(panelColClass(2, 3), /oj-md-8/)
})

test('grid tracks: a FIXED track weighs its length, not 1 like a 1fr (22rem 1fr split 50/50)', () => {
  const md = (t, n) => gridColClasses(t, [], n).map((c) => c.match(/oj-md-(\d+)/)[1])
  assert.deepEqual(md('22rem 1fr', 2), ['4', '8'], 'CollectionDetail: the list a third, the detail the rest')
  assert.deepEqual(md('1fr 22rem', 2), ['8', '4'], 'DataManagement: the table wide, the docked panel narrow')
  assert.deepEqual(md('35% 65%', 2), ['4', '8'], '@Zones of a crud detail')
  assert.deepEqual(md('minmax(0, 2fr) 320px', 2), ['9', '3'])
  // the edges are rounded, not each share: a full row adds up to 12 (3 + 5 + 5 wrapped the last)
  assert.deepEqual(md('300px 1fr 1fr', 3), ['3', '5', '4'])
  assert.deepEqual(md('1fr 1fr 1fr 1fr 1fr', 5).reduce((a, b) => a + Number(b), 0), 12)
  // only flexible or only percentages: their own numbers, as before
  assert.deepEqual(gridTrackWeights('auto 1fr'), [1, 1])
  assert.deepEqual(gridTrackWeights('repeat(2, 10rem) 1fr'), [160, 160, 880])
})

// ── P1 #12 calendar: month, week, day, list; cells per date; dates that act ──────────────────
const calWire = {
  type: 'Calendar', month: '2026-10-28', view: 'month', views: ['month', 'week', 'day', 'list'], dayActionId: 'openCalendarDay',
  days: [{ date: '2026-10-30', label: 'Avail 3', tone: 'danger' }],
  events: [
    { id: 'conv', title: 'Convention', date: '2026-10-29', endDate: '2026-10-31', startTime: '09:00', endTime: '18:00', color: '#2c6e8f', actionId: 'openCalendarEvent' },
    { id: 'gala', title: 'Gala', date: '2026-11-01', startTime: '20:00' },
    { id: 'early', title: 'Breakfast', date: '2026-10-30', startTime: '07:30' },
  ],
}
test('calendario: periodos por vista y eventos de varios días en cada día, por hora', () => {
  assert.deepEqual(calPeriod('week', '2026-10-28'), { from: '2026-10-26', to: '2026-11-01' })
  assert.deepEqual(calPeriod('list', '2026-02-10'), { from: '2026-02-01', to: '2026-02-28' })
  assert.equal(calAddDays('2026-03-29', 1), '2026-03-30', 'sin saltos de horario de verano')
  assert.deepEqual(calEventsOn(calWire.events, '2026-10-30').map((e) => e.id), ['early', 'conv'])
})

test('calendario: el átomo trae las cuatro vistas precomputadas, celdas con etiqueta y tono, y chips', () => {
  const a = calendarAtomOf(calWire, 'cal', '2026-10-28')
  assert.equal(a.isCalendar, true)
  assert.equal(a.view, 'month')
  assert.equal(a.hasSwitcher, true)
  assert.deepEqual(a.viewOptions.map((o) => o.label), ['Month', 'Week', 'Day', 'List'])
  assert.equal(a.monthCells.length % 7, 0)
  assert.equal(a.monthCells.filter((c) => c.blank).length, 3 + 1, 'octubre 2026: empieza en jueves y acaba en sábado')
  const d30 = a.monthCells.find((c) => c.date === '2026-10-30')
  assert.equal(d30.label, 'Avail 3')
  assert.match(d30.cls, /mateu-cal-danger/)
  assert.match(d30.cls, /mateu-cal-clickable/)
  assert.deepEqual(d30.events.map((e) => e.title), ['Breakfast', 'Convention'])
  assert.equal(d30.ariaLabel, 'Friday, October 30, Avail 3, 2 events')
  assert.deepEqual(a.weekHeads, ['Mon 26', 'Tue 27', 'Wed 28', 'Thu 29', 'Fri 30', 'Sat 31', 'Sun 1'])
  assert.equal(a.weekCells[3].events[0].text, '09:00–18:00 Convention')
  assert.deepEqual(a.weekCells[3].events[0].style, { backgroundColor: 'color-mix(in srgb, #2c6e8f 18%, transparent)' }, ':style de JET: objeto')
  assert.equal(a.weekCells[3].events[0].clickable, 'true')
  assert.equal(a.dayHead, 'Wednesday, October 28')
  assert.deepEqual(a.agenda.map((d) => d.date), ['2026-10-29', '2026-10-30', '2026-10-31'])
  assert.equal(a.titles.week, 'Oct 26 – Nov 1, 2026')
  assert.match(a.monthCells.find((c) => c.date === '2026-10-28').cls, /mateu-cal-today/)
})

test('calendario: la plantilla pinta las vistas por data-cal-shown, con oj-buttonset-one, y la shell lo instala', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /<oj-buttonset-one data-cal-switch="true"/)
  assert.match(page, /:data-cal-shown="\[\[ \$current\.data\.view \]\]"/)
  assert.match(webApp('flows/main/pages/main-start-page.json'), /"oj-buttonset-one": \{\s*"path": "ojs\/ojbutton"/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installCalendars\(\)/)
  assert.match(webApp('resources/css/app.css'), /\.mateu-cal\[data-cal-shown="week"\] \.mateu-cal-view\[data-for="week"\]/)
})

// ── Spectra #13: the calendar is oj-sp-calendar, fed locally ───────────────────────────────────
test('calendario Spectra: colores a las seis claves de Redwood, eventos en hora LOCAL, días y acciones', () => {
  assert.equal(spColorKeyOf('#c74634'), 'rose')
  assert.equal(spColorKeyOf('#2e7d32'), 'pine')
  assert.equal(spColorKeyOf('#b8860b'), 'sienna')
  assert.equal(spColorKeyOf('#3b82f6'), 'blue')
  assert.equal(spColorKeyOf('#777'), 'teal', 'gris → la clave por defecto de Spectra')
  assert.equal(spColorKeyOf('nope'), 'teal')
  const spec = spCalendarSpecOf(calWire, null, '2026-10-28')
  const conv = spec.events.find((e) => e.id === 'conv')
  assert.deepEqual(conv, { id: 'conv', eventTitle: 'Convention', start: '2026-10-29T09:00', end: '2026-10-31T18:00', allDay: false, calendarProvider: 'teal' })
  assert.deepEqual(spCalendarSpecOf({ events: [{ id: 'a', title: 'A', date: '2026-10-02' }] }).events[0],
    { id: 'a', eventTitle: 'A', start: '2026-10-02T00:00:00', end: '2026-10-02T23:59:59', allDay: true, calendarProvider: 'teal' }, 'todo el día, sin Z')
  assert.deepEqual(spec.providers, [{ name: 'teal', color: 'teal', displayName: '' }])
  assert.deepEqual(spec.actions, { conv: { actionId: 'openCalendarEvent', id: 'conv', title: 'Convention', date: '2026-10-29' } }, 'sólo los eventos con acción')
  assert.deepEqual(spec.days, { '2026-10-30': { tone: 'danger', label: 'Avail 3' } })
  assert.equal(spec.dayActionId, 'openCalendarDay')
  assert.equal(spec.focusDate, '2026-10-28T12:00:00')
  assert.deepEqual([spec.displayOptions.monthView, spec.displayOptions.weekView, spec.displayOptions.dayView, spec.displayOptions.listView], ['on', 'on', 'on', 'on'])
  assert.equal(spec.displayOptions.createEvent, 'off')
  assert.equal(spec.nav, null)
  const onlyMonth = spCalendarSpecOf({ month: '2026-10-01', events: [] })
  assert.deepEqual([onlyMonth.displayOptions.weekView, onlyMonth.displayOptions.listView], ['off', 'off'])
  assert.equal(JSON.parse(calendarAtomOf(calWire, 'cal', '2026-10-28').spSpec).events.length, 3, 'el átomo lleva la spec')
})

const calPageToolbar = node({ type: 'HorizontalLayout' }, [
  node({ type: 'Button', label: '‹', actionId: 'previousCalendarMonth' }),
  node({ type: 'Button', label: 'Hoy', actionId: 'goCalendarToday' }),
  node({ type: 'Button', label: '›', actionId: 'nextCalendarMonth' }),
  node({ type: 'Button', label: 'Month', actionId: 'switchCalendarView', parameters: { _view: 'month' } }),
  node({ type: 'Button', label: 'Week', actionId: 'switchCalendarView', parameters: { _view: 'week' } }),
  node({ type: 'Button', label: '+ Create', actionId: 'createCalendarEvent' }),
])
test('calendario Spectra: la barra de un CalendarPage pasa a la barra de oj-sp-calendar (y no se pinta dos veces)', () => {
  const page = node({ type: 'VerticalLayout' }, [calPageToolbar, node({ type: 'Calendar', month: '2026-07-01', events: [] }), node({ type: 'Button', label: 'Print', actionId: 'print' })])
  assert.deepEqual(actionsOf(page).map((b) => b.actionId), ['print'], 'the page has only its own buttons')
  const nav = calendarPageToolbarOf(calPageToolbar)
  assert.equal(nav.prev, 'previousCalendarMonth')
  assert.equal(nav.today, 'goCalendarToday')
  assert.deepEqual(nav.views, ['month', 'week'])
  assert.equal(nav.createLabel, 'Create')
  assert.equal(calendarPageToolbarOf(node({ type: 'HorizontalLayout' }, [node({ type: 'Button', label: 'x', actionId: 'save' })])), null)
  const spec = spCalendarSpecOf({ month: '2026-10-28', view: 'week', events: [] }, nav)
  assert.deepEqual([spec.displayOptions.monthView, spec.displayOptions.weekView, spec.displayOptions.dayView], ['on', 'on', 'off'])
  assert.equal(spec.displayOptions.createEvent, 'on')
  assert.equal(spec.displayOptions.createEventLabel, 'Create')
  const items = atomsOf(node({ type: 'Page' }, [node({ type: 'VerticalLayout' }, [calPageToolbar, node({ type: 'Calendar', month: '2026-10-28', view: 'month', events: [] })])]))
  const cal = items.find((a) => a.isCalendar)
  assert.ok(cal, 'hay calendario')
  assert.equal(items.filter((a) => a.isButtons || a.isRow).length, 0, 'la barra no se pinta aparte')
  assert.equal(JSON.parse(cal.spSpec).nav.next, 'nextCalendarMonth')
  assert.deepEqual(cal.navButtons.map((b) => b.label), ['‹', 'Hoy', '›', 'Month', 'Week', '+ Create'], 'la rejilla de reserva conserva la barra')
})

test('calendario: sus textos siguen al idioma de la UI (Intl para días y meses, el catálogo para el resto)', () => {
  const en = calendarAtomOf({ ...calWire, month: '2026-11-02', views: ['month', 'week', 'day', 'list'] }, 'cal', '2026-11-02', null, 'en-US')
  assert.deepEqual(en.dows, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  assert.deepEqual(en.titles, { month: 'November 2026', week: 'Nov 2 – Nov 8, 2026', day: 'Monday, November 2, 2026', list: 'November 2026', year: '2026', rolling: 'Nov 2 – Dec 1, 2026', past: 'Oct 4 – Nov 2, 2026' })
  assert.equal(en.weekHeads[0], 'Mon 2')
  assert.deepEqual(en.viewOptions.map((o) => o.label), ['Month', 'Week', 'Day', 'List'])
  setChromeLanguage('es')
  try {
    const es = calendarAtomOf({ ...calWire, month: '2026-11-02', views: ['month', 'week', 'day', 'list'] }, 'cal', '2026-11-02', null, 'es-ES')
    assert.deepEqual(es.dows, ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'])
    assert.equal(es.titles.month, 'noviembre de 2026')
    assert.equal(es.dayHead, 'lunes, 2 de noviembre')
    assert.equal(es.weekHeads[6], 'dom 8')
    assert.deepEqual(es.viewOptions.map((o) => o.label), ['Mes', 'Semana', 'Día', 'Lista'])
    const busy = calendarAtomOf(calWire, 'cal', '2026-10-28', null, 'es-ES').monthCells.find((c) => c.date === '2026-10-30')
    assert.match(busy.ariaLabel, /^viernes, 30 de octubre, .*\d eventos?$/)
    // CalendarPage's toolbar: the labels the app's Translator left in English are drawn in Spanish;
    // one it translated stays as it came
    const nav = calendarPageToolbarOf(node({ type: 'HorizontalLayout' }, [
      node({ type: 'Button', label: '‹', actionId: 'previousCalendarMonth' }),
      node({ type: 'Button', label: 'Today', actionId: 'goCalendarToday' }),
      node({ type: 'Button', label: '›', actionId: 'nextCalendarMonth' }),
      node({ type: 'Button', label: 'Month', actionId: 'switchCalendarView', parameters: { _view: 'month' } }),
      node({ type: 'Button', label: 'Setmana', actionId: 'switchCalendarView', parameters: { _view: 'week' } }),
      node({ type: 'Button', label: '+ Create', actionId: 'createCalendarEvent' }),
    ]))
    assert.deepEqual(nav.buttons.map((b) => b.label), ['‹', 'Hoy', '›', 'Mes', 'Setmana', '+ Crear'])
    assert.equal(nav.createLabel, 'Crear')
    assert.equal(calendarAtomOf(calWire, 'cal', '2026-10-28', null, 'not a locale!').titles.month, 'October 2026', 'a malformed locale falls back to en-US')
  } finally {
    setChromeLanguage('')
  }
})

test('calendario Spectra: navegar en su barra = la acción de página (‹ › Hoy, vista); un salto sin acción → null', () => {
  const nav = calendarPageToolbarOf(calPageToolbar)
  assert.deepEqual(spNavActionOf(nav, 'month', '2026-10-28', '2026-11-01', '2026-10-28'), { kind: 'action', actionId: 'nextCalendarMonth' })
  assert.deepEqual(spNavActionOf(nav, 'month', '2026-10-28', '2026-09-01', '2026-10-28'), { kind: 'action', actionId: 'previousCalendarMonth' })
  assert.deepEqual(spNavActionOf(nav, 'month', '2026-10-28', '2026-10-05', '2026-10-28'), { kind: 'same' })
  assert.deepEqual(spNavActionOf(nav, 'week', '2026-10-28', '2026-11-04', '2026-10-28'), { kind: 'action', actionId: 'nextCalendarMonth' })
  assert.deepEqual(spNavActionOf(nav, 'month', '2027-03-10', '2026-10-24', '2026-10-24'), { kind: 'action', actionId: 'goCalendarToday' })
  assert.equal(spNavActionOf(nav, 'month', '2026-10-28', '2027-05-01', '2026-10-28'), null, 'el selector de fecha del título no tiene acción en el wire')
  assert.equal(spNavActionOf(null, 'month', '2026-10-28', '2026-11-01'), null)
  // a backend that advertises goCalendarToDate (3.0-beta.13+): the title's date picker jumps there
  const jumping = calendarPageToolbarOf(calPageToolbar, ['openCalendarEvent', 'goCalendarToDate'])
  assert.equal(nav.goTo, '', 'an older backend: no date jump')
  assert.equal(jumping.goTo, 'goCalendarToDate')
  assert.deepEqual(spNavActionOf(jumping, 'month', '2026-10-28', '2027-05-01', '2026-10-28'),
    { kind: 'action', actionId: 'goCalendarToDate', params: { _date: '2027-05-01' } })
  // the neighbours still use their own actions
  assert.deepEqual(spNavActionOf(jumping, 'month', '2026-10-28', '2026-11-01', '2026-10-28'), { kind: 'action', actionId: 'nextCalendarMonth' })
})

// ── 3.4: year, rolling and past views ───────────────────────────────────────────────────────
const calViewsWire = {
  type: 'Calendar', month: '2026-03-18', view: 'year', views: ['month', 'day', 'year', 'rolling', 'past'], rollingDays: 30, pastDays: 14,
  dayActionId: 'openCalendarDay',
  days: [{ date: '2026-03-20', label: 'Full', tone: 'danger' }],
  events: [1, 2, 3, 4, 5].map((i) => ({ id: 'e' + i, title: 'Order ' + i, date: '2026-03-20', startTime: '0' + i + ':00' }))
    .concat([{ id: 'x', title: 'Stock count', date: '2026-04-16' }]),
}
test('calendar 3.4: periods of the year / rolling / past views (rollingDays / pastDays, absent → 30)', () => {
  assert.deepEqual(calPeriod('year', '2026-03-18'), { from: '2026-01-01', to: '2026-12-31' })
  assert.deepEqual(calPeriod('rolling', '2026-03-18'), { from: '2026-03-18', to: '2026-04-16' }, '30 days from the anchor')
  assert.deepEqual(calPeriod('rolling', '2026-03-18', { rollingDays: 7 }), { from: '2026-03-18', to: '2026-03-24' })
  assert.deepEqual(calPeriod('past', '2026-03-18', { pastDays: 14 }), { from: '2026-03-05', to: '2026-03-18' })
  assert.deepEqual(calPeriod('past', '2026-03-18', { pastDays: 0 }), { from: '2026-02-17', to: '2026-03-18' }, 'not positive → 30')
})

test('calendar 3.4: the year view — 12 mini-months Monday first, tone tint, event marker, today, drill-down', () => {
  const a = calendarAtomOf(calViewsWire, 'cal', '2026-03-18', null, 'en-US')
  assert.equal(a.view, 'year')
  assert.equal(a.titles.year, '2026')
  assert.equal(a.yearMonths.length, 12)
  const march = a.yearMonths[2]
  assert.equal(march.name, 'March')
  assert.deepEqual(march.dows, ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
  assert.equal(march.cells.filter((c) => c.blank).length, 6, 'March 2026 starts on a Sunday')
  assert.equal(march.cells.filter((c) => !c.blank).length, 31)
  assert.equal(march.drill, 'month', 'the month name drills to the month')
  assert.equal(march.month, '2026-03-01')
  const d20 = march.cells.find((c) => c.date === '2026-03-20')
  assert.match(d20.cls, /mateu-cal-danger/)
  assert.match(d20.cls, /mateu-cal-ymd-busy/)
  assert.equal(d20.title, 'Friday, March 20, Full, 5 events')
  assert.equal(d20.drill, 'day')
  assert.equal(d20.role, 'button')
  assert.match(march.cells.find((c) => c.date === '2026-03-18').cls, /mateu-cal-today/)
  assert.doesNotMatch(march.cells.find((c) => c.date === '2026-03-19').cls, /busy|today|danger/)
  // a calendar with neither day nor month declared (and no viewActionId) has nothing to drill to
  const flat = calendarAtomOf({ ...calViewsWire, views: ['year', 'rolling'] }, 'cal', '2026-03-18', null, 'en-US')
  assert.equal(flat.yearMonths[2].drill, '')
  assert.equal(flat.yearMonths[2].cells[10].drill, '')
  assert.equal(flat.yearMonths[2].cells[10].role, null)
  assert.doesNotMatch(flat.yearMonths[2].cells[10].cls, /clickable/)
  assert.equal(flat.localModel, '', 'nothing to re-anchor')
})

test('calendar 3.4: rolling / past — a 7-column strip from the first date, 3 entries then "+N more"', () => {
  const a = calendarAtomOf({ ...calViewsWire, view: 'rolling' }, 'cal', '2026-03-18', null, 'en-US')
  assert.equal(a.titles.rolling, 'Mar 18 – Apr 16, 2026')
  assert.equal(a.titles.past, 'Mar 5 – Mar 18, 2026')
  assert.equal(a.rollingCells.length, 30)
  assert.equal(a.pastCells.length, 14)
  assert.equal(a.rollingCells[0].head, 'Wed 18 Mar', 'starts at the anchor (not Monday), month on the first cell')
  assert.equal(a.rollingCells[1].head, 'Thu 19')
  assert.equal(a.rollingCells[14].head, 'Wed 1 Apr', 'and on the 1st of a month')
  const busy = a.rollingCells[2]
  assert.equal(busy.date, '2026-03-20')
  assert.deepEqual(busy.events.map((e) => e.text), ['01:00 Order 1', '02:00 Order 2', '03:00 Order 3'])
  assert.equal(busy.hasMore, true)
  assert.equal(busy.moreText, '+2 more')
  assert.equal(busy.moreTitle, 'Order 4\nOrder 5', 'the hidden titles')
  assert.equal(busy.moreDrill, 'day')
  assert.equal(busy.label, 'Full')
  assert.match(busy.cls, /mateu-cal-danger/)
  assert.match(busy.cls, /mateu-cal-clickable/, 'the cell fires dayActionId as in month/week')
  assert.equal(a.rollingCells[1].hasMore, false)
  assert.match(a.rollingCells[0].cls, /mateu-cal-today/)
  assert.equal(a.rollingCells[29].events[0].title, 'Stock count')
  assert.equal(a.pastCells[13].date, '2026-03-18')
  assert.equal(a.pastCells[0].head, 'Thu 5 Mar')
})

test('calendar 3.4: the drill rule — viewActionId → the server; else the declared view; day → month; else none', () => {
  assert.deepEqual(calDrillOf({ viewActionId: 'switchCalendarView', views: [] }, 'day'), { kind: 'action', view: 'day' })
  assert.deepEqual(calDrillOf({ views: ['year', 'day'] }, 'day'), { kind: 'local', view: 'day' })
  assert.deepEqual(calDrillOf({ views: ['year', 'month'] }, 'day'), { kind: 'local', view: 'month' })
  assert.deepEqual(calDrillOf({ views: ['year', 'month'] }, 'month'), { kind: 'local', view: 'month' })
  assert.equal(calDrillOf({ views: ['year', 'day'] }, 'month'), null)
  assert.equal(calDrillOf({ views: ['year', 'rolling'] }, 'day'), null)
  assert.equal(calDrillOf({ views: ['year'] }, 'week'), null)
  // the atom carries the action (server-side drill) or, for a local one, the model to re-anchor from
  const served = calendarAtomOf({ ...calViewsWire, viewActionId: 'switchCalendarView' }, 'cal', '2026-03-18', null, 'en-US')
  assert.equal(served.viewActionId, 'switchCalendarView')
  assert.equal(served.localModel, '')
  const local = calendarAtomOf(calViewsWire, 'cal', '2026-03-18', null, 'en-US')
  assert.equal(local.viewActionId, '')
  assert.equal(JSON.parse(local.localModel).month, '2026-03-18')
  // Spectra draws month/week/day/list only: a calendar with the new views keeps the drawn grid
  assert.equal(local.spSpec, '')
  assert.notEqual(calendarAtomOf(calWire, 'cal', '2026-10-28').spSpec, '')
})

test('calendar 3.4: switcher and CalendarPage toolbar labels for year / rolling / past, in every language', () => {
  const a = calendarAtomOf(calViewsWire, 'cal', '2026-03-18', null, 'en-US')
  assert.deepEqual(a.viewOptions.map((o) => o.label), ['Month', 'Day', 'Year', 'Next 30 days', 'Past 14 days'])
  assert.equal(calViewLabel('rolling'), 'Next 30 days', 'absent → 30')
  assert.equal(calBuiltInLabel('switchCalendarView', { _view: 'year' }, 'Year'), 'Year')
  assert.equal(calBuiltInLabel('switchCalendarView', { _view: 'rolling' }, 'Next 7 days'), 'Next 7 days')
  const toolbar = node({ type: 'HorizontalLayout' }, [
    node({ type: 'Button', label: '‹', actionId: 'previousCalendarMonth' }),
    node({ type: 'Button', label: '›', actionId: 'nextCalendarMonth' }),
    node({ type: 'Button', label: 'Month', actionId: 'switchCalendarView', parameters: { _view: 'month' } }),
    node({ type: 'Button', label: 'Year', actionId: 'switchCalendarView', parameters: { _view: 'year' } }),
    node({ type: 'Button', label: 'Next 7 days', actionId: 'switchCalendarView', parameters: { _view: 'rolling' } }),
    node({ type: 'Button', label: 'Past 14 days', actionId: 'switchCalendarView', parameters: { _view: 'past' } }),
  ])
  const expected = {
    es: ['Mes', 'Año', 'Próximos 7 días', 'Últimos 14 días', '+3 más'],
    fr: ['Mois', 'Année', '7 prochains jours', '14 derniers jours', '+3 de plus'],
    de: ['Monat', 'Jahr', 'Nächste 7 Tage', 'Letzte 14 Tage', '+3 weitere'],
    pt: ['Mês', 'Ano', 'Próximos 7 dias', 'Últimos 14 dias', '+3 mais'],
    it: ['Mese', 'Anno', 'Prossimi 7 giorni', 'Ultimi 14 giorni', '+3 altri'],
  }
  for (const [lang, words] of Object.entries(expected)) {
    setChromeLanguage(lang)
    try {
      const nav = calendarPageToolbarOf(toolbar)
      assert.ok(nav, 'the new views fold into the calendar like the others')
      assert.deepEqual(nav.views, ['month', 'year', 'rolling', 'past'])
      assert.deepEqual(nav.buttons.slice(2).map((b) => b.label), words.slice(0, 4), lang)
      assert.equal(chromeText('calendarMore', { count: 3 }), words[4], lang)
      assert.equal(calBuiltInLabel('switchCalendarView', { _view: 'rolling' }, 'Prochainement'), 'Prochainement', 'a translated label stays')
    } finally {
      setChromeLanguage('')
    }
  }
  // with a CalendarPage toolbar that offers the new views, Spectra is not mounted (it cannot draw them)
  const nav = calendarPageToolbarOf(toolbar)
  assert.equal(calendarAtomOf({ month: '2026-03-18', view: 'month', events: [] }, 'cal', '2026-03-18', nav).spSpec, '')
})

test('calendar 3.4: the templates paint the year / rolling / past views, with drill-down attributes; CSS shows them', () => {
  for (const f of ['atoms.html', 'listing-body.html']) {
    const tpl = readFileSync(join(here, 'templates', f), 'utf8')
    for (const v of ['year', 'rolling', 'past']) {
      assert.match(tpl, new RegExp('mateu-cal-title" data-for="' + v + '"><oj-bind-text value="\\[\\[ \\$current\\.data\\.titles\\.' + v), f + ' ' + v)
      assert.match(tpl, new RegExp('class="mateu-cal-view[^"]*" data-for="' + v + '"'), f + ' ' + v)
    }
    assert.match(tpl, /:data-cal-view-action="\[\[ \$current\.data\.viewActionId \]\]"/, f)
    assert.match(tpl, /:data-cal-model="\[\[ \$current\.data\.localModel \]\]"/, f)
    assert.match(tpl, /\$current\.data\.rollingCells/, f)
    assert.match(tpl, /\$current\.data\.pastCells/, f)
    assert.match(tpl, /:data-cal-drill="\[\[ \$current\.data\.moreDrill \]\]"/, f)
  }
  const css = webApp('resources/css/app.css')
  assert.match(css, /\.mateu-cal\[data-cal-shown="year"\] \.mateu-cal-view\[data-for="year"\]/)
  assert.match(css, /\.mateu-cal\[data-cal-shown="past"\] \.mateu-cal-view\[data-for="past"\]/)
  assert.match(css, /\.mateu-cal\.mateu-cal-local-on > \.mateu-cal-view/)
})

test('calendario Spectra: la plantilla lleva data-cal-sp y la shell lo monta; CSS oculta la rejilla de reserva', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /:data-cal-sp="\[\[ \$current\.data\.spSpec \]\]"/)
  assert.match(page, /data-cal-nav-action/)
  const css = webApp('resources/css/app.css')
  assert.match(css, /\.mateu-cal\.mateu-cal-sp-on > \.mateu-cal-head/)
  assert.match(css, /\.mateu-cal-sp-fixed \[data-action-id="calendar_next"\]/)
  // the title's date picker is switched off ONLY where it cannot jump — never on a page that
  // advertises goCalendarToDate (it used to be off everywhere, so the jump was unreachable)
  assert.match(css, /\.mateu-cal-sp-nopick \.oj-sp-calendar-title-date-picker-clickable \{ pointer-events: none; \}/)
  assert.doesNotMatch(css, /\.mateu-cal-sp \.oj-sp-calendar-title-date-picker-clickable \{ pointer-events: none/)
  assert.equal(spCalendarHostClassOf({ nav: null }), 'mateu-cal-sp mateu-cal-sp-fixed mateu-cal-sp-nopick')
  assert.equal(spCalendarHostClassOf({ nav: { goTo: '' } }), 'mateu-cal-sp mateu-cal-sp-nopick')
  assert.equal(spCalendarHostClassOf({ nav: { goTo: 'goCalendarToDate' } }), 'mateu-cal-sp')
})

test('Spectra calendar: a month cell showing events or a label is named by its content (label in name)', () => {
  // FullCalendar names every cell "December 4, 2026" (aria-labelledby): a cell that also shows
  // events or our label drops it and is named by what it shows, the day link's name first
  assert.equal(spDayCellNamedByContent(['Deep cleaning \u2014 room 318']), true)
  assert.equal(spDayCellNamedByContent([' ', 'Busy']), true)
  // only the date: FullCalendar's own name is kept
  assert.equal(spDayCellNamedByContent(['  ', '\n']), false)
  assert.equal(spDayCellNamedByContent([]), false)
  assert.equal(spDayCellNamedByContent(undefined), false)
})

test('WCAG 2.5.8: the small targets the UX suite found get a 24px hit box (glyphs unchanged)', () => {
  const css = webApp('resources/css/app.css')
  const block = (sel) => { const i = css.indexOf(sel + ' {'); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)) }
  assert.match(block('oj-select-many .oj-select-clear-entry'), /min-width: 24px;[\s\S]*min-height: 24px;/)
  assert.match(block('oj-sp-foldout-layout .pagination-dot'), /min-width: 24px;[\s\S]*min-height: 24px;/)
  assert.match(css, /\.oj-table-data-cell\.oj-form-control-inherit \.oj-form-control\.oj-text-field \.oj-text-field-container \{\s*min-height: 24px;/)
  assert.match(block('.mateu-subheader-title'), /min-height: 24px;/)
})

// ── P1 #17 notification bell and toasts with undo ────────────────────────────────────────────
test('campana: la lista de la respuesta Data, no leídas en negrita, insignia y etiqueta accesible', () => {
  const inc = { fragments: [{ targetComponentId: '', data: { _notifications: [
    { id: 'vip', title: 'VIP arriving', text: 'Room 106', route: '/bookings/reservation', unread: true, when: '08:12' },
    { id: 'eod', title: 'End of day', text: 'Done', route: '', unread: false },
  ] } }] }
  const list = notificationListOf(inc)
  assert.equal(list.length, 2)
  const m = notificationsOf(list)
  assert.equal(m.unread, 1)
  assert.equal(m.badge, '1')
  assert.equal(m.label, 'Notifications, 1 unread')
  assert.match(m.items[0].titleClass, /oj-typography-bold/)
  assert.doesNotMatch(m.items[1].titleClass, /bold/)
  assert.equal(notificationsOf(Array.from({ length: 12 }, (_, i) => ({ id: i, title: 't' }))).badge, '9+')
  assert.equal(notificationsOf([]).empty, true)
  assert.equal(notificationListOf({ fragments: [] }), null)
})

test('deshacer: el reducer guarda los campos undo; applyDomEffects los saca de los toasts normales', () => {
  const reg = reduceContexts(empty(), { messages: [
    { text: 'Moved', variant: 'success', undoActionId: 'undoMove', undoLabel: 'Undo', undoParameters: { _blockId: 'R1' } },
    { text: 'Saved', variant: 'info' },
  ], fragments: [], commands: [] })
  const toasts = reg.effects.toasts
  assert.equal(toasts[0].undoActionId, 'undoMove')
  assert.deepEqual(toasts[0].undoParameters, { _blockId: 'R1' })
  const same = toasts
  const undo = takeUndoToasts(reg.effects)
  assert.equal(undo.length, 1)
  assert.equal(reg.effects.toasts, same, 'la MISMA lista: las chains la leen después')
  assert.deepEqual(reg.effects.toasts.map((t) => t.text), ['Saved'])
  assert.deepEqual(undoMessageOf(undo[0]), { severity: 'confirmation', summary: 'Moved', autoTimeout: 'off', closeAffordance: 'defaults' })
  assert.equal(toastLifetimeOf(undo[0]), 10000)
  // an error stays until dismissed (owner, 2026-10-12), even when it can be undone
  assert.equal(toastLifetimeOf({ text: 'Failed', variant: 'error', undoActionId: 'x' }), 0)
  assert.equal(toastLifetimeOf({ text: 'Moved', undoActionId: 'x', duration: 3000 }), 10000, 'raised to the floor')
  assert.equal(toastLifetimeOf({ text: 'Moved', undoActionId: 'x', duration: 30000 }), 30000)
})

test('campana y deshacer: la shell pinta la campana y el bridge su panel; JET oj-message lleva el Undo', () => {
  const shell = webApp('pages/shell-page.html')
  assert.match(shell, /id="mateuBellButton"/)
  // the entries are the bridge's (inbox.mjs: filters, categories, actions, dismiss), outside Knockout
  assert.match(shell, /<div id="mateuBellPanel"[^>]*data-oj-binding-provider="none"/)
  assert.match(webApp('pages/shell-page-chains/mateuBell.js'), /bridge\.mountInboxPanel\(document\.getElementById\('mateuBellPanel'\)/)
  const json = webApp('pages/shell-page.json')
  assert.match(json, /"oj-list-view": \{\s*"path": "ojs\/ojlistview"/)
  assert.match(json, /"oj-list-item-layout": \{\s*"path": "ojs\/ojlistitemlayout"/)
  assert.match(webApp('pages/shell-page-chains/mateuBell.js'), /_notifications|fetchNotifications/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.setUndoSink\(runPageAction\)/)
  assert.match(webApp('resources/js/mateu-bridge.js'), /slot', 'detail'/)
})

// ── P1 #16 periodic refresh (OnLoad with delay + OnSuccess) ──────────────────────────────────
test('polling: los OnLoad con espera se programan (no se lanzan ya) y cada éxito programa la siguiente vuelta', () => {
  const pending = []
  const timer = (fn, ms) => { pending.push({ fn, ms }); return pending.length }
  const ran = []
  setPollingRunner((actionId, params, opts) => ran.push([actionId, opts.background]))
  const host = { tree: { serverSideType: 'FloorPlan', triggers: [
    { type: 'OnLoad', actionId: 'search' },
    { type: 'OnLoad', actionId: 'refreshRooms', timeoutMillis: 10000, background: true },
    { type: 'OnSuccess', actionId: 'refreshRooms', calledActionId: 'refreshRooms', timeoutMillis: 10000, background: true },
  ] } }
  assert.deepEqual(onLoadTriggers(host), ['search'], 'el inmediato sigue su camino; el de espera, no')
  assert.deepEqual(timedOnLoadTriggers(host).map((t) => t.actionId), ['refreshRooms'])
  startPolling(host, timer)
  assert.equal(pending.length, 1)
  assert.equal(pending[0].ms, 10000)
  pending[0].fn()
  assert.deepEqual(ran, [['refreshRooms', true]])
  // the round finished fine → the next one
  assert.equal(actionSucceeded(host, 'refreshRooms', timer), 1)
  assert.equal(pending.length, 2)
  // another action reschedules nothing; another screen neither
  assert.equal(actionSucceeded(host, 'save', timer), 0)
  assert.equal(actionSucceeded({ tree: { serverSideType: 'Other', triggers: host.tree.triggers } }, 'refreshRooms', timer), 0)
  // navigating to another screen: what was scheduled for the previous one expires without running
  startPolling({ tree: { serverSideType: 'Dashboard', triggers: [] } }, timer)
  pending[1].fn()
  assert.equal(ran.length, 1, 'una pantalla que ya no se ve deja de preguntar')
  setPollingRunner(null)
})

test('polling: dos éxitos seguidos del mismo trigger dejan UNA vuelta pendiente, no dos bucles', () => {
  const pending = []
  const timer = (fn, ms) => { const h = { fn, ms }; pending.push(h); return h }
  const ran = []
  setPollingRunner((actionId) => ran.push(actionId))
  const host = { tree: { serverSideType: 'Board', triggers: [
    { type: 'OnSuccess', actionId: 'search', calledActionId: 'search', timeoutMillis: 15000, background: true },
  ] } }
  startPolling(host, timer)
  actionSucceeded(host, 'search', timer)
  actionSucceeded(host, 'search', timer) // the OnLoad fired again when the host is repainted
  pending.forEach((p) => p.fn())
  assert.deepEqual(ran, ['search'], 'sólo la última vuelta programada corre')
  setPollingRunner(null)
})

test('polling: la condición del trigger se lee al vencer cada vuelta, con el estado de ESE momento', () => {
  const pending = []
  const timer = (fn, ms) => { const h = { fn, ms }; pending.push(h); return h }
  const ran = []
  setPollingRunner((actionId) => ran.push(actionId))
  const triggers = [
    { type: 'OnLoad', actionId: 'refresh', timeoutMillis: 2000, condition: "state.status.type != 'SUCCESS'" },
    { type: 'OnSuccess', actionId: 'refresh', calledActionId: 'refresh', timeoutMillis: 2000, condition: "state.status.type != 'SUCCESS'" },
  ]
  const process = (type) => ({ tree: { serverSideType: 'ProcessView', triggers }, state: { status: { type } } })
  // a process already finished when it is opened: no round at all
  notePollingRegistry({ contexts: { __root__: process('SUCCESS') } })
  startPolling(process('SUCCESS'), timer)
  pending.shift().fn()
  assert.deepEqual(ran, [], 'un proceso terminado no se refresca')
  // a running one refreshes…
  notePollingRegistry({ contexts: { __root__: process('WARNING') } })
  startPolling(process('WARNING'), timer)
  pending.shift().fn()
  assert.deepEqual(ran, ['refresh'])
  actionSucceeded(process('WARNING'), 'refresh', timer)
  // …until the answer of a round says it finished: the next round reads THAT state and stops
  notePollingRegistry({ contexts: { __root__: process('SUCCESS') } })
  pending.shift().fn()
  assert.deepEqual(ran, ['refresh'], 'el bucle se para cuando la condición deja de cumplirse')
  notePollingRegistry(null)
  setPollingRunner(null)
})

test('polling: la shell lo arranca al navegar y el transporte avisa de cada éxito (y de cada fallo: OnError)', () => {
  assert.match(webApp('pages/shell-page-chains/onMateuNavigate.js'), /bridge\.startPolling\(reg\.contexts\[bridge\.HOST_ID\]\)/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.setPollingRunner\(runPageAction\)/)
  // the crud's route flip (row → detail, back → listing) is another screen too
  assert.match(webApp('flows/main/pages/main-start-page-chains/runMateuAction.js'), /applyInc\(await bridge\.loadRoute\(base, flipRoute[\s\S]*?bridge\.startPolling\(reg\.contexts\[bridge\.HOST_ID\]\)[\s\S]*?bridge\.onLoadTriggers\(reloaded\)/)
  assert.match(readFileSync(join(here, 'make-amd.mjs'), 'utf8'), /setAfterReduceHook\(\(reg\) => \{[\s\S]*?notePollingRegistry\(reg\)/)
  assert.match(webApp('resources/js/mateu-bridge.js'), /if \(outcome === 'ok'\) actionSucceeded\(source, actionId\)\n\s*if \(outcome === 'error'\) actionFailed\(source, actionId\)/)
})

// ── P1 #15 shortcuts and access keys ─────────────────────────────────────────────────────────
test('teclas de acceso: iniciales primero, sin repetir, saltando las reservadas; luego letras y cifras', () => {
  assert.deepEqual(assignAccessKeys(['Reservations', 'Room diary', 'Property availability', 'New reservation'], ['n']), ['r', 'd', 'p', 'e'])
  assert.deepEqual(assignAccessKeys(['aa', 'a', 'a']), ['a', '1', '2'])
  assert.equal(assignAccessKeys(Array.from({ length: 40 }, () => 'x')).filter(Boolean).length, 11)
  assert.equal(keyHint('ctrl+alt+7'), 'Ctrl+Alt+7')
})

test('atajos: una tecla de función (F1–F12) vale sola, como en un back-office (F2, F9…)', () => {
  assert.equal(isFunctionKeyShortcut('f2'), true)
  assert.equal(isFunctionKeyShortcut('Shift+F9'), true)
  assert.equal(isFunctionKeyShortcut('f13'), false)
  assert.equal(isFunctionKeyShortcut('f'), false)
  setShortcutContext({ tree: { actions: [
    { id: 'quickLaunch', shortcut: 'F2' }, { id: 'lov', shortcut: 'shift+f9' }, { id: 'search', shortcut: 'enter' }, { id: 'typed', shortcut: 'x' },
  ] } })
  assert.deepEqual(currentShortcutActions(), [{ id: 'quickLaunch', shortcut: 'f2' }, { id: 'lov', shortcut: 'shift+f9' }])
  assert.equal(shortcutMatches('f2', { key: 'F2', code: 'F2' }), true)
  assert.equal(shortcutMatches('f2', { shiftKey: true, key: 'F2', code: 'F2' }), false)
  assert.equal(shortcutMatches('shift+f9', { shiftKey: true, key: 'F9', code: 'F9' }), true)
  setShortcutContext(null)
})

test('atajos: sólo las acciones de la pantalla con modificador; las pestañas llevan el suyo al DOM', () => {
  setShortcutContext({ tree: { actions: [
    { id: 'days7', shortcut: 'ctrl+alt+7' }, { id: 'search', shortcut: 'enter' }, { id: 'save', shortcut: 'Ctrl+S' }, { id: 'x' },
  ] } })
  assert.deepEqual(currentShortcutActions(), [{ id: 'days7', shortcut: 'ctrl+alt+7' }, { id: 'save', shortcut: 'ctrl+s' }])
  setShortcutContext(null)
  assert.deepEqual(currentShortcutActions(), [])
  const tabs = { type: 'ClientSide', id: '_tabs', metadata: { type: 'TabLayout' }, children: [
    node({ type: 'Tab', label: 'Overview', shortcut: 'Alt+1' }, [node({ type: 'Text', text: 'a' })]),
    node({ type: 'Tab', label: 'Billing', shortcut: 'alt+2' }, [node({ type: 'Text', text: 'b' })]),
  ] }
  const bar = atomsOf(tabs).find((a) => a.isTabs)
  assert.deepEqual(bar.tabs.map((t) => t.shortcut), ['alt+1', 'alt+2'])
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /<li :id="\[\[ \$current\.data\.id \]\]" :data-shortcut="\[\[ \$current\.data\.shortcut \]\]">/)
  const shell = webApp('pages/shell-page-chains/loadMateuShell.js')
  assert.match(shell, /bridge\.installKeys\(\)/)
  assert.match(shell, /bridge\.setAccessKeysEnabled\(/)
  // the host's AND the surfaces' (inline islands) shortcuts, every reduction
  assert.match(webApp('resources/js/mateu-bridge.js'), /setShortcutContexts\(reg, HOST_ID\)/)
})

// ── P1 #18 floating windows on mouse hover ───────────────────────────────────────────────────
test('popover: hover → texto para la ventana flotante; click → al pulsar; lo envuelto, como disparador', () => {
  const pop = (trigger) => node({ type: 'Popover', trigger,
    wrapped: node({ type: 'Text', text: 'Rate information' }),
    content: node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'BAR · 2 nights' }), node({ type: 'Text', text: 'Sat 10 · 149 €' })]) })
  const hover = atomsOf(pop('hover')).find((a) => a.isPopover)
  assert.equal(hover.label, 'Rate information')
  assert.equal(hover.hoverText, 'BAR · 2 nights\nSat 10 · 149 €')
  assert.equal(hover.clickText, '')
  const click = atomsOf(pop('click')).find((a) => a.isPopover)
  assert.equal(click.hoverText, '')
  assert.equal(click.clickText, 'BAR · 2 nights\nSat 10 · 149 €')
  assert.deepEqual(hoverLinesOf('a\n\n b \n'), ['a', 'b'])
})

test('@Tooltip: la celda de la tarifa lleva el desglose para la ventana flotante (no el title)', () => {
  const l = listingOf({ tree: { type: 'ServerSide', id: 's', serverSideType: 'X', children: [node({ type: 'Crud',
    columns: [node({ type: 'GridColumn', id: 'rate', label: 'Rate', dataType: 'number', tooltipPath: 'rateBreakdown' })] })] },
  data: { crud: { page: { content: [{ id: '1', rate: 123, rateBreakdown: 'CORP · 2 nights\nWed 7 · 123 €' }], totalElements: 1 } } }, state: {} })
  if (l) {
    const cell = l.rows[0]['rate__clipCell']
    assert.equal(cell.hover, 'CORP · 2 nights\nWed 7 · 123 €')
    assert.equal(cell.title, '')
  }
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.equal((page.match(/:data-mateu-hover="\[\[ \(\$current\.data && \$current\.data\.hover\) \|\| '' \]\]"/g) || []).length, 8, 'las plantillas cellClip (listado ×4 — la página, el collection detail, el data management y el hero search —, selector, listado en un drawer × 3 plantillas Spectra)')
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installHover\(\)/)
})

test('clic de fila: sólo abre el registro si el listado lo ofrece (@NotNavigable no lo ofrece)', () => {
  const crud = (firstColumn) => ({ tree: { type: 'ServerSide', id: 's', serverSideType: 'X', children: [node({ type: 'Crud',
    columns: [node({ type: 'GridColumn', id: 'room', label: 'Room', dataType: 'string', ...firstColumn })] })] },
  data: { crud: { page: { content: [{ id: '101', room: '101' }], totalElements: 1 } } }, state: {} })
  const navigable = listingOf(crud({ actionId: 'view' }))
  const board = listingOf(crud({}))
  assert.equal(navigable.navigable, true)
  assert.equal(board.navigable, false)
  assert.equal(rowClickOpensRecord(navigable), true)
  assert.equal(rowClickOpensRecord(board), false)
  assert.equal(rowClickOpensRecord(null), true, 'sin listado conocido, como antes')
  assert.match(webApp('flows/main/pages/main-start-page-chains/mateuRowClicked.js'), /bridge\.rowClickOpensRecord\(listing\)/)
})

atest('an oj-table fetch the table aborted ends quietly (crawl: «Aborting stale fetch» uncaught on every listing)', async () => {
  // the AMD page module, evaluated in a sandbox with a define() that hands its class back
  const sandbox = { define: (deps, f) => { sandbox.PageModule = f() } }
  vm.runInNewContext(webApp('flows/main/pages/main-start-page.js'), sandbox)
  const page = new sandbox.PageModule()
  const failing = (err) => ({ fetchFirst: () => ({ [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(err) }) }) })
  const ctrl = new AbortController()
  ctrl.abort()
  const stale = Object.assign(new Error('<oj-table>: Aborting stale fetch for performance'), { name: 'AbortError' })
  const r = await page.serverSorted(failing(stale)).fetchFirst({ signal: ctrl.signal })[Symbol.asyncIterator]().next()
  assert.equal(r.done, true)
  assert.equal(r.value.data.length, 0)
  // any other failure still surfaces
  await assert.rejects(page.serverSorted(failing(new Error('boom'))).fetchFirst({})[Symbol.asyncIterator]().next(), /boom/)
})

test('gridLayout masterDetail: a click opens the row\'s fields beside the list (crawl D3, /launches)', () => {
  const crud = (extra) => ({ tree: { type: 'ServerSide', id: 's', serverSideType: 'X', children: [node({ type: 'Crud', gridLayout: 'masterDetail', ...extra,
    columns: [node({ type: 'GridColumn', id: 'name', label: 'Mission', dataType: 'string' }),
      node({ type: 'GridColumn', id: 'status', label: 'Status', dataType: 'status' }),
      node({ type: 'GridColumn', id: 'date', label: 'Date', dataType: 'string' })] })] },
  data: { crud: { page: { content: [{ id: '1', name: 'Apollo 11', status: { type: 'SUCCESS', message: 'Launched' }, date: '1969-07-16' }], totalElements: 1 } } }, state: {} })
  const l = listingOf(crud({}))
  assert.equal(l.masterDetail, true)
  assert.notEqual(l.tableClass, listingOf(crud({ gridLayout: 'table' })).tableClass, 'the rows invite the click')
  const d = masterDetailOf(l, l.rows[0])
  assert.equal(d.title, 'Apollo 11')
  assert.deepEqual(d.fields, [{ label: 'Mission', value: 'Apollo 11' }, { label: 'Status', value: 'Launched' }, { label: 'Date', value: '1969-07-16' }])
  assert.equal(listingOf(crud({ rowRoute: 'launches/${row.id}' })).masterDetail, false, 'a rowRoute opens its record instead')
  assert.match(webApp('flows/main/pages/main-start-page-chains/mateuRowClicked.js'), /listing\.masterDetail[\s\S]*bridge\.masterDetailOf\(listing, row\)/)
  assert.match(webApp('flows/main/pages/main-start-page.html'), /mateuRowDetail\.fields \|\| \[\]/)
})

test('row actions stay on screen: the trailing row-action columns are frozen to the end edge', () => {
  for (const dataType of ['action', 'actionGroup', 'menu']) assert.equal(isRowActionColumn({ dataType }), true, dataType)
  assert.equal(isRowActionColumn({ stereotype: 'button', actionId: 'approve' }), true)
  assert.equal(isRowActionColumn({ stereotype: 'button', actionId: 'view' }), false)
  assert.equal(isRowActionColumn({ dataType: 'string', actionId: 'approve' }), true)
  assert.equal(isRowActionColumn({ dataType: 'string', actionId: 'view' }), false)
  assert.equal(isRowActionColumn({ dataType: 'action', editable: true }), false)
  assert.equal(isRowActionColumn({ type: 'GridGroupColumn' }), false)
  assert.equal(isRowActionColumn(null), false)
  assert.equal(trailingRowActionColumnCount([{ dataType: 'string' }, { dataType: 'action' }, { dataType: 'menu' }]), 2)
  assert.equal(trailingRowActionColumnCount([{ dataType: 'action' }, { dataType: 'string' }]), 0, 'only the trailing run')
  assert.equal(trailingRowActionColumnCount([{ dataType: 'string' }, { dataType: 'action', frozen: true }]), 0, 'frozen to the start stops it')
  assert.equal(trailingRowActionColumnCount([{ dataType: 'action' }]), 0, 'only actions: nothing to pin')
  const listingWith = (columns, extra = {}) => listingOf({ tree: { type: 'ServerSide', id: 's', serverSideType: 'X', children: [node({ type: 'Crud', ...extra, columns })] },
    data: { crud: { page: { content: [{ _rowNumber: 0, name: 'A' }], totalElements: 1 } } }, state: {} })
  const l = listingWith([
    node({ type: 'GridColumn', id: 'name', label: 'Name', dataType: 'string', actionId: 'view', frozen: true }),
    node({ type: 'GridColumn', id: 'city', label: 'City', dataType: 'string' }),
    node({ type: 'GridColumn', id: 'note', label: 'Note', dataType: 'string', frozenToEnd: true }),
    node({ type: 'GridColumn', id: 'ops', label: '', dataType: 'actionGroup' }),
  ])
  const edge = (id) => l.columns.find((c) => c.id === id).frozenEdge
  assert.equal(edge('name'), 'start', 'the wire frozen is honoured')
  assert.equal(edge('city'), undefined)
  assert.equal(edge('note'), 'end', 'the wire frozenToEnd is honoured')
  assert.equal(edge('ops'), 'end', 'the row actions are pinned to the end')
  const plain = listingWith([node({ type: 'GridColumn', id: 'name', dataType: 'string' }), node({ type: 'GridColumn', id: 'city', dataType: 'string' })])
  assert.ok(plain.columns.every((c) => c.frozenEdge === undefined), 'no actions, nothing pinned')
})

test('clic de fila entera (U1): toda la fila abre el registro salvo las celdas con clic propio', () => {
  // display columns (and inline editors) carry the class the chain respects
  assert.equal(isDisplayColumn({ id: 'name', actionId: 'view' }), false, 'la columna que abre no es de display')
  assert.equal(isDisplayColumn({ id: 'city', dataType: 'string' }), false)
  assert.equal(isDisplayColumn({ id: 's', dataType: 'status' }), false)
  for (const dataType of ['action', 'actionGroup', 'menu', 'component', 'link']) assert.equal(isDisplayColumn({ id: 'c', dataType }), true, dataType)
  assert.equal(isDisplayColumn({ id: 'c', stereotype: 'button' }), true)
  assert.equal(isDisplayColumn({ id: 'c', actionId: 'approve' }), true, 'una columna con su propia acción')
  assert.equal(isDisplayColumn({ id: 'c', editable: true, editorType: 'string' }), true, 'un editor inline')
  const ctx = { tree: { type: 'ServerSide', id: 's', serverSideType: 'X', children: [node({ type: 'Crud', columns: [
    node({ type: 'GridColumn', id: 'name', label: 'Name', dataType: 'string', actionId: 'view' }),
    node({ type: 'GridColumn', id: 'stock', label: 'Stock', dataType: 'integer', editable: true, editorType: 'integer' }),
    node({ type: 'GridColumn', id: 'ops', label: '', dataType: 'actionGroup' }),
  ] })] }, data: { crud: { page: { content: [{ _rowNumber: 0, name: 'A', stock: 1 }], totalElements: 1 } } }, state: {} }
  const listing = listingOf(ctx)
  const cls = (id) => listing.columns.find((c) => c.id === id).className || ''
  assert.doesNotMatch(cls('name'), new RegExp(NO_OPEN_CELL_CLASS))
  assert.match(cls('stock'), new RegExp(NO_OPEN_CELL_CLASS), 'la celda editable no abre')
  assert.match(cls('ops'), new RegExp(NO_OPEN_CELL_CLASS))
  // the origin of ojRowAction: a normal cell belongs to the row; a control or a display cell does not
  const at = (hits) => ({ closest: (sel) => hits.some((h) => sel.split(',').map((x) => x.trim()).includes(h)) ? {} : null })
  assert.equal(rowActionIsRows(at([])), true, 'texto de una celda normal')
  assert.equal(rowActionIsRows(at(['.' + NO_OPEN_CELL_CLASS])), false, 'celda de display / editable')
  assert.equal(rowActionIsRows(at(['oj-button'])), false, 'un botón de la fila')
  assert.equal(rowActionIsRows(at(['a'])), false, 'un enlace')
  assert.equal(rowActionIsRows(at(['[role="checkbox"]'])), false, 'la casilla de selección')
  assert.equal(rowActionIsRows(null), true, 'sin origen (Enter en la fila): es de la fila')
  // a WORK table (inline editing) no longer cuts the whole row click: only its editors
  assert.match(webApp('flows/main/pages/main-start-page-chains/listingTreeToggled.js'), /bridge\.setListingTones\(/, 'the treegrid marks follow a toggle')
  const chain = webApp('flows/main/pages/main-start-page-chains/mateuRowClicked.js')
  assert.match(chain, /bridge\.rowActionIsRows\(origin, card\)/)
  assert.doesNotMatch(chain, /listing\.editable\)/)
})

// ── P1 #14 drag rows to a destination (@DragRows + DropZone) ───────────────────────────────
test('arrastre: el tipo viaja como MIME; los ids se leen de filas, {data,key} o ids sueltos', () => {
  assert.equal(dragMimeOf('charge'), 'application/x-mateu-charge')
  assert.equal(dragMimeOf('Folio Charge'), 'application/x-mateu-folio-charge')
  assert.equal(dragTypeOfMime('application/x-mateu-charge'), 'charge')
  assert.deepEqual(draggedIdsOf('[{"id":"C1"},{"data":{"id":"C2"}},{"key":3},"C4"]'), ['C1', 'C2', '3', 'C4'])
  assert.deepEqual(draggedIdsOf('nope'), [])
})

test('arrastre: el listado @DragRows da su tipo al oj-table; el DropZone es un átomo con su acción', () => {
  const ctx = { state: {}, data: { crud: { page: { content: [{ id: 'C1', amount: 10 }], totalElements: 1 } } },
    tree: { type: 'ServerSide', id: 's', serverSideType: 'FolioWindows', children: [
      node({ type: 'Page', title: 'Folio windows', header: [
        node({ type: 'DropZone', accept: 'charge', actionId: 'moveCharges', parameters: { window: 2 }, title: 'Window 2', subtitle: 'Guest (cash)' },
          [node({ type: 'Text', text: '13.20 € · 1 charges' })]),
      ] }, [node({ type: 'Crud', dragType: 'charge', columns: [node({ type: 'GridColumn', id: 'id', label: 'Id' })] })]),
    ] } }
  const l = listingOf(ctx)
  assert.equal(l.dragType, 'charge')
  assert.deepEqual(l.dragTypes, ['application/x-mateu-charge'])
  const zone = listingHeaderBlocksOf(ctx).flatMap((b) => flatAtoms(b.items)).find((a) => a.isDropZone)
  assert.ok(zone, 'los componentes de cabecera de la página del listado se pintan (HeaderSupplier)')
  assert.equal(zone.accept, 'application/x-mateu-charge')
  assert.equal(zone.actionId, 'moveCharges')
  assert.deepEqual(JSON.parse(zone.params), { window: 2 })
  assert.deepEqual(zone.lines, ['13.20 € · 1 charges'])
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /dnd\.drag\.rows\.data-types="\[\[ \$application\.variables\.mateuListing\.dragTypes \|\| \[\] \]\]"/)
  assert.match(page, /mateuListing\.headerBlocks/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installDragAndDrop\(\)/)
  // an action that repaints the host requests its OnLoad load again (the listing is not left empty)
  assert.match(webApp('flows/main/pages/main-start-page-chains/runMateuAction.js'), /bridge\.hostReRendered\(lastIncrement, host, hostNow\)/)
})

import { ganttAtomOf, ganttScalesOf, itemOverviewOf, generalOverviewOf, isRichAtom } from './reduceContexts.mjs'
import { ganttLabelOf, GANTT_OUTSIDE_LABEL_INK } from './core/boards.mjs'
import { sanitizeHtml, markdownToHtml } from './richtext.mjs'

test('Markdown: con su formato — HTML saneado que installRichText vuelca en su contenedor', () => {
  assert.equal(markdownToHtml('# Title\n\nSome **bold**, *it* and `code`,\nsame paragraph.\n\n- one\n- [two](https://x.org)\n\n1. first\n\n> quoted'),
    '<h1>Title</h1><p>Some <strong>bold</strong>, <em>it</em> and <code>code</code>, same paragraph.</p>'
    + '<ul><li>one</li><li><a href="https://x.org" target="_blank" rel="noopener noreferrer">two</a></li></ul><ol><li>first</li></ol>'
    + '<blockquote><p>quoted</p></blockquote>')
  assert.equal(markdownToHtml('```\n<b>raw</b>\n```'), '<pre><code>&lt;b&gt;raw&lt;/b&gt;</code></pre>')
  const [md] = atomsOf(node({ type: 'Markdown', markdown: '# H\n\ntext' }))
  assert.ok(md.isRichText)
  assert.equal(md.html, '<h1>H</h1><p>text</p>')
  assert.ok(isRichAtom(md), 'un átomo nuevo va en RICH_ATOM_FLAGS')
})

test('HTML saneado por lista blanca: sin scripts, manejadores, estilos ni enlaces javascript:', () => {
  assert.equal(sanitizeHtml('<p onclick="x()" style="color:red">Hi <b>there</b><script>alert(1)</script><style>p{}</style>'
    + '<a href="javascript:alert(1)">x</a><a href="https://oracle.com?a=1&amp;b=2">o</a><img src=x onerror=alert(1)><iframe src="//e"></iframe></p>'),
  '<p>Hi <b>there</b><a>x</a><a href="https://oracle.com?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">o</a></p>')
  assert.equal(sanitizeHtml('<a href="&#106;avascript:alert(1)">x</a> 1 < 2'), '<a>x</a> 1 &lt; 2')
})

test('campos richText / html / markdown: con formato en sólo lectura; un richText editable, su editor', () => {
  const ro = atomsOf(node({ type: 'FormLayout' }, [
    node({ type: 'FormField', fieldId: 'notes', dataType: 'string', stereotype: 'richText', readOnly: true, label: 'Notes' }),
    node({ type: 'FormField', fieldId: 'policy', dataType: 'string', stereotype: 'markdown', readOnly: true, label: 'Policy' }),
  ]), { notes: '<p>VIP <b>guest</b><script>x</script></p>', policy: '**No** pets' })
  assert.deepEqual(ro.map((a) => [a.label, a.html]), [['Notes', '<p>VIP <b>guest</b></p>'], ['Policy', '<p><strong>No</strong> pets</p>']])
  const [layout] = atomsOf(node({ type: 'FormLayout' }, [node({ type: 'FormField', fieldId: 'notes', dataType: 'string', stereotype: 'richText', label: 'Notes' })]), { notes: '<p>x</p>' })
  assert.ok(layout.isFormLayout)
  assert.ok(layout.fields[0].isRichEditor && !layout.fields[0].isTextArea, 'an editable richText is mateu-rich-text-field (Spectra\'s editor inside)')
  assert.match(webApp('flows/main/pages/main-start-page.html'), /:data-mateu-html="\[\[ \$current\.data\.html \]\]"/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installRichText\(\)/)
})

test('Gantt: una fila por tarea sobre oj-gantt, avance 0..1, selección → _clickedTaskId', () => {
  const g = ganttAtomOf({ onTaskSelectionActionId: 'selectGanttTask', tasks: [
    { id: 't1', title: 'Design', start: '2026-01-05', end: '2026-01-20', progress: 50 },
    { id: 't2', title: 'Build', start: '2026-01-21', end: '2026-04-30', progress: 150 },
    { id: 'tx', title: 'No dates' },
  ] }, 'plan')
  assert.ok(g.isGantt)
  assert.equal(g.rows.length, 2, 'las tareas sin fechas no se pintan')
  const prog = Object.fromEntries(g.rows.flatMap((r) => r.tasks).map((t) => [t.id, t.progress.value]))
  assert.deepEqual(prog, { t1: 0.5, t2: 1 })
  // the done part takes a darker shade of the task's colour (not JET's one grey for every bar)
  const coloured = ganttAtomOf({ tasks: [{ id: 'p', start: '2026-01-05', end: '2026-01-20', progress: 15, color: '#508223' },
    { id: 'q', start: '2026-01-05', end: '2026-01-20', progress: 15 }] })
  const [p, q] = coloured.rows.map((r) => r.tasks[0])
  assert.deepEqual(p.progress, { value: 0.15, svgStyle: { fill: '#304e15' } })
  assert.deepEqual(q.progress, { value: 0.15 })
  assert.equal(g.majorScale, 'months', 'un plan de meses se lee por meses')
  // the unit follows the span (the web renderer's thresholds): a six-decade programme by years (crawl D6)
  assert.deepEqual(ganttScalesOf('2026-01-01', '2026-02-10'), { majorScale: 'weeks', minorScale: 'days' })
  assert.deepEqual(ganttScalesOf('2026-01-01', '2027-06-30'), { majorScale: 'months', minorScale: 'weeks' })
  assert.deepEqual(ganttScalesOf('2024-01-01', '2027-06-30'), { majorScale: 'years', minorScale: 'quarters' })
  assert.deepEqual(ganttScalesOf('1961-04-12', '2026-11-02'), { majorScale: 'years', minorScale: 'years' })
  assert.equal(ganttAtomOf({ tasks: [{ id: 'a', start: '1961-04-12', end: '1961-04-12' }, { id: 'b', start: '2026-01-01', end: '2026-11-02' }] }).minorScale, 'years')
  // the bar's label is READABLE: white only over the dark done fill (≥ 75%), else outside in dark ink
  const [t1, t2] = g.rows.map((r) => r.tasks[0])
  assert.deepEqual(t1.labelPosition, ['end', 'start', 'none'], 'half done: the middle of the bar is light — the label goes outside')
  assert.equal(t1.labelStyle.fill, GANTT_OUTSIDE_LABEL_INK)
  assert.deepEqual(t2.labelPosition, ['innerCenter', 'innerStart', 'none'])
  assert.equal(t2.labelStyle.fill, '#ffffff')
  assert.equal(ganttLabelOf(0.8).labelStyle.fill, '#ffffff')
  assert.equal(ganttLabelOf(0).labelStyle.fill, GANTT_OUTSIDE_LABEL_INK)
  assert.deepEqual(planningActionOf(g, 'select', { value: ['t1'] }) || planningActionOf(g, 'select', { taskId: 't1' }),
    { actionId: 'selectGanttTask', parameters: { _clickedTaskId: 't1' } })
  assert.ok(atomsOf(node({ type: 'Gantt', tasks: [{ id: 'a', start: '2026-01-01', end: '2026-01-02' }] }))[0].isGantt)
  assert.match(webApp('flows/main/pages/main-start-page.html'), /on-selection-changed/)
})

test('Grid fluido: oj-table de sus columnas hoja (grupos aplanados) y sus filas', () => {
  const [g] = atomsOf(node({ type: 'Grid', content: [
    { type: 'GridColumn', id: 'name', label: 'Name' },
    { type: 'GridGroupColumn', columns: [{ type: 'GridColumn', id: 'qty', label: 'Qty' }] },
  ], page: { content: [{ name: 'A', qty: 1 }] } }))
  assert.ok(g.isGrid)
  assert.deepEqual(g.columns.map((c) => c.field), ['name', 'qty'])
  assert.equal(g.rows[0]._rowNumber, 0)
  assert.equal(g.isEmpty, false)
})

test('Column groups: oj-table has no grouped headers, so the group label prefixes its columns (wire shape of GridColumnGroupSyncTest)', () => {
  const col = (id, label) => ({ type: 'ClientSide', id, metadata: { type: 'GridColumn', id, label }, children: [] })
  const group = { type: 'ClientSide', id: 'occupancy', children: [],
    metadata: { type: 'GridGroupColumn', id: 'occupancy', label: 'Occupancy', columns: [col('adults', 'Adults'), col('children', 'Children')] } }
  // a fluent Grid
  const [g] = atomsOf(node({ type: 'Grid', content: [col('room', 'Room'), group],
    page: { content: [{ room: '101', adults: 2, children: 1 }] } }))
  assert.deepEqual(g.columns.map((c) => [c.field, c.headerText]),
    [['room', 'Room'], ['adults', 'Occupancy · Adults'], ['children', 'Occupancy · Children']])
  // nested groups compose their prefixes; an unlabelled group adds none
  assert.deepEqual(leafColumnsOf([{ type: 'GridGroupColumn', label: 'A', columns: [
    { type: 'GridGroupColumn', label: 'B', columns: [{ type: 'GridColumn', id: 'x', label: 'X' }] },
    { type: 'GridGroupColumn', columns: [{ type: 'GridColumn', id: 'y', label: 'Y' }] },
  ] }]).map((c) => c.label), ['A · B · X', 'A · Y'])
  // a grid FIELD of a form
  const [f] = atomsOf(node({ type: 'FormField', fieldId: 'rooms', columns: [col('room', 'Room'), group] }))
  // (an editable field: its rows' Edit/Remove column closes the table)
  assert.deepEqual(f.columns.map((c) => c.field), ['room', 'adults', 'children', '__rowActions'])
  assert.equal(f.columns[1].headerText, 'Occupancy · Adults')
})

test('Item Overview y General Overview: el contenido de tarjetas y pestañas viaja como átomos', () => {
  const io = itemOverviewOf({ state: {}, data: {}, tree: node({ type: 'HorizontalLayout' }, [
    node({ type: 'Card', title: node({ type: 'Text', text: 'Chair' }), content: [node({ type: 'Markdown', markdown: '- 4D armrests' })] }),
    node({ type: 'TabLayout' }, [node({ type: 'Tab', label: 'Specs' }, [node({ type: 'Markdown', markdown: '## Size' })])]),
  ]) })
  assert.equal(io.key.title, 'Chair')
  assert.equal(io.key.items[0].html, '<ul><li>4D armrests</li></ul>')
  // one tab is no choice: no bar, its content is the main slot's
  assert.deepEqual(io.tabs, [])
  assert.equal(io.mainItems[0].html, '<h2>Size</h2>')
  const go = generalOverviewOf({ state: {}, data: {}, tree: node({ type: 'VerticalLayout' }, [
    node({ type: 'FormField', fieldId: 'record', dataType: 'string', options: [{ value: '1', label: 'One' }] }),
    node({ type: 'EntityHeader', title: 'One' }),
    node({ type: 'Card', title: node({ type: 'Text', text: 'Notes' }), content: [node({ type: 'Markdown', markdown: 'hello' })] }),
  ]) })
  const card = go.cards.find((c) => c.title === 'Notes')
  assert.equal(card.items[0].html, '<p>hello</p>')
})

test('General Overview: everything the main slot draws is a card, in order; main and info are columns at the grid widths', () => {
  const slotted = (slot, n) => ({ ...n, slot })
  const tree = node({ type: 'VerticalLayout' }, [
    node({ type: 'FormField', fieldId: 'record', dataType: 'string', options: [{ value: '1', label: 'One' }] }),
    node({ type: 'ResponsiveGrid', gridTemplateColumns: '3fr 1fr', gridTemplateAreas: '"main info"' }, [
      slotted('main', node({ type: 'VerticalLayout' }, [
        node({ type: 'EntityHeader', title: 'One' }),
        node({ type: 'Card', title: node({ type: 'Text', text: 'Grades' }), content: [node({ type: 'Markdown', markdown: 'A' })] }),
        node({ type: 'Markdown', markdown: 'loose' }),
        node({ type: 'Card', content: [node({ type: 'Markdown', markdown: 'untitled' })] }),
      ])),
      slotted('info', node({ type: 'VerticalLayout' }, [node({ type: 'Markdown', markdown: 'side' })])),
    ]),
  ])
  const go = generalOverviewOf({ state: {}, data: {}, tree })
  const main = go.columns[0].cards
  // the untitled pieces are no longer dropped (only titled Cards were taken)
  assert.deepEqual(main.map((c) => [c.title, c.items[0].html]), [['Grades', '<p>A</p>'], ['', '<p>loose</p>'], ['', '<p>untitled</p>']])
  // infoWidth: the info column takes its track (3fr 1fr → 9 + 3), each column stacks its cards
  assert.deepEqual(go.columns.map((c) => c.colClass.match(/oj-md-(\d+)/)[1]), ['9', '3'])
  assert.ok(go.columns.flatMap((c) => c.cards).every((c) => c.colClass === 'oj-flex-item oj-sm-12'))
  assert.equal(go.columns[1].cards[0].items[0].html, '<p>side</p>')
  // promoted info slot (travels first): its column goes first and takes the FIRST track
  tree.children[1].children.reverse()
  tree.children[1].metadata.gridTemplateColumns = '1fr 3fr'
  const promoted = generalOverviewOf({ state: {}, data: {}, tree })
  assert.deepEqual(promoted.columns.map((c) => [c.colClass.match(/oj-md-(\d+)/)[1], c.cards.length]), [['3', 1], ['9', 3]])
  // the real GeneralOverview (con-micronaut demo): its three main cards in one column, the info slot in the other
  const real = generalOverviewOf(reduceContexts(empty(), JSON.parse(readFileSync(join(here, 'fixtures', 'real', 'tpl-general-overview.json'), 'utf8'))).contexts[HOST_ID])
  assert.deepEqual(real.columns.map((c) => c.cards.map((k) => k.title)), [['Resultados', 'Notas por materia', 'Asistencia mensual'], ['']])
  // …and the page is Spectra's oj-sp-general-overview-page: the main cards in its MAIN slot, the
  // info slot in its INFO slot (promoteInfoSlot when it travels first)
  assert.deepEqual([real.mainCards.map((k) => k.title), real.infoCards.length, real.hasInfo], [['Resultados', 'Notas por materia', 'Asistencia mensual'], 1, true])
  assert.deepEqual([go.promoteInfo, promoted.promoteInfo, promoted.infoCards[0].items[0].html], [false, true, '<p>side</p>'])
  const html = webApp('flows/main/pages/main-start-page.html')
  const at = html.indexOf('<oj-sp-general-overview-page id="mateuOverviewHeader"')
  assert.ok(at > 0, 'the archetype paints the template')
  const body = html.slice(at, html.indexOf('</oj-sp-general-overview-page>', at))
  assert.match(body, /<div slot="main">[\s\S]{0,200}mateuOverview\.mainCards/)
  assert.match(body, /<div slot="info">[\s\S]{0,200}mateuOverview\.infoCards/)
  assert.match(body, /display-options\.promote-info-slot="\[\[ !!\$application\.variables\.mateuOverview\.promoteInfo \]\]"/)
  // the archetype's @Toolbar methods: the template header's primary / secondary actions
  assert.match(body, /primary-action="\[\[ \$application\.variables\.mateuPageHeader\.primary \]\]"/)
})

import { withInitialValues } from './reduceContexts.mjs'

test('FormField.initialValue siembra el estado cuando la clave falta (como el renderer web), sin pisar lo que llega', () => {
  const tree = node({ type: 'Form' }, [
    node({ type: 'FormField', fieldId: 'rooms', initialValue: '101, 103' }),
    node({ type: 'FormField', fieldId: 'status', initialValue: 'CL' }),
    node({ type: 'FormField', fieldId: 'notes' }),
  ])
  assert.deepEqual(withInitialValues(tree, { status: 'DI' }), { status: 'DI', rooms: '101, 103' })
})

test('el refresco se arma ANTES de los OnLoad inmediatos: el primer search de un listado ya arranca su OnSuccess', () => {
  const nav = webApp('pages/shell-page-chains/onMateuNavigate.js')
  assert.ok(nav.indexOf('bridge.startPolling(') > 0)
  assert.ok(nav.indexOf('bridge.startPolling(') < nav.indexOf('bridge.onLoadTriggers(loaded)'))
})

import { bannerNotificationOf } from './notify.mjs'

test('mensajes: error y aviso van al banner de la shell (vbNotification); el toast de Redwood sólo confirma', () => {
  assert.deepEqual(bannerNotificationOf({ text: 'Close the cashiers', variant: 'error' }), { summary: 'Close the cashiers', type: 'error', displayMode: 'persist' })
  assert.equal(bannerNotificationOf({ text: 'Saved', variant: 'success' }), null)
  assert.equal(bannerNotificationOf({ text: 'x' }), null)
  const chain = webApp('flows/main/pages/main-start-page-chains/runMateuAction.js')
  assert.match(chain, /const notification = bridge\.bannerNotificationOf\(toast\);\n\s*if \(notification\) \{ await Actions\.fireNotificationEvent\(context, notification\); continue; \}/)
  assert.doesNotMatch(webApp('flows/main/pages/main-start-page.html'), /mateuToast"[^>]*type=|type="[^"]*"[^>]*id="mateuToast"/)
})

test('@BulletedList en un campo: su rótulo y sus valores como viñetas (antes desaparecía)', () => {
  const atoms = atomsOf(node({ type: 'FormLayout' }, [node({ type: 'FormField', fieldId: 'pending', dataType: 'array', stereotype: 'bulletedList', label: 'Still due in' })]),
    { pending: ['A · room 1', 'B · room 2'] })
  assert.equal(atoms[0].text, 'Still due in')
  assert.deepEqual(atoms[1].items, ['A · room 1', 'B · room 2'])
})

test('proceso guiado: ni el contador del RAIL ni el pie Back + completar se duplican en el contenido', () => {
  const tree = node({ type: 'VerticalLayout' }, [
    node({ type: 'Text', text: '3 | 3' }),
    node({ type: 'Text', text: 'Close the cashiers' }),
    node({ type: 'HorizontalLayout' }, [node({ type: 'Button', label: 'Back', actionId: 'back' }), node({ type: 'Button', label: 'Run end of day', actionId: 'run' })]),
  ])
  const items = (hostContentOf({ tree, state: {}, data: {} }, [], { forWizard: true }) || []).flatMap((b) => flatAtoms(b.items))
  assert.deepEqual(items.filter((a) => a.isText).map((a) => a.text), ['Close the cashiers'])
  assert.equal(items.filter((a) => a.isButtons).length, 0)
})

import { setElementModuleBase } from './elements.mjs'

test('P2 #20 imagen, avatares y galería: <img> del backend, oj-avatar con +N, oj-film-strip si todo son imágenes', () => {
  setElementModuleBase('http://localhost:9005')
  const [img] = atomsOf(node({ type: 'Image', src: '/pms/rooms/std-1.svg' }))
  assert.ok(img.isImage)
  assert.equal(img.src, 'http://localhost:9005/pms/rooms/std-1.svg', 'una ruta relativa la sirve el backend')
  const [group] = atomsOf(node({ type: 'AvatarGroup', maxItemsVisible: 2, avatars: [{ name: 'Lucía Martín' }, { name: 'Tomás Ruiz', abbreviation: 'TR' }, { name: 'Ana' }] }))
  assert.deepEqual(group.avatars.map((a) => a.initials), ['LM', 'TR'])
  assert.equal(group.overflow, '+1')
  const [gallery] = atomsOf(node({ type: 'CarouselLayout', loop: true }, [node({ type: 'Image', src: 'https://x/a.png' }), node({ type: 'Image', src: 'https://x/b.png' })]))
  assert.ok(gallery.isGallery)
  assert.deepEqual(gallery.images.map((i) => i.src), ['https://x/a.png', 'https://x/b.png'])
  assert.equal(gallery.looping, 'page')
  // a carousel of arbitrary content still stacks
  assert.ok(atomsOf(node({ type: 'CarouselLayout' }, [node({ type: 'Text', text: 'slide' })])).some((a) => a.isText))
  // the title of a fluent Card is a Text component
  const cardAtoms = atomsOf(node({ type: 'Card', title: node({ type: 'Text', text: 'Suite' }), content: node({ type: 'Image', src: 'https://x/c.png' }) }))
  assert.equal(cardAtoms[0].text, 'Suite')
  assert.match(webApp('flows/main/pages/main-start-page.html'), /<oj-film-strip class="mateu-atom-gallery/)
  setElementModuleBase('')
})

import { orderedTileIndices, moveTile, moveTileBy, writeTileOrder, tileScopeOf } from './prefs.mjs'

test('P2 #22 tiles reordenables: el orden guardado del usuario manda; cada bloque lleva su clave y su ámbito', () => {
  assert.deepEqual(orderedTileIndices(['a', 'b', 'c'], ['c', 'gone']), [2, 0, 1])
  assert.deepEqual(moveTile(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c'])
  assert.deepEqual(moveTileBy(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c'])
  const store = {}
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } }
  const grid = (reorderable) => ({ type: 'ClientSide', id: 'dash', metadata: { type: 'ResponsiveGrid', gridTemplateColumns: '1fr 1fr 1fr', reorderable }, children: [
    node({ type: 'DashboardPanel', id: 'arrivals', title: 'Arrivals' }, [node({ type: 'Text', text: '12' })]),
    node({ type: 'DashboardPanel', id: 'departures', title: 'Departures' }, [node({ type: 'Text', text: '9' })]),
  ] })
  writeTileOrder(tileScopeOf('dash'), ['departures', 'arrivals'])
  const blocks = hostContentOf({ tree: grid(true), state: {}, data: {} }, []) || []
  assert.deepEqual(blocks.map((b) => b.tileKey), ['departures', 'arrivals'])
  assert.ok(blocks.every((b) => b.tileScope === tileScopeOf('dash')))
  // without reorderable: the server's order and no marks
  assert.ok((hostContentOf({ tree: grid(false), state: {}, data: {} }, []) || []).every((b) => !b.tileKey))
  delete globalThis.localStorage
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /:data-mateu-tile="\[\[ \$current\.data\.tileKey \]\]"/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installTileReorder\(\)/)
})

test('P2 #21 mapa: Leaflet con marcadores, encuadre y la acción de un marcador', () => {
  const palma = { id: 'PMI01', latitude: 39.5715, longitude: 2.649, label: 'Palma Centre', description: '22 free', color: '#508223' }
  const port = { id: 'PMI03', latitude: 39.558, longitude: 2.6735, label: 'Portixol' }
  const tree = { type: 'ClientSide', id: 'properties', style: 'height: 34rem;', metadata: { type: 'Map', zoom: '', markers: [palma, port], markerActionId: 'openProperty' }, children: [] }
  const blocks = hostContentOf({ tree, state: {}, data: {} }, []) || []
  const map = blocks.flatMap((b) => (b.items ? b.items : [b])).find((a) => a && a.isMap) || blocks.find((b) => b.isMap)
  assert.ok(map, 'the Map becomes an isMap atom')
  assert.equal(map.mapId, 'mateuMap-properties')
  assert.deepEqual(map.mapStyle, { width: '100%', height: '34rem' })
  const spec = JSON.parse(map.mapSpec)
  assert.equal(spec.markerActionId, 'openProperty')
  assert.deepEqual(spec.markers.map((m) => m.id), ['PMI01', 'PMI03'])
  assert.equal(spec.markers[1].color, '')
  // default height, like the web's <mateu-map>
  assert.equal(mapHeightOf(''), '25rem')
  assert.equal(mapAtomOf({ markers: [] }, 'm', 'width: 100%').mapStyle.height, '25rem')
  // the view: explicit position > markers (one centred, several framed) > world
  assert.deepEqual(mapViewPlanOf({ position: '40.4, -3.7', zoom: '9', markers: [palma, port] }), { kind: 'center', center: { lat: 40.4, lon: -3.7 }, zoom: 9 })
  assert.deepEqual(mapViewPlanOf({ markers: [palma] }), { kind: 'center', center: { lat: 39.5715, lon: 2.649 }, zoom: SINGLE_MARKER_ZOOM })
  assert.deepEqual(mapViewPlanOf(spec), { kind: 'fit', min: { lat: 39.558, lon: 2.649 }, max: { lat: 39.5715, lon: 2.6735 } })
  assert.deepEqual(mapViewPlanOf({ markers: [] }), { kind: 'center', center: { lat: 0, lon: 0 }, zoom: 3 })
  assert.deepEqual(mapMarkerParams('PMI03'), { _markerId: 'PMI03' })
  // tiles: without tileUrl on the wire, OSM with its attribution; with tileUrl, the Map's
  assert.equal(spec.tileUrl, '')
  assert.equal(tileLayerOf(spec).url, OSM_TILES)
  assert.match(tileLayerOf(spec).options.attribution, /OpenStreetMap/)
  const custom = JSON.parse(mapAtomOf({ markers: [], tileUrl: 'https://{s}.tiles.example.com/{z}/{x}/{y}.png', attribution: '© Example' }, 'm', '').mapSpec)
  assert.equal(custom.tileUrl, 'https://{s}.tiles.example.com/{z}/{x}/{y}.png')
  assert.deepEqual(tileLayerOf(custom), { url: 'https://{s}.tiles.example.com/{z}/{x}/{y}.png', options: { maxZoom: 19, attribution: '© Example' } })
  assert.deepEqual(tileLayerOf({ tileUrl: 'https://t.example/{z}/{x}/{y}.png' }).options, { maxZoom: 19 })
  // wiring: template with the container, shell that installs it
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /:data-map-spec="\[\[ \$current\.data\.mapSpec \]\]"/)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.installMaps\(\)/)
})

test('seguridad: el selector de una regla escapa comillas y barras; una imagen sólo carga data:image, http(s) o rutas relativas', () => {
  assert.equal(attrSelectorValue('a"b\\c'), 'a\\"b\\\\c')
  assert.equal(safeImageSrc('data:image/png;base64,AA'), 'data:image/png;base64,AA')
  assert.equal(safeImageSrc('https://x/y.png'), 'https://x/y.png')
  assert.equal(safeImageSrc('/img/a.png'), '/img/a.png')
  assert.equal(safeImageSrc('javascript:alert(1)'), '')
  assert.equal(safeImageSrc('data:text/html,<b>x</b>'), '')
})

test('proceso guiado terminado: un paso final «Completed» actual (título correcto) y la marca completed (sin pie)', () => {
  // a Wizard always advertises `next` (the root carries its actions, as the ServerSide does)
  const tree = (statuses) => ({ type: 'ClientSide', id: 'w', actions: [{ id: 'next' }], metadata: { type: 'VerticalLayout' }, children: [
    { type: 'ClientSide', id: 'p', metadata: { type: 'ProgressSteps', vertical: true,
      steps: statuses.map((st, i) => ({ id: 's' + i, title: 'Step ' + i, status: st })) }, children: [] }] })
  const running = wizardOf({ tree: tree(['done', 'current', 'upcoming']) })
  assert.equal(running.completed, false)
  assert.equal(running.currentStep, 's1')
  assert.equal(running.steps.length, 3)
  const done = wizardOf({ tree: tree(['done', 'done', 'done']) })
  assert.equal(done.completed, true)
  assert.equal(done.currentStep, WIZARD_DONE_STEP)
  // no resultTitle on the wire (an older server): a translated fallback
  assert.equal(done.currentLabel, 'Completed')
  assert.equal(done.steps.length, 4)
  // the counter counts the process's steps, not the result screen
  assert.equal(done.total, 3)
  assert.equal(done.currentIndex, 2)
  assert.ok(done.steps.every((st) => st.status === 'success'))
  assert.equal(done.resumeStepId, '')
  assert.match(webApp('flows/main/pages/main-start-page.html'), /mateuWizard\.completed \? 'mateu-wizard-completed'/)
  assert.match(webApp('resources/css/app.css'), /mateu-wizard-completed \.oj-sp-guided-process-step-count/)
})

test('proceso guiado terminado: el paso de resultado lleva el título que manda el servidor (resultTitle, su @Label)', () => {
  const tree = { type: 'ClientSide', id: 'w', actions: [{ id: 'next' }], metadata: { type: 'VerticalLayout' }, children: [
    { type: 'ClientSide', id: 'p', metadata: { type: 'ProgressSteps', vertical: true, resultTitle: 'Matrícula hecha',
      steps: [{ id: 'a', title: 'Datos', status: 'done' }, { id: 'b', title: 'Pago', status: 'done' }] }, children: [] }] }
  const done = wizardOf({ tree })
  assert.equal(done.currentStep, WIZARD_DONE_STEP)
  assert.equal(done.currentLabel, 'Matrícula hecha')
  assert.deepEqual(done.steps.map((s) => s.title), ['Datos', 'Pago', 'Matrícula hecha'])
  assert.equal(done.total, 2)
  // while running, the result title is not a step
  tree.children[0].metadata.steps = [{ id: 'a', title: 'Datos', status: 'current' }, { id: 'b', title: 'Pago', status: 'upcoming' }]
  const running = wizardOf({ tree })
  assert.deepEqual(running.steps.map((s) => s.title), ['Datos', 'Pago'])
  assert.equal(running.total, 2)
})

test('mount: the packaged app serves an @UI at any path — API base and routes come from <mateu-ui baseUrl>', () => {
  assert.equal(normalizeMount(''), '')
  assert.equal(normalizeMount('/'), '')
  assert.equal(normalizeMount('console/'), '/console')
  assert.equal(normalizeMount('/a/b//'), '/a/b')
  // the base: the mount when the controller injected <mateu-ui>, the dev constant otherwise
  assert.equal(baseUrlOf(null, 'http://localhost:9005'), 'http://localhost:9005')
  assert.equal(baseUrlOf({ baseUrl: '' }, 'http://localhost:9005'), '')
  assert.equal(baseUrlOf({ baseUrl: '/console' }, 'http://x'), '/console')
  assert.equal(baseUrlOf({ baseurl: '/console/' }, 'http://x'), '/console')
  // browser path → Mateu route: relative to the mount, the mount itself is the home
  assert.equal(routeOfPath('/console', '/console'), '')
  assert.equal(routeOfPath('/console/', '/console'), '')
  assert.equal(routeOfPath('/console/products/3', '/console'), '/products/3')
  assert.equal(routeOfPath('/', ''), '')
  assert.equal(routeOfPath('/products', ''), '/products')
  // a path that merely starts like the mount is not under it
  assert.equal(routeOfPath('/consoles/x', '/console'), '/consoles/x')
  // Mateu route → browser path
  assert.equal(pathOfRoute('', '/console'), '/console')
  assert.equal(pathOfRoute('/', '/console'), '/console')
  assert.equal(pathOfRoute('/products?status=open', '/console'), '/console/products?status=open')
  assert.equal(pathOfRoute('products', '/console'), '/console/products')
  assert.equal(pathOfRoute('', ''), '/')
  assert.equal(pathOfRoute('/products', ''), '/products')
  assert.equal(pathOfRoute('?q=1', '/console'), '/console?q=1')
  assert.equal(pathOfRoute('?q=1', ''), '/?q=1')
  // a crud's inner route already carries the crud's path (@UI("/products") → '/products/new')
  assert.equal(pathOfRoute('/products/new', '/products'), '/products/new')
  assert.equal(pathOfRoute('/products', '/products'), '/products')
  // round trip
  for (const r of ['', '/a', '/a/b']) assert.equal(routeOfPath(pathOfRoute(r, '/m'), '/m'), r)
})

test('under a public base (a context path, a prefix-stripping proxy) the server\'s spellings land under it', () => {
  // the page: <mateu-ui baseUrl="/crm/products" pathPrefix="/crm/products" publicBase="/crm">
  const el = { getAttribute: (n) => ({ baseUrl: '/crm/products', publicBase: '/crm' })[n] ?? null }
  initMount({ querySelector: () => el })
  assert.equal(currentPublicBase(), '/crm')
  assert.equal(mateuBase('http://dev'), '/crm/products')
  // the backend's root-served static things (images, logos) sit under the base too
  assert.equal(mateuAssetBase('http://dev'), '/crm')
  // a crud's inner route, spelled with the mount only, is the mount
  assert.equal(spelledWithTheBase('/products/new', '/crm/products'), '/crm/products/new')
  assert.equal(pathOfRoute('/products/new', '/crm/products'), '/crm/products/new')
  assert.equal(pathOfRoute('/3/edit', '/crm/products'), '/crm/products/3/edit')
  assert.equal(urlOfRoute('/products'), '/crm/products')
  assert.equal(routeUnderMount('/products/home'), '/home')
  // another mount of the app loads under the base; a sibling the server names is called under it
  assert.equal(pathLeavingMountOf('/orders'), '/crm/orders')
  assert.equal(pathLeavingMountOf('/products/3'), null)
  assert.equal(underPublicBase('/orders'), '/crm/orders')
  assert.equal(underPublicBase('/crm/orders'), '/crm/orders')
  assert.equal(underPublicBase('https://api.example'), 'https://api.example')
  assert.equal(underPublicBase('//cdn.example'), '//cdn.example')
  // at the root of a host nothing changes
  setMount('/products')
  assert.equal(currentPublicBase(), '')
  assert.equal(pathOfRoute('/products/new', '/products'), '/products/new')
  assert.equal(underPublicBase('/orders'), '/orders')
  assert.equal(mateuAssetBase('http://dev'), '')
})

test('mount: read once at boot — path mode under a mount, hash mode without <mateu-ui>', () => {
  const doc = (attrs) => ({ querySelector: (sel) => (sel === 'mateu-ui' && attrs
    ? { getAttribute: (n) => (n in attrs ? attrs[n] : null) } : null) })
  assert.equal(initMount(doc({ baseUrl: '/console' })), '/console')
  assert.equal(isPathMode(), true)
  assert.equal(mateuBase('http://localhost:9005'), '/console')
  // static things stay at the backend root, as on the Vaadin renderer
  assert.equal(mateuAssetBase('http://localhost:9005'), '')
  assert.equal(urlOfRoute(''), '/console')
  assert.equal(urlOfRoute('/orders?x=1'), '/console/orders?x=1')
  assert.equal(currentRouteOf({ pathname: '/console/orders', search: '?x=1', hash: '' }), '/orders?x=1')
  assert.equal(currentRoutePathOf({ pathname: '/console/orders', search: '?x=1', hash: '' }), '/orders')
  assert.equal(currentRouteOf({ pathname: '/console', search: '', hash: '' }), '')
  // an App's homeRoute comes in full: the route is the part under the mount
  assert.equal(routeUnderMount('/console/home'), '/home')
  assert.equal(routeUnderMount('/console/home?x=1'), '/home?x=1')
  assert.equal(routeUnderMount('/console'), '')
  assert.equal(routeUnderMount('section1'), 'section1')
  assert.equal(routeUnderMount(''), '')
  // the root mount: today's behaviour
  assert.equal(initMount(doc({ baseUrl: '' })), '')
  assert.equal(mateuBase('http://localhost:9005'), '')
  assert.equal(urlOfRoute(''), '/')
  assert.equal(currentRouteOf({ pathname: '/', search: '', hash: '' }), '')
  // vb-serve / VB hosted: no <mateu-ui> → hash routes and the dev constant
  assert.equal(initMount(doc(null)), null)
  assert.equal(isPathMode(), false)
  assert.equal(mateuBase('http://localhost:9005'), 'http://localhost:9005')
  assert.equal(mateuAssetBase('http://localhost:9005'), 'http://localhost:9005')
  assert.equal(urlOfRoute('/orders'), '#/orders')
  assert.equal(currentRouteOf({ pathname: '/', search: '', hash: '#/orders?x=1' }), '/orders?x=1')
  assert.equal(currentRoutePathOf({ pathname: '/', search: '', hash: '#/orders?x=1' }), '/orders')
  setMount(null)
})

test('mount: a static page (CDN) names its backend with <meta name="mateu-backend">', () => {
  const doc = (ui, backend) => ({ querySelector: (sel) => {
    if (sel === 'mateu-ui') return ui ? { getAttribute: (n) => (n in ui ? ui[n] : null) } : null
    if (sel === 'meta[name="mateu-backend"]') return backend == null ? null : { getAttribute: (n) => (n === 'content' ? backend : null) }
    return null
  } })
  // the jar's deployable page: hash mode, empty tag = same origin (the host proxies /mateu/*)
  assert.equal(initMount(doc(null, '')), null)
  assert.equal(isPathMode(), false)
  assert.equal(mateuBase('http://localhost:9005'), '')
  assert.equal(mateuAssetBase('http://localhost:9005'), '')
  assert.equal(urlOfRoute('/products'), '#/products')
  // the alternative path: the backend's URL in the tag
  initMount(doc(null, 'https://api.example.com/'))
  assert.equal(mateuBase(''), 'https://api.example.com')
  assert.equal(mateuAssetBase(''), 'https://api.example.com')
  initMount(doc(null, 'https://api.example.com/crm'))
  assert.equal(mateuBase(''), 'https://api.example.com/crm')
  assert.equal(mateuAssetBase(''), 'https://api.example.com', 'static things live at the backend root')
  // no tag: the app constant decides (vb-serve / VB hosted, as before)
  initMount(doc(null, null))
  assert.equal(mateuBase('http://localhost:9005'), 'http://localhost:9005')
  // a server page (<mateu-ui>) never reads the tag
  initMount(doc({ baseUrl: '/console' }, 'https://api.example.com'))
  assert.equal(mateuBase('http://dev'), '/console') // NOSONAR: test inputs of the URL rule, never requested
  assert.equal(mateuAssetBase('http://dev'), '') // NOSONAR: test inputs of the URL rule, never requested
  setMount(null)
  // the rule, identical to libs/mateu pageBackend.ts
  const warn = console.warn; console.warn = () => {}
  try {
    assert.equal(normalizePageBackend('  '), '')
    assert.equal(normalizePageBackend('/admin/'), '/admin')
    for (const bad of ['javascript:alert(1)', 'api.example.com', '//evil.example', '/\\evil', 'https://a b', 'https://x/?q=1', 'ftp://x']) { // NOSONAR: test inputs of the URL rule, never requested
      assert.equal(normalizePageBackend(bad), '', bad)
    }
  } finally { console.warn = warn }
  assert.equal(pageBackendOf(null), '')
  assert.equal(assetRootOf('/admin'), '')
})

test('mount: an in-content link is a screen of the app only below the mount, and its route drops the mount', () => {
  const loc = { href: 'https://h/console/a', origin: 'https://h', pathname: '/console/a', search: '' }
  const a = (href) => ({ getAttribute: (n) => (n === 'href' ? href : null) })
  const route = (href) => inAppRouteOfLink(a(href), { button: 0 }, loc, false, '/console')
  assert.equal(route('/console/orders/3?x=1'), '/orders/3?x=1')
  assert.equal(route('/console'), '/')
  assert.equal(route('/other/app'), null)
  assert.equal(route('/console/_inbox'), null)
  // the chains use the bridge, not window.location.pathname, as the route
  const shell = webApp('pages/shell-page-chains/loadMateuShell.js')
  assert.match(shell, /bridge\.initMount\(document\)/)
  assert.match(shell, /bridge\.currentRouteOf\(window\.location\)/)
  assert.match(shell, /bridge\.currentMount\(\)/)
  for (const chain of ['pages/shell-page-chains/onMateuNavigate.js', 'pages/shell-page-chains/loadMateuShell.js',
    'flows/main/pages/main-start-page-chains/runMateuAction.js', 'flows/main/pages/main-start-page-chains/runMateuSearch.js']) {
    assert.doesNotMatch(webApp(chain).replace(/bridge\.mateu(Asset)?Base\(\$application\.constants\.mateuBaseUrl\)/g, ''),
      /\$application\.constants\.mateuBaseUrl/, chain + ' reads the base without the mount')
  }
})

test('mount: an @UI that is not an App (a page, a crud) boots as a fresh load of the mount', () => {
  // what demo-vb's @UI("/hello") HelloPage answers to the bootstrap (sync/_no_route, __load__)
  const page = { fragments: [{ targetComponentId: null, component: { type: 'ServerSide', id: 'x',
    serverSideType: 'io.mateu.mdd.demovb.infra.in.ui.HelloPage', route: '_empty',
    children: [{ type: 'ClientSide', metadata: { type: 'Page', title: 'Hola' } }] } }] }
  assert.equal(bootstrapHasApp(page), false)
  // and @UI("/products") ProductsCrud: an error, no fragments
  assert.equal(bootstrapHasApp({ messages: [{ variant: 'error', text: '__load__ not supported by ProductsCrud' }], fragments: [] }), false)
  // an App (the root of a console) keeps the menu's home
  assert.equal(bootstrapHasApp({ fragments: [{ component: { type: 'ClientSide', metadata: { type: 'App', menu: [] } } }] }), true)
  assert.equal(bootstrapHasApp({ fragments: [{ component: { type: 'ServerSide', serverSideType: 'X',
    children: [{ type: 'ClientSide', metadata: { type: 'App' } }] } }] }), true)
  assert.equal(bootstrapHasApp(null), false)
  // …and its content loads with the mount ROOT consumed: "", never "/"
  assert.equal(mediatorConsumedRoute({ rootRoute: '' }, '/'), '')
  assert.equal(mediatorConsumedRoute({ rootRoute: '' }, ''), '')
  assert.equal(mediatorConsumedRoute({ rootRoute: '/products' }, '/products/7'), '/products')
  assert.equal(mediatorConsumedRoute({}, '/orders'), '/orders')
  // a deep link to a RECORD of a root crud (/P-001): the mediator App says the root is consumed
  // (homeConsumedRoute "" + rootRoute ""), not its _route, which is the record
  const rootMediator = mediatorOf({ tree: { type: 'ServerSide', children: [{ type: 'ClientSide', metadata: {
    type: 'App', variant: 'MEDIATOR', rootRoute: '', homeConsumedRoute: '', homeRoute: '/P-001',
    homeServerSideType: 'com.example.app.Products' } }] }, state: { _route: '/P-001' } })
  assert.equal(rootMediator.rootRoute, '')
  assert.equal(mediatorConsumedRoute(rootMediator, '/P-001'), '')
  // a crud mounted at /products keeps consuming its own path
  const productsMediator = mediatorOf({ tree: { type: 'ServerSide', children: [{ type: 'ClientSide', metadata: {
    type: 'App', variant: 'MEDIATOR', rootRoute: '/products/7', homeConsumedRoute: '/products' } }] }, state: { _route: '/7' } })
  assert.equal(mediatorConsumedRoute(productsMediator, '/products/7'), '/products')
  // and a row click on the root crud flips to /P-002, not //P-002
  assert.equal(composeInnerRoute(mediatorBaseOf({ route: '', consumedRoute: '' }, '/'), '/P-002'), '/P-002')
  // …and Edit on a record opened by a deep link (/P-003): /P-003/edit, not /P-003/P-003/edit
  assert.equal(composeInnerRoute(mediatorBaseOf({ route: '/P-003', consumedRoute: '', mountRoot: true }, '/P-003'), '/P-003/edit'), '/P-003/edit')
  assert.equal(composeInnerRoute(mediatorBaseOf({ route: '/products', consumedRoute: '/products' }, '/products'), '/7'), '/products/7')
  // @UI("") on a crud: the bootstrap now answers its MEDIATOR App (the load, not an error) — still
  // a mount without a shell
  assert.equal(bootstrapHasApp({ fragments: [{ component: { type: 'ServerSide', serverSideType: 'com.example.app.Products',
    children: [{ type: 'ClientSide', metadata: { type: 'App', variant: 'MEDIATOR' } }] } }] }), false)
  assert.match(webApp('pages/shell-page-chains/loadMateuShell.js'), /bridge\.setMountWithoutApp\(withoutApp\)/)
  assert.match(readFileSync(join(here, 'transport.mjs'), 'utf8'), /consumedRoute: '_empty'/)
})

test('enum cells: a column with valueLabels shows "In house", the row keeps IN_HOUSE', () => {
  const labels = { IN_HOUSE: 'In house', DEPARTED: 'Checked out' }
  const ctx = { tree: { metadata: { type: 'Crud', columns: [
    { metadata: { id: 'guest', label: 'Guest' } },
    { metadata: { id: 'status', label: 'Status', valueLabels: labels } },
    { metadata: { id: 'state', label: 'State', dataType: 'status', valueLabels: labels, tones: { DEPARTED: 'danger' } } },
  ] }, children: [] }, data: { crud: { page: { content: [
    { _rowNumber: 0, guest: 'Ada', status: 'IN_HOUSE', state: 'DEPARTED' },
  ], totalElements: 1 } } } }
  const listing = listingBaseOf(ctx)
  const status = listing.columns.find((c) => c.id === 'status')
  assert.equal(status.field, 'status' + LABEL_CELL_SUFFIX)
  const row = listing.rows[0]
  assert.equal(row['status' + LABEL_CELL_SUFFIX], 'In house')
  assert.equal(row.status, 'IN_HOUSE')
  // a status badge reads the label, toned by the RAW value
  assert.equal(row.state.message, 'Checked out')
  assert.equal(row.state.type, 'DANGER')
  // what a selection hands back is the row as it arrived
  const [picked] = selectedRowsOf(listing.rows, { all: true, keys: [], except: [] })
  assert.equal(picked.status, 'IN_HOUSE')
  assert.equal(picked.state, 'DEPARTED')
  assert.equal(Object.keys(picked).some((k) => k.endsWith(LABEL_CELL_SUFFIX)), false)
  // a row CLICK hands the row back as it arrived too (the 'view' parameters)
  assert.deepEqual(rowAsArrived(listing.rows[0]), { _rowNumber: 0, guest: 'Ada', status: 'IN_HOUSE', state: 'DEPARTED' })
  assert.equal(valueLabelOf({ valueLabels: labels }, 'DUE_OUT'), 'DUE_OUT')
  assert.equal(valueLabelOf({}, 'IN_HOUSE'), 'IN_HOUSE')
})

test('a listing with a column group: every leaf column is a table column, the group label prefixing it', () => {
  const ctx = { tree: { metadata: { type: 'Crud', columns: [
    { metadata: { id: 'room', label: 'Room' } },
    { metadata: { type: 'GridGroupColumn', id: 'occ', label: 'Occupancy', columns: [
      { metadata: { type: 'GridColumn', id: 'adults', label: 'Adults', sortable: true } },
      { metadata: { type: 'GridColumn', id: 'children', label: 'Children' } },
    ] } },
  ] }, children: [] }, data: { crud: { page: { content: [{ _rowNumber: 0, room: '101', adults: 2, children: 0 }], totalElements: 1 } } } }
  const listing = listingBaseOf(ctx)
  assert.deepEqual(listing.columns.map((c) => [c.id, c.headerText]),
    [['room', 'Room'], ['adults', 'Occupancy · Adults'], ['children', 'Occupancy · Children']])
  assert.equal(listing.rows[0].adults, 2)
})

test('@Compact listing: the table takes JET display="grid" (dense rows), a plain one stays "list"', () => {
  const ctxOf = (compact) => ({ tree: { metadata: { type: 'Crud', compact, columns: [{ metadata: { id: 'name' } }] }, children: [] },
    data: { crud: { page: { content: [], totalElements: 0 } } } })
  assert.equal(listingBaseOf(ctxOf(true)).display, 'grid')
  assert.equal(listingBaseOf(ctxOf(false)).display, 'list')
})

atest('navigating to another screen starts it at its top — not on back/forward, a live reload, or embedded', async () => {
  // leaving a long wizard from its last step, the reservation's page opened scrolled down, its top
  // under the pinned header
  const calls = []
  const win = { scrollTo: (x, y) => calls.push([x, y]) }
  assert.equal(scrollToTopOnNavigate({ event: { detail: { route: '/reservas/st-noah' } } }, win), true)
  assert.deepEqual(calls, [[0, 0]])
  // the browser restores its own position on back/forward and a deep link; a live reload keeps it
  assert.equal(scrollToTopOnNavigate({ fromUrl: true }, win), false)
  assert.equal(scrollToTopOnNavigate({ liveState: {} }, win), false)
  // embedded in a host page the scroll is the host's
  const { setEmbeddedHost } = await import('./embedded.mjs')
  setEmbeddedHost({})
  try { assert.equal(scrollToTopOnNavigate({}, win), false) } finally { setEmbeddedHost(null) }
  assert.equal(calls.length, 1)
})

atest('the old screen does not jump to its top before the new one is there', async () => {
  // «Open the Met» halfway down the welcome page: the page scrolled up at the click, and only then
  // did the museum arrive. Now: when the new screen lands, or when the old one is hidden (0.5 s)
  const calls = []
  const timers = []
  const win = {
    scrollTo: (x, y) => calls.push([x, y]),
    setTimeout: (fn, ms) => { timers.push({ fn, ms, cleared: false }); return timers.length - 1 },
    clearTimeout: (id) => { timers[id].cleared = true },
  }
  const landed = scrollToTopWhenReplaced({ event: { detail: { route: '/museums/1' } } }, win)
  assert.deepEqual(calls, [])
  assert.equal(timers[0].ms, 500)
  assert.equal(landed(), true)
  assert.deepEqual(calls, [[0, 0]])
  assert.equal(timers[0].cleared, true)
  assert.equal(landed(), false)
  // a slow load: the old screen hides at 0.5 s and the page goes up then, once
  const slow = scrollToTopWhenReplaced({}, win)
  timers[1].fn()
  assert.equal(calls.length, 2)
  assert.equal(slow(), false)
  assert.equal(calls.length, 2)
  // back/forward keeps the browser's position, as before
  assert.equal(scrollToTopWhenReplaced({ fromUrl: true }, win)(), false)
  assert.equal(calls.length, 2)
})

atest('an in-place re-render keeps the reader where they were: scroll and focus come back, a navigation still starts at the top', async () => {
  // an editor @Button at the bottom of a long edit form re-renders the form in place (same id and
  // type): the re-stamped form was briefly shorter than the window, the browser clamped the scroll
  // to 0 and the reader landed back at the top of the page
  const listeners = {}
  const el = (attrs = {}, parent = null) => ({
    attrs, parentElement: parent, isConnected: true, scrollTop: 0, scrollLeft: 0, focused: 0,
    hasAttribute: (a) => a in attrs, getAttribute: (a) => attrs[a],
    closest(sel) { for (let e = this; e; e = e.parentElement) if (sel.split(',').some((s) => s.trim().slice(1, -1) in e.attrs)) return e; return null },
    querySelector: () => null, focus() { this.focused++; doc.activeElement = this },
  })
  const root = el()
  const body = el({}, root)
  const drawerBody = el({}, body)
  const button = el({ 'data-action-id': 'action-on-editor-insert"Medium' }, drawerBody)
  const inner = el({}, button)
  const replaced = el({ 'data-action-id': 'action-on-editor-insert"Medium' }, drawerBody)
  replaced.querySelector = (sel) => (sel.startsWith('button') ? inner2 : null)
  const inner2 = el({}, replaced)
  const doc = {
    scrollingElement: root, documentElement: root, body, activeElement: inner,
    addEventListener: (e, fn) => { listeners[e] = fn }, removeEventListener: (e) => { delete listeners[e] },
    querySelector: (sel) => (sel === '[data-action-id="action-on-editor-insert\\"Medium"]' ? replaced : null),
  }
  const timers = []
  const win = { setTimeout: (fn) => { timers.push(fn); return timers.length } }
  root.scrollTop = 541
  drawerBody.scrollTop = 120
  const kept = keepViewport(doc, win)
  assert.deepEqual(kept.scrollers.map((s) => s.top), [541, 120])
  assert.equal(kept.focusSelector, '[data-action-id="action-on-editor-insert\\"Medium"]')
  // the answer is painted: the page jumped to its top and the pressed button was replaced
  root.scrollTop = 0
  drawerBody.scrollTop = 0
  inner.isConnected = false
  assert.equal(kept.restore(), true)
  assert.deepEqual([root.scrollTop, drawerBody.scrollTop], [541, 120])
  assert.equal(doc.activeElement, inner2)
  // VB binds asynchronously: it keeps putting the position back for a moment…
  root.scrollTop = 0
  timers.shift()()
  assert.equal(root.scrollTop, 541)
  // …until the reader scrolls, types or clicks: never fighting the user
  listeners.wheel()
  root.scrollTop = 30
  timers.shift()()
  assert.equal(root.scrollTop, 30)
  // the focus is never taken from a field the reader is in
  inner2.focused = 0
  const field = el({ 'data-field-id': 'body' }, body)
  doc.activeElement = field
  const again = keepViewport(doc, win)
  doc.activeElement = field
  again.restore()
  assert.equal(inner2.focused, 0)
  assert.equal(focusSelectorOf(field), '[data-field-id="body"]')
  assert.equal(focusSelectorOf(el()), '')
  assert.equal(focusSelectorOf(null), '')
  // no DOM (a test, a worker): nothing to keep
  assert.equal(keepViewport(null, null).restore(), false)
  // which answers keep it: the same screen re-rendered, a state change, an overlay — not another screen
  assert.equal(keepsViewport({}), true)
  assert.equal(keepsViewport({ navigate: {} }), true)
  assert.equal(keepsViewport({ navigate: { route: '/docs' } }), false)
  assert.equal(keepsViewport({ navigate: { url: 'https://x' } }), false)
  assert.equal(keepsViewport({ flipRoute: '/d1' }), false)
  assert.equal(keepsViewport({ reRendered: true }), false)
  // the chain takes it before the action leaves and restores it only when keepsViewport says so
  const here = new URL('.', import.meta.url).pathname
  const chain = readFileSync(here + '../webApps/vbredwoodapp/flows/main/pages/main-start-page-chains/runMateuAction.js', 'utf8')
  const sent = chain.search(/bridge\.runMateuAction\(\s*base, transportCtx/)
  assert.ok(sent > 0 && chain.indexOf('bridge.keepViewport()') > 0 && chain.indexOf('bridge.keepViewport()') < sent)
  assert.match(chain, /if \(bridge\.keepsViewport\(\{ navigate: effects\.navigate, flipRoute, reRendered \}\)\) viewport\.restore\(\)/)
})

for (const [name, fn] of pending) { await fn(); console.log(`  ✓ ${name}`); pass++ }
void HOST_ID

import { meterAtomOf } from './reduceContexts.mjs'
import { flatAtoms } from './reduceContexts.mjs'

test('Meter: its unit, its thresholds and its fill percent (mateu-meter); a MetricCard icon; the info status tone', () => {
  // the unit after the value (it was «98 / 100»), the fill percent as the caption when none is given
  const m = meterAtomOf({ label: 'Attendance', value: 98, max: 100, unit: '%' })
  assert.equal(m.valueText, '98 %')
  assert.equal(m.caption, '98 %')
  assert.equal(m.hasThresholds, false, 'no thresholds: JET\'s progress bar, as before')
  assert.equal(meterAtomOf({ value: 3, max: 10, caption: 'used' }).valueText, '3 / 10')
  assert.equal(meterAtomOf({ value: 3, max: 10, caption: 'used' }).caption, 'used')
  // warnAt / dangerAt: the fill's tone (success below, warning from warnAt, error from dangerAt)
  const tone = (value) => meterAtomOf({ value, max: 100, warnAt: 70, dangerAt: 90 }).fillClass
  assert.deepEqual([tone(50), tone(70), tone(95)], ['mateu-meter-fill mateu-meter-success', 'mateu-meter-fill mateu-meter-warning', 'mateu-meter-fill mateu-meter-error'])
  assert.equal(meterAtomOf({ value: 150, max: 100, warnAt: 70 }).fillWidth, '100%')
  // money keeps its value against its limit
  assert.match(meterAtomOf({ value: 1710.5, max: 2000, unit: '€' }, (x) => x, (v) => '€ ' + v).valueText, /€ 1710.5 \/ € 2000/)
  // MetricCard.icon is not shown on Redwood ("pure KPI, like in Spectra"): the KPI carries no icon
  for (const icon of ['vaadin:users', '📝', undefined]) {
    const k = metricOf({ title: 'Students', value: 412, icon })
    assert.deepEqual([k.iconClass, k.iconText], [undefined, undefined], String(icon))
  }
  // a StatusItem in the info tone has a colour (it was the secondary grey)
  const list = islandContentOf({ state: {}, data: {}, tree: node({ type: 'StatusList', items: [{ id: 'a', title: 'A', status: 'Info', statusColor: 'info' }] }) })
  assert.equal(list[0].items[0].items[0].statusClass, 'mateu-text-info')
  const css = webApp('resources/css/app.css')
  for (const cls of ['mateu-text-info', 'mateu-meter-success', 'mateu-meter-warning', 'mateu-meter-error']) assert.match(css, new RegExp('\\.' + cls + ' \\{'))
})

// ── Spectra adoption (phase A): KPI band = oj-sp-scoreboard, EmptyState CTA, typed inputs ────────
test('Scoreboard → oj-sp-scoreboard items: nothing a MetricCard says is dropped', () => {
  // a percentage trend → the period-change indicator (signed by the label, else by the trend)
  assert.deepEqual(scoreboardTrendOf('up', '+8% vs last month'), { periodChangeIndicator: { value: 8, comparisonPeriod: 'vs last month' }, trendColor: 'success' })
  // a metric that is better low (overdue): the arrow stays, the colours swap; neutral stays neutral
  assert.deepEqual(scoreboardTrendOf('down', '12%', true), { periodChangeIndicator: { value: -12, comparisonPeriod: '' }, trendColor: 'success' })
  assert.equal(scoreboardTrendOf('up', '+112', true).badge.status, 'danger')
  assert.equal(scoreboardTrendOf('neutral', 'flat', true).trendColor, 'neutral')
  assert.match(metricOf({ trend: 'down', lowerIsBetter: true }).trendClass, /mateu-trend-up/)
  assert.match(metricOf({ trend: 'down' }).trendClass, /mateu-trend-down/)
  assert.deepEqual(scoreboardTrendOf('down', '12%'), { periodChangeIndicator: { value: -12, comparisonPeriod: '' }, trendColor: 'danger' })
  assert.equal(scoreboardTrendOf('down', '-3,5 % WoW').periodChangeIndicator.value, -3.5)
  // anything else → a badge with the arrow, coloured by the trend (the indicator would print "%")
  assert.deepEqual(scoreboardTrendOf('up', '+112'), { badge: { text: '▲ +112', status: 'success' }, trendColor: 'success' })
  // neutral is no direction: no glyph (Redwood drew ■, no other renderer does — kpi-trend.json, 3.4)
  assert.deepEqual(scoreboardTrendOf('neutral', 'stable').badge, { text: 'stable', status: 'neutral' })
  assert.deepEqual(scoreboardTrendOf('', ''), {})
  // value + unit → metric; timeframe + description → meta
  const m = metricOf({ title: 'NPS', value: 62, unit: 'pts', timeframe: 'Last 30 days', description: 'Net promoter score', trend: 'neutral', trendLabel: 'stable' })
  const item = scoreboardItemOf(m, 3)
  assert.deepEqual([item.id, item._rowNumber, item.title, item.metric, item.meta], ['k3', 3, 'NPS', '62 pts', 'Last 30 days · Net promoter score'])
  // the band: one item per card, actionable when any card drills in (installScoreboards runs it)
  const band = scoreboardAtomOf([metricOf({ title: 'A', value: 1 }), metricOf({ title: 'B', value: 2, actionId: 'openB' })])
  assert.deepEqual(band.sbItems.map((i) => i.id), ['k0', 'k1'])
  assert.equal(band.sbActionable, true)
  assert.equal(scoreboardAtomOf([metricOf({ title: 'A', value: 1 })]).sbActionable, false)
})

test('Scoreboard: the band carries its items as consecutive MetricCards join it; the page paints oj-sp-scoreboard', () => {
  const reg = fixture('dashboard').reduce((r, inc) => reduceContexts(r, inc), empty())
  const kpis = hostContentOf(reg.contexts[HOST_ID], null, { title: 'Dashboard' })[0].items.find((a) => a.isScoreboard)
  assert.deepEqual(kpis.sbItems.map((i) => i.title), kpis.metrics.map((x) => x.title))
  assert.equal(kpis.sbActionable, true, 'In house drills in')
  const page = webApp('flows/main/pages/main-start-page.html')
  const surfaces = (page.match(/<!-- @atoms /g) || []).length
  // one per atoms surface (a KPI band is not painted inside layout-box cells), plus the dashboard
  // landing page's `kpi` slot
  assert.equal(page.split('<oj-sp-scoreboard :id="[[ $current.data.sbId ]]" class="mateu-sp-scoreboard').length - 1, surfaces + 1)
  assert.match(kpis.sbId, /^mateuKpis\d+$/)
  const imports = JSON.parse(webApp('flows/main/pages/main-start-page.json')).imports.components
  for (const c of ['oj-sp-scoreboard', 'oj-sp-input-email', 'oj-sp-input-url', 'oj-sp-input-currency']) assert.ok(imports[c], c)
})

test('EmptyState: the call to action is oj-sp-empty-state\'s own primaryAction', () => {
  assert.deepEqual(emptyStateAtomOf({ actionId: 'go', actionLabel: 'Create' }).primaryAction, { label: 'Create', type: 'callToAction', display: 'on' })
  assert.equal(emptyStateAtomOf({ title: 'Nothing' }).primaryAction, null)
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.match(page, /primary-action="\[\[ \$current\.data\.primaryAction \]\]"\s+on-sp-primary-action="\[\[ \$listeners\.hostBlockAction \]\]"/)
  assert.match(page, /on-sp-primary-action="\[\[ \$listeners\.islandBlockAction \]\]"/)
})

test('email / link / money fields → oj-sp-input-email / -url / -currency (the currency travels with the field)', () => {
  const md = (extra) => ({ type: 'FormField', fieldId: 'x', label: 'X', dataType: 'string', ...extra })
  const email = layoutFieldOf(md({ stereotype: 'email' }), { x: 'a@b.c' })
  assert.deepEqual([email.isEmail, email.isText, email.value], [true, false, 'a@b.c'])
  const url = layoutFieldOf(md({ stereotype: 'link', readOnly: true }), { x: 'https://mateu.io' })
  assert.deepEqual([url.isUrl, url.readonly, url.isText], [true, true, false])
  // an Amount brings its own currency; a declared one wins; EUR otherwise
  const amount = layoutFieldOf(md({ dataType: 'money', stereotype: 'money' }), { x: { currency: 'usd', value: 12.5, locale: 'en-US' } })
  assert.deepEqual([amount.isMoney, amount.currency, amount.value], [true, 'USD', 12.5])
  assert.equal(layoutFieldOf(md({ dataType: 'number', stereotype: 'money', attributes: [{ key: 'currency', value: 'GBP' }] }), { x: 3 }).currency, 'GBP')
  assert.equal(layoutFieldOf(md({ dataType: 'number', stereotype: 'money' }), { x: 3 }).currency, 'EUR')
  // the section form (formSectionsOf) shows an Amount's number too (it painted the field empty)
  const tree = { type: 'ServerSide', metadata: { type: 'Form' }, children: [{ metadata: { type: 'FormField', fieldId: 'dep', label: 'Deposit', dataType: 'money', stereotype: 'money' } }] }
  const f = formSectionsOf(tree, { dep: { currency: 'GBP', value: 320, locale: 'en-GB' } }, {}).flatMap((s) => s.fields).find((x) => x.fieldId === 'dep')
  assert.deepEqual([f && f.isMoney, f && f.value, f && f.currency], [true, 320, 'GBP'])
  // every copy of the fields carries the three Spectra inputs, each with ITS change listener
  const page = webApp('flows/main/pages/main-start-page.html')
  const surfaces = (page.match(/<!-- @atoms /g) || []).length
  for (const tag of ['<oj-sp-input-currency', '<oj-sp-input-email', '<oj-sp-input-url']) assert.equal(page.split(tag).length - 1, surfaces + FIELD_COPIES_OUTSIDE_ATOMS, tag)
})


test('a server NavigateTo OUTSIDE the mount is a browser path (as on the web renderer); inside it, a route of the app', () => {
  // the showcase: /dashboard-demo's openOrders answers URI.create("/products") — another @UI's mount
  setMount('/dashboard-demo')
  assert.equal(pathLeavingMountOf('/products'), '/products')
  assert.equal(pathLeavingMountOf('/products?x=1'), '/products?x=1')
  // under the mount (a crud's inner route), relative, protocol-relative: the app's own
  assert.equal(pathLeavingMountOf('/dashboard-demo/3'), null)
  assert.equal(pathLeavingMountOf('/dashboard-demo'), null)
  assert.equal(pathLeavingMountOf('orders'), null)
  assert.equal(pathLeavingMountOf('//evil.example'), null)
  assert.equal(pathLeavingMountOf('/\\evil.example'), null)
  // a route the app's own menu names (an App @UI("/app") lists '/section1'), and below it
  const menu = [{ label: 'S', route: '/section1', submenus: [{ label: 'T', route: '/section2' }] }, { remote: true, routePrefix: '/billing' }]
  assert.deepEqual(menuRoutesOf(menu), ['/section1', '/section2', '/billing'])
  for (const r of ['/section1', '/section2/7', '/billing/invoices']) assert.equal(pathLeavingMountOf(r, menuRoutesOf(menu)), null, r)
  // the chains' entry: it loads the page when it leaves (a URL is another tab's business), else not
  const assigned = []
  const win = { location: { assign: (p) => assigned.push(p) } }
  assert.equal(leftMountFor({ route: '/products' }, { shell: { menu } }, win), true)
  assert.equal(leftMountFor({ route: '/section1' }, { shell: { menu } }, win), false)
  assert.equal(leftMountFor({ url: 'https://x' }, null, win), false)
  assert.deepEqual(assigned, ['/products'])
  // a header arrow: a path of another mount loads; a route of the app is asked for, once
  const asked = []
  const doc = { dispatchEvent: (e) => asked.push(e.detail.route) }
  requestPeerNavigation('/section1', { shell: { menu } }, doc)
  requestPeerNavigation('orders/2', { shell: { menu } }, doc)
  assert.deepEqual(asked, ['/section1', 'orders/2'])
  // the root mount and hash mode: every route is the app's
  setMount('')
  assert.equal(pathLeavingMountOf('/products'), null)
  setMount(null)
  assert.equal(pathLeavingMountOf('/products'), null)
})

test('Dashboard on Redwood: Spectra\'s grid UNLESS the dashboard declares its own geometry (colSpan/rowSpan ≠ 1, fixed columns)', () => {
  const panel = (title, extra = {}) => node({ type: 'DashboardPanel', title, colSpan: 1, rowSpan: 1, ...extra }, [node({ type: 'Text', text: title })])
  const dash = (panels, gridMeta = {}) => ({ type: 'ServerSide', id: 'd', children: [node({ type: 'ResponsiveGrid', ...gridMeta }, [
    node({ type: 'Scoreboard' }, [node({ type: 'MetricCard', title: 'Revenue', value: 1 })]), ...panels])] })
  const useGrid = (tree) => dashboardOf({ id: HOST_ID, kind: 'host', tree, state: {}, data: {} }).useGrid
  // nothing declared (the defaults: colSpan/rowSpan 1, columns() = 0 → no tracks): Spectra's grid
  assert.equal(useGrid(dash([panel('A'), panel('B'), panel('C')])), true)
  // a fluent DashboardPanel with 0 spans is "not declared" too
  assert.equal(useGrid(dash([panel('A', { colSpan: 0, rowSpan: 0 }), panel('B')])), true)
  // a panel spanning two columns or two rows: our grid, which honours it
  assert.equal(useGrid(dash([panel('A', { colSpan: 2 }), panel('B')])), false)
  // …and our grid gives each panel its width: the spanning one takes twice the twelfths of the other
  const spanned = dashboardOf({ id: HOST_ID, kind: 'host', tree: dash([panel('A', { colSpan: 2 }), panel('B')]), state: {}, data: {} })
  const xl = (b) => parseInt((b.blockClass.match(/oj-xl-(\d+)/) || [])[1] || '0', 10)
  assert.equal(xl(spanned.panels[0]), 2 * xl(spanned.panels[1]), spanned.panels.map((b) => b.blockClass).join(' | '))
  // a fixed column count: the panels share the declared tracks (3 columns → a third each)
  const fixed = dashboardOf({ id: HOST_ID, kind: 'host', tree: dash([panel('A'), panel('B'), panel('C')], { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)' }), state: {}, data: {} })
  assert.ok(fixed.panels.every((b) => /oj-md-4/.test(b.blockClass)), fixed.panels.map((b) => b.blockClass).join(' | '))
  assert.equal(useGrid(dash([panel('A'), panel('B', { rowSpan: 2 })])), false)
  // a fixed column count (Dashboard.columns() = 3 → three fill tracks on the wire): our grid
  assert.equal(useGrid(dash([panel('A'), panel('B')], { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)' })), false)
  // …and a legacy DashboardLayout with its own columns
  const legacy = { type: 'ServerSide', id: 'd', children: [node({ type: 'DashboardLayout', columns: 2 }, [panel('A'), panel('B')])] }
  const l = dashboardOf({ id: HOST_ID, kind: 'host', tree: legacy, state: {}, data: {} })
  if (l) assert.equal(l.useGrid, false)
  assert.equal(dashboardDeclaresLayout(legacy, findAllByType(legacy, 'DashboardPanel')), true)
  assert.equal(dashboardDeclaresLayout(dash([panel('A')]), [panel('A')]), false)
})

test('Dashboard declaring header pieces: inside a Page it is still the landing page, and the Page\'s subtitle is its header\'s', () => {
  const dash = node({ type: 'ResponsiveGrid' }, [node({ type: 'Scoreboard' }, [node({ type: 'MetricCard', title: 'Revenue', value: 1 })]),
    node({ type: 'DashboardPanel', title: 'A', colSpan: 1, rowSpan: 1 }, [node({ type: 'Text', text: 'a' })])])
  const tree = { type: 'ServerSide', id: 'd', children: [node({ type: 'Page', title: 'Ops', subtitle: 'Today' }, [dash])] }
  const host = { id: HOST_ID, kind: 'host', tree, state: {}, data: {} }
  const d = dashboardOf(host)
  assert.ok(d, 'the Page wrapper (the declared header) keeps the dashboard branch')
  assert.equal(d.panels.length, 1)
  assert.equal(pageSubtitleOf(host), 'Today')
})

test('Dashboard archetype → oj-sp-dashboard-landing-page: the scoreboard in its kpi slot, the @Panels as oj-sp-dashboard-panel', () => {
  const kpi = (title, extra = {}) => node({ type: 'MetricCard', title, value: 1, ...extra })
  const panel = (title, subtitle, kids, colSpan = 1) => node({ type: 'DashboardPanel', title, subtitle, colSpan }, kids)
  const dash = (panels) => ({ type: 'ServerSide', id: 'd', children: [node({ type: 'ResponsiveGrid' }, [
    node({ type: 'Scoreboard' }, [kpi('Revenue'), kpi('Orders', { actionId: 'openOrders' })]), ...panels])] })
  const three = [panel('Monthly sales', 'Units', [node({ type: 'Text', text: 'body' })]), panel('Mix', '', [node({ type: 'Markdown', markdown: 'x' })]), panel('Notes', '', [node({ type: 'Text', text: 'n' })])]
  const d = dashboardOf({ id: HOST_ID, kind: 'host', tree: dash(three), state: {}, data: {} })
  assert.ok(d)
  assert.deepEqual(d.kpis.map((k) => k.isScoreboard), [true])
  assert.equal(d.kpis[0].sbActionable, true, 'the drill-in rides along')
  assert.deepEqual(d.panels.map((p) => [p.title, p.subtitle]), [['Monthly sales', 'Units'], ['Mix', ''], ['Notes', '']])
  // the panel's title/subtitle are the panel's props, not repeated as its first texts
  assert.deepEqual(d.panels[0].items.map((a) => a.text), ['body'])
  assert.equal(d.useGrid, true, 'up to five panels: Spectra\'s own grid')
  // six panels: the oj-flex row (colSpan kept)
  const six = Array.from({ length: 6 }, (_, i) => panel('P' + i, '', [node({ type: 'Text', text: 't' + i })]))
  assert.equal(dashboardOf({ id: HOST_ID, kind: 'host', tree: dash(six), state: {}, data: {} }).useGrid, false)
  // a hero makes it a welcome; anything else beside the tiles, the generic content
  assert.equal(dashboardOf({ tree: { type: 'ServerSide', children: [node({ type: 'VerticalLayout' }, [node({ type: 'HeroSection', title: 'W' }), ...three])] }, state: {}, data: {} }), null)
  assert.equal(dashboardOf({ tree: { type: 'ServerSide', children: [node({ type: 'VerticalLayout' }, [node({ type: 'Notice', text: 'n' }), ...three])] }, state: {}, data: {} }), null)
  assert.equal(dashboardOf({ tree: { type: 'ServerSide', children: [node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'plain' })])] }, state: {}, data: {} }), null)
  // the page claims it: no generic content, the template's header instead of the VB one
  const plan = hostContentPlanOf({ id: HOST_ID, kind: 'host', tree: dash(three), state: {}, data: {} }, {})
  assert.equal(plan.hostBlocks, null)
  const html = webApp('flows/main/pages/main-start-page.html')
  const at = html.indexOf('<oj-sp-dashboard-landing-page id="mateuDashboardPage"')
  assert.ok(at > 0)
  const body = html.slice(at, html.indexOf('</oj-sp-dashboard-landing-page>', at))
  assert.match(body, /<div slot="kpi">[\s\S]{0,300}<oj-sp-scoreboard/)
  assert.match(body, /<oj-sp-dashboard-grid[\s\S]{0,400}<oj-sp-dashboard-panel/)
  const imports = JSON.parse(webApp('flows/main/pages/main-start-page.json')).imports.components
  for (const c of ['oj-sp-dashboard-landing-page', 'oj-sp-dashboard-grid', 'oj-sp-dashboard-panel']) assert.ok(imports[c], c)
  for (const chain of ['pages/shell-page-chains/onMateuNavigate.js', 'flows/main/pages/main-start-page-chains/runMateuAction.js']) {
    assert.match(webApp(chain), /integratedHeader = !!\(wizardProjection \|\| welcome \|\| archetypes\.dashboard/, chain)
  }
})

test('TodoList archetype → oj-sp-task-organizer-page: its header + the queue as the generic content paints it', () => {
  const queue = node({ type: 'TaskQueue', actionId: 'openTodoItem', groups: [{ label: 'Today (1)', items: [{ id: 'T1', title: 'Call Ada' }] }] })
  const tree = { type: 'ServerSide', id: 't', children: [node({ type: 'Page', title: 'Front desk tasks' }, [
    node({ type: 'Card', content: node({ type: 'CustomField', content: queue }) })])] }
  const todo = todoListOf({ id: HOST_ID, kind: 'host', tree, state: {}, data: {} })
  assert.equal(todo.title, 'Front desk tasks')
  assert.ok(todo.blocks.flatMap((b) => flatAtoms(b.items)).some((a) => a.isQueue), 'the queue atom rides in its slot')
  // the page claims it (no generic content twice) — and a TaskQueue of another archetype is not one
  assert.equal(hostContentPlanOf({ id: HOST_ID, kind: 'host', tree, state: {}, data: {} }, {}).hostBlocks, null)
  // …and the queue + detail page steps aside (it painted the list a second time below)
  assert.equal(taskQueueOf(tree), null)
  const other = { type: 'ServerSide', children: [node({ type: 'TaskQueue', actionId: 'selectCollectionItem', groups: [] })] }
  assert.equal(todoListOf({ tree: other, state: {}, data: {} }), null)
  const html = webApp('flows/main/pages/main-start-page.html')
  const at = html.indexOf('<oj-sp-task-organizer-page id="mateuTodoPage"')
  assert.ok(at > 0)
  assert.match(html.slice(at, html.indexOf('</oj-sp-task-organizer-page>', at)), /mateuTodo\.blocks/)
  assert.ok(JSON.parse(webApp('flows/main/pages/main-start-page.json')).imports.components['oj-sp-task-organizer-page'])
})

// ── Spectra page templates with slots (core/spPages.mjs, phase D2) ──────────────────────────────
const realHost = (name) => reduceContexts(empty(), JSON.parse(readFileSync(join(here, 'fixtures', 'real', name + '.json'), 'utf8'))).contexts[HOST_ID]
const sectionOf = (html, open, close) => { const at = html.indexOf(open); assert.ok(at > 0, open); return html.slice(at, html.indexOf(close, at)) }

test('DataManagement → oj-sp-data-management-page: the view in its default slot, the DockedPanels in its inner drawers', () => {
  const dm = dataManagementPageOf(realHost('tpl-data-management-docked'))
  assert.equal(dm.kind, 'dataManagement')
  assert.equal(dm.title, 'Plan del proyecto')
  const atoms = dm.main.flatMap((b) => flatAtoms(b.items))
  assert.deepEqual(atoms.find((a) => a.isButtons).buttons.map((b) => b.actionId), ['switchToGrid', 'switchToGantt', 'toggleEndPanel', 'toggleBottomPanel'], 'the view switcher + panel toggles stay in the content')
  assert.ok(atoms.some((a) => a.isGrid), 'the grid view')
  assert.ok(!atoms.some((a) => a.isText && a.text === 'Resumen'), 'the end panel is not painted in the content')
  assert.deepEqual([dm.end.title, dm.end.closeActionId, dm.endOpened], ['Resumen', 'toggleEndPanel', 'inner'], 'the end panel: its header row becomes the template header')
  assert.ok(!dm.end.blocks.flatMap((b) => flatAtoms(b.items)).some((a) => a.isButtons), 'its ✕ is the template\'s close, not a button of the body')
  assert.deepEqual([dm.bottom.title, dm.bottom.closeActionId, dm.bottomOpened, dm.bottomOptions.drawerMode], ['Registro', 'toggleBottomPanel', 'inner', 'closable'])
  // a closed panel (only its toggle in the toolbar) leaves its drawer closed
  const other = dataManagementPageOf(realHost('tpl-data-management'))
  assert.deepEqual([other.title, other.endOpened, other.bottomOpened, other.end.on, other.bottom.on], ['Planificación de cursos', 'inner', 'none', true, false])
  // the page claims it
  assert.equal(hostContentPlanOf(realHost('tpl-data-management-docked'), {}).hostBlocks, null)
  assert.equal(dataManagementPageOf({ tree: node({ type: 'VerticalLayout' }), state: {}, data: {} }), null)
})

test('GanttPage → oj-sp-data-management-page: the canvas + detail in the default slot, the persistent drawer docked at the bottom in fixed mode', () => {
  const g = dataManagementPageOf(realHost('tpl-gantt-page'))
  assert.equal(g.kind, 'gantt')
  assert.ok(g.main.flatMap((b) => flatAtoms(b.items)).some((a) => a.isPlanning), 'the oj-gantt canvas')
  assert.ok(g.bottom.on && g.bottom.blocks.length > 0, 'the bottom drawer\'s content')
  assert.equal(g.bottom.closeActionId, '', 'a persistent drawer has no toggle to run')
  assert.equal(g.bottomOptions.drawerMode, 'fixed', 'collapsible = Spectra\'s fixed mode (the handle)')
  const html = webApp('flows/main/pages/main-start-page.html')
  const page = sectionOf(html, '<oj-sp-data-management-page id="mateuDmPage"', '</oj-sp-data-management-page>')
  assert.match(page, /<div slot="innerEnd"[^>]*>\s*<oj-bind-if[^>]*>\s*<oj-sp-general-drawer-template[\s\S]*on-sp-close="\[\[ \$listeners\.dmEndPanelClosed \]\]"/)
  assert.match(page, /<div slot="innerBottom"[^>]*>\s*<oj-bind-if[^>]*>\s*<oj-sp-bottom-drawer-template[\s\S]*drawer-state="\{\{ \$variables\.mateuDmBottomState \}\}"/)
  assert.match(page, /end-opened="\[\[ !\$application\.variables\.mateuNarrow && \$application\.variables\.mateuDm && \$application\.variables\.mateuDm\.endOpened \|\| 'none' \]\]"/)
  const pageJson = JSON.parse(webApp('flows/main/pages/main-start-page.json'))
  assert.ok(pageJson.imports.components['oj-sp-data-management-page'])
  assert.equal(pageJson.eventListeners.dmBottomStateChanged.chains[0].chain, 'dmPanelClosed')
  // a YAML DockedPanel (no toggle action): its ✕ closes it here and it stays closed on that route —
  // putting the state back to 'auto' with the panel still projected reopened it at once
  assert.equal(pageJson.eventListeners.dmBottomStateChanged.chains[0].parameters.panel, 'bottom')
  const yamlPanel = { tree: { type: 'ClientSide', id: 'dm', metadata: { type: 'VerticalLayout' }, children: [
    { type: 'ClientSide', id: 'data-management', metadata: { type: 'VerticalLayout' }, children: [
      { type: 'ClientSide', id: 'data-management-toolbar', metadata: { type: 'HorizontalLayout' }, children: [] },
      { type: 'ClientSide', id: 'data-management-body', metadata: { type: 'VerticalLayout' }, children: [] },
      { type: 'ClientSide', id: 'loans-notes', metadata: { type: 'DockedPanel', title: 'About this data', open: true }, children: [
        { type: 'ClientSide', metadata: { type: 'Text', text: 'Synthetic' }, children: [] }] }] }] },
    state: {}, data: {}, outbound: { route: '/loans' } }
  const open = dataManagementPageOf(yamlPanel)
  assert.ok(open.bottom.on, 'the YAML panel is projected open'); {
    assert.equal(open.bottom.closeActionId, '')
    assert.equal(dataManagementWithoutPanel(open, 'bottom').bottomOpened, 'none')
    closeDockedPanel('loans', 'bottom')
    assert.equal(dataManagementPageOf(yamlPanel).bottom.on, false, 'closed for good on that route')
    assert.equal(dataManagementPageOf({ ...yamlPanel, outbound: { route: '/other' } }).bottom.on, true, 'other routes keep theirs')
  }
  assert.ok(webApp('flows/main/pages/main-start-page-chains/dmPanelClosed.js').includes('bridge.closeDockedPanel('))
  assert.ok(existsSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page-chains', 'dmPanelClosed.js')))
  assert.match(webApp('resources/css/app.css'), /\.mateu-dm-page:not\(\.mateu-dm-transactional\) oj-sp-header-create-edit \[id\$="_cancelAction"\]/, 'no transaction: Cancel/primary hidden')
  // a page declaring a cancel + a primary @Toolbar action (pageHeaderOf → createEdit) shows them:
  // the template's own Cancel/primary run the header's back/primary actions
  assert.match(page, /:class="\[\[ \$application\.variables\.mateuPageHeader\.createEdit \? 'mateu-dm-page mateu-dm-transactional' : 'mateu-dm-page' \]\]"/)
  assert.match(page, /on-sp-primary-action="\[\[ \$listeners\.headerPrimary \]\]"/)
  assert.match(page, /on-sp-cancel="\[\[ \$listeners\.headerGoToParent \]\]"/)
})

test('Spectra fixed-height content areas: our collection fills the area and scrolls itself (a long listing is never cut)', () => {
  // oj-sp-data-management-page's contents area and oj-sp-collection-detail-page's contents are
  // overflow:hidden at the page's height (the dm area shrinks while the bottom drawer is open); Spectra
  // leaves the scrolling to the collection placed there. Without these rules only the first rows of the
  // museums demo's Loans (dm) and Artists (cd) listings showed and the rest could not be reached.
  const css = webApp('resources/css/app.css')
  const page = webApp('flows/main/pages/main-start-page.html')
  for (const [cls, area] of [['mateu-dm-main', 'mateu-dm-page'], ['mateu-cd-collection', 'mateu-cd-page']]) {
    assert.match(page, new RegExp(`<div class="${cls}[ "]`), `${cls} is the element Spectra slots`)
    const rule = css.match(new RegExp(`\\.${area} \\.${cls} \\{[^}]*\\}`))
    assert.ok(rule, `${cls} has its own rule`)
    assert.match(rule[0], /height: 100%/, `${cls} fills the area`)
    assert.match(rule[0], /overflow: auto/, `${cls} scrolls itself`)
    assert.match(rule[0], /box-sizing: border-box/, `${cls}'s padding stays inside the area`)
  }
  // Spectra's own containers are left alone (owner rule: never override Spectra's layout)
  assert.doesNotMatch(css, /oj-sp-data-management-contents-area\s*\{|oj-sp-collection-detail-contents\s*\{/)
})

test('CollectionDetail → oj-sp-collection-detail-page: the collection in its default slot, the server-built detail stamped for the selected item', () => {
  const host = realHost('tpl-collection-detail')
  const title = 'Hotel directory'
  const cd = collectionDetailPageOf(host, { title })
  assert.ok(cd.collection.some((b) => b.items.some((a) => a.isQueue)), 'the cards')
  assert.ok(cd.collection.some((b) => b.items.some((a) => a.isFormLayout)), 'the search form (its debounced auto-save keeps working)')
  assert.deepEqual(cd.selectedItems, [], 'nothing selected')
  assert.ok(cd.noSelection.flatMap((b) => flatAtoms(b.items)).some((a) => a.isEmptyStateAtom), 'emptyDetail() in the noSelection slot')
  // selecting: the selected card carries the server's detail; the template gets only { id }
  const state = JSON.parse(JSON.stringify(host))
  const queue = findAllByType(state.tree, 'TaskQueue')[0]
  queue.metadata.groups[0].items[1].selected = true
  const sel = collectionDetailPageOf(state, { title })
  assert.deepEqual(sel.selectedItems, [{ id: queue.metadata.groups[0].items[1].id }])
  assert.equal(sel.detail.length, 1)
  assert.deepEqual(sel.noSelection, [])
  assert.equal(hostContentPlanOf(host, { title }).hostBlocks, null, 'the page claims it')
  const html = webApp('flows/main/pages/main-start-page.html')
  const page = sectionOf(html, '<oj-sp-collection-detail-page id="mateuCdPage"', '</oj-sp-collection-detail-page>')
  assert.match(page, /selected-items="\[\[ \$application\.variables\.mateuCd\.selectedItems \]\]"/)
  assert.match(page, /<template slot="detailTemplate">[\s\S]*mateuCd\.detail/)
  assert.match(page, /<div slot="noSelection"[\s\S]*mateuCd\.noSelection/)
})

// The CollectionDetail archetype now draws its collection with the ONE listing (wire Crud `collection`,
// gridLayout list or tree — rows + optional children), its rows in the page's data (data.collection).
test('CollectionDetail with a LISTING collection: the page listing (list or tree) in the collection area, the form\'s search above it', () => {
  const flat = realHost('tpl-collection-detail-list')
  assert.equal(pageListingNodeOfForCd(flat.tree).id, 'collection', 'the collection is the page listing, though it sits in the form\'s card')
  const list = listingOfForCd(flat)
  assert.deepEqual(list.rows.map((r) => [r._rowNumber, r.title]), [[0, 'Mirador Palace'], [1, 'Mirador Plaza'], [2, 'Mirador Playa']], 'rows read from data.collection, keyed by position')
  // a LIST ITEM: the caption under the title and the badge beside it, not columns the pane cuts off
  assert.deepEqual(list.columns.map((c) => [c.id, c.template]), [['title', 'cellPrimary']])
  assert.ok(list.rows.every((r) => r.title__primary.title === r.title && r.title__primary.caption === r.caption))
  assert.ok(list.navigable, 'a row opens (the listing\'s view)')
  // navigation through a dataset, not a work table: its counter, no header when no column names
  // itself, no views/columns tools
  assert.equal(list.counter, '3 items')
  assert.ok(list.noTools)
  assert.ok(list.columns.every((c) => c.headerText === '' && c.sortable === 'disabled'))
  assert.match(list.tableClass, /mateu-table-no-header/)
  const cd = collectionDetailPageOf(flat, { title: 'Catalogue' })
  assert.ok(cd.ownSearch, 'the form searches itself: the listing body\'s search box stands aside')
  assert.ok(cd.collection.some((b) => b.items.some((a) => a.isFormLayout)), 'the search field above the listing')
  assert.ok(!cd.collection.some((b) => b.items.some((a) => a.isQueue)), 'no TaskQueue cards any more')
  assert.deepEqual(cd.selectedItems, [])
  assert.ok(cd.noSelection.flatMap((b) => flatAtoms(b.items)).some((a) => a.isEmptyStateAtom))
  assert.equal(hostContentPlanOf(flat, { title: 'Catalogue', listing: true }).hostBlocks, null)

  const tree = realHost('tpl-collection-detail-tree')
  const tl = listingOfForCd(tree)
  assert.deepEqual(tl.rows.map((r) => [r.title, r._treeDepth, !!r.__hasChildren]),
    [['Rooms', 0, true], ['Double room', 1, false], ['Suites', 1, true], ['Junior suite', 2, false], ['Royal suite', 2, false], ['Spa', 0, true], ['Massage', 1, false]])
  assert.equal(tl.columns[0].template, 'cellTreeToggle', 'the first column carries the disclosure')
  // a new search of the collection's own field opens the closed branches again
  setUiValue(tl.rows[0].__uiKey, true)
  assert.equal(listingOfForCd(tree).rows.length, 3, 'Rooms closed: Rooms, Spa, Massage')
  assert.equal(listingOfForCd({ ...tree, state: { search: 'suite' } }).rows.length, 7, 'a new search opens it')
  // a group node does not open: it only expands and collapses
  assert.equal(rowOpens(tl.rows[0]), false)
  assert.equal(rowOpens(tl.rows[1]), true)
  // selected: the state's _selectedId while the row is still there → the template's selectedItems,
  // the server's detail stamped, the row marked current
  const picked = { ...tree, state: { _selectedId: 'junior' } }
  const sel = collectionDetailPageOf(picked, { title: 'Catalogue' })
  assert.deepEqual(sel.selectedItems, [{ id: 'junior' }])
  assert.equal(sel.detail.length, 1)
  assert.deepEqual(sel.noSelection, [])
  assert.deepEqual(listingOfForCd(picked).rows.filter((r) => r.__current).map((r) => r.title), ['Junior suite'])
  // a search dropped the selected row: the server answered the empty detail
  const gone = collectionDetailPageOf({ ...tree, state: { _selectedId: 'nope' } }, { title: 'Catalogue' })
  assert.deepEqual(gone.selectedItems, [])
  assert.equal(gone.detail.length, 0)
  // the chain: a group node toggles instead of opening; the cd page paints the collection blocks first
  const chain = webApp('flows/main/pages/main-start-page-chains/mateuRowClicked.js')
  assert.match(chain, /if \(!bridge\.rowOpens\(row\)\) \{[\s\S]*chain: 'listingTreeToggled'/)
  const html = webApp('flows/main/pages/main-start-page.html')
  const page = sectionOf(html, '<oj-sp-collection-detail-page id="mateuCdPage"', '</oj-sp-collection-detail-page>')
  assert.ok(page.indexOf('mateuCd.collection') < page.indexOf('@listing-body cd'), 'the form\'s blocks above the listing')
  assert.match(page, /<oj-bind-if test="\[\[ !\$application\.variables\.mateuCd\.ownSearch \]\]">\s*<oj-input-search/)
})

test('a listing whose rows open a route marks the row of the page on screen (a YAML collection detail\'s selection)', () => {
  const md = { rowRoute: 'yaml/places/${row.id}' }
  const isCurrent = currentRowTestOf({ state: {}, outbound: { route: '/yaml/places/madrid' } }, { id: 'x' }, md)
  assert.equal(isCurrent({ id: 'madrid' }), true)
  assert.equal(isCurrent({ id: 'palma' }), false)
  assert.equal(currentRowTestOf({ state: {}, outbound: { route: '/yaml/places' } }, { id: 'x' }, {}), null, 'no rowRoute: no notion of current')
})

test('a tree listing is a treegrid: levels, open state, the current row, and the arrow keys', () => {
  const rows = [
    { _rowNumber: 'a', _treeDepth: 0, __hasChildren: true, __uiValue: true },
    { _rowNumber: 'a/0', _treeDepth: 1, __hasChildren: false, __current: true },
    { _rowNumber: 'a/1', _treeDepth: 1, __hasChildren: true, __uiValue: false },
    { _rowNumber: 'b', _treeDepth: 0, __hasChildren: false },
  ]
  const marks = treeRowMarksOf(rows)
  assert.deepEqual(marks.map((m) => [m.level, m.expandable, m.expanded, m.current]),
    [[1, true, true, false], [2, false, false, true], [2, true, false, false], [1, false, false, false]])
  // a flat listing: only its current row says something
  assert.deepEqual(treeRowMarksOf([{ _rowNumber: 0 }, { _rowNumber: 1, __current: true }]).map((m) => m && m.current), [null, true])
  // → opens a closed node, else goes to its first child; ← closes an open node, else goes to the parent
  assert.deepEqual(treeKeyMoveOf(marks, 2, 'ArrowRight'), { toggle: 2 })
  assert.deepEqual(treeKeyMoveOf(marks, 0, 'ArrowRight'), { move: 1 })
  assert.equal(treeKeyMoveOf(marks, 1, 'ArrowRight'), null, 'a leaf: nothing to open')
  assert.deepEqual(treeKeyMoveOf(marks, 0, 'ArrowLeft'), { toggle: 0 })
  assert.deepEqual(treeKeyMoveOf(marks, 1, 'ArrowLeft'), { move: 0 })
  assert.equal(treeKeyMoveOf(marks, 3, 'ArrowLeft'), null, 'a closed top-level node: no parent')
  assert.equal(treeKeyMoveOf(treeRowMarksOf([{ _rowNumber: 0, __current: true }]), 0, 'ArrowRight'), null, 'not a tree: the table keeps the key')
  assert.deepEqual(treeKeyMoveOf(marks, 1, 'ArrowDown'), { move: 2 })
  assert.equal(treeKeyMoveOf(marks, 3, 'ArrowDown'), null)
  assert.deepEqual(treeKeyMoveOf(marks, 1, 'ArrowUp'), { move: 0 })
  assert.equal(treeKeyMoveOf(marks, 0, 'ArrowUp'), null)
  // after a repaint JET knows the current row's key before its index
  assert.equal(currentRowIndexOf(marks, { rowKey: 'a/1' }), 2)
  assert.equal(currentRowIndexOf(marks, { rowIndex: 3 }), 3)
  assert.equal(currentRowIndexOf(marks, null), -1)
})

test('ItemOverview → oj-sp-item-overview-page: the key panel in oj-sp-item-overview (its leading heading is the item title), the tabs in main', () => {
  const host = realHost('tpl-item-overview')
  const item = itemOverviewOf(host)
  const h = itemOverviewPageHeaderOf(host, item)
  assert.equal(h.itemTitle, 'Ergonomic chair EC-200', 'the key panel\'s leading heading')
  assert.ok(!/<h3>/.test(h.keyItems[0].html), 'taken out of the body (it was said twice)')
  assert.equal(itemOverviewPageHeaderOf(null, { key: { title: '', items: [{ isHeading: true, text: 'Chair' }, { isText: true, text: 'x' }] } }).keyItems.length, 1)
  assert.equal(itemOverviewPageHeaderOf(null, { key: { title: 'Card', items: [{ isHeading: true, text: 'Chair' }] } }).itemTitle, 'Card')
  // a rich-text heading's TEXT: tags out (a nested one too), entities decoded once (`&amp;lt;` stays `&lt;`)
  const rich = (html) => itemOverviewPageHeaderOf(null, { key: { title: '', items: [{ isRichText: true, html }] } })
  assert.equal(rich('<h2>Tom &amp; Jerry&nbsp;<b>&quot;EC&quot;</b> &amp;lt;x&gt;</h2><p>body</p>').itemTitle, 'Tom & Jerry "EC" &lt;x>')
  assert.equal(rich('<h3><scr<b>ipt>alert(1)</h3>').itemTitle, 'iptalert(1)', 'a tag split by another leaves no markup')
  assert.equal(rich('<h3><i></i></h3>rest').itemTitle, '', 'an empty heading is no title')
  assert.equal(rich('<p>no heading</p>').itemTitle, '')
  // the PAGE's title (@Title → the window title) is the item title, as Vaadin draws it above the panels
  assert.equal(host.windowTitle, 'Ergonomic chair EC-200')
  const titled = itemOverviewPageHeaderOf({ ...host, windowTitle: 'Product EC-200' }, item)
  assert.equal(titled.itemTitle, 'Product EC-200', 'the page title, not the panel\'s heading')
  assert.match(titled.keyItems[0].html, /<h3>Ergonomic chair EC-200/, 'a heading saying something else stays in the body')
  const carded = itemOverviewPageHeaderOf({ tree: {}, windowTitle: 'Chair' }, { key: { title: 'Key info', items: [{ isText: true, text: 'x' }] } })
  assert.equal(carded.itemTitle, 'Chair')
  assert.deepEqual(carded.keyItems.map((a) => a.text), ['Key info', 'x'], 'the key card\'s own title heads the body')
  const html = webApp('flows/main/pages/main-start-page.html')
  const page = sectionOf(html, '<oj-sp-item-overview-page id="mateuItemOvPage"', '</oj-sp-item-overview-page>')
  assert.match(page, /<oj-sp-item-overview slot="overview"[\s\S]*<div slot="body"/)
  assert.match(page, /<div slot="main"[\s\S]*<oj-tab-bar id="mateuItemTabs"/)
  // the template's look is Spectra's: no rule over its internals, no display mode forced on it
  assert.doesNotMatch(webApp('resources/css/app.css'), /\.oj-sp-item-overview-page-/, 'no override of the template\'s own surfaces')
  assert.doesNotMatch(page.split('\n')[0], /display-mode=/, 'the display mode is Spectra\'s default (or the app\'s appMode)')
  // its edit action is the page's primary when that primary edits
  assert.match(page, /edit: \$application\.variables\.mateuPageHeader\.itemEdit/)
  assert.match(page, /on-sp-edit="\[\[ \$listeners\.headerPrimary \]\]"/)
  // the page's peer arrows are the template's own previous/next (they navigate like the header's)
  const pageTag = page.slice(0, page.indexOf('<oj-sp-item-overview slot='))
  assert.match(pageTag, /bidirectionalNavigation: !!/, 'our display options replace the defaults, which turn it on')
  assert.match(pageTag, /previous-item="\[\[ \$application\.variables\.mateuPageHeader\.prevRoute \?/, 'this template has no disabled side: without a route, no arrow')
  assert.match(pageTag, /next-item="\[\[ \$application\.variables\.mateuPageHeader\.nextRoute \?/)
  assert.match(pageTag, /on-sp-previous="\[\[ \$listeners\.headerPreviousItem \]\]"/)
  assert.match(pageTag, /on-sp-next="\[\[ \$listeners\.headerNextItem \]\]"/)
})

test('both general overview pages draw the header peer arrows through the template\'s own previous/next', () => {
  const html = webApp('flows/main/pages/main-start-page.html')
  const pages = html.split('<oj-sp-general-overview-page').slice(1).map((p) => p.slice(0, p.indexOf('>\n')))
  assert.equal(pages.length, 2)
  for (const page of pages) {
    assert.match(page, /previous-item="\[\[ \$application\.variables\.mateuPageHeader\.previousItem \]\]"/)
    assert.match(page, /next-item="\[\[ \$application\.variables\.mateuPageHeader\.nextItem \]\]"/)
    assert.match(page, /on-sp-previous-item="\[\[ \$listeners\.headerPreviousItem \]\]"/)
    assert.match(page, /on-sp-next-item="\[\[ \$listeners\.headerNextItem \]\]"/)
  }
})

test('a nested listing is drawn as picture cards or a table, its first page only', () => {
  const works = { type: 'ClientSide', id: 'w', metadata: { type: 'Crud', title: 'Works of ${state.name}', gridLayout: 'cards', rowRoute: 'artworks/${row.id}',
    rowsSource: { ref: 'works' }, columns: [{ metadata: { id: 'img', label: 'Image', stereotype: 'image' } }, { metadata: { id: 'title', label: 'Title', identifier: true } },
      { metadata: { id: 'by', label: 'By' } }, { metadata: { id: 'ops', dataType: 'actionGroup' } }] }, children: [] }
  const key = nestedListingKeyOf(works)
  const pending = nestedListingAtomOf(works, { state: { name: 'SMK' }, data: {} })
  assert.equal(pending.title, 'Works of SMK')
  assert.equal(pending.loaded, false)
  assert.equal(pending.isEmpty, false)
  const rows = [{ id: 7, img: 'a.jpg', title: 'Harvesters', by: 'Bruegel' }, { id: 8, img: 'b.jpg', title: 'Untitled', by: null }]
  const cards = nestedListingAtomOf(works, { state: {}, data: { [key]: { page: { content: rows } } } })
  assert.ok(cards.asCards && !cards.asTable)
  assert.equal(cards.cards.length, 2)
  assert.equal(cards.cards[0].image, 'a.jpg')
  assert.equal(cards.cards[0].title, 'Harvesters')
  assert.deepEqual(cards.cards[0].lines, [{ label: 'By', value: 'Bruegel' }])
  assert.deepEqual(cards.cards[1].lines, [])
  assert.ok(cards.cards[0].route)
  const loans = { ...works, id: 'l', metadata: { ...works.metadata, gridLayout: undefined, title: '', emptyStateMessage: 'No loans' } }
  const lkey = nestedListingKeyOf(loans)
  const table = nestedListingAtomOf(loans, { state: {}, data: { [lkey]: { page: { content: rows } } } })
  assert.ok(table.asTable && !table.asCards)
  assert.deepEqual(table.columns.map((c) => c.id), ['img', 'title', 'by'])
  assert.equal(table.columns[0].template, 'cellNestedImage')
  assert.equal(table.columns[1].template, 'cellNestedLink')
  assert.ok(table.columns.every((c) => c.sortable === 'disabled'))
  assert.ok(table.rows[0].__href.includes('artworks/7'))
  const empty = nestedListingAtomOf(loans, { state: {}, data: { [lkey]: { page: { content: [] } } } })
  assert.ok(empty.isEmpty)
  assert.equal(empty.emptyText, 'No loans')
})

test('which listing is the page\'s own: none on a template that nests them, the list slot on a collection detail', () => {
  const crud = (id) => ({ type: 'ClientSide', id, metadata: { type: 'Crud', columns: [] }, children: [] })
  const page = (template, children) => ({ type: 'ServerSide', children: [{ type: 'ClientSide', id: 'p',
    metadata: { type: 'Form', ...(template ? { template: { type: template } } : {}) }, children }] })
  assert.equal(pageListingNodeOf(page(null, [])), null)
  assert.equal(pageListingNodeOf(page(null, [crud('a')])).id, 'a')
  assert.equal(pageListingNodeOf(page('GeneralOverviewPage', [crud('a')])), null)
  assert.equal(pageListingNodeOf(page('HeroSearchPage', [crud('a')])).id, 'a')
  const list = { type: 'ClientSide', id: 'collection-detail-list', metadata: { type: 'VerticalLayout' }, children: [crud('b')] }
  assert.equal(pageListingNodeOf(page('CollectionDetailPage', [crud('a'), list])).id, 'b')
  assert.equal(pageListingNodeOf(page('CollectionDetailPage', [crud('a')])), null)
  assert.ok(templateNestsListings(page('FoldoutPage', [])))
  assert.ok(!templateNestsListings(page('DataManagementPage', [])))
  assert.ok(!templateNestsListings(page(null, [])))
})


test('a Listing in a foldout panel is drawn there with the rows it loaded (an exhibition\'s works, its loans)', () => {
  const works = { type: 'ClientSide', id: 'w', metadata: { type: 'Crud', rowsSource: { ref: 'works' }, gridLayout: 'cards',
    columns: [{ metadata: { id: 'title', label: 'Title', identifier: true } }] }, children: [] }
  const key = nestedListingKeyOf(works)
  const tree = { type: 'ServerSide', children: [{ type: 'ClientSide', id: 'p', metadata: { type: 'Form', template: { type: 'FoldoutPage' } }, children: [
    { type: 'ClientSide', id: 'f', metadata: { type: 'FoldoutLayout', panels: [{ title: 'The works' }] }, children: [
      { type: 'ClientSide', id: 'o', slot: 'overview', metadata: { type: 'VerticalLayout' }, children: [] },
      { type: 'ClientSide', id: 'p0', slot: 'panel-0', metadata: { type: 'VerticalLayout' }, children: [works] }] }] }] }
  const foldout = foldoutOf({ tree, state: {}, data: { [key]: { page: { content: [{ id: 1, title: 'Harvesters' }] } } } })
  const atoms = foldout.panels[0].blocks.flatMap((b) => b.items || [b])
  const listing = atoms.find((a) => a.isNestedListing)
  assert.ok(listing, 'the panel draws the listing')
  assert.deepEqual(listing.cards.map((c) => c.title), ['Harvesters'])
})

// ── Explorer findings (3.0-beta.51): layouts and fields authored in YAML ─────────────────────────

test('a FormItem in a FormLayout: its fields join the oj-form-layout, nothing is left over', () => {
  const atoms = atomsOf(node({ type: 'FormLayout', maxColumns: 2 }, [
    node({ type: 'FormField', fieldId: 'a', dataType: 'string', label: 'A' }),
    node({ type: 'FormItem' }, [node({ type: 'FormField', fieldId: 'invoiceTo', dataType: 'string', label: 'Invoice to' })]),
  ]))
  assert.equal(atoms.length, 1, JSON.stringify(atoms.map((a) => Object.keys(a))))
  assert.deepEqual(atoms[0].fields.map((f) => f.fieldId || f.id), ['a', 'invoiceTo'])
})

test('a FormRow keeps its fields on one line: its own form layout with one column per field', () => {
  const atoms = atomsOf(node({ type: 'FormLayout', maxColumns: 1 }, [
    node({ type: 'FormField', fieldId: 'before', dataType: 'string', label: 'Before' }),
    node({ type: 'FormRow' }, [
      node({ type: 'FormField', fieldId: 'deposit', dataType: 'money', label: 'Deposit' }),
      node({ type: 'FormField', fieldId: 'paidOn', dataType: 'date', label: 'Paid on' }),
    ]),
    node({ type: 'FormField', fieldId: 'after', dataType: 'string', label: 'After' }),
  ]))
  const layouts = atoms.filter((a) => a.isFormLayout)
  assert.equal(layouts.length, 3)
  assert.equal(layouts[1].columns, 2)
  assert.deepEqual(layouts[1].fields.map((f) => f.fieldId || f.id), ['deposit', 'paidOn'])
  assert.equal(layouts[0].columns, 1)
})

test('a money field given a plain number (YAML initialValue, a BigDecimal) shows the number', () => {
  const [layout] = atomsOf(node({ type: 'FormLayout' }, [
    node({ type: 'FormField', fieldId: 'deposit', dataType: 'money', label: 'Deposit' }),
    node({ type: 'FormField', fieldId: 'fee', dataType: 'number', stereotype: 'money', label: 'Fee' }),
  ]), { deposit: 250, fee: '12.5' })
  assert.deepEqual(layout.fields.map((f) => [f.isMoney, f.value]), [[true, 250], [true, 12.5]])
})

test('a vertical MasterDetailLayout puts the detail below the master (no side-by-side columns)', () => {
  const blocks = islandContentOf({ tree: node({ type: 'Page' }, [
    node({ type: 'MasterDetailLayout', orientation: 'vertical' }, [node({ type: 'Text', text: 'master' }), node({ type: 'Text', text: 'detail' })]),
  ]), state: {}, data: {} })
  assert.ok(blocks.every((b) => !/mateu-split-pane/.test(b.colClass || '')))
  assert.deepEqual(blocks.flatMap((b) => flatAtoms(b.items)).filter((a) => a.isText).map((a) => a.text), ['master', 'detail'])
})

test('a BoardLayout keeps its rows: each row\'s items share the row by boardCols, a row starts a line', () => {
  const item = (text, extra = {}) => node({ type: 'BoardLayoutItem', ...extra }, [node({ type: 'Text', text })])
  const blocks = islandContentOf({ tree: node({ type: 'Page' }, [node({ type: 'BoardLayout' }, [
    node({ type: 'BoardLayoutRow' }, [item('occupancy', { boardCols: 2 }), item('arrivals'), item('departures')]),
    node({ type: 'BoardLayoutRow' }, [item('ooo'), item('payments')]),
  ])]), state: {}, data: {} })
  const md = (b) => parseInt((String(b.colClass).match(/oj-md-(\d+)/) || [])[1] || '0', 10)
  assert.deepEqual(blocks.map(md), [6, 3, 3, 6, 6])
  assert.deepEqual(blocks.map((b) => b.items[0].text), ['occupancy', 'arrivals', 'departures', 'ooo', 'payments'])
  // the columns of a row always add up to the row, so the next row starts a line of its own
  const five = islandContentOf({ tree: node({ type: 'Page' }, [node({ type: 'BoardLayout' }, [
    node({ type: 'BoardLayoutRow' }, ['a', 'b', 'c', 'd', 'e'].map((t) => item(t))),
  ])]), state: {}, data: {} })
  assert.equal(five.map(md).reduce((x, y) => x + y, 0), 12)
})

test('FullWidth stretches the button it holds', () => {
  const atoms = atomsOf(node({ type: 'Page' }, [
    node({ type: 'FullWidth' }, [node({ type: 'Button', label: 'Confirm', actionId: 'confirm' })]),
    node({ type: 'Button', label: 'Plain', actionId: 'plain' }),
  ]))
  const bars = atoms.filter((a) => a.isButtons)
  assert.equal(bars.length, 2)
  assert.equal(bars[0].fullWidth, true)
  assert.ok(!bars[1].fullWidth)
  assert.match(readFileSync(join(here, 'templates', 'atoms.html'), 'utf8'), /mateu-buttons-full/)
})

test('a page foldout honours the height its style declares', () => {
  const foldout = (style) => ({ id: HOST_ID, kind: 'host', state: {}, data: {}, tree: { type: 'ServerSide', id: 'f', children: [
    { ...node({ type: 'FoldoutLayout', panels: [{ title: 'A' }] }, [{ ...node({ type: 'Text', text: 'o' }), slot: 'overview' }]), style },
  ] } })
  assert.deepEqual(foldoutOf(foldout('height: 24rem;')).hostStyle, { height: '24rem' })
  assert.deepEqual(foldoutOf(foldout('')).hostStyle, {})
  assert.match(webApp('flows/main/pages/main-start-page.html'), /mateuFoldoutEl"[^>]*:style="\[\[ \$application\.variables\.mateuFoldout\.hostStyle/)
})

// ── the tape chart WITHOUT dragging (planning.mjs) — libs/mateu mateu-planning-board `nudged` ──
test('planning sin arrastrar: el modelo de la fila de herramientas, los empujones y la acción que aplica', () => {
  const m = {
    from: '2027-03-01', to: '2027-03-07', moveActionId: 'move', resizeActionId: 'resize',
    resources: [{ id: 'r1', label: '101', group: 'Floor 1' }, { id: 'r2', label: '102', group: 'Floor 1' }, { id: 'r3', label: '201', group: 'Floor 2' }],
    blocks: [{ id: 'b1', resourceId: 'r1', start: '2027-03-02', end: '2027-03-03', label: 'Smith' }],
  }
  const model = JSON.parse(planningAtomOf(m, 'p').toolsModel)
  assert.equal(model.days, 7)
  assert.deepEqual(model.rows.map((r) => r.id), ['r1', 'r2', 'r3'], 'group headers are no row to move to')
  assert.deepEqual(model.blocks, [{ id: 'b1', label: 'Smith', resourceId: 'r1', startIdx: 1, endIdx: 2 }])
  assert.deepEqual(model.rowTasks, [[], ['b1'], [], [], []], 'the gantt rows, group headers included')
  assert.equal(planningBlockAtContext(model, { rowIndex: 1, index: 0, subId: 'oj-gantt-task' }), 'b1')
  assert.equal(planningBlockAtContext(model, { rowIndex: 0, index: 0 }), null)
  assert.equal(planningAtomOf({ ...m, moveActionId: '', resizeActionId: '' }, 'p').toolsModel, '', 'nothing to move: no tool row')

  let p = planningPendingOf(model, 'b1')
  assert.equal(planningPendingChanged(p), false)
  p = planningNudgeOf(model, p, { days: 1 })
  p = planningNudgeOf(model, p, { rows: 1 })
  assert.deepEqual([p.mode, p.resourceId, p.startIdx, p.endIdx], ['move', 'r2', 2, 3])
  assert.deepEqual(planningApplyOf(model, p), { actionId: 'move', parameters: { _blockId: 'b1', _resourceId: 'r2', _start: '2027-03-03', _end: '2027-03-04' } })
  assert.equal(planningPendingText(model, p, 'en-US'), 'Smith: 102, 3/3/2027 to 3/4/2027')
  // a resize starts from the block again (a move and a resize are separate changes) and keeps its row
  const r = planningNudgeOf(model, p, { length: 2 })
  assert.deepEqual([r.mode, r.resourceId, r.startIdx, r.endIdx], ['resize', 'r1', 1, 4])
  assert.equal(planningApplyOf(model, r).actionId, 'resize')
  // the window and the rows bound it
  assert.deepEqual(planningNudged({ ...planningPendingOf(model, 'b1') }, { days: -9 }, ['r1'], 7).startIdx, 0)
  assert.equal(planningNudged(planningPendingOf(model, 'b1'), { days: 9 }, ['r1'], 7).endIdx, 6)
  assert.equal(planningNudged(planningPendingOf(model, 'b1'), { length: -5 }, ['r1'], 7).endIdx, 1, 'never before its start')
  assert.equal(planningApplyOf({ ...model, move: '' }, p), null)
  assert.deepEqual(planningKeyNudge({ key: 'ArrowRight', shiftKey: true }), { length: 1 })
  assert.deepEqual(planningKeyNudge({ key: 'ArrowUp' }), { rows: -1 })
  assert.equal(planningKeyNudge({ key: 'ArrowUp', ctrlKey: true }), null)
})

console.log(`\n${pass} tests PMS OK`)

test('a page that DECLARES the Item overview page template (YAML template: ItemOverviewPage) → Spectra\'s, from the slots by id', () => {
  // the Java golden (PageTemplateSyncTest) of the same YAML the browser expander reads
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/item-overview-page.golden.json'), 'utf-8'))
  const host = { state: { name: 'Luke', image: 'https://img/luke.png' }, data: {}, tree: golden.fragments[0].component }
  const io = itemOverviewOf(host)
  // the panel's body + footer slots, as atoms; the media is the template's, never an atom
  assert.deepEqual(io.key.items.map((a) => a.fieldId || a.text), ['gender', 'homeworld', 'Last seen on Tatooine'])
  // a main slot that is one tab bar → the template's tabs
  assert.deepEqual(io.tabs.map((t) => t.label), ['Physique', 'Appearance'])
  assert.equal(io.selectedTab, 'itab-0')
  const header = itemOverviewPageHeaderOf(host, io)
  assert.equal(header.itemTitle, 'Luke')
  assert.equal(header.itemSubtitle, 'Character')
  assert.deepEqual(header.badge, { text: 'Jedi', status: 'success', style: 'subtle', position: 'trailing' })
  assert.deepEqual(header.avatar, { src: 'https://img/luke.png', initials: 'LS' })
  assert.equal(header.photo, null)
  // the page is a Spectra page template: it brings its own header
  const vars = archetypeVarsOfForTest(host)
  assert.equal(vars.spPage, true)

  // a photo, and a main slot that is not a tab bar: no tabs, its atoms as they are
  const photoGolden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/item-overview-photo.golden.json'), 'utf-8'))
  const photoHost = { state: { name: 'X-wing', picture: 'https://img/x.png' }, data: {}, tree: photoGolden.fragments[0].component }
  const photoIo = itemOverviewOf(photoHost)
  assert.deepEqual(photoIo.tabs, [])
  assert.deepEqual(photoIo.mainItems.map((a) => a.text), ['Main area'])
  assert.deepEqual(itemOverviewPageHeaderOf(photoHost, photoIo).photo, { src: 'https://img/x.png' })
  assert.deepEqual(archetypeVarsOfForTest(photoHost).vars.mateuItemTabTexts.map((a) => a.text), ['Main area'])

  // served, a YAML page arrives wrapped in its server-side component (SeededYamlPage)
  const wrapped = { ...host, tree: { type: 'ServerSide', id: 'page', serverSideType: 'io.mateu.SeededYamlPage', children: [golden.fragments[0].component] } }
  const wrappedIo = itemOverviewOf(wrapped)
  assert.deepEqual(wrappedIo.tabs.map((t) => t.label), ['Physique', 'Appearance'])
  assert.equal(itemOverviewPageHeaderOf(wrapped, wrappedIo).itemTitle, 'Luke')
})

test('a page that DECLARES the Welcome page template (YAML template: WelcomePage) → Spectra\'s welcome page, claimed by its marker', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/welcome-page.golden.json'), 'utf-8'))
  const host = { state: {}, data: {}, tree: golden.fragments[0].component }
  // the root is the Form (not a bare layout), which the shape rule alone would not accept
  const vars = archetypeVarsOfForTest(host)
  assert.ok(vars.welcome)
  assert.equal(vars.welcome.title, 'Star Wars')
  assert.equal(vars.welcome.overline, 'A Mateu demo')
  assert.equal(vars.welcome.tiles.length, 1)
})

test('a page that DECLARES the General overview page template → oj-sp-general-overview-page, its main and info slots by id', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/general-overview-page.golden.json'), 'utf-8'))
  const host = { state: { name: 'Tatooine', climate: 'arid' }, data: {}, tree: golden.fragments[0].component }
  const gop = templatedGeneralOverviewOf(host)
  assert.equal(gop.on, true)
  const fieldsOf = (slot) => slot.blocks.flatMap((b) => flatAtoms(b.items)).map((a) => a.fieldId).filter(Boolean)
  assert.deepEqual(fieldsOf(gop.main), ['diameter'])
  assert.deepEqual(fieldsOf(gop.info), ['population'])
  // any other page: not claimed (the entity-page shape rule serves it)
  assert.equal(templatedGeneralOverviewOf({ state: {}, data: {}, tree: { type: 'ClientSide', metadata: { type: 'Form' }, children: [] } }), null)
})

test('a page that DECLARES the Collection detail page template → mateuCd: the list, the detail (a selection) or noSelection', () => {
  const read = (name) => JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/' + name + '.golden.json'), 'utf-8')).fragments[0].component
  const selected = templatedCollectionDetailOf({ state: { id: '7' }, data: {}, tree: read('collection-detail-page') })
  assert.deepEqual(selected.selectedItems, [{ id: '7' }])
  assert.deepEqual(selected.detail.flatMap((b) => flatAtoms(b.items)).map((a) => a.fieldId), ['classification'])
  assert.deepEqual(selected.noSelection, [])
  const none = templatedCollectionDetailOf({ state: {}, data: {}, tree: read('collection-detail-empty') })
  assert.deepEqual(none.selectedItems, [])
  assert.deepEqual(none.noSelection.flatMap((b) => flatAtoms(b.items)).map((a) => a.text), ['Pick one'])
  // a full-page empty state never steals a collection detail's noSelection, and the listing page stands
  // aside while a collection detail paints the listing in its collection slot
  const html = webApp('flows/main/pages/main-start-page.html')
  assert.match(html, /!\$application\.variables\.mateuCd && !!\$application\.variables\.mateuHostEmpty/)
  assert.match(html, /!!\$application\.variables\.mateuListing && !\$application\.variables\.mateuCd/)
})

test('a YAML foldout page: its panel summaries and avatar interpolate the record (${state.x})', () => {
  const summary = foldoutSummaryOf({ type: 'ClientSide', metadata: { type: 'Text', text: 'Crew ${state.crew}' }, children: [] }, { crew: '6' })
  assert.deepEqual(summary, { hasSummary: true, summary: 'Crew 6' })
})

test('a page that DECLARES the Multimedia content page → a welcome banner (interpolated) + the anchor navigator, forced on', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/multimedia-page.golden.json'), 'utf-8'))
  const host = { state: {}, data: {}, tree: golden.fragments[0].component }
  const mmc = templatedMultimediaOf(host)
  assert.equal(mmc.title, 'A New Hope')
  assert.equal(mmc.overline, 'Episode IV')
  assert.equal(mmc.theme, 'dark-plum')
  assert.equal(mmc.ctas.length, 1)
  // its calls to action navigate to the RECORD: a route template is interpolated like the texts
  const routed = JSON.parse(JSON.stringify(host.tree).replace(/"route":"([^"]*)"/, '"route":"films/${state.id}/edit"'))
  assert.ok(JSON.stringify(routed).includes('films/${state.id}/edit'))
  const withRoute = templatedMultimediaOf({ ...host, state: { id: '4' }, tree: routed })
  assert.ok(JSON.stringify(withRoute).includes('films/4/edit'))
  assert.ok(!JSON.stringify(withRoute).includes('${state.id}'))
  // one section is enough: the template HAS the navigator (the auto rule needs several)
  assert.equal(tocOf(host).on, true)
})

test('a page that DECLARES the Message page → one card over the illustrated background, the chrome put away', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/message-page.golden.json'), 'utf-8'))
  const host = { state: {}, data: {}, tree: golden.fragments[0].component }
  const msg = templatedMessageOf(host)
  assert.equal(msg.title, 'Check your email')
  assert.equal(msg.subtitle, 'We sent a confirmation link to your inbox.')
  // the tone and the own image (the layer's background), the card's width
  assert.equal(msg.pageClass, 'mateu-message-page mateu-message-page--sienna mateu-message-page--image')
  assert.equal(msg.image, 'url("/images/dunes.png")')
  assert.equal(msg.width, 'min(100%, 32rem)')
  // the card's body, then its actions and footer links, marked for app.css
  assert.deepEqual(msg.content.map((b) => b.blockClass.split(' ').pop()), ['mateu-message-body', 'mateu-message-actions', 'mateu-message-footer'])
  assert.ok(msg.content[1].items[0].isButtons)
  assert.ok(msg.content[2].items[0].isRow)
  const archetypes = archetypeVarsOfForTest(host)
  assert.ok(archetypes.vars.mateuMsg)
  assert.equal(templateOwnsHeaderForTest(archetypes), true)
  assert.deepEqual(templateHostContentOfForTest(archetypes, [{ isPlain: true, items: [] }], [], host.tree), msg.content)
  // the content container IS the card, edge to edge (the background is the page's)
  const layout = pageLayoutOfForTest({ host })
  assert.equal(layout.vars.mateuPageHostClass, 'mateu-message-card-host')
  assert.equal(layout.vars.mateuPageMaxWidth, 'min(100%, 32rem)')
  assert.equal(layout.pageWidth, 'edgeToEdge')
  // without an own image: REDWOOD'S imagery — the tone's gallery illustration over its texture
  // (sienna has a pair), or Spectra's themed image for a tone without one; a page with no tone gets
  // the welcome's stable look (some dark-<tone> with its pair)
  const withoutImage = (tree, tone) => {
    const copy = JSON.parse(JSON.stringify(tree))
    const walk = (n) => {
      if (!n || typeof n !== 'object') return
      if (n.id === 'message-page') { n.style = null; n.cssClasses = 'mateu-message-page' + (tone ? ' mateu-message-page--' + tone : '') }
      Object.values(n).forEach(walk)
    }
    walk(copy)
    return copy
  }
  const sienna = templatedMessageOf({ ...host, tree: withoutImage(host.tree, 'sienna') })
  assert.equal(sienna.pageClass, 'mateu-message-page mateu-message-page--sienna')
  assert.match(sienna.image, /^url\("https:\/\/static\.oracle\.com\/cdn\/fnd\/gallery\/.*illust-welcome-banner-fg-04\.png"\), url\(".*illust-welcome-banner-bg-04\.png"\)$/)
  const slate = templatedMessageOf({ ...host, tree: withoutImage(host.tree, 'slate') })
  assert.equal(slate.pageClass, 'mateu-message-page mateu-message-page--slate mateu-message-page--themed')
  assert.match(slate.image, /spectra-ui\/oj-sp\/.*welcome-banner-abstract-1\.png/)
  const untoned = templatedMessageOf({ ...host, tree: withoutImage(host.tree, null) })
  assert.match(untoned.pageClass, /^mateu-message-page mateu-message-page--(ocean|pine|plum|sienna|teal)$/)
  assert.match(untoned.image, /illust-welcome-banner-fg-0\d\.png/)
  // any other page is not one
  assert.equal(templatedMessageOf({ state: {}, data: {}, tree: { type: 'ClientSide', metadata: { type: 'Form' }, children: [] } }), null)
})

test('a page that DECLARES the Advanced create and edit template shows the anchor navigator (forced) unless it has a detail slot', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/create-edit-page.golden.json'), 'utf-8'))
  // with a detail (the "main aside" grid): the two exclude each other
  assert.equal(tocOf({ state: {}, data: {}, tree: golden.fragments[0].component }).on, false)
  // without one: the navigator, whatever the number of sections
  const section = { type: 'ClientSide', cssClasses: 'mateu-section', children: [],
    metadata: { type: 'Card', title: { type: 'ClientSide', metadata: { type: 'Text', container: 'h3', text: 'Identity' } } } }
  const bare = { type: 'ClientSide', metadata: { type: 'Form', template: { type: 'AdvancedCreateEditPage' } }, children: [section] }
  assert.equal(tocOf({ state: {}, data: {}, tree: bare }).on, true)
})

test('a page that DECLARES the Guided process template → oj-sp-guided-process steps (one per tab of the one form), primary and cancel', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/guided-process-page.golden.json'), 'utf-8'))
  // the state (with what was typed) is what the steps' fields show
  const gp = templatedGuidedProcessOf({ state: { name: 'Ebon Hawk' }, data: {}, tree: golden.fragments[0].component })
  assert.deepEqual(gp.steps.map((s) => [s.id, s.title]), [['step-1', 'Identity'], ['step-2', 'Specifications']])
  // display 'on': without it the rail drew every step disabled — faint, and none clickable (crawl D9)
  assert.ok(gp.steps.every((s) => s.display === 'on' && s.label === s.title))
  // the field's placeholder reaches the widget («e.g. …» on the web renderer)
  assert.equal(typeof gp.steps[0].items.find((a) => a.fieldId === 'name').placeholder, 'string')
  assert.equal(gp.steps[0].items.find((a) => a.fieldId === 'name').value, 'Ebon Hawk')
  assert.deepEqual(gp.primaryAction, { label: 'Register' })
  assert.deepEqual([gp.primaryId, gp.cancelId, gp.cancelRoute], ['create', 'cancel-new', 'starships'])
})

test('a guided process with no primary button in its toolbar still gives the template an action object', () => {
  const tree = { type: 'ClientSide', metadata: { type: 'Form', title: 'Booking', template: { type: 'GuidedProcessPage' } }, children: [
    { type: 'ClientSide', id: 'guided-process', metadata: { type: 'TabLayout' }, children: [
      { type: 'ClientSide', metadata: { type: 'Tab', label: 'Extras' }, children: [] },
    ] },
  ] }
  const gp = templatedGuidedProcessOf({ state: {}, data: {}, tree })
  assert.deepEqual(gp.primaryAction, { label: '', display: 'off' })
})

test('a loose yes / no field of a guided step is drawn', () => {
  const tree = { type: 'ClientSide', metadata: { type: 'Form', template: { type: 'GuidedProcessPage' } }, children: [
    { type: 'ClientSide', id: 'guided-process', metadata: { type: 'TabLayout' }, children: [
      { type: 'ClientSide', metadata: { type: 'Tab', label: 'Extras' }, children: [
        { type: 'ClientSide', id: 'transfer', metadata: { type: 'FormField', fieldId: 'transfer', dataType: 'bool', label: 'Airport transfer' }, children: [] },
      ] },
    ] },
  ] }
  const items = templatedGuidedProcessOf({ state: {}, data: {}, tree }).steps[0].items
  assert.equal(items.find((a) => a.isFormLayout).fields[0].fieldId, 'transfer')
})

test('a YAML DataManagementPage → oj-sp-data-management-page: its docked panels by their title rows (no ✕ action to toggle them)', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/data-management-page.golden.json'), 'utf-8'))
  const dm = archetypeVarsOfForTest({ state: {}, data: {}, tree: golden.fragments[0].component }).dm
  assert.equal(dm.title, 'Vehicles')
  assert.deepEqual([dm.end.on, dm.end.title, dm.end.closeActionId], [true, 'Fleet summary', ''])
  assert.deepEqual([dm.bottom.on, dm.bottom.title], [true, 'Notes'])
})

test('a page that DECLARES the Hero search template → oj-sp-hero-search-page: its hero texts, the landing (collection off) first', () => {
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/hero-search-page.golden.json'), 'utf-8'))
  const host = { state: {}, data: {}, tree: golden.fragments[0].component }
  assert.deepEqual(templatedHeroSearchOf(host), { title: 'Search the galaxy', description: 'Find any character of the saga', collection: 'off' })
  // the template draws the header: the VB header stands aside
  assert.equal(templateOwnsHeaderForTest(archetypeVarsOfForTest(host)), true)
})

test('Redwood\'s colour strip is Spectra\'s: Mateu draws it only over the one page header it composes itself (the horizontal wizard)', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const page = readFileSync(join(here, '../webApps/vbredwoodapp/flows/main/pages/main-start-page.html'), 'utf-8')
  const shell = readFileSync(join(here, '../webApps/vbredwoodapp/pages/shell-page.html'), 'utf-8')
  const css = readFileSync(join(here, '../webApps/vbredwoodapp/resources/css/app.css'), 'utf-8')
  // Spectra's headers (oj-sp-header-general-overview / -create-edit) and templates draw their own:
  // the shell adds none over them (two strips on every page), and the page draws ONE, at the top of
  // the horizontal wizard, whose title + train is Mateu's own header
  assert.doesNotMatch(shell, /mateu-brand-stripe/)
  const strips = page.match(/class="mateu-brand-stripe"/g) || []
  assert.equal(strips.length, 1)
  const at = page.indexOf('class="mateu-brand-stripe"')
  assert.ok(page.lastIndexOf('mateuWizardStep.on && !!$application.variables.mateuWizard', at) > page.lastIndexOf('</oj-bind-if>', at),
    'the strip sits inside the horizontal wizard\'s header block')
  assert.ok(page.indexOf('mateu-wizard-top', at) - at < 200, 'right above the wizard\'s title')
  // Spectra's contract: the theme's strip first, the gallery's generic strip (on the Oracle CDN) after,
  // 12px / 6px on a phone, gone under a custom (non-Redwood) Spectra theme
  const rule = css.slice(css.indexOf('.mateu-brand-stripe {'), css.indexOf('}', css.indexOf('.mateu-brand-stripe {')))
  assert.match(rule, /background-image: var\(--oj-sp-theme-page-header-strip, var\(--mateu-brand-stripe-gallery\)\)/)
  // the gallery url ONE var() deep (nested deeper, the build's minifier mangled its version)
  assert.match(rule, /--mateu-brand-stripe-gallery: var\(--mateu-brand-stripe-image, url\('https:\/\/static\.oracle\.com\/cdn\/fnd\/gallery\/\d+\.\d+\.\d+\/images\/color-strip-generic-2x\.webp'\)\)/)
  assert.match(rule, /height: 0\.75rem/)
  assert.match(rule, /border-top-left-radius: var\(--oj-sp-headers-colortstrip-border-radius/)
  assert.match(css, /max-width: 599px\) \{\s*\.mateu-brand-stripe \{ height: 0\.375rem; border-radius: 0; background-size: 22\.5rem; \}/)
  assert.match(css, /body\.oj-sp-theme-appearance-override \.mateu-brand-stripe \{ display: none; \}/)
})

test('Item overview page as in Redwood\'s examples: a stacked body, sections with Spectra\'s header in the main slot', () => {
  // the body is Spectra's read-only form layout: property rows (nested ones too) are drawn stacked
  const golden = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)),
    '../../../libs/mateu/src/mateu/ui/infra/expander/__fixtures__/item-overview-page.golden.json'), 'utf-8'))
  const host = { state: { name: 'Luke' }, data: {}, tree: golden.fragments[0].component }
  const io = itemOverviewOf(host)
  const rows = { ...io, key: { ...io.key, items: [
    { isPropertyRow: true, label: 'Gender', value: 'male' },
    { isRow: true, items: [{ isPropertyRow: true, label: 'Height', value: '172' }] },
    { isText: true, text: 'note' },
  ] } }
  const keyItems = itemOverviewPageHeaderOf(host, rows).keyItems
  assert.equal(keyItems[0].stacked, true)
  assert.equal(keyItems[1].items[0].stacked, true)
  assert.equal(keyItems[2].stacked, undefined)

  // a titled section (a Card marked mateu-section, its title a heading) in the main slot keeps its
  // oj-sp-section header, and its title is not repeated as a text
  const section = { type: 'ClientSide', id: 's1', cssClasses: 'mateu-section', children: [],
    metadata: { type: 'Card', title: { type: 'ClientSide', metadata: { type: 'Text', container: 'h3', text: 'Physique' } },
      content: { type: 'ClientSide', metadata: { type: 'Text', text: 'Tall' } } } }
  const tree = JSON.parse(JSON.stringify(golden.fragments[0].component))
  const main = (function find(n) { if (!n || typeof n !== 'object') return null; if (n.id === 'item-overview-main') return n
    for (const c of n.children || []) { const r = find(c); if (r) return r } return null })(tree)
  main.children = [section]
  const sectioned = itemOverviewOf({ ...host, tree })
  const header = sectioned.mainItems.find((a) => a.isSpSectionHeader)
  assert.equal(header && header.sectionTitle, 'Physique')
  assert.equal(sectioned.mainItems.filter((a) => a.text === 'Physique').length, 0)
  assert.ok(sectioned.mainItems.some((a) => a.text === 'Tall'))
})

test('a chart carries a text alternative a screen reader reads (WCAG 1.1.1)', () => {
  const atom = chartAtomOf({ chartType: 'bar', chartData: { labels: ['Jan', 'Feb'], datasets: [{ label: 'Sales', data: [10, 20] }] } }, 'Chart')
  assert.equal(atom.textAlternative, 'Sales: Jan 10, Feb 20')
  const trend = chartAtomOf({ title: 'Load', values: [3, 9], labels: ['Mon', 'Tue'] }, 'TrendChart')
  assert.equal(trend.textAlternative, 'Load. Mon 3, Tue 9')
  const html = readFileSync(new URL('./templates/atoms.html', import.meta.url), 'utf8')
  assert.match(html, /oj-helper-hidden-accessible"><oj-bind-text value="\[\[ \$current\.data\.textAlternative \]\]"/)
})

test('WCAG 3.2.2: the @AppContext drawer says beforehand that a change reloads; the chain announces the change', () => {
  const page = readFileSync(new URL('../webApps/vbredwoodapp/pages/shell-page.html', import.meta.url), 'utf8')
  assert.match(page, /id="mateuContextReloadHint"[^>]*><oj-bind-text value="\[\[ \$application\.translations\.appBundle\.appContextReloads \]\]"/)
  assert.match(page, /:aria-describedby="\[\[ 'mateuContextReloadHint' \]\]"/)
  const chain = readFileSync(new URL('../webApps/vbredwoodapp/pages/shell-page-chains/onMateuContextChanged.js', import.meta.url), 'utf8')
  assert.match(chain, /bridge\.announce\(bridge\.chromeText\('appContextChanging'/)
  setChromeLanguage('es')
  try {
    assert.equal(chromeText('appContextChanging', { label: 'Hotel', value: 'Palma' }), 'Hotel: Palma. Recargando…')
  } finally { setChromeLanguage('') }
})

test('an answer aimed at the page content slot "ux_main" (the .NET/Python servers) lands on the page', () => {
  // what starters/python answered to /products before 3.0 GA: fragment + SetWindowTitle at "ux_main"
  const listing = { commands: [{ targetComponentId: 'ux_main', type: 'SetWindowTitle', data: 'Products' }], messages: [],
    fragments: [{ targetComponentId: 'ux_main', action: 'Replace', state: { q: 1 }, component: { type: 'ServerSide', id: 'c1',
      serverSideType: 'views.Products', children: [{ type: 'ClientSide', metadata: { type: 'Page', title: 'Products' }, children: [] }] } }] }
  const reg = reduceContexts(empty(), listing)
  assert.equal(reg.contexts[HOST_ID].tree.serverSideType, 'views.Products', 'painted as the page')
  assert.equal(reg.contexts.ux_main, undefined, 'never an island context nothing paints')
  // a state-only answer to the same slot merges into the page
  const after = reduceContexts(reg, { fragments: [{ targetComponentId: 'ux_main', state: { r: 2 } }] })
  assert.deepEqual(after.contexts[HOST_ID].state, { q: 1, r: 2 })
  // a context that really answers to that id keeps it
  const own = reduceContexts(empty(), { fragments: [{ targetComponentId: 'isl', action: 'Replace',
    component: { type: 'ServerSide', id: 'ux_main', serverSideType: 'x.Y', children: [] } }] })
  assert.equal(reduceContexts(own, { fragments: [{ targetComponentId: 'ux_main', state: { z: 3 } }] }).contexts.isl.state.z, 3)
})

// ── deep nesting (design/backoffice-components.md A3/A4/A6): the conformance wire of a hotel record
// opened on a tab PATH (/conformance/nested/hotel/42/conditions/prices), as Java, .NET, Python and
// TypeScript answer it (conformance/cases/nested-tab-keys) ─────────────────────────────────────────
import { outboundActionOf as dnOutbound } from './actionPlan.mjs'
import { rememberGridSelection as dnRemember, clearGridSelections as dnClear, withGridFieldSelections as dnWithSelections } from './tables.mjs'
import { activeTabsRevealing as dnReveal } from './core/overviews.mjs'
const dnCase = (name, file) => JSON.parse(readFileSync(join(here, '../../../../../../conformance/cases', name, file), 'utf8'))

test('deep nesting (A4): the nested-tab-keys wire opens EVERY strip on the path; the inner strip knows the key holding it', () => {
  const reg = reduceContexts(empty(), dnCase('nested-tab-keys', 'expected.json'))
  const atoms = hostContentOf(reg.contexts[HOST_ID], null, {}).flatMap((b) => flatAtoms(b.items))
  const bars = atoms.filter((a) => a.isTabs)
  assert.deepEqual(bars.map((b) => b.tabs.map((t) => t.routeKey)), [['general', 'conditions'], ['prices', 'offers']])
  assert.equal(bars[0].selectedId, bars[0].tabs[1].id, 'the outer strip is on conditions')
  assert.equal(bars[1].selectedId, bars[1].tabs[0].id, 'the inner strip is on prices')
  assert.deepEqual(bars.map((b) => b.ancestors), [[], ['conditions']])
  // the level's own fields (single-dash ids) are painted, the offers tab's are not
  const json = JSON.stringify(atoms)
  assert.ok(json.includes('conditions-prices-season') && json.includes('conditions-prices-rates'))
  assert.ok(!json.includes('"conditions-offers"'), 'a tab not on screen is not painted')
  // the level's action bar, under its path (A6)
  assert.ok(json.includes('nested-form-action-conditions-prices-applyRate'), 'Apply rate is painted with its nested id')
  // choosing Offers pushes the full path; choosing General drops the deeper key
  assert.equal(bridgeTabPath('/conformance/nested/hotel/42/conditions/prices', bars[1], 'offers'), '/conformance/nested/hotel/42/conditions/offers')
  assert.equal(bridgeTabPath('/conformance/nested/hotel/42/conditions/prices', bars[0], 'general'), '/conformance/nested/hotel/42/general')
})

import { tabPathRoute as dnTabPathRoute } from './core/reducer.mjs'
function bridgeTabPath(current, bar, key) {
  // what contentTabSelected.js does with the bar the user clicked
  return dnTabPathRoute(current, bar.ancestors || [], bar.tabs.map((t) => t.routeKey).filter((k) => !!k), key)
}

test('deep nesting (A3): on the real wire (the id on the FormField metadata) a refused field two strips down selects both strips', () => {
  const reg = reduceContexts(empty(), dnCase('nested-tab-keys', 'expected.json'))
  const tree = reg.contexts[HOST_ID].tree
  const bars = hostContentOf(reg.contexts[HOST_ID], null, {}).flatMap((b) => flatAtoms(b.items)).filter((a) => a.isTabs)
  const onGeneral = { [bars[0].tabs[0].id.slice(0, bars[0].tabs[0].id.lastIndexOf('/') + 1).replace(/\/$/, '')]: bars[0].tabs[0].id }
  const revealed = dnReveal(tree, ['conditions-prices-season'], onGeneral)
  assert.notEqual(revealed, onGeneral, 'the field was found')
  assert.ok(Object.values(revealed).includes(bars[0].tabs[1].id), 'the outer strip moves to Conditions')
  assert.ok(Object.values(revealed).includes(bars[1].tabs[0].id), 'the inner strip is on Prices')
})

test('deep nesting (A6): a nested level\'s action carries the row picked on ITS grid — the conformance request', () => {
  dnClear()
  try {
    const wire = dnCase('nested-tab-keys', 'expected.json')
    const request = dnCase('nested-form-action-deep', 'request.json')
    const reg = reduceContexts(empty(), wire)
    const { id, name, ...edited } = request.componentState
    delete edited['conditions-prices-rates_selected_items']
    // nothing picked: no selection key
    let plan = dnOutbound(reg, request.actionId, { draft: { id, name, ...edited } })
    assert.equal(plan.componentState['conditions-prices-rates_selected_items'], undefined)
    // the user clicks the NRF row of the level's grid (tables.mjs installRowSelection remembers it)
    dnRemember('conditions-prices-rates', { code: 'NRF', price: 99 })
    plan = dnOutbound(reg, request.actionId, { draft: { id, name, ...edited } })
    assert.deepEqual(plan.componentState['conditions-prices-rates_selected_items'], request.componentState['conditions-prices-rates_selected_items'])
    // a row no longer among the field's rows is not sent; a selection the state carries wins
    assert.equal(dnWithSelections({ 'conditions-prices-rates': [{ code: 'BAR', price: 120 }] })['conditions-prices-rates_selected_items'], undefined)
    assert.deepEqual(dnWithSelections({ 'conditions-prices-rates': [{ code: 'NRF', price: 99 }], 'conditions-prices-rates_selected_items': [] })['conditions-prices-rates_selected_items'], [])
    // a navigation forgets it
    dnClear()
    assert.equal(dnOutbound(reg, request.actionId, { draft: edited }).componentState['conditions-prices-rates_selected_items'], undefined)
  } finally { dnClear() }
})

test('deep nesting (A3): a field in a COLLAPSED panel (accordion, details) inside a hidden tab is revealed — tab selected AND panel opened', () => {
  const field = (fieldId) => ({ type: 'ClientSide', fieldId, metadata: { type: 'FormField', fieldId, label: fieldId, dataType: 'string' } })
  const tree = { type: 'ServerSide', serverSideType: 'demo.Hotel', metadata: { type: 'Page' }, children: [
    node({ type: 'TabLayout' }, [
      node({ type: 'Tab', label: 'General' }, [field('name')]),
      node({ type: 'Tab', label: 'Notes' }, [
        node({ type: 'AccordionLayout', id: 'more' }, [node({ type: 'AccordionPanel', label: 'More' }, [field('remark')])]),
        { type: 'ClientSide', id: 'det1', metadata: { type: 'Details', summary: { type: 'ClientSide', metadata: { type: 'Text', text: 'Hidden' } }, content: field('secret') } },
      ]),
    ]),
  ] }
  assert.equal(panelExpanded('acc:more:0', false), false)
  const tabs = dnReveal(tree, ['remark'], {})
  assert.deepEqual(tabs, { '': 'tab-1' })
  assert.equal(panelExpanded('acc:more:0', false), true, 'the accordion panel holding it is opened')
  // already on the tab: only the panel opens, and the answer is a NEW map so the caller projects again
  const shown = { '': 'tab-1' }
  const again = dnReveal(tree, ['secret'], shown)
  assert.notEqual(again, shown)
  assert.deepEqual(again, shown)
  assert.equal(panelExpanded('det:det1', false), true)
  // everything already reachable: the same map
  assert.equal(dnReveal(tree, ['secret'], shown), shown)
  const painted = JSON.stringify(atomsOf(tree, {}, {}, { activeTabs: shown }))
  assert.ok(painted.includes('remark') && painted.includes('secret'))
  setPanelExpanded('acc:more:0', false)
  setPanelExpanded('det:det1', false)
})


// ── dense header + bulk bar (design/backoffice-components.md §4): the Java golden of
// conformance/cases/dense-header-bulk-bar(-action) and bulk-bar-listing ───────────────────────────
import { bulkBarOf as bbOf, bulkRuleOf as bbRule, bulkFieldOfAction as bbField, isSelectionAction as bbIsSel, actionMenuChoiceOf as bbChoice } from './actionTree.mjs'
import { bulkControlStateOf as bbState, bulkCountTextOf as bbCount, rememberGridRows as bbRemember, sentRowOf as bbSent } from './tables.mjs'
import { listHeaderVarsOf as bbHeaderVars } from './pageProjection.mjs'
import { confirmationOf as bbConfirmation } from './core/rowEditor.mjs'
import { withBulkBars as bbMarkup } from './make-html.mjs'

test('dense header (§4): the property cells sit in ONE four-column read-only form layout, labels above the values', () => {
  const reg = reduceContexts(empty(), dnCase('dense-header-bulk-bar', 'expected.json'))
  const atoms = hostContentOf(reg.contexts[HOST_ID], null, {}).flatMap((b) => flatAtoms(b.items))
  const dense = atoms.filter((a) => a.isFormLayout && a.denseCells)
  assert.equal(dense.length, 1)
  assert.equal(dense[0].columns, 4)
  assert.equal(dense[0].labelEdge, 'top')
  assert.equal(dense[0].readonly, true)
  assert.deepEqual(dense[0].fields.map((f) => f.label), ['Number', 'Customer', 'Status', 'Currency', 'Warehouse', 'Sales rep'])
  assert.ok(dense[0].fields.every((f) => f.isText && f.readonly && f.fieldClass === 'mateu-property-cell'))
})

test('bulk bar (§4): the grid of lines checks its rows and carries its bar — the actions out of the form\'s action row', () => {
  const wire = dnCase('dense-header-bulk-bar', 'expected.json')
  const reg = reduceContexts(empty(), wire)
  const blocks = hostContentOf(reg.contexts[HOST_ID], null, {})
  const atoms = blocks.flatMap((b) => flatAtoms(b.items))
  const grid = atoms.find((a) => a.isGrid && a.fieldId === 'lines')
  assert.deepEqual(grid.selectionMode, { row: 'multiple' }, 'read-only, and still checkable')
  assert.ok(grid.rows.every((r, i) => r._rowNumber === i), 'each row keyed by its position')
  const bar = grid.bulkBar
  assert.equal(bar.fieldId, 'lines')
  assert.equal(bar.countText, '{count} selected')
  assert.equal(bar.clearLabel, 'Clear selection')
  assert.equal(bar.barLabel, 'Actions on the selected rows')
  assert.deepEqual(bar.buttons.map((b) => [b.isMenu, b.label]), [[false, 'Confirm lines'], [false, 'Cancel lines'], [true, 'More']])
  // projected once, enabled: the selection rule rides each control and is re-read with the checks
  assert.ok(bar.buttons.every((b) => !b.disabled))
  assert.deepEqual(JSON.parse(bar.buttons[0].bulkRule), { enabledWhen: 'selectionCount >= 1', rowsSelectedRequired: true, disabledReason: 'Select at least one row' })
  const more = bar.buttons[2].menuItems
  assert.deepEqual(more.map((i) => i.label), ['Split line', 'Duplicate lines'])
  assert.equal(JSON.parse(more[0].bulkRule).enabledWhen, 'selectionCount == 1')
  assert.equal(more[1].bulkRule, '')
  assert.deepEqual(bbChoice(more, more[0].value), { kind: 'action', actionId: 'splitLine', parameters: {}, label: 'Split line', confirm: '' }, 'a pick runs (the rule was re-read on screen)')
  assert.deepEqual(bar.actionIds, ['confirmLines', 'cancelLines', 'splitLine', 'duplicateLines'])
  // the bulk actions are drawn by the bar only: no fallback row repeats them
  const others = atoms.filter((a) => a.isButtons).flatMap((a) => a.buttons.map((b) => b.actionId))
  for (const id of bar.actionIds) assert.ok(!others.includes(id), id + ' is not repeated in a button row')
  assert.deepEqual(JSON.parse(bar.rows).map((r) => r.sku), ['L1', 'L2', 'L3'].slice(0, JSON.parse(bar.rows).length))
})

test('bulk bar (§4): the rules read the CHECKED rows; the count, the clear, the rows that travel', () => {
  const confirm = bbRule({ enabledWhen: 'selectionCount >= 1', rowsSelectedRequired: true, disabledReason: 'Select at least one row' })
  assert.deepEqual(bbState(confirm, []), { enabled: false, reason: 'Select at least one row' })
  assert.deepEqual(bbState(confirm, [{ sku: 'L1' }]), { enabled: true, reason: '' })
  const split = bbRule({ enabledWhen: 'selectionCount == 1', disabledReason: 'Select one row' })
  assert.equal(bbState(split, [{}, {}]).reason, 'Select one row')
  assert.equal(bbState(split, [{}]).enabled, true)
  assert.equal(bbRule({ actionId: 'x' }), '', 'no rule: nothing to re-read')
  assert.deepEqual(bbState('', []), { enabled: true, reason: '' })
  assert.equal(bbCount('{count} selected', 2), '2 selected')
  assert.deepEqual(bbSent({ sku: 'L1', _rowNumber: 0, __key: '0' }), { sku: 'L1' })
})

test('bulk bar (§4): an action of the bar sends ITS grid\'s checked rows, and its confirm counts them', () => {
  dnClear()
  try {
    const wire = dnCase('dense-header-bulk-bar', 'expected.json')
    const request = dnCase('dense-header-bulk-bar-action', 'request.json')
    const reg = reduceContexts(empty(), wire)
    const host = reg.contexts[HOST_ID]
    const lines = host.state.lines
    assert.ok(Array.isArray(lines))
    // the rows checked on screen are the state's own (the request names L1 and L3)
    const wanted = request.componentState.lines_selected_items.map((r) => r.sku)
    const picked = lines.filter((r) => wanted.includes(r.sku))
    assert.equal(picked.length, 2)
    bbRemember('lines', picked, { isConnected: true })
    const plan = dnOutbound(reg, request.actionId, { draft: {} })
    assert.deepEqual(plan.componentState.lines_selected_items, picked)
    assert.ok(Array.isArray(lines))
    assert.equal(bbField(host.tree, 'cancelLines'), 'lines')
    assert.equal(bbField(host.tree, 'duplicateLines'), 'lines', 'inside the More group too')
    assert.equal(bbField(host.tree, 'print'), '')
    const question = bbConfirmation(host, 'cancelLines', 'en')
    assert.equal(question.message, 'Cancel ' + picked.length + ' lines?')
    // a table replaced by a re-projection takes its checks with it
    bbRemember('lines', picked, { isConnected: false })
    assert.equal(dnOutbound(reg, request.actionId, { draft: {} }).componentState.lines_selected_items, undefined)
  } finally { dnClear() }
})

test('bulk bar (§4): a listing asking for one (CrudlDto.bulkBar) draws its selection actions there, not in the header', () => {
  const reg = reduceContexts(empty(), dnCase('bulk-bar-listing', 'expected.json'))
  const l = listingOf(reg.contexts[HOST_ID])
  assert.equal(l.rowsSelectionEnabled, true)
  assert.deepEqual(l.selectionMode, { row: 'multiple' })
  assert.equal(l.bulkBar.forTable, 'mateuTable')
  assert.deepEqual(l.bulkBar.buttons.map((b) => b.actionId), ['archive'])
  assert.ok(!l.toolbar.some((b) => b.actionId === 'archive'), 'out of the header')
  const vars = bbHeaderVars(l)
  assert.equal(vars.mateuListPrimaryId, '')
  assert.ok(bbIsSel({ actionId: 'x', rowsSelectedRequired: true }))
  assert.ok(bbIsSel({ actionId: 'x', enabledWhen: 'selectionCount == 1' }))
  assert.ok(!bbIsSel({ actionId: 'x' }))
  assert.ok(bbIsSel({ label: 'g', children: [{ actionId: 'a', rowsSelectedRequired: true }] }))
  // beyond four actions, «More actions» takes the rest
  const many = bbOf([1, 2, 3, 4, 5].map((n) => ({ actionId: 'a' + n, label: 'A' + n })), {})
  assert.deepEqual(many.buttons.map((b) => b.label), ['A1', 'A2', 'A3', 'More actions'])
  assert.deepEqual(many.buttons[3].menuItems.map((i) => i.label), ['A4', 'A5'])
})

test('bulk bar (§4): the template is an oj-toolbar over the table, hidden until rows are checked, named for assistive tech', () => {
  const html = bbMarkup('    <!-- @bulk-bar $current.data.bulkBar -->')
  assert.ok(html.startsWith('    <div class="mateu-bulk-bar'))
  assert.match(html, / hidden /)
  assert.match(html, /<oj-toolbar[^>]*:aria-label="\[\[ \$current\.data\.bulkBar\.barLabel \]\]"/)
  assert.match(html, /class="mateu-bulk-count[^"]*" role="status"/)
  assert.match(html, /on-oj-action="\[\[ \$listeners\.\{\{blockAction\}\} \]\]"/)
  assert.match(html, /:data-bulk-rule=/)
  assert.match(html, /mateu-bulk-clear/)
  const listing = bbMarkup('<!-- @bulk-bar $application.variables.mateuListing.bulkBar hostBlockAction hostMenuAction -->')
  assert.match(listing, /\$listeners\.hostBlockAction/)
  assert.match(listing, /\$listeners\.hostMenuAction/)
  // the generated page carries both
  const page = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page.html'), 'utf8')
  assert.ok(page.includes('mateuListing.bulkBar.barLabel'), 'the listing body')
  assert.ok(page.includes('$current.data.bulkBar.barLabel'), 'the grid atom')
})

import { refreshBulkBar as bbRefresh, withGridFieldSelections as bbWith } from './tables.mjs'
test('bulk bar (§4): on screen — shown with the first checked row, the count written, each rule re-read, hidden with none', () => {
  dnClear()
  const el = (attrs = {}) => {
    const a = { ...attrs }
    return { disabled: false, textContent: '', attrs: a, getAttribute: (k) => (k in a ? a[k] : null),
      setAttribute: (k, v) => { a[k] = String(v) }, removeAttribute: (k) => { delete a[k] } }
  }
  const confirm = el({ 'data-bulk-rule': bbRule({ enabledWhen: 'selectionCount >= 1', disabledReason: 'Select at least one row' }) })
  const split = el({ 'data-bulk-rule': bbRule({ enabledWhen: 'selectionCount == 1', disabledReason: 'Select one row' }) })
  const count = el()
  const rows = [{ sku: 'L1', _rowNumber: 0 }, { sku: 'L2', _rowNumber: 1 }, { sku: 'L3', _rowNumber: 2 }]
  const table = { isConnected: true, selected: null }
  const classes = new Set()
  const bar = {
    hidden: true, dataset: { bulkField: 'lines' }, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
    getAttribute: (k) => ({ 'data-bulk-rows': JSON.stringify(rows), 'data-count-text': '{count} selected' })[k] || null,
    closest: () => ({ querySelector: () => table }),
    querySelector: (q) => (q === '.mateu-bulk-count' ? count : null),
    querySelectorAll: (q) => (q === '[data-bulk-rule]' ? [confirm, split] : []),
  }
  const keys = (...k) => ({ values: () => k })
  bbRefresh({}, bar, keys(0, 2))
  assert.equal(bar.hidden, false)
  assert.equal(count.textContent, '2 selected')
  assert.equal(confirm.disabled, false)
  assert.equal(split.disabled, true)
  assert.equal(split.attrs['aria-description'], 'Select one row')
  assert.deepEqual(bbWith({ lines: [{ sku: 'L1' }, { sku: 'L2' }, { sku: 'L3' }] }).lines_selected_items, [{ sku: 'L1' }, { sku: 'L3' }])
  bbRefresh({}, bar, keys(1))
  assert.equal(split.disabled, false)
  assert.equal(split.attrs['aria-description'], undefined)
  bbRefresh({}, bar, keys())
  assert.equal(bar.hidden, true)
  assert.equal(confirm.disabled, true)
  assert.equal(bbWith({ lines: [{ sku: 'L1' }] }).lines_selected_items, undefined, 'nothing checked, nothing sent')
  dnClear()
})

test('date range ends: an object, Vaadin\'s "from;to" text with an end missing, anything else', async () => {
  const { dateRangeEndsOf } = await import('./core/rowEditor.mjs')
  assert.deepEqual(dateRangeEndsOf({ from: '2026-01-01' }), { from: '2026-01-01', to: null })
  assert.deepEqual(dateRangeEndsOf('2026-01-01;'), { from: '2026-01-01', to: null })
  assert.deepEqual(dateRangeEndsOf(';2026-02-01'), { from: null, to: '2026-02-01' })
  assert.deepEqual(dateRangeEndsOf('2026-01-01'), { from: null, to: null })
  assert.deepEqual(dateRangeEndsOf(null), { from: null, to: null })
})

test('bulk bar edges: rules, selection actions, overflow and groups, rows numbered, the field of an action', () => {
  assert.equal(bbRule(null), '')
  assert.equal(bbRule({ enabledWhen: '  ' }), '')
  assert.deepEqual(JSON.parse(bbRule({ rowsSelectedRequired: true, disabledReason: 'No', disabled: true })),
    { rowsSelectedRequired: true, disabledReason: 'No', disabled: true })
  assert.equal(bbIsSel(null), false)
  assert.equal(bbIsSel({ actionId: 'x', enabledWhen: 'selectionCount > 1' }), true)
  assert.equal(bbIsSel({ actionId: 'x' }), false)
  assert.equal(bbIsSel({ label: 'G', children: [{ actionId: 'a', rowsSelectedRequired: true }, { actionId: 'b', rowsSelectedRequired: true }] }), true)
  assert.equal(bbIsSel({ label: 'G', children: [{ actionId: 'a', rowsSelectedRequired: true }, { actionId: 'b' }] }), false)
  const empty = bbOf()
  assert.deepEqual(empty.buttons, [])
  assert.equal(empty.rows, '[]')
  const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ actionId: id, rowsSelectedRequired: true }))
  const bar = bbOf([...many, { label: '', children: [{ actionId: 'g1' }, { actionId: 'g2', label: 'Two' }] }],
    { rows: [{ id: 1 }, { id: 2, _rowNumber: 7 }, 'raw'], fieldId: 'lines', forTable: 't' })
  assert.ok(bar.buttons.length <= 5)
  assert.equal(bar.buttons[bar.buttons.length - 1].isMenu, true, 'the rest go into «More»')
  assert.ok(bar.actionIds.includes('g2'))
  assert.deepEqual(JSON.parse(bar.rows), [{ id: 1, _rowNumber: 0 }, { id: 2, _rowNumber: 7 }, 'raw'])
  assert.equal(bar.buttons[0].label, 'a', 'no label: the id')
  const grouped = bbOf([{ label: '', children: [{ actionId: 'x' }] }])
  assert.equal(grouped.buttons[0].isMenu, true)
  assert.ok(grouped.buttons[0].label)
  assert.equal(bbField(null, 'x'), '')
  assert.equal(bbField({}, ''), '')
  const cyclic = { children: [] }
  cyclic.children.push(cyclic)
  cyclic.form = [{ fieldId: 'lines', bulkActions: [{ label: 'G', children: [{ actionId: 'deep' }] }] }]
  assert.equal(bbField(cyclic, 'deep'), 'lines')
  assert.equal(bbField([{ id: 'grid', bulkActions: [{ actionId: 'y' }] }], 'y'), 'grid')
  assert.equal(bbField(cyclic, 'nowhere'), '')
})

test('grid field selections: a gone table, a state that already carries it, rows gone, nothing selected', async () => {
  const t = await import('./tables.mjs')
  t.clearGridSelections()
  t.rememberGridRows('', [{ a: 1 }])
  t.rememberGridRows('lines', 'no', null)
  assert.deepEqual(t.withGridFieldSelections({ lines: [{ a: 1 }] }), { lines: [{ a: 1 }] }, 'nothing checked')
  t.rememberGridRows('lines', [{ a: 1, _rowNumber: 0 }], { isConnected: true })
  assert.deepEqual(t.withGridFieldSelections({ lines: [{ a: 1 }] }).lines_selected_items.length, 1)
  assert.equal(t.withGridFieldSelections({ lines: [{ a: 2 }] }).lines_selected_items, undefined, 'the row is gone')
  assert.deepEqual(t.withGridFieldSelections({ lines: [{ a: 1 }], lines_selected_items: [] }).lines_selected_items, [], 'the state wins')
  assert.equal(t.withGridFieldSelections({ lines: 'x' }).lines_selected_items, undefined)
  assert.equal(t.withGridFieldSelections(undefined), undefined)
  t.rememberGridRows('lines', [{ a: 1 }], { isConnected: false })
  assert.equal(t.withGridFieldSelections({ lines: [{ a: 1 }] }).lines_selected_items, undefined, 'a table no longer on screen')
  t.rememberGridSelection('one', null)
  t.rememberGridSelection('one', 'raw')
  assert.deepEqual(t.withGridFieldSelections({ one: ['raw'] }).one_selected_items, ['raw'])
  t.rememberGridSelection('', 'x')
  t.clearGridSelections()
})

console.log(`  (deep nesting) ${pass} tests PMS OK`)

test('matrix model: the edges — no mode, unknown cells, odd entries, blank and bounded values, rules and filters over nulls', async () => {
  const m = await import('./matrixModel.mjs')
  const shape = { rows: ['a', 'b'], columns: ['x', 'y'], disabled: new Set([m.matrixCellKey('b', 'y')]) }
  const empty = m.matrixEmptySelection()
  const out = { rowId: 'z', columnId: 'x' }
  assert.equal(m.matrixSelectToggle(shape, 'none', empty, { rowId: 'a', columnId: 'x' }).cells.size, 0)
  assert.equal(m.matrixSelectToggle(shape, 'cell', empty, out), empty)
  const once = m.matrixSelectToggle(shape, 'cell', empty, { rowId: 'a', columnId: 'x' })
  assert.equal(m.matrixSelectToggle(shape, 'cell', once, { rowId: 'a', columnId: 'x' }).cells.size, 0)
  assert.equal(m.matrixSelectClick(shape, 'range', empty, out), empty)
  assert.equal(m.matrixSelectExtend(shape, 'none', empty, out).cells.size, 0)
  assert.equal(m.matrixSelectExtend(shape, 'cell', empty, { rowId: 'a', columnId: 'y' }).cells.size, 1)
  assert.equal(m.matrixSelectExtend(shape, 'range', empty, { rowId: 'a', columnId: 'y' }).cells.size, 1)
  const anchored = m.matrixSelectClick(shape, 'range', empty, { rowId: 'a', columnId: 'x' })
  assert.equal(m.matrixSelectExtend(shape, 'range', anchored, out), anchored)
  assert.equal(m.matrixSelectExtend(shape, 'range', anchored, { rowId: 'b', columnId: 'y' }).cells.size, 3, 'the disabled cell is left out')
  assert.deepEqual(m.matrixCellsBetween(shape, 'range', out, { rowId: 'a', columnId: 'x' }), [])
  assert.equal(m.matrixSelectDrag(shape, 'cell', empty, { rowId: 'a', columnId: 'x' }, { rowId: 'b', columnId: 'x' }).cells.size, 1)
  assert.deepEqual(m.matrixSelectionEntries({ rows: ['a'], columns: ['x'] }, { cells: new Set([m.matrixCellKey('a', 'x')]) }), [{ rowId: 'a', columnIds: ['x'] }])
  assert.equal(m.matrixSelectionFromEntries([null, { rowId: 1, columnIds: [] }, { rowId: 'a', columnIds: ['x', 2] }]).cells.size, 1)
  assert.equal(m.matrixSelectionFromEntries('nope').cells.size, 0)
  assert.equal(m.matrixSelectedCount(null), 0)
  assert.deepEqual(m.matrixAcceptValue(null, null), { ok: true, value: '' })
  assert.deepEqual(m.matrixAcceptValue({ type: 'text' }, ' hi '), { ok: true, value: 'hi' })
  assert.equal(m.matrixAcceptValue({ type: 'number' }, '1.5').ok, true)
  assert.deepEqual(m.matrixAcceptValue({ type: 'number' }, '1,5'), { ok: true, value: '1.5' })
  assert.equal(m.matrixAcceptValue({ type: 'number' }, '1,500').ok, false)
  assert.equal(m.matrixAcceptValue({ type: 'integer', min: 2 }, '1').ok, false)
  assert.equal(m.matrixAcceptValue({ type: 'integer', max: 2 }, '3').ok, false)
  assert.equal(m.matrixEditorOf({ editor: { type: 'integer' } }, null).type, 'integer')
  assert.equal(m.matrixEditorOf(null, null), null)
  assert.equal(m.matrixIsEditableCell([], [], 0, 0), false)
  assert.equal(m.matrixIsEditableCell([{ editable: true }], [{ past: true }], 0, 0), false)
  assert.equal(m.matrixIsEditableCell([{ editable: true, cells: [{ past: true }] }], [{}], 0, 0), false)
  assert.equal(m.matrixIsEditableCell([{ editable: true }], [{}], 0, 0), true)
  assert.deepEqual(m.matrixWithEdit(null, 'a', 'x', '', null), {})
  assert.deepEqual(m.matrixParseTsv(null), [])
  assert.deepEqual(m.matrixPasteEdits([{ id: 'a' }], [{ id: 'x' }], { rowId: 'z', columnId: 'x' }, '1', {}), {})
  assert.deepEqual(m.matrixPasteEdits([{ id: 'a', editable: true }], [{ id: 'x' }], { rowId: 'a', columnId: 'x' }, '1\t2\n3', null), { a: { x: '1' } })
  assert.equal(m.matrixRuleValueOf(null), '')
  assert.equal(m.matrixToneByRules(null, 1, 'a', 'x', 'f'), 'f')
  assert.equal(m.matrixToneByRules([null, { when: 'value > 0' }], 1, 'a', 'x', 'f'), 'f')
  assert.deepEqual([...m.matrixRowsMatchingFilter(null, 'x')], [])
  const rows = [{ id: 'p', label: 'Parent', children: [{ id: 'c', label: null, attributes: { code: 'ZZ', none: null } }] }]
  assert.deepEqual([...m.matrixRowsMatchingFilter(rows, 'zz')].sort((a, b) => a.localeCompare(b)), ['c', 'p'])
  assert.deepEqual([...m.matrixRowsMatchingFilter(rows, null)].sort((a, b) => a.localeCompare(b)), ['c', 'p'])
  assert.deepEqual([...m.matrixRowsMatchingFilter(rows, 'nothing')], [])
})

// ── MatrixGrid layers + window paging (3.4) ──────────────────────────────────────────────────────
const mxLayersWire = {
  rowHeaderLabel: 'Room type', editMode: 'batch', selection: 'range', windowActionId: 'moveWindow', windowStart: '2026-05-11',
  windowLabel: '11–13 May 2026',
  layers: [
    { id: 'allotment', label: 'Allotment', editable: true, editor: { type: 'integer', min: 0 } },
    { id: 'sold', label: 'Sold' },
    { id: 'rate', label: 'Rate', editable: true, hidden: true, editor: { type: 'number' } },
  ],
  columns: [{ id: 'd1', label: 'Mon 11' }, { id: 'd2', label: 'Tue 12' }],
  sections: [{ id: 'rooms', title: '', rows: [
    { id: 'dbl', label: 'Double', editable: true, cells: [{ value: '', values: { allotment: '10', sold: '6', rate: '120' } }, { value: '9', values: { sold: '9' } }] },
  ] }],
}

test('MatrixGrid: the frame ends where its columns end, and only the page limits it', () => {
  const a = matrixAtomOf(mxLayersWire, 'stock')
  assert.equal(a.gridStyle.maxWidth, 'calc(1 * 14rem + 2 * 6.5rem + 2px)')
  assert.equal(a.gridStyle.width, '100%')
  assert.match(a.boxStyle.maxWidth, /^max\(40rem, calc\(1 \* 14rem \+ 2 \* 6\.5rem/, 'the bars above end with it')
  // rows that scroll inside the frame: the scrollbar has its own room, not the last column's
  const many = { ...mxLayersWire, layers: undefined, sections: [{ id: 's', title: '', rows: Array.from({ length: 40 }, (_, i) => ({ id: 'r' + i, label: 'R' + i, cells: [{ value: '1' }, { value: '2' }] })) }] }
  assert.match(matrixAtomOf(many, 'many').gridStyle.maxWidth, /1rem\)$/)
})

test('MatrixGrid on a phone: three whole days beside the heading at 390, two at 320; wider windows as they were', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const at = (innerWidth) => {
    Object.defineProperty(globalThis, 'window', { value: { innerWidth }, configurable: true, writable: true })
    const a = matrixAtomOf(mxLayersWire, 'stock')
    const px = (s) => { const [, n, unit] = /width:([\d.]+)(px|rem)/.exec(s); return n * (unit === 'rem' ? 16 : 1) }
    return { a, days: Math.floor((innerWidth - 34 - px(a.rowHeaderWidth)) / px(a.columnWidth)) }
  }
  try {
    assert.ok(at(390).days >= 3, 'days at 390: ' + at(390).days)
    assert.ok(at(320).days >= 2, 'days at 320: ' + at(320).days)
    assert.deepEqual(at(390).a.spec.data.map((n) => n.label), ['Double\nAllotment', 'Double\nSold'], 'the layer under its row')
    assert.match(at(390).a.rowHeaderWidth, /height:3\.5rem/)
    assert.equal(at(1280).a.rowHeaderWidth, 'width:14rem')
    assert.equal(at(1280).a.columnWidth, 'width:6.5rem')
    assert.equal(at(1280).a.spec.data[1].label, 'Double · Sold')
  } finally { if (had) Object.defineProperty(globalThis, 'window', had); else delete globalThis.window }
})

test('MatrixGrid layers: drawn for the layers shown — one sub-row per layer, each naming its row', () => {
  const spec = matrixSpecOf(mxLayersWire, 'stock', {}, { visible: ['allotment', 'sold'] })
  assert.deepEqual(spec.visibleLayers, ['allotment', 'sold'])
  assert.equal(spec.layered, true)
  assert.deepEqual(spec.data.map((n) => [n.label, n._rowId, n.c0.v, n.c1.v, n.c0.editable]), [
    ['Double · Allotment', 'dbl' + MATRIX_LAYER_SEP + 'allotment', '10', '9', true],
    ['Double · Sold', 'dbl' + MATRIX_LAYER_SEP + 'sold', '6', '9', false],
  ])
  assert.match(spec.data[1].c0.label, /^Double · Sold, Mon 11: 6/, 'a cell names its row and its layer')
  assert.equal(spec.data[0].c0.editorType, 'integer', "the layer's editor types its cells")
  // one layer: the rows keep their ids, the cells show it
  const one = matrixSpecOf(mxLayersWire, 'stock', {}, { visible: ['rate'] })
  assert.deepEqual(one.data.map((n) => [n.label, n._rowId, n.c0.v, n.c1.v]), [['Double', 'dbl', '120', '']])
  // no choice given or stored: the layers not hidden
  assert.deepEqual(matrixSpecOf(mxLayersWire, 'stock').visibleLayers, ['allotment', 'sold'])
  // a grid without layers is as it was
  const plain = matrixSpecOf({ ...mxLayersWire, layers: [] }, 'stock')
  assert.equal(plain.layered, false)
  assert.deepEqual(plain.data.map((n) => [n.label, n.c1.v]), [['Double', '9']])
})

test('MatrixGrid layers: the toggles, the window bar, and the choice remembered per grid', () => {
  const store = {}
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v } }
  try {
    matrixWriteLayerChoice(matrixBrowserStorage(), 'stock', ['sold', 'rate'])
    assert.deepEqual(matrixReadLayerChoice(matrixBrowserStorage(), 'stock'), ['sold', 'rate'])
    const a = matrixAtomOf(mxLayersWire, 'stock')
    assert.equal(a.hasLayerBar, true)
    assert.equal(a.layersLabel, 'Layers')
    assert.deepEqual(a.layerToggles.map((t) => [t.layerId, t.pressed, t.lastShown]), [['allotment', 'false', null], ['sold', 'true', null], ['rate', 'true', null]])
    assert.equal(a.hasWindow, true)
    assert.equal(a.windowStart, '2026-05-11')
    assert.equal(a.windowLabel, '11–13 May 2026')
    assert.deepEqual([a.previousWindowLabel, a.nextWindowLabel], ['Previous period', 'Next period'])
    matrixWriteLayerChoice(matrixBrowserStorage(), 'stock', ['rate'])
    assert.deepEqual(matrixAtomOf(mxLayersWire, 'stock').layerToggles.map((t) => t.lastShown), [null, null, 'true'], 'the last one shown cannot be unticked')
  } finally {
    delete globalThis.localStorage
  }
  const layers = mxLayersWire.layers
  assert.deepEqual(matrixToggleLayer(layers, ['rate'], 'rate'), ['rate'])
  assert.deepEqual(matrixToggleLayer(layers, ['rate'], 'allotment'), ['allotment', 'rate'])
  const none = matrixAtomOf({ ...mxLayersWire, layers: [], windowActionId: null }, 'g')
  assert.equal(none.hasLayerBar, false)
  assert.equal(none.hasWindow, false)
})

test('MatrixGrid layers: per-layer edit keys, `_layer` on an edit, the selection with real rows, the window parameters', () => {
  const state = { stock_edits_allotment: { dbl: { d2: '12' }, other: { d1: '1' } }, stock_edits_rate: { dbl: { d1: '130' } },
    stock_selection: [{ rowId: 'dbl', columnIds: ['d1'] }] }
  const spec = matrixSpecOf(mxLayersWire, 'stock', state, { visible: ['allotment', 'rate'] })
  const allot = 'dbl' + MATRIX_LAYER_SEP + 'allotment', rate = 'dbl' + MATRIX_LAYER_SEP + 'rate'
  assert.deepEqual(spec.edits, { [allot]: { d2: '12' }, [rate]: { d1: '130' } })
  assert.equal(spec.data[0].c1.v, '12')
  assert.match(spec.data[0].c1.cls, /mateu-matrix-changed/)
  // a stored selection selects the cell in every sub-row
  assert.equal(spec.initialSelection.cells.size, 2)
  // an edit of the rate sub-row goes to stock_edits_rate only, keeping rows not drawn
  const next = { ...spec.edits, [rate]: { d1: '130', d2: '140' } }
  assert.deepEqual(matrixLayerEditWrites('stock', spec.refs, spec.edits, next, spec.layerState),
    [['stock_edits_rate', { dbl: { d1: '130', d2: '140' } }]])
  const undo = { [rate]: { d1: '130' } }
  assert.deepEqual(matrixLayerEditWrites('stock', spec.refs, spec.edits, undo, spec.layerState),
    [['stock_edits_allotment', { other: { d1: '1' } }]], 'undoing an edit leaves what other rows had')
  assert.deepEqual(matrixCellActionParameters(spec.refs, rate, 'd1', '130'), { _rowId: 'dbl', _columnId: 'd1', _value: '130', _layer: 'rate' })
  assert.deepEqual(matrixSelectionOfRows(spec.refs, [{ rowId: allot, columnIds: ['d1'] }, { rowId: rate, columnIds: ['d1', 'd2'] }]),
    [{ rowId: 'dbl', columnIds: ['d1', 'd2'] }])
  assert.deepEqual(matrixWindowParameters({ windowStart: '2026-05-11' }, 'next'), { _direction: 'next', _windowStart: '2026-05-11' })
  assert.deepEqual(matrixWindowParameters({ windowStart: '' }, 'previous'), { _direction: 'previous' })
  const counted = matrixAtomOf(mxLayersWire, 'stock', (x) => x, state)
  assert.ok(counted.selectionCountText, 'the bar counts cells, not sub-rows')
})

test('MatrixGrid selection actions: a group is one menu, each entry carries its parameters and may ask first', () => {
  const items = matrixBarItemsOf([
    { actionId: 'close', label: 'Close', confirmation: { message: 'Close {count} days?' } },
    { actionId: 'season', label: 'High', group: 'Season', parameters: { season: 'high' } },
    { actionId: 'open', label: 'Open' },
    { actionId: 'season', label: 'Low', group: 'Season', parameters: { season: 'low' } },
  ], 'mateuMatrix-g')
  assert.deepEqual(items.map((i) => i.isGroup ? i.label + ':' + i.options.map((o) => o.label + '@' + o.value).join(',') : i.actionId + '#' + i.index),
    ['close#0', 'Season:High@mateuMatrix-g|1,Low@mateuMatrix-g|3', 'open#2'])
  const tree = { metadata: { type: 'Form' }, children: [{ metadata: { type: 'MatrixGrid', selectionActions: [
    { actionId: 'close', label: 'Close sales', confirmation: { message: 'Close {count} days?', confirmationText: 'Close' } },
    { actionId: 'season', label: 'High', parameters: { season: 'high' } },
    { actionId: 'season', label: 'Low', parameters: { season: 'low' }, confirmation: { message: 'Low for {count}?' } },
  ] } }] }
  const selection = [{ rowId: 'r', columnIds: ['a', 'b', 'c'] }]
  assert.equal(matrixSelectionActionOf(tree, 'season', { season: 'high', _selection: selection }).label, 'High')
  assert.equal(matrixSelectionActionOf(tree, 'season', { season: 'low', _selection: selection }).label, 'Low')
  assert.equal(matrixSelectionActionOf(tree, 'season', { season: 'high' }), null)
  const asked = bbConfirmation({ tree, state: {} }, 'close', 'en', {}, { _selection: selection })
  assert.equal(asked.message, 'Close 3 days?')
  assert.equal(asked.confirmText, 'Close')
  assert.equal(bbConfirmation({ tree, state: {} }, 'season', 'en', {}, { season: 'high', _selection: selection }), null)
  assert.equal(bbConfirmation({ tree, state: {} }, 'season', 'en', {}, { season: 'low', _selection: selection }).message, 'Low for 3?')
})

import { confirmationOf as askOf } from './core/rowEditor.mjs'

test('confirmationTexts say the values of the page', () => {
  const ctx = { state: { fee: '40 EUR', name: 'LB-1' }, data: {}, tree: { type: 'ServerSide', children: [], actions: [{ id: 'cancelBooking', confirmationRequired: true,
    confirmationTexts: { title: 'Cancel ${state.name}', message: 'It costs ${state.fee}.', confirmationText: 'Pay ${state.fee}', denialText: 'Keep ${state.name}' } }] } }
  const said = askOf(ctx, 'cancelBooking', 'en', ctx.state)
  assert.deepEqual([said.title, said.message, said.confirmText], ['Cancel LB-1', 'It costs 40 EUR.', 'Pay 40 EUR'])
})

test('the props of a component drawn from its metadata say the values of the page', () => {
  const tree = { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [
    { type: 'ClientSide', metadata: { type: 'Timeline', items: [{ title: 'at ${state.where}', description: '${data.n} nights' }] } }] }
  const out = JSON.stringify(islandContentOf({ state: { where: 'Dunas' }, data: { n: 3 }, tree }))
  assert.match(out, /at Dunas/)
  assert.match(out, /3 nights/)
  assert.doesNotMatch(out, /\$\{/)
})
