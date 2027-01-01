// Tests of the display components added for GA (core/display.mjs, displayDom.mjs, reproject.mjs,
// the Markdown tables and the Delta reader of richtext.mjs, the new field widgets): every wire type
// that had no Redwood view now projects to an atom, each atom carries what its template binds, and
// an unknown type shows a placeholder instead of vanishing.
// Run: node test-display.mjs (npm test runs it with the other suites).
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  islandContentOf, kanbanAtomOf, timelineAtomOf, pricingAtomOf, orgChartAtomOf, heatmapAtomOf, heatLevelOf,
  funnelAtomOf, featureGridAtomOf, testimonialsAtomOf, calloutAtomOf, commentsAtomOf, fileListAtomOf, fileIconOf,
  checklistAtomOf, comparisonAtomOf, processMonitorAtomOf, skeletonAtomOf, iconAtomOf, menuItemsOf, menuChoiceOf,
  menuTargetOf, dispatchOf, menuBarAtomOf, contextMenuAtomOf, directoryAtomOf, messageListAtomOf, messageInputAtomOf,
  messageSendOf, chatAtomOf, cookieConsentAtomOf, hasConsentCookie, confirmOpenOf, confirmDialogAtomOf,
  breadcrumbsAtomOf, workflowAtomOf, workflowOrderOf, formEditorFieldsOf, bpmnDiagramOf, bpmnAtomOf, componentHtmlOf,
  flattenTreeRows, gridPageOf, autoFitColClass, AUTO_FIT_DEFAULT, unsupportedAtomOf, VISITOR_PASS_THROUGH, safeHref, toneOf, cssColorOf,
  setUiValue, setPanelExpanded, carouselPagerAtomOf, microFrontendOf, tagSurfaceActions, heroAtomOf, emptyStateAtomOf, progressBarAtomOf,
  registerCustomComponent, customComponentRegistered, layoutFieldOf, HOST_ID, taskQueueOf, emptyStateOf, hostContentShown, pageToolbarOf,
  welcomeOf, returnedConfirmDialogsOf, reduceContexts, withFormActions, hostContentOf, wizardForwardOf, itemOverviewOf,
  summarizeHost, pageSubtitleOf, listingHeaderBlocksOf, buttonRouteOf, fileBytesOf, fileMimeOf,
} from './reduceContexts.mjs'
import { attachmentDownloadOf } from './files.mjs'
import { absoluteUrlOf } from './core/overviews.mjs'
import { bannerNotificationOf, staleNoticesOf, takeStaleNotices } from './notify.mjs'
import { isErrorAnswer, onErrorTriggers } from './polling.mjs'
import { markdownToHtml, richTextValueOf, sanitizeHtml } from './richtext.mjs'
import { hexColorOf } from './inputs.mjs'
import { reprojectedContentOf } from './reproject.mjs'
import { chatTurnsOf } from './displayDom.mjs'
import { REDWOOD_COVERAGE } from './coverage.mjs'
import { chromeText, setChromeLanguage, CHROME_TEXTS, dateLocale, dateConverterOptions, temporalText } from './i18n.mjs'
import { smartFilterValueMetadataOf, labelCellRows, valueLabelOf } from './core/listing.mjs'
import { ruleSurfacesOf, surfaceOfElement } from './rules.mjs'
import { kanbanKeyOf, kanbanTriggersOf, kanbanCardsFromRows, kanbanMovedColumns, kanbanIsRealMove, kanbanMoveParametersOf,
  kanbanDropIndexOf, setPendingKanbanMove, addPendingKanbanMove, dropPendingKanbanMove, kanbanMovePlanOf, kanbanMoveFailed, KANBAN_ACTION } from './core/kanban.mjs'
import { onLoadTriggers } from './core/reducer.mjs'
import { metricOf as kpiMetricOf, scoreboardTrendOf as kpiScoreboardTrendOf } from './core/atoms.mjs'
import { statAtomOf as kpiStatAtomOf, comparisonAtomOf as kpiComparisonAtomOf } from './core/display.mjs'
import { fieldHelpOf, fieldWidgetOf, nestedListWidgetOf, readOnlyDisplayOf } from './core/rowEditor.mjs'
import { STATUS_BADGE as BADGE } from './core/listing.mjs'
import { flatAtoms, CELL_ATOM_FLAGS } from './reduceContexts.mjs'

const here = dirname(fileURLToPath(import.meta.url))
let passed = 0
const test = (name, fn) => { fn(); passed++; console.log('  ✓ ' + name) }
const node = (metadata, children = [], id = '') => ({ type: 'ClientSide', id: id || metadata.id || '', metadata, children })
const atomsOf = (tree, state = {}, data = {}, extra = {}) =>
  (islandContentOf({ tree, state, data, ...extra }) || []).flatMap((b) => flatAtoms(b.items))
const webApp = (rel) => readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', rel), 'utf8')

test('every wire type is classified and none is left unrendered', () => {
  const none = Object.entries(REDWOOD_COVERAGE).filter(([, c]) => c.status === 'none').map(([t]) => t)
  assert.deepEqual(none, [])
})

test('every type claimed rendered really projects without the "Unsupported component" placeholder', () => {
  // the gate behind coverage.mjs is not a string search: a minimal node of each claimed type goes
  // through the real visitor, and a claim the visitor answers with the placeholder fails here
  const placeholders = Object.entries(REDWOOD_COVERAGE)
    .filter(([, c]) => c.status !== 'none')
    .filter(([t]) => atomsOf(node({ type: 'VerticalLayout' }, [node({ type: t }, [], 'n1')])).some((a) => a.isUnsupported))
    .map(([t]) => t)
  assert.deepEqual(placeholders, [])
})

test('containers and parts reach the fall-through without a placeholder; anything else gets one', () => {
  for (const [t, c] of Object.entries(REDWOOD_COVERAGE)) {
    if (c.status === 'layout' || c.status === 'part') assert.ok(VISITOR_PASS_THROUGH[t], t + ' should pass through')
  }
  const atoms = atomsOf(node({ type: 'VerticalLayout' }, [node({ type: 'ShinyNewThing' }, [node({ type: 'Text', text: 'child' })], 'x1')]))
  assert.ok(atoms[0].isUnsupported && /ShinyNewThing/.test(atoms[0].text) && /x1/.test(atoms[0].text))
  assert.equal(atoms[1].text, 'child', 'its children still render')
  assert.ok(!atomsOf(node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'a' })])).some((a) => a.isUnsupported))
})

test('every wire type with a projection gets its atom from the visitor', () => {
  const cases = {
    Kanban: [{ columns: [{ title: 'To do', cards: [{ id: 'c', title: 'C' }] }] }, 'isKanban'],
    Timeline: [{ items: [{ title: 'Created' }] }, 'isTimeline'],
    PricingTable: [{ plans: [{ name: 'Pro', price: '9' }] }, 'isPricing'],
    OrgChart: [{ root: { title: 'CEO', children: [{ title: 'CTO' }] } }, 'isOrgChart'],
    Heatmap: [{ cells: [{ date: '2026-01-05', value: 3 }] }, 'isHeatmap'],
    Funnel: [{ stages: [{ label: 'Visits', value: 100 }] }, 'isFunnel'],
    FeatureGrid: [{ features: [{ title: 'Fast' }], columns: 3 }, 'isFeatureGrid'],
    Testimonials: [{ items: [{ quote: 'Great', author: 'Ada', rating: 5 }] }, 'isTestimonials'],
    CalloutCard: [{ title: 'Upgrade', actionId: 'go' }, 'isCallout'],
    CommentThread: [{ comments: [{ author: 'Ada', text: 'hi' }] }, 'isComments'],
    FileList: [{ files: [{ name: 'a.pdf', url: '/files/a.pdf' }] }, 'isFileList'],
    Checklist: [{ title: 'Steps', items: [{ id: '1', label: 'One' }] }, 'isChecklist'],
    ComparisonCard: [{ title: 'Revenue', leftValue: '1', rightValue: '2' }, 'isComparison'],
    ProcessMonitor: [{ items: [{ name: 'Sync' }] }, 'isProcessMonitor'],
    Skeleton: [{ variant: 'card', count: 2 }, 'isSkeleton'],
    Icon: [{ icon: 'vaadin:calendar' }, 'isIcon'],
    MenuBar: [{ options: [{ label: 'File', actionId: 'file' }] }, 'isMenuBar'],
    Directory: [{ menu: [{ label: 'Docs', submenus: [{ label: 'Intro', path: '/intro' }] }] }, 'isDirectory'],
    MessageList: [{ items: [{ text: 'hi', userName: 'Ada' }] }, 'isMessages'],
    MessageInput: [{ actionId: 'send' }, 'isMessageInput'],
    Chat: [{ sseUrl: '/agent/stream' }, 'isChatComponent'],
    Bpmn: [{ xml: '<definitions><process><startEvent id="s" name="Start"/></process></definitions>' }, 'isBpmn'],
    Workflow: [{ value: '{"name":"W","steps":[{"id":"a","type":"ACTION","name":"A"}]}' }, 'isWorkflow'],
    CookieConsent: [{ cookieName: 'c', message: 'Cookies' }, 'isCookieConsent'],
    Breadcrumbs: [{ currentItemText: 'Here', breadcrumbs: [{ text: 'Home', link: '/' }] }, 'isBreadcrumbs'],
    Notification: [{ title: 'Heads up', text: 'x' }, 'isNotice'],
    MicroFrontend: [{ baseUrl: 'https://other', route: '/orders' }, 'isSubresource'],
    EmptyState: [{ title: 'Nothing yet', actionId: 'create', actionLabel: 'Create' }, 'isEmptyStateAtom'],
    ProgressBar: [{ value: 0.5, max: 1, text: 'Half' }, 'isProgressBar'],
    HeroSection: [{ title: 'Welcome' }, 'isHero'],
  }
  for (const [type, [md, flag]] of Object.entries(cases)) {
    // an EmptyState that is the page's first one is the page-level band: inside an island here
    const atoms = atomsOf(node({ type: 'VerticalLayout' }, [node({ type, ...md }, [], 'n1')]))
    assert.ok(atoms.some((a) => a[flag]), type + ' → ' + flag)
    assert.ok(!atoms.some((a) => a.isUnsupported), type + ' is not "unsupported"')
  }
})

test('Kanban: columns with counts and tones; clickable cards send _clickedCard', () => {
  const k = kanbanAtomOf({ columns: [{ title: 'Doing', color: 'warning', cards: [
    { id: 'a', title: 'A', badge: 'P1', color: 'danger', actionId: 'open' }, { id: 'b', title: 'B' }] }] })
  const col = k.columns[0]
  assert.equal(col.countText, '2')
  assert.equal(kanbanAtomOf({ columns: [{ title: 'Doing', limit: 3, cards: [{ id: 'a' }] }] }).columns[0].countText, '1/3')
  assert.match(col.headerClass, /mateu-tone-warning/)
  assert.deepEqual([col.cards[0].clickable, col.cards[1].clickable, col.cards[1].plain], [true, false, true])
  assert.equal(col.cards[0].parameters._clickedCard.id, 'a')
  assert.match(col.cards[0].badgeClass, /danger/)
  assert.deepEqual(kanbanAtomOf({ columns: [{ color: '#ff0000', cards: [] }] }).columns[0].headerStyle, { borderTopColor: '#ff0000' })
})

test('Kanban: a movable board paints its ids and a keyboard menu; a plain one stays as it was', () => {
  const md = { moveActionId: 'moveTask', columns: [
    { id: 'todo', title: 'To do', cards: [{ id: 't1', title: 'Write' }, { id: 't2', title: 'Review' }] },
    { id: 'done', title: 'Done', cards: [] }] }
  const k = kanbanAtomOf(md)
  assert.equal(k.movable, true)
  assert.equal(k.moveActionId, 'moveTask')
  assert.equal(k.kanbanKey, kanbanKeyOf(md))
  assert.deepEqual(k.columns.map((c) => c.columnId), ['todo', 'done'])
  const first = k.columns[0].cards[0]
  assert.equal(first.cardId, 't1')
  assert.equal(first.movable, true)
  assert.match(first.cardClass, /mateu-kanban-movable/)
  assert.equal(first.moveLabel, 'Move Write')
  assert.deepEqual(first.moves.map((m) => m.label), ['Move down', 'Move to Done'])
  assert.deepEqual(JSON.parse(first.moves[1].value), { cardId: 't1', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
  const plain = kanbanAtomOf({ columns: md.columns })
  assert.equal(plain.movable, false)
  assert.deepEqual(plain.columns[0].cards[0].moves, [])
  // the template paints the ids kanbanDom reads, and the select only on a movable board
  const html = webApp('flows/main/pages/main-start-page.html')
  assert.match(html, /:data-kanban-key="\[\[ \$current\.data\.kanbanKey \]\]" :data-move-action=/)
  assert.match(html, /class="mateu-kanban-item" :data-card-id=/)
  assert.match(html, /<select class="mateu-kanban-move"/)
})

test('Kanban: a live board draws its cards from the loaded items, a pending move painted at once', () => {
  const md = {
    id: 'board', moveActionId: 'moveTask', columnField: 'status', cardRoute: 'tasks/${row.id}',
    rowsSource: { url: 'https://api.example.com/tasks', itemsPath: 'content' },
    card: { title: '${row.title}', badge: '${row.priority}', color: '${row.priority}' },
    cardColors: { urgent: '#dc2626' },
    columns: [{ id: 'backlog', title: 'Backlog' }, { id: 'done', title: 'Done' }],
  }
  const key = kanbanKeyOf(md)
  const items = [{ id: 1, title: 'Varnish', status: 'backlog', priority: 'urgent' }, { id: 2, title: 'Mount', status: 'done', priority: 'low' },
    { id: 3, title: 'Lost', status: 'archived' }]
  // loads on opening, like a nested listing
  const ctx = { tree: { type: 'ServerSide', id: 'host', children: [{ type: 'ClientSide', id: 'board', metadata: { type: 'Kanban', ...md }, children: [] }] },
    data: { [key]: { items } }, state: {} }
  assert.ok(onLoadTriggers(ctx).includes(KANBAN_ACTION + key))
  assert.deepEqual(kanbanTriggersOf(ctx), [KANBAN_ACTION + key])
  const k = kanbanAtomOf(md, (x) => x, ctx)
  assert.deepEqual(k.columns.map((c) => c.cards.map((x) => x.title)), [['Varnish'], ['Mount']])
  const card = k.columns[0].cards[0]
  assert.equal(card.route, 'tasks/1')
  assert.equal(card.clickable, true)
  assert.equal(card.cardStyle, undefined)
  assert.equal(card.hasDot, true)
  assert.equal(card.dotClass, 'mateu-color-dot')
  assert.deepEqual(card.dotStyle, { backgroundColor: '#dc2626' })
  // a pending move is on screen before the action answers; dropping it puts the card back
  setPendingKanbanMove(key, { cardId: '1', fromColumnId: 'backlog', toColumnId: 'done', toIndex: 1 })
  assert.deepEqual(kanbanAtomOf(md, (x) => x, ctx).columns.map((c) => c.cards.map((x) => x.title)), [[], ['Mount', 'Varnish']])
  setPendingKanbanMove(key, null)
  assert.deepEqual(kanbanAtomOf(md, (x) => x, ctx).columns.map((c) => c.cards.map((x) => x.title)), [['Varnish'], ['Mount']])
  // the chain's plan: the action, the card's item with where it went, and the reload of a live board
  const plan = kanbanMovePlanOf(ctx, key, { cardId: '1', fromColumnId: 'backlog', toColumnId: 'done', toIndex: 0 })
  assert.equal(plan.actionId, 'moveTask')
  assert.deepEqual(plan.parameters, { ...items[0], _cardId: '1', _fromColumnId: 'backlog', _toColumnId: 'done', _toIndex: 0 })
  assert.equal(plan.reloadActionId, KANBAN_ACTION + key)
  assert.equal(kanbanMovePlanOf(ctx, key, { cardId: '1', fromColumnId: 'backlog', toColumnId: 'backlog', toIndex: 0 }), null, 'dropped where it was')
  assert.equal(kanbanMovePlanOf(ctx, 'other', { cardId: '1', fromColumnId: 'backlog', toColumnId: 'done', toIndex: 0 }), null)
})

test('Kanban: two moves before either answers both stay painted; a live card\'s data is never evaluated; identical boards keep apart', () => {
  const md = { id: 'b1', moveActionId: 'move', columnField: 'status', rowsSource: { url: 'https://api.example.com/t' },
    card: { title: '${row.title}' }, columns: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] }
  const key = kanbanKeyOf(md)
  const items = [{ id: 1, title: '${state.secret}', status: 'a' }, { id: 2, title: 'Two', status: 'a' }]
  const ctx = { tree: { type: 'ServerSide', id: 'host', children: [] }, data: { [key]: { items } }, state: { secret: 'leaked' } }
  const interp = (x) => String(x).split('${state.secret}').join('leaked')
  // the row's text is shown as it is — the page's interpolation never runs over data
  assert.equal(kanbanAtomOf(md, interp, ctx).columns[0].cards[0].title, '${state.secret}')
  const first = { cardId: '1', fromColumnId: 'a', toColumnId: 'b', toIndex: 0 }
  const second = { cardId: '2', fromColumnId: 'a', toColumnId: 'b', toIndex: 1 }
  addPendingKanbanMove(key, first)
  addPendingKanbanMove(key, second)
  const ids = () => kanbanAtomOf(md, (x) => x, ctx).columns.map((c) => c.cards.map((x) => x.cardId))
  assert.deepEqual(ids(), [[], ['1', '2']])
  // the first answers (failed or not): only ITS move is dropped
  dropPendingKanbanMove(key, first)
  assert.deepEqual(ids(), [['1'], ['2']])
  dropPendingKanbanMove(key, second)
  assert.deepEqual(ids(), [['1', '2'], []])
  // the same board twice on a page: their own keys, by component id; a generated id is left out
  assert.notEqual(kanbanKeyOf(md, 'b1'), kanbanKeyOf(md, 'b2'))
  assert.equal(kanbanKeyOf({ ...md, id: undefined }, '0f8fad5b-d9cb-469f-a165-70867728950e'), kanbanKeyOf({ ...md, id: undefined }))
})

test('Kanban: moves, positions and failures read like the web (kanbanModel.ts)', () => {
  const cols = kanbanCardsFromRows({ columns: [{ id: 'a' }, { id: 'b' }] }, [{ id: 1, status: 'a' }, { id: 2, status: 'a' }, { id: 3, status: 'b' }])
  assert.deepEqual(kanbanMovedColumns(cols, { cardId: '1', fromColumnId: 'a', toColumnId: 'a', toIndex: 1 })[0].cards.map((c) => c.id), ['2', '1'])
  assert.deepEqual(kanbanMovedColumns(cols, { cardId: '1', fromColumnId: 'a', toColumnId: 'b', toIndex: 9 })[1].cards.map((c) => c.id), ['3', '1'])
  assert.equal(kanbanMovedColumns(cols, { cardId: 'x', fromColumnId: 'a', toColumnId: 'b', toIndex: 0 }), cols)
  assert.equal(kanbanIsRealMove(cols, { cardId: '1', fromColumnId: 'a', toColumnId: 'a', toIndex: 0 }), false)
  assert.deepEqual(kanbanMoveParametersOf({ id: 'k' }, { cardId: 'k', fromColumnId: 'a', toColumnId: 'b', toIndex: 2 }),
    { _cardId: 'k', _fromColumnId: 'a', _toColumnId: 'b', _toIndex: 2 })
  assert.deepEqual([kanbanDropIndexOf(5, [10, 30]), kanbanDropIndexOf(20, [10, 30]), kanbanDropIndexOf(99, [10, 30])], [0, 1, 2])
  assert.equal(kanbanMoveFailed(null), true)
  assert.equal(kanbanMoveFailed({ messages: [{ variant: 'error', text: 'Request failed' }] }), true)
  assert.equal(kanbanMoveFailed({ messages: [], fragments: [] }), false)
  // the shell hands drops to the content page's chain
  const shell = webApp('pages/shell-page-chains/loadMateuShell.js')
  assert.match(shell, /bridge\.installKanbans\(\)/)
  assert.match(shell, /application:mateuKanbanMove/)
  const page = JSON.parse(webApp('flows/main/pages/main-start-page.json'))
  assert.equal(page.eventListeners['application:mateuKanbanMove'].chains[0].chain, 'kanbanCardMoved')
})

test('colours: a theme tone or a CSS colour; anything else is ignored', () => {
  assert.equal(toneOf('Error'), 'danger')
  assert.equal(toneOf('purple'), '')
  assert.equal(cssColorOf('purple'), 'purple')
  assert.equal(cssColorOf('red; background:url(x)'), '')
})

test('Timeline, Pricing, Org chart, Feature grid, Testimonials, Callout, Comments', () => {
  const t = timelineAtomOf({ items: [{ title: 'Paid', icon: 'vaadin:check', actionId: 'see' }, { title: 'x', icon: '🎉' }] })
  assert.equal(t.items[0].parameters._clickedItem.title, 'Paid')
  assert.equal(t.items[1].glyph, '🎉')
  const p = pricingAtomOf({ plans: [{ name: 'A' }, { name: 'B', featured: true, actionId: 'buy', ctaLabel: 'Buy' }] })
  assert.ok(!p.plans[0].hasCta && p.plans[1].hasCta && p.plans[1].chroming === 'callToAction')
  assert.match(p.plans[1].cardClass, /mateu-pricing-featured/)
  const o = orgChartAtomOf({ root: { id: 'r', title: 'Ada Lovelace', actionId: 'open', children: [{ title: 'B', children: [{ title: 'C' }] }] } })
  assert.deepEqual(o.nodes.map((n) => n.depth), [0, 1, 2])
  assert.equal(o.nodes[0].initials, 'AL')
  assert.ok(!('children' in o.nodes[0].parameters._clickedNode), 'the node without its subtree')
  assert.deepEqual(o.nodes[2].rowStyle, { paddingInlineStart: '4rem' })
  const f = featureGridAtomOf({ columns: 4, features: [{ title: 'x', actionId: 'go' }] })
  assert.match(f.features[0].colClass, /oj-md-3/)
  const ts = testimonialsAtomOf({ items: [{ quote: 'q', author: 'Bo', rating: 9 }] })
  assert.equal(ts.items[0].rating, 5)
  assert.match(calloutAtomOf({ theme: 'success' }).panelClass, /mateu-tone-success/)
  const c = commentsAtomOf({ comments: [{ author: 'A', text: '1', replies: [{ author: 'B', text: '2' }] }] })
  assert.deepEqual(c.comments.map((x) => x.depth), [0, 1])
  const shown = (avatar) => commentsAtomOf({ comments: [{ author: 'Ana Pérez', avatar, text: '1' }] }).comments[0]
  // initials or an emoji are shown as they are: fetched as an image, they were a 404 and an empty avatar
  assert.deepEqual([shown('AP').initials, shown('AP').src], ['AP', ''])
  assert.deepEqual([shown('🙂').initials, shown('🙂').src], ['🙂', ''])
  assert.ok(shown('https://x.io/a.png').src.endsWith('a.png'))
  assert.equal(shown(null).initials, 'AP')
})

test('Heatmap: a column per week from Monday, levels relative to the maximum', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 8].map((v) => heatLevelOf(v, 8)), [0, 1, 1, 2, 2, 4])
  const h = heatmapAtomOf({ cells: [{ date: '2026-01-07', value: 2 }, { date: '2026-01-14', value: 8, label: 'Busy' }] })
  assert.ok(h.dated)
  assert.equal(h.weeks.length, 2)
  assert.equal(h.weeks[0].days.length, 7)
  // 2026-01-07 is a Wednesday: index 2 of its week
  assert.match(h.weeks[0].days[2].cls, /mateu-heat-1/)
  assert.equal(h.weeks[1].days[2].title, 'Busy')
  assert.match(h.weeks[0].days[0].cls, /mateu-heat-none/)
  const flat = heatmapAtomOf({ cells: [{ date: 'Mon', value: 1 }] })
  assert.ok(!flat.dated && flat.flat.length === 1)
})

test('Funnel: an oj-chart funnel series per stage; colours only when they are colours', () => {
  const f = funnelAtomOf({ stages: [{ label: 'Visits', value: 100, color: '#00f' }, { label: 'Sales', value: '7' }] })
  assert.deepEqual(f.items.map((i) => [i.series, i.value, i.color]), [['Visits', 100, '#00f'], ['Sales', 7, undefined]])
})

test('FileList: icon by type, safe download links, actions send _file', () => {
  assert.equal(fileIconOf('application/pdf', 'x'), 'oj-ux-ico-file-pdf')
  assert.equal(fileIconOf('', 'sheet.xlsx'), 'oj-ux-ico-file-xls')
  const fl = fileListAtomOf({ files: [{ name: 'a', url: 'javascript:alert(1)' }, { name: 'b', url: 'https://x/b.pdf', size: '2 MB', type: 'pdf' }, { name: 'c', actionId: 'open' }] })
  assert.deepEqual(fl.files.map((f) => f.hasHref), [false, true, false])
  assert.equal(fl.files[1].meta, '2 MB · pdf')
  assert.equal(fl.files[2].parameters._file.name, 'c')
  assert.equal(safeHref('data:text/html,x'), '')
  assert.equal(safeHref('/orders/1'), '/orders/1')
})

test('Checklist: oj-checkboxset value, progress and the toggle parameters', () => {
  const c = checklistAtomOf({ title: 'Go live', items: [{ id: '1', label: 'A', done: true, actionId: 't' }, { id: '2', label: 'B' }] })
  assert.equal(c.progressText, '1 / 2')
  assert.equal(c.progressValue, 50)
  assert.deepEqual(c.items[0].value, ['done'])
  assert.equal(c.items[0].parameters._done, false)
  assert.ok(c.items[1].readonly, 'no action → read only')
})

test('Comparison, ProcessMonitor, Skeleton, Icon', () => {
  const cmp = comparisonAtomOf({ delta: '+5%', trend: 'up' })
  assert.match(cmp.deltaClass, /success/)
  assert.equal(cmp.trendIcon, 'oj-ux-ico-arrow-up')
  const pm = processMonitorAtomOf({ items: [{ name: 'Sync', systems: ['A', 'B'], ok: 3, status: 'Error', actionId: 'retry', actionLabel: 'Retry' }] })
  assert.equal(pm.items[0].systems, 'A · B')
  assert.match(pm.items[0].statusClass, /danger/)
  assert.ok(pm.items[0].hasAction)
  assert.equal(skeletonAtomOf({ variant: 'grid', count: 2 }).shapes.length, 8)
  assert.equal(iconAtomOf({ icon: '⭐' }).glyph, '⭐')
  assert.match(iconAtomOf({ icon: 'vaadin:no-such-icon' }).iconClass, /^oj-ux-ico-/)
})

test('menus: items flatten one submenu level, a choice is an action, a route or a url', () => {
  const items = menuItemsOf([
    { label: 'New', actionId: 'new' },
    { separator: true },
    { label: 'Go', submenus: [{ label: 'Orders', route: 'orders' }, { label: 'Site', path: 'https://mateu.io' }] },
    { label: 'Hidden', actionId: 'h', visible: false },
    { label: 'Nothing' },
  ])
  assert.deepEqual(items.filter((i) => i.isItem).map((i) => i.label), ['New', 'Go › Orders', 'Go › Site', 'Nothing'])
  assert.deepEqual(menuChoiceOf(items, items[0].value), { kind: 'action', actionId: 'new', parameters: {} })
  assert.deepEqual(menuChoiceOf(items, items[2].value), { kind: 'navigate', route: '/orders' })
  assert.deepEqual(menuChoiceOf(items, items[3].value), { kind: 'url', url: 'https://mateu.io' })
  assert.equal(menuChoiceOf(items, items[4].value), null, 'nothing to do: disabled')
  assert.deepEqual(dispatchOf(menuTargetOf({ actionId: 'x' }), 'island'),
    { chain: 'dispatchIslandAction', params: { actionId: 'x', parameters: {} } })
  assert.equal(dispatchOf(menuTargetOf({ actionId: 'x' }), 'host').chain, 'dispatchHostBlockAction')
  const bar = menuBarAtomOf({ options: [{ label: 'A', actionId: 'a' }, { label: 'B', route: '/b' }, { label: 'C', submenus: [{ label: 'D', actionId: 'd' }] }] })
  assert.deepEqual(bar.entries.map((e) => [e.isAction, e.isLink, e.isMenu]), [[true, false, false], [false, true, false], [false, false, true]])
  assert.equal(bar.entries[1].href, '/b')
  assert.ok(contextMenuAtomOf({ menu: [{ label: 'X', actionId: 'x' }] }).rightClick)
  const dir = directoryAtomOf({ menu: [{ label: 'Docs', submenus: [{ label: 'Intro', path: '/intro' }, { label: 'Bad', path: 'javascript:x' }] }] })
  assert.deepEqual(dir.groups[0].links.map((l) => l.href), ['/intro', ''])
})

test('ContextMenu: its content first, then the menu', () => {
  const atoms = atomsOf(node({ type: 'ContextMenu', wrapped: node({ type: 'Text', text: 'row' }), menu: [{ label: 'Delete', actionId: 'del' }] }))
  assert.equal(atoms[0].text, 'row')
  assert.ok(atoms[1].isContextMenu)
})

test('MessageList / MessageInput / Chat component', () => {
  const ml = messageListAtomOf({ items: [{ text: 'hi', userName: 'Grace Hopper', userColorIndex: 8 }] })
  assert.equal(ml.items[0].initials, 'GH')
  assert.equal(ml.items[0].avatarClass, 'mateu-avatar-tone-2')
  const mi = messageInputAtomOf({ actionId: 'send' }, 'box 1')
  assert.equal(mi.inputId, 'mateuMsg-box_1')
  assert.deepEqual(messageSendOf('  hello ', 'send'), { actionId: 'send', parameters: { message: 'hello' } })
  assert.equal(messageSendOf('   ', 'send'), null)
  assert.equal(messageSendOf('x', ''), null)
  assert.equal(chatAtomOf({ sseUrl: 'https://agent/stream' }, 'c').sseUrl, 'https://agent/stream')
  const turns = chatTurnsOf([{ role: 'user', text: '<b>hi</b>' }, { role: 'assistant', text: '**ok** <script>x</script>' }])
  assert.equal(turns[0].html, '<p>&lt;b&gt;hi&lt;/b&gt;</p>')
  assert.ok(/<strong>ok<\/strong>/.test(turns[1].html) && !/<script/.test(turns[1].html))
})

test('CookieConsent and its cookie', () => {
  const c = cookieConsentAtomOf({ cookieName: 'ok', position: 'TOP', learnMoreLink: 'javascript:1' })
  assert.match(c.bandClass, /mateu-cookie-top/)
  assert.ok(!c.hasLearnMore)
  assert.ok(hasConsentCookie('a=1; ok=dismiss', 'ok'))
  assert.ok(!hasConsentCookie('okay=1', 'ok'))
})

test('ConfirmDialog: open only while its condition holds; its buttons', () => {
  const state = { confirm: true, n: 3, status: 'DRAFT' }
  assert.ok(confirmOpenOf('${state.confirm}', state))
  assert.ok(confirmOpenOf('state.n > 2', state))
  assert.ok(confirmOpenOf("${state.status === 'DRAFT'}", state))
  assert.ok(!confirmOpenOf('!state.confirm', state))
  assert.ok(!confirmOpenOf('', state))
  const d = confirmDialogAtomOf({ header: 'Sure?', canCancel: true, canReject: true, rejectText: 'Nope', confirmActionId: 'yes', rejectActionId: 'no' }, 'cd', state)
  assert.ok(!d.isConfirmDialog, 'no condition → closed')
  const open = confirmDialogAtomOf({ header: 'Sure?', openedCondition: 'state.confirm', canReject: true, confirmActionId: 'yes', rejectActionId: 'no' }, 'cd', state, (x) => x, ['Delete it?'])
  assert.ok(open.isConfirmDialog)
  assert.deepEqual(open.buttons.map((b) => [b.label, b.actionId]), [['No', 'no'], ['OK', 'yes']])
  assert.deepEqual(open.lines, ['Delete it?'])
})

test('Breadcrumbs, Workflow and FormEditor', () => {
  const b = breadcrumbsAtomOf({ currentItemText: 'Order 1', breadcrumbs: [{ text: 'Orders', link: '/orders' }, { text: 'X' }] })
  assert.deepEqual(b.crumbs.map((c) => [c.hasHref, c.noHref]), [[true, false], [false, true]])
  const order = workflowOrderOf([{ id: 'b', preconditionStepId: 'a' }, { id: 'a' }, { id: 'c', preconditionStepId: 'b' }])
  assert.deepEqual(order.map((s) => s.id), ['a', 'b', 'c'])
  const w = workflowAtomOf({ value: JSON.stringify({ name: 'Onboard', status: 'ACTIVE', steps: [{ id: 'x', name: 'Check', type: 'USER_TASK' }, { id: 'y', name: 'End', type: 'END', preconditionStepId: 'x' }] }) })
  assert.equal(w.steps[1].after, 'After Check')
  assert.equal(w.steps[0].typeLabel, 'User task')
  assert.ok(workflowAtomOf({ value: '{bad' }).isNotice)
  const fe = formEditorFieldsOf({ value: JSON.stringify({ name: 'Signup', fields: [{ id: 'email', label: 'Email', dataType: 'string', required: true }, { id: 'n', dataType: 'integer', stereotype: 'slider' }] }) })
  assert.equal(fe.fields.length, 2)
  const atoms = atomsOf(node({ type: 'FormEditor', value: JSON.stringify({ name: 'Signup', fields: [{ id: 'email', label: 'Email', dataType: 'string' }] }) }))
  assert.ok(atoms.some((a) => a.isFormLayout && a.fields[0].fieldId === 'email'))
})

test('BPMN: shapes from the BPMN-DI, flows from their waypoints', () => {
  const xml = `<bpmn:definitions xmlns:bpmn="x"><bpmn:process id="p">
    <bpmn:startEvent id="s" name="Order received"/><bpmn:userTask id="t" name="Check &amp; approve"/>
    <bpmn:exclusiveGateway id="g"/><bpmn:endEvent id="e" name="Done"/>
    <bpmn:sequenceFlow id="f1" sourceRef="s" targetRef="t"/><bpmn:sequenceFlow id="f2" sourceRef="t" targetRef="g" name="ok"/>
    <bpmn:sequenceFlow id="f3" sourceRef="g" targetRef="e"/></bpmn:process>
    <bpmndi:BPMNDiagram><bpmndi:BPMNPlane>
    <bpmndi:BPMNShape id="s_di" bpmnElement="s"><dc:Bounds x="100" y="100" width="36" height="36"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="t_di" bpmnElement="t"><dc:Bounds x="200" y="78" width="100" height="80"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="g_di" bpmnElement="g"><dc:Bounds x="350" y="93" width="50" height="50"/></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="e_di" bpmnElement="e"><dc:Bounds x="450" y="100" width="36" height="36"/></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="f1_di" bpmnElement="f1"><di:waypoint x="136" y="118"/><di:waypoint x="200" y="118"/></bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane></bpmndi:BPMNDiagram></bpmn:definitions>`
  const d = bpmnDiagramOf(xml)
  assert.deepEqual(d.nodes.map((n) => [n.id, n.kind]), [['s', 'event'], ['t', 'task'], ['g', 'gateway'], ['e', 'end']])
  assert.equal(d.nodes[1].label, 'Check & approve')
  assert.deepEqual(d.nodes[1].x, 200)
  assert.deepEqual(d.flows[0].points, [[136, 118], [200, 118]], 'from its waypoints')
  assert.equal(d.flows[1].points.length, 2, 'no edge in the DI → from the shapes')
  assert.equal(d.flows[1].label, 'ok')
  // without DI: laid out left to right by the flows
  const plain = bpmnDiagramOf('<definitions><process><startEvent id="a"/><task id="b" name="B"/><endEvent id="c"/><sequenceFlow id="x" sourceRef="a" targetRef="b"/><sequenceFlow id="y" sourceRef="b" targetRef="c"/></process></definitions>')
  assert.ok(plain.nodes[0].x < plain.nodes[1].x && plain.nodes[1].x < plain.nodes[2].x)
  assert.equal(plain.flows.length, 2)
  const atom = bpmnAtomOf({ xml }, 'proc 1')
  assert.equal(atom.bpmnId, 'mateuBpmn-proc_1')
  assert.match(atom.ariaLabel, /Order received/)
})

test('a MetricCard, a Stat and an EntityHeader metric interpolate ${state.x} (value and unit too)', () => {
  const state = { budget: 1200, visitors: 37, label: 'Rating' }
  const [band] = atomsOf(node({ type: 'MetricCard', title: 'Budget', value: '${state.budget}', unit: 'USD' }), state)
  assert.equal(band.metrics[0].value, '1200')
  const [stat] = atomsOf(node({ type: 'Stat', label: 'Visitors', value: '${state.visitors}' }), state)
  assert.equal(stat.value, '37')
  const [header] = atomsOf(node({ type: 'EntityHeader', title: 'X', metricLabel: '${state.label}', metricValue: '4' }), state)
  assert.equal(header.metricLabel, 'Rating')
})

test('Popover rich content: structure as sanitised HTML', () => {
  const html = componentHtmlOf(node({ type: 'VerticalLayout' }, [
    node({ type: 'Text', text: 'Title', container: 'h3' }), node({ type: 'Text', text: 'Hi ${state.name}' }),
    node({ type: 'BulletedList', items: ['a', '<b>'] }), node({ type: 'Anchor', url: 'javascript:alert(1)', text: 'bad' }),
  ]), (t) => t.replace('${state.name}', 'Ada'))
  assert.equal(html, '<div><h4>Title</h4><p>Hi Ada</p><ul><li>a</li><li>&lt;b&gt;</li></ul><p><a>bad</a></p></div>')
  const [pop] = atomsOf(node({ type: 'Popover', trigger: 'click', wrapped: node({ type: 'Text', text: 'Rate' }), content: node({ type: 'Markdown', markdown: '**Gold**' }) }))
  assert.ok(pop.isPopover && /<strong>Gold<\/strong>/.test(pop.html))
})

test('Tooltip: on the wrapped button, on an inline text, or an info marker after the component', () => {
  // (a content of buttons only is not display content: a text beside it)
  const [, btns] = atomsOf(node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 't' }), node({ type: 'Tooltip', text: 'Saves it', wrapped: node({ type: 'Button', label: 'Save', actionId: 'save' }) })]))
  assert.equal(btns.buttons[0].tooltip, 'Saves it')
  const [inline] = atomsOf(node({ type: 'Tooltip', text: 'More', wrapped: node({ type: 'Text', text: 'Rate' }) }))
  assert.deepEqual([inline.isTooltip, inline.label, inline.text], [true, 'Rate', 'More'])
  const atoms = atomsOf(node({ type: 'Tooltip', text: 'Tip', wrapped: node({ type: 'Image', src: '/a.png' }) }))
  assert.ok(atoms[0].isImage && atoms[1].isTooltip && atoms[1].infoOnly)
})

test('Image: the declared alt text reaches the <img> (and a gallery slide)', () => {
  const [img] = atomsOf(node({ type: 'Image', src: '/logo.png', alt: 'Company logo' }))
  assert.deepEqual([img.isImage, img.alt], [true, 'Company logo'])
  const [bare] = atomsOf(node({ type: 'Image', src: '/logo.png' }))
  assert.equal(bare.alt, '')
  const [gallery] = atomsOf(node({ type: 'CarouselLayout' }, [node({ type: 'Image', src: '/a.png', alt: 'Pool' })]))
  assert.deepEqual(gallery.images.map((i) => i.alt), ['Pool'])
})

test('Faq: a collapsible per question, the answer when open (client state)', () => {
  const faq = node({ type: 'Faq', items: [{ question: 'Q1', answer: '**A1**', open: true }, { question: 'Q2', answer: 'A2' }] }, [], 'faq1')
  let atoms = atomsOf(faq)
  assert.deepEqual(atoms.filter((a) => a.isCollapsible).map((a) => [a.title, a.expanded]), [['Q1', true], ['Q2', false]])
  assert.ok(atoms.some((a) => a.isRichText && /<strong>A1/.test(a.html)))
  setPanelExpanded('faq:faq1:1', true)
  atoms = atomsOf(faq)
  assert.ok(atoms.some((a) => a.isRichText && /A2/.test(a.html)))
})

test('VirtualList: its children through the same projection', () => {
  const vl = atomsOf(node({ type: 'VirtualList', page: { content: [{ metadata: { type: 'Text', text: 'item' } }, { id: 7, name: 'Ada', age: 36 }, 'plain'] } }))
  assert.equal(vl[0].text, 'item')
  assert.deepEqual([vl[1].label, vl[1].value], ['Ada', 'age: 36'])
  assert.equal(vl[2].text, 'plain')
})

test('Grid: client-side paging and tree rows with disclosure', () => {
  const rows = Array.from({ length: 23 }, (_, i) => ({ id: i }))
  const p = gridPageOf(rows, 10, 2)
  assert.deepEqual([p.rows.length, p.rangeText, p.hasPrev, p.hasNext], [3, '21–23 of 23', true, false])
  assert.equal(gridPageOf(rows, 0, 0).paged, false)
  const tree = [{ name: 'A', children: [{ name: 'A1' }, { name: 'A2', children: [{ name: 'A2a' }] }] }, { name: 'B' }]
  assert.deepEqual(flattenTreeRows(tree, () => false).map((r) => r.name), ['A', 'B'])
  const all = flattenTreeRows(tree, () => true)
  assert.deepEqual(all.map((r) => [r.name, r.__depth]), [['A', 0], ['A1', 1], ['A2', 1], ['A2a', 2], ['B', 0]])
  assert.ok(!('children' in all[0]))
  const grid = (extra) => node({ type: 'Grid', content: [node({ type: 'GridColumn', id: 'name', label: 'Name' })], page: { content: tree }, ...extra }, [], 'g1')
  let [atom] = atomsOf(grid({ tree: true }))
  assert.deepEqual(atom.rows.map((r) => r.name), ['A', 'B'])
  assert.equal(atom.columns[0].template, 'cellTreeToggle')
  assert.equal(atom.rows[0].__uiKey, 'grid:g1:open:0')
  setUiValue('grid:g1:open:0', true)
  ;[atom] = atomsOf(grid({ tree: true }))
  assert.deepEqual(atom.rows.map((r) => r.name), ['A', 'A1', 'A2', 'B'])
  const paged = node({ type: 'Grid', size: 10, content: [node({ type: 'GridColumn', id: 'id' })], page: { content: rows } }, [], 'g2')
  ;[atom] = atomsOf(paged)
  assert.deepEqual([atom.rows.length, atom.paged, atom.pager[1].uiValue], [10, true, 1])
  setUiValue('grid:g2:page', 2)
  ;[atom] = atomsOf(paged)
  assert.equal(atom.rows.length, 3)
})

test('CarouselLayout of content: one slide and its pager', () => {
  const car = node({ type: 'CarouselLayout', loop: false }, [node({ type: 'Text', text: 's1' }), node({ type: 'Text', text: 's2' })], 'car1')
  let atoms = atomsOf(car)
  assert.ok(atoms[0].isCarouselPager)
  assert.deepEqual(atoms.slice(1).map((a) => a.text), ['s1'])
  assert.ok(atoms[0].nav[0].disabled && !atoms[0].nav[1].disabled)
  setUiValue('carousel:car1', 1)
  atoms = atomsOf(car)
  assert.deepEqual(atoms.slice(1).map((a) => a.text), ['s2'])
  assert.equal(atoms[0].positionText, '2 / 2')
})

test('ResponsiveGrid auto-fit: as many tiles per row as fit at each breakpoint', () => {
  assert.equal(autoFitColClass('repeat(auto-fit, minmax(16rem, 1fr))'),
    'oj-flex-item oj-sm-12 oj-md-4 oj-lg-3 oj-xl-2 oj-sm-padding-2x-end oj-sm-padding-2x-bottom')
  assert.equal(autoFitColClass('1fr 2fr'), null)
  assert.match(autoFitColClass(AUTO_FIT_DEFAULT), /oj-md-4 oj-lg-3/, 'the web default (min(100%, 16rem))')
  const plain = islandContentOf({ tree: node({ type: 'ResponsiveGrid' }, [node({ type: 'Text', text: 'a' }), node({ type: 'Text', text: 'b' })]), state: {} })
  assert.equal(plain.length, 2, 'no columns declared: the auto-fit default, not a stack')
  const atoms = islandContentOf({ tree: node({ type: 'ResponsiveGrid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' },
    [node({ type: 'Text', text: 'a' }), node({ type: 'Text', text: 'b' })]), state: {} })
  assert.equal(atoms.length, 2)
  assert.match(atoms[0].colClass, /oj-md-6/)
})

test('Markdown: GFM tables and allowed inline HTML, still sanitised', () => {
  const html = markdownToHtml('| A | B |\n|:-:|--:|\n| 1 | <b>2</b> |\n\n<i>x</i> <img src=x onerror=1> <script>bad()</script>')
  assert.match(html, /<table><thead><tr><th align="center">A<\/th><th align="right">B<\/th><\/tr><\/thead><tbody><tr><td align="center">1<\/td><td align="right"><b>2<\/b><\/td><\/tr><\/tbody><\/table>/)
  assert.match(html, /<i>x<\/i>/)
  assert.ok(!/<img|<script/.test(html))
  assert.equal(sanitizeHtml('<td align="javascript:x">1</td>'), '<td>1</td>')
})

test('richText: the editor stores sanitised HTML', () => {
  assert.equal(richTextValueOf('<p><br></p>'), '')
  assert.equal(richTextValueOf('<p onclick="x">hi</p>'), '<p>hi</p>')
})

test('field widgets: slider, stars, colour and the rich text editor', () => {
  const md = (extra) => ({ type: 'FormField', fieldId: 'x', label: 'X', dataType: 'integer', ...extra })
  // the options a source brought live in data[fieldId]: they fill the select, they are not its value
  const options = { content: [{ value: 3, label: 'Cleveland' }, { value: 1, label: 'The Met' }] }
  const unset = layoutFieldOf(md({ dataType: 'string', stereotype: 'select', required: true }), {}, { x: options })
  assert.equal(unset.value, null)
  assert.equal(unset.options.length, 2)
  assert.equal(layoutFieldOf(md({ dataType: 'string', stereotype: 'select' }), { x: 1 }, { x: options }).value, 1)
  const slider = layoutFieldOf(md({ stereotype: 'slider', sliderMin: 10, sliderMax: 50, step: 5 }), { x: '20' })
  assert.deepEqual([slider.isSlider, slider.min, slider.max, slider.step, slider.value], [true, 10, 50, 5, 20])
  const stars = layoutFieldOf(md({ stereotype: 'stars' }), { x: 4 })
  assert.deepEqual([stars.isStars, stars.max, stars.value, stars.isNumber], [true, 5, 4, false])
  // a tree select offers its nested options (leaves only when asked) and keeps a nested value
  const tree = [{ value: 'es', label: 'Spain', children: [{ value: 'mca', label: 'Mallorca' }] }, { value: 'pt', label: 'Portugal' }]
  const zone = layoutFieldOf(md({ dataType: 'string', stereotype: 'treeSelect', treeLeavesOnly: true, options: tree }), { x: 'mca' })
  assert.deepEqual([zone.isSelect, zone.value, zone.options.map((o) => o.value)], [true, 'mca', ['mca', 'pt']])
  // @PlainText / @Badge present a value: never an editable input
  assert.equal(layoutFieldOf(md({ dataType: 'string', stereotype: 'plainText' }), { x: 'R-1' }).readonly, true)
  assert.equal(layoutFieldOf(md({ dataType: 'bool', stereotype: 'badge' }), { x: true }).readonly, true)
  // a read-only password shows a fixed mask (an editable one keeps its value to edit)
  assert.equal(layoutFieldOf(md({ dataType: 'string', stereotype: 'password', readOnly: true }), { x: 'hunter2' }).value, '••••••••')
  assert.equal(layoutFieldOf(md({ dataType: 'string', stereotype: 'password', readOnly: true }), { x: '' }).value, null)
  assert.equal(layoutFieldOf(md({ dataType: 'string', stereotype: 'password' }), { x: 'hunter2' }).value, 'hunter2')
  // an EDITABLE password is a masked input (oj-input-password), never the plain text input
  const secret = layoutFieldOf(md({ dataType: 'string', stereotype: 'password' }), { x: 'hunter2' })
  assert.deepEqual([secret.isPassword, secret.isText, secret.readonly], [true, false, false])
  assert.equal(layoutFieldOf(md({ dataType: 'string', stereotype: 'password', readOnly: true }), { x: 'hunter2' }).isPassword, false)
  assert.equal(layoutFieldOf(md({ dataType: 'string' }), { x: 'a' }).isPassword, false)
  // …and every copy of the field widgets in the page draws it (one per isText copy)
  const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page.html'), 'utf8')
  const count = (re) => (page.match(re) || []).length
  assert.ok(count(/data\.isPassword \]\]/g) > 0)
  assert.equal(count(/data\.isPassword \]\]/g), count(/data\.isText \]\]/g))
  assert.equal(count(/<oj-input-password\b/g), count(/data\.isPassword \]\]/g))
  // the wire sends sliderMax 100 on every field: a rating is still five stars
  assert.equal(layoutFieldOf(md({ stereotype: 'stars', sliderMax: 100 }), { x: 3 }).max, 5)
  // a LocalTime is drawn (as text), and an Amount shows its value
  const time = layoutFieldOf(md({ dataType: 'time' }), { x: '10:30' })
  assert.deepEqual([!!time, time && time.value], [true, '10:30'])
  const amount = layoutFieldOf(md({ dataType: 'money', stereotype: 'money' }), { x: { currency: 'EUR', value: 25.5, locale: 'de-DE' } })
  assert.deepEqual([amount.isMoney, amount.value], [true, 25.5])
  assert.ok(layoutFieldOf(md({ dataType: 'string', stereotype: 'color' }), { x: '#fff' }).isColor)
  assert.ok(layoutFieldOf(md({ dataType: 'string', stereotype: 'richText' }), {}).isRichEditor)
  assert.equal(hexColorOf('#ABC'), '#aabbcc')
  assert.equal(hexColorOf('rgb(255, 0, 16)'), '#ff0010')
  assert.equal(hexColorOf('red'), '')
})

test('a wizard step leaves Next to the guided process but keeps Back and Save', () => {
  // a Draftable wizard's row is Back | Save | Save and close | Next: kept whole, the step showed
  // Next AND the guided process's Continue
  const row = node({ type: 'HorizontalLayout' }, [
    node({ type: 'Button', actionId: 'back', label: 'Back' }), node({ type: 'Button', actionId: 'saveDraft', label: 'Save' }),
    node({ type: 'Button', actionId: 'next', label: 'Next' }),
  ])
  const tree = { type: 'ServerSide', id: 'w', children: [row] }
  const buttons = hostContentOf({ tree, state: {}, data: {} }, null, { forWizard: true })
    .flatMap((b) => flatAtoms(b.items)).filter((a) => a.isButtons).flatMap((a) => a.buttons.map((x) => x.actionId))
  assert.deepEqual(buttons, ['back', 'saveDraft'])
  // and the guided process's Continue is Next, not the first button that is not Back
  assert.equal(wizardForwardOf({ tree, state: {}, data: {} }).actionId, 'next')
  // the last step: Back | Save | Check in — the completion is the footer's, not the row's
  const last = { type: 'ServerSide', id: 'w', children: [node({ type: 'HorizontalLayout' }, [
    node({ type: 'Button', actionId: 'back', label: 'Back' }), node({ type: 'Button', actionId: 'saveDraft', label: 'Save' }),
    node({ type: 'Button', actionId: 'checkIn', label: 'Check in' }),
  ])] }
  assert.deepEqual(hostContentOf({ tree: last, state: {}, data: {} }, null, { forWizard: true })
    .flatMap((b) => flatAtoms(b.items)).filter((a) => a.isButtons).flatMap((a) => a.buttons.map((x) => x.actionId)), ['back', 'saveDraft'])
  assert.equal(wizardForwardOf({ tree: last, state: {}, data: {} }).actionId, 'checkIn')
})

test('a sectioned form with tabs inside one section is not an item overview', () => {
  // any card anywhere counted as the key panel: the form was drawn as its first section plus
  // the tab bar, every other section gone
  const card = (title, children) => node({ type: 'Card', title: { text: title } }, children)
  const tabs = node({ type: 'TabLayout' }, [node({ type: 'Tab', label: 'Room' }, [node({ type: 'Text', text: 'r' })])])
  const form = node({ type: 'VerticalLayout' }, [card('Guests', [node({ type: 'Text', text: 'g' })]), card('Preferences', [tabs]), card('Notes', [])])
  assert.equal(itemOverviewOf({ tree: form, state: {}, data: {} }), null)
  // the archetype: the key card and the tab bar side by side
  const io = node({ type: 'HorizontalLayout' }, [card('Key', [node({ type: 'Text', text: 'k' })]), tabs])
  assert.ok(itemOverviewOf({ tree: io, state: {}, data: {} }))
})

test('a Form page with a description, several cards and a code TabLayout is not an item overview (Mateu Explorer entry page)', () => {
  // the Explorer's entry page: header + description + doc links + one Card per example + a "Code"
  // heading + the code tabs, all siblings in the Form's content. The first card beside the tabs
  // was taken for the item overview's key panel: the page lost its header, its description and
  // every other card
  const card = (title, text) => node({ type: 'Card', title: { text: title } }, [node({ type: 'Text', text })])
  const tabs = node({ type: 'TabLayout' }, [
    node({ type: 'Tab', label: 'YAML · buttons.yaml' }, [node({ type: 'Markdown', markdown: '```yaml\nx: 1\n```' })]),
    node({ type: 'Tab', label: 'Java · FluentButtons.java' }, [node({ type: 'Markdown', markdown: '```java\nclass X {}\n```' })]),
  ])
  const form = node({ type: 'Form', title: 'Button & ButtonGroup', overline: 'Components', subtitle: 'component:Button' }, [
    node({ type: 'Markdown', markdown: '**Button** — a button of a component tree' }),
    node({ type: 'HorizontalLayout' }, [node({ type: 'Anchor', text: '📖 mateu.io/docs', url: 'https://mateu.io/docs' })]),
    card('In YAML', 'yaml example'),
    card('In Java', 'java example'),
    card('A whole page', 'page example'),
    node({ type: 'Text', text: 'Code', container: 'h3' }),
    tabs,
  ])
  const host = { tree: { type: 'ServerSide', id: 'entry', children: [form] }, state: {}, data: {} }
  assert.equal(itemOverviewOf(host), null)
  const shown = JSON.stringify(hostContentOf(host, null, { title: 'Button & ButtonGroup' }))
  for (const text of ['a button of a component tree', 'In YAML', 'In Java', 'A whole page', 'java example', 'page example', 'Code']) {
    assert.ok(shown.includes(text), `the page shows "${text}"`)
  }
  // the archetype's own shape (the key card and the tab bar, and nothing else) still is one
  const io = node({ type: 'VerticalLayout' }, [card('Key', 'k'), tabs])
  assert.ok(itemOverviewOf({ tree: io, state: {}, data: {} }))
})

test('a form whose rich blocks replace the generic form keeps its action row', () => {
  // a form with a grid field (or a capture field…) is drawn by its blocks and the generic form
  // is cleared — with it, the form's @Button row: the page had no way to submit
  const blocks = [{ blockClass: 'x', items: [{ isGrid: true }] }]
  const actions = [{ actionId: 'echo', label: 'Echo', chroming: 'outlined' }]
  const out = withFormActions(blocks, actions)
  assert.equal(out.length, 2)
  assert.ok(out[1].isPlain, 'a block the host loop draws')
  assert.deepEqual(out[1].items[0].buttons.map((b) => b.label), ['Echo'])
  // an action a block already draws is not repeated
  const drawn = [{ items: [{ isButtons: true, buttons: [{ actionId: 'echo', label: 'Echo' }] }] }]
  assert.equal(withFormActions(drawn, actions), drawn)
})

test('the new atoms are in every atoms surface of the page, with each variant its listeners', () => {
  const page = webApp('flows/main/pages/main-start-page.html')
  const surfaces = (page.match(/<!-- @atoms /g) || []).length
  for (const flag of ['isKanban', 'isBpmn', 'isChecklist', 'isMenuBar', 'isCarouselPager', 'isCustomSlot', 'isHero'])
    // a flag a layout-box cell paints is there twice per surface (its cell-subset copy)
    assert.equal(page.split('$current.data.' + flag + ' ]]').length - 1, surfaces * (CELL_ATOM_FLAGS.includes(flag) ? 2 : 1), flag)
  assert.ok(page.includes('$listeners.hostMenuAction') && page.includes('$listeners.islandMenuAction'))
  assert.ok(page.includes('$listeners.hostChecklistToggled') && page.includes('$listeners.islandMessageSend'))
  const json = JSON.parse(webApp('flows/main/pages/main-start-page.json'))
  for (const l of ['hostMenuAction', 'islandMenuAction', 'hostChecklistToggled', 'hostMessageSend', 'hostMessageKey', 'uiValueChanged', 'gridTreeToggled'])
    assert.ok(json.eventListeners[l], l)
  assert.ok(json.imports.components['oj-rating-gauge'] && json.imports.components['oj-slider'])
  const shell = webApp('pages/shell-page-chains/loadMateuShell.js')
  for (const install of ['installBpmn', 'installCookieConsent', 'installContextMenus', 'installChatComponents', 'installCustomComponents'])
    assert.ok(shell.includes('bridge.' + install + '()'), install)
})

test('re-projection after client state: host content and the island, not a wizard step', () => {
  const host = { id: HOST_ID, kind: 'host', state: {}, tree: node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'hello' })]) }
  const island = { id: 'isl', kind: 'island', state: {}, tree: node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'island' })]) }
  const vars = { mateuRegistry: { contexts: { [HOST_ID]: host, isl: island } }, mateuHostContent: [{ items: [] }], mateuIsland: { fields: [] }, mateuIslandId: 'isl' }
  const next = reprojectedContentOf(vars)
  assert.equal(next.hostContent[0].items[0].text, 'hello')
  assert.equal(next.island.content[0].items[0].text, 'island')
  assert.equal(reprojectedContentOf({ ...vars, mateuHostContent: [] }).hostContent, null, 'nothing shown → left alone')
  // what was typed and not sent yet is painted again, in the page's form and in the island's
  const form = (id) => node({ type: 'FormLayout' }, [node({ type: 'FormField', id, fieldId: id, label: id, dataType: 'string' })])
  const typed = { ...vars, mateuRegistry: { contexts: {
    [HOST_ID]: { ...host, state: { name: 'saved' }, tree: node({ type: 'VerticalLayout' }, [form('name')]) },
    isl: { ...island, state: { note: 'saved' }, tree: node({ type: 'VerticalLayout' }, [form('note')]) } } } }
  assert.match(JSON.stringify(reprojectedContentOf(typed, {}, {}).hostContent), /"saved"/)
  const kept = reprojectedContentOf(typed, { note: 'typed note' }, { name: 'typed name' })
  assert.match(JSON.stringify(kept.hostContent), /"typed name"/)
  assert.match(JSON.stringify(kept.island.content), /"typed note"/)
  assert.equal(typed.mateuRegistry.contexts[HOST_ID].state.name, 'saved', 'the server\'s state is not touched')
  assert.match(webApp('flows/main/pages/main-start-page-chains/contentTabSelected.js'), /bridge\.withDraft\([^\n]*mateuDraft\)/)
  for (const chain of ['tilesReordered.js', 'panelToggled.js'])
    assert.match(webApp('flows/main/pages/main-start-page-chains/' + chain), /mateuIslandDraft, \$page\.variables\.mateuDraft\)/, chain)
})

test('MicroFrontend: a surface of its own, from its baseUrl; its actions tagged with it', () => {
  const sub = microFrontendOf({ baseUrl: 'https://orders.example/', route: '/orders', serverSideType: 'x.Orders', appState: { tenant: 1 } })
  assert.equal(sub.baseUrl, 'https://orders.example')
  assert.ok(sub.surface && sub.id.startsWith('mfe_'))
  const tagged = tagSurfaceActions([{ isButtons: true, buttons: [{ actionId: 'a', parameters: { actionId: 'keep' } }] }], sub.id)
  assert.equal(tagged[0].buttons[0].surfaceId, sub.id)
  assert.deepEqual(tagged[0].buttons[0].parameters, { actionId: 'keep' }, 'parameters travel untouched')
  class Provider {}
  const p = new Provider()
  assert.equal(tagSurfaceActions({ adp: p, actionId: 'x' }, 's').adp, p, 'a data provider is not copied')
})

test('HeroSection, EmptyState, ProgressBar and custom components in the content', () => {
  assert.match(heroAtomOf({ image: '/img/a.png', centered: true }).heroClass, /mateu-hero-centered/)
  // …and the page styles them: centred texts, light texts over the darkened image
  const css = webApp('resources/css/app.css')
  assert.match(css, /\.mateu-hero-centered \{ text-align: center; \}/)
  assert.match(css, /\.mateu-hero-image h2, \.mateu-hero-image p \{ color: #fff; \}/)
  assert.ok(emptyStateAtomOf({ actionId: 'go', actionLabel: 'Go' }).hasAction)
  // an icon NAME is not printed in the title (oj-sp-empty-state has its own illustration); an emoji is
  assert.equal(emptyStateAtomOf({ icon: 'vaadin:list-select', title: 'Select an item' }).title, 'Select an item')
  assert.equal(emptyStateAtomOf({ icon: '📭', title: 'Nothing' }).title, '📭 Nothing')
  assert.equal(emptyStateOf(node({ type: 'VerticalLayout' }, [node({ type: 'EmptyState', icon: 'vaadin:list-select', title: 'Select an item' })])).title, 'Select an item')
  // a StatusList row draws its avatar only when it has one (it was an empty square)
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.equal((page.match(/initials="\[\[ \$current\.data\.avatar \]\]"/g) || []).length, (page.match(/<oj-bind-if test="\[\[ !!\$current\.data\.avatar \]\]">/g) || []).length)
  assert.equal(progressBarAtomOf({ max: 10, valueKey: 'done' }, { done: 4 }).value, 40)
  assert.equal(progressBarAtomOf({ indeterminate: true }, {}).value, -1)
  // the host's first EmptyState is the page-level band, not repeated in the content
  const tree = node({ type: 'VerticalLayout' }, [node({ type: 'EmptyState', title: 'None' }), node({ type: 'Text', text: 't' })])
  assert.ok(!(islandContentOf({ tree, state: {}, kind: 'host' }) || []).flatMap((b) => flatAtoms(b.items)).some((a) => a.isEmptyStateAtom))
  // a custom component: placeholder until the app registers a view, then its slot
  const cc = node({ type: 'CustomComponent', name: 'acme-gauge', props: { v: 1 } }, [], 'cc1')
  assert.ok(atomsOf(cc).some((a) => a.isNotice))
  registerCustomComponent('acme-gauge', () => {})
  assert.ok(customComponentRegistered('acme-gauge'))
  const [slot] = atomsOf(cc)
  assert.deepEqual([slot.isCustomSlot, slot.name, slot.props], [true, 'acme-gauge', '{"v":1}'])
})

test('client rules on every surface: host, islands and the overlay on top', () => {
  const withRules = (id, kind) => ({ id, kind, state: {}, tree: { rules: [{ filter: 'true' }] } })
  const reg = { contexts: { [HOST_ID]: withRules(HOST_ID, 'host'), isl: withRules('isl', 'island'), plain: { id: 'plain', kind: 'island', tree: {} }, d1: withRules('d1', 'drawer') }, stack: ['d1'] }
  assert.deepEqual(ruleSurfacesOf(reg).map((x) => [x.surface, x.ctx.id]), [['host', HOST_ID], ['island', 'isl'], ['overlay', 'd1']])
  assert.deepEqual(ruleSurfacesOf({ ...reg, stack: [] }).map((x) => x.surface), ['host', 'island'])
  const el = (match) => ({ closest: (sel) => (sel.includes(match) ? {} : null) })
  assert.equal(surfaceOfElement(el('#mateuDrawerPanel')), 'overlay')
  assert.equal(surfaceOfElement(el('data-mateu-surface')), 'island')
  assert.equal(surfaceOfElement(el('nothing-matches')), 'host')
  assert.ok(readFileSync(join(here, 'make-amd.mjs'), 'utf8').includes('setRulesContexts(reg)'))
})

test('a TaskQueue among other content is content: the queue page (queue + detail, nothing else) needs a page of its own', () => {
  const queue = node({ type: 'TaskQueue', groups: [{ label: 'Today', items: [{ id: 'q1', title: 'Call Ada' }] }] })
  // the front-office shape: the queue and the detail placeholder — the queue page
  assert.ok(taskQueueOf(node({ type: 'VerticalLayout' }, [queue, node({ type: 'EmptyState', title: 'Pick one' })])))
  // the detail island (a nested ServerSide) does not count as other content
  const island = { type: 'ServerSide', id: 'i', children: [node({ type: 'ProgressSteps', steps: [] })] }
  assert.ok(taskQueueOf(node({ type: 'VerticalLayout' }, [queue, island])))
  // a page that also shows a gantt, a kanban, a calendar… kept only the queue
  assert.equal(taskQueueOf(node({ type: 'VerticalLayout' }, [node({ type: 'Gantt', tasks: [] }), queue])), null)
})

test('a hero among other content is content: the welcome page is a hero over its tiles and nothing else', () => {
  const hero = node({ type: 'HeroSection', title: 'Welcome' }, [node({ type: 'Button', label: 'Go', actionId: 'go' })])
  const tiles = node({ type: 'ResponsiveGrid' }, [node({ type: 'DashboardPanel', title: 'P' }, [node({ type: 'Text', text: 't' })])])
  assert.ok(welcomeOf({ tree: node({ type: 'VerticalLayout' }, [hero, tiles]), state: {}, data: {} }))
  assert.equal(welcomeOf({ tree: node({ type: 'VerticalLayout' }, [hero, tiles, node({ type: 'Notice', text: 'n' })]), state: {}, data: {} }), null)
})

test('a YAML page served as a client-side tree is headed by ITS title and subtitle, not the menu label (crawl D10)', () => {
  const shell = { menu: [{ route: '/sites-map', label: 'Launch sites map' }, { route: '/launches', label: 'Launches' }] }
  const form = node({ type: 'Form', title: 'Launch sites', subtitle: 'Where the missions left from' }, [node({ type: 'Map' }), node({ type: 'Crud' })])
  assert.equal(summarizeHost({ contexts: { [HOST_ID]: { tree: form, state: {} } }, shell }, '/sites-map').title, 'Launch sites')
  // a listing page: its subtitle rides the Crud, beside its title
  const crud = node({ type: 'Crud', title: 'Launches', subtitle: 'When, on what and from where' })
  assert.equal(pageSubtitleOf({ tree: crud, state: {}, data: {} }), 'When, on what and from where')
  assert.equal(pageSubtitleOf({ tree: form, state: {}, data: {} }), 'Where the missions left from')
})

test('a composed page (no Page, no Crud title) takes its header title from its window title', () => {
  const tree = { type: 'ServerSide', children: [node({ type: 'VerticalLayout' }, [node({ type: 'Text', text: 'x' })])] }
  const reg = { contexts: { [HOST_ID]: { tree, state: {} } }, shell: { menu: [] }, effects: { docTitle: 'Sales dashboard' } }
  assert.equal(summarizeHost(reg, '/dash').title, 'Sales dashboard')
})

test('a composed page is headed by its OWN title (@Title, the window title), not the menu label, on every repaint', () => {
  const composed = (title) => ({ commands: title ? [{ targetComponentId: '', type: 'SetWindowTitle', data: title }] : [], messages: [],
    fragments: [{ targetComponentId: '', action: 'Replace', state: {}, data: {},
      component: { type: 'ServerSide', id: 'g', serverSideType: 'x.Gantt', route: '/gantt', actions: [], children: [
        node({ type: 'VerticalLayout' }, [{ type: 'ClientSide', id: 'gantt-page-title', metadata: { type: 'Text', text: 'Course plan' }, children: [] },
          node({ type: 'Text', text: 'Body' })])] } }] })
  const shell = { menu: [{ route: '/gantt', label: 'Gantt page' }] }
  let reg = { ...reduceContexts({ contexts: {}, stack: [], shell: null }, composed('Course plan')), shell }
  assert.equal(summarizeHost(reg, '/gantt').title, 'Course plan')
  // the page's own heading Text says the same: the content drops it (no title twice)
  const blocks = hostContentOf(reg.contexts[HOST_ID], null, { title: summarizeHost(reg, '/gantt').title })
  const texts = blocks.flatMap((b) => flatAtoms(b.items)).filter((a) => a.isText).map((a) => a.text)
  assert.deepEqual(texts, ['Body'])
  // an action answer carries no SetWindowTitle: the title stays
  reg = { ...reduceContexts(reg, { commands: [], messages: [], fragments: [{ targetComponentId: '', action: 'Replace', component: null, state: { x: 1 } }] }), shell }
  assert.equal(summarizeHost(reg, '/gantt').title, 'Course plan')
  // the App's own title (SetWindowTitle to the shell) is not the screen's
  reg = { ...reduceContexts(reg, { commands: [{ targetComponentId: 'shell', type: 'SetWindowTitle', data: 'My app' }], messages: [], fragments: [] }), shell }
  assert.equal(summarizeHost(reg, '/gantt').title, 'Course plan')
  // a new screen without a title of its own: the menu label again
  reg = { ...reduceContexts(reg, composed(null)), shell }
  assert.equal(summarizeHost(reg, '/gantt').title, 'Gantt page')
  // a declared Page title still wins over the window title
  assert.equal(summarizeHost({ contexts: { [HOST_ID]: { tree: { type: 'ServerSide', children: [node({ type: 'Page', title: 'Declared' })] }, state: {}, windowTitle: 'Window' } }, shell }, '/gantt').title, 'Declared')
})

test('the listing header (oj-sp-smart-filter-search) shows the page subtitle too', () => {
  const html = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page.html'), 'utf8')
  for (const id of ['mateuListHeader', 'mateuListHeaderInline']) {
    const tag = html.slice(html.indexOf('<oj-sp-smart-filter-search id="' + id + '"'), html.indexOf('>', html.indexOf('<oj-sp-smart-filter-search id="' + id + '"')))
    assert.match(tag, /page-subtitle="\[\[ \$application\.variables\.mateuPageHeader\.subtitle \]\]"/, id)
  }
})

test('the hero overline: the welcome template\'s overline-text, and a quiet line above the title in the content', () => {
  const tiles = node({ type: 'ResponsiveGrid' }, [node({ type: 'DashboardPanel', title: 'P' }, [node({ type: 'Text', text: 't' })])])
  const hero = node({ type: 'HeroSection', overline: 'Good morning', title: 'Front desk' })
  const w = welcomeOf({ tree: node({ type: 'VerticalLayout' }, [hero, tiles]), state: {}, data: {} })
  assert.equal(w.overline, 'Good morning')
  assert.equal(w.title, 'Front desk')
  // none declared → '' (the template shows no overline)
  assert.equal(welcomeOf({ tree: node({ type: 'VerticalLayout' }, [node({ type: 'HeroSection', title: 'W' }), tiles]), state: {}, data: {} }).overline, '')
  // a hero in the content (a @WelcomeBanner page) carries it on its atom…
  assert.equal(heroAtomOf({ overline: 'Sales', title: 'Q3' }).overline, 'Sales')
  assert.equal(heroAtomOf({ title: 'Q3' }).overline, '')
  // …and the atom template paints it ABOVE the title, only when there is one
  const atoms = readFileSync(join(here, 'templates', 'atoms.html'), 'utf8')
  const heroAt = atoms.indexOf('$current.data.isHero')
  const block = atoms.slice(heroAt, atoms.indexOf('</oj-bind-if>\n                    <oj-bind-if', heroAt + 1) + 1)
  assert.ok(block.indexOf('mateu-hero-overline') > 0 && block.indexOf('mateu-hero-overline') < block.indexOf('<h2'), block)
  assert.match(block, /test="\[\[ !!\$current\.data\.overline \]\]"/)
})

test('a Welcome tile holding Markdown shows its text, markup dropped', () => {
  const hero = node({ type: 'HeroSection', title: 'Welcome' })
  const tiles = node({ type: 'ResponsiveGrid' }, [node({ type: 'DashboardPanel', title: 'P' }, [node({ type: 'Markdown', markdown: 'Find the **booking**' })])])
  const welcome = welcomeOf({ tree: node({ type: 'VerticalLayout' }, [hero, tiles]), state: {}, data: {} })
  assert.deepEqual(welcome.tiles[0].texts, ['Find the booking'])
})

test('the Welcome is oj-sp-welcome-page: EVERY CTA travels (secondaryActions) and the hero image replaces the illustration', () => {
  const hero = node({ type: 'HeroSection', title: 'Welcome', image: 'https://x/hero.jpg' }, [
    node({ type: 'Button', label: 'Start', actionId: 'start' }),
    node({ type: 'Button', label: 'Dashboard', actionId: 'dash' }),
    node({ type: 'Button', label: 'Help', actionId: 'help' }),
    node({ type: 'Button', label: 'Products', actionId: 'products', route: 'products' })])
  const tiles = node({ type: 'ResponsiveGrid' }, [node({ type: 'DashboardPanel', title: 'P' }, [node({ type: 'Text', text: 't' })])])
  const w = welcomeOf({ tree: node({ type: 'VerticalLayout' }, [hero, tiles]), state: {}, data: {} })
  assert.equal(w.primaryCta.label, 'Start')
  assert.deepEqual(w.secondaryCtas, [{ id: 'cta1', label: 'Dashboard' }, { id: 'cta2', label: 'Help' }, { id: 'cta3', label: 'Products' }])
  assert.deepEqual(w.secondaryById.cta2, { actionId: 'help', route: '' })
  assert.deepEqual(w.secondaryById.cta3, { actionId: 'products', route: 'products' })
  assert.equal(w.image, 'https://x/hero.jpg')
  // a page-relative image is made absolute: Spectra resolves it inside its CDN stylesheet
  assert.equal(absoluteUrlOf(''), '')
  const hadDocument = 'document' in globalThis, document = globalThis.document
  globalThis.document = { baseURI: 'http://shell.example:8800/console/' }
  try {
    assert.equal(absoluteUrlOf('/images/texture.png'), 'http://shell.example:8800/images/texture.png')
    assert.equal(absoluteUrlOf('https://x/hero.jpg'), 'https://x/hero.jpg')
  } finally {
    if (hadDocument) globalThis.document = document
    else delete globalThis.document
  }
  // the page paints Spectra's template (not the bare banner + our own tile row) and binds the image
  const html = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page.html'), 'utf8')
  const start = html.indexOf('<oj-sp-welcome-page id="mateuWelcomeBanner"')
  assert.ok(start > 0, 'oj-sp-welcome-page')
  const tag = html.slice(start, html.indexOf('>', start))
  assert.match(tag, /secondary-actions="\[\[ \$application\.variables\.mateuWelcome\.secondaryCtas \]\]"/)
  // the image is the banner's texture, as on redwood.oracle.com: illustration-background with NO
  // foreground (an empty string still counts as one: nothing was drawn) and no stretch
  assert.match(tag, /illustration-background="\[\[ \$application\.variables\.mateuWelcome\.image \|\| \$application\.variables\.mateuWelcomeIlluBg \]\]"/)
  assert.match(tag, /illustration-foreground="\[\[ \$application\.variables\.mateuWelcome\.image \? undefined : \$application\.variables\.mateuWelcomeIllu \]\]"/)
  assert.match(tag, /display-options\.image-stretch="none"/)
  // HeroSection.overline → Spectra's own overline-text (the line above the page title)
  assert.match(tag, /overline-text="\[\[ \$application\.variables\.mateuWelcome\.overline \]\]"/)
  assert.ok(html.indexOf('</oj-sp-welcome-page>') > start, 'the tiles are its main slot')
  assert.equal(html.indexOf('<oj-sp-header-welcome-banner id="mateuWelcomeBanner"'), -1)
})

test('what a composed page puts before its listing (the HeroSearch hero) is painted above the table', () => {
  const tree = { type: 'ServerSide', children: [node({ type: 'VerticalLayout' }, [
    node({ type: 'HeroSection', title: 'Find your hotel' }),
    node({ type: 'Crud', columns: [] })])] }
  const blocks = listingHeaderBlocksOf({ tree, state: {}, data: {} })
  assert.ok(blocks.flatMap((b) => flatAtoms(b.items)).some((a) => a.isHero && a.title === 'Find your hotel'))
})

test('a SmartSearchPage intro line is the page subtitle (the listing page shows only the table)', () => {
  const tree = { type: 'ServerSide', children: [node({ type: 'VerticalLayout' }, [
    { type: 'ClientSide', id: 'page-subtitle', metadata: { type: 'Text', text: 'Find assets' }, children: [] },
    node({ type: 'Crud', columns: [] })])] }
  assert.equal(pageSubtitleOf({ tree, state: {} }), 'Find assets')
})

test('a Stat with an action drills in', () => {
  const atoms = atomsOf(node({ type: 'VerticalLayout' }, [node({ type: 'Stat', label: 'Arrivals', value: '12', actionId: 'openArrivals' })]))
  assert.ok(atoms.some((a) => a.isButtons && a.buttons.some((b) => b.actionId === 'openArrivals')))
})

test('an EmptyState with a call to action is content (the page band has no button and lost it)', () => {
  const tree = node({ type: 'VerticalLayout' }, [node({ type: 'EmptyState', title: 'Nothing here', actionId: 'newBooking', actionLabel: 'New booking' })])
  assert.equal(emptyStateOf(tree), null)
  const atom = atomsOf(tree, {}, {}, { kind: 'host' }).find((a) => a.isEmptyStateAtom)
  assert.deepEqual([atom.actionId, atom.actionLabel], ['newBooking', 'New booking'])
})

test('slot templates: a CollectionDetail list is content (not the queue page), a form with @Aside shows its aside', () => {
  const slotted = (type, slot, md = {}) => ({ type: 'ClientSide', id: '', slot, metadata: { type, ...md }, children: [] })
  const cd = node({ type: 'ResponsiveGrid', gridTemplateAreas: '"list detail"' }, [slotted('TaskQueue', 'list', { groups: [] }), slotted('EmptyState', 'detail', { title: 'Select an item' })])
  assert.equal(taskQueueOf(cd), null, 'a list in a template is not the queue page')
  assert.equal(emptyStateOf(cd), null, 'its @detail placeholder is not the page empty state')
  assert.ok(atomsOf(cd, {}, {}, { kind: 'host' }).some((a) => a.isEmptyStateAtom), 'it is painted in the content')
  const aside = node({ type: 'ResponsiveGrid', gridTemplateAreas: '"main aside"', gridTemplateColumns: '2fr 1fr' }, [
    slotted('VerticalLayout', 'main'), { ...slotted('Card', 'aside'), children: [node({ type: 'Text', text: 'Need help?' })] }])
  const blocks = islandContentOf({ tree: aside, state: {} })
  assert.ok(blocks.every((b) => b.fromTemplate))
  assert.ok(hostContentShown(blocks, { fields: [{}], sections: [{}] }), 'the template wins over the generic form')
})

test('display chrome in the interface language (English by default)', () => {
  assert.equal(carouselPagerAtomOf('k', 0, 2, false).dots[1].label, 'Slide 2')
  setChromeLanguage('es')
  try {
    assert.equal(carouselPagerAtomOf('k', 0, 2, false).dots[1].label, 'Diapositiva 2')
    assert.match(unsupportedAtomOf('X').text, /^Componente no soportado/)
    assert.equal(gridPageOf([1, 2], 10, 0).rangeText, '1–2 de 2')
  } finally { setChromeLanguage('') }
  for (const k of Object.keys(CHROME_TEXTS.en)) assert.ok(k in CHROME_TEXTS.es, 'es lacks ' + k)
})

test('a date field writes and reads dates in the UI locale: its own converter, not the one JET booted with', () => {
  // a Spanish UI showed a typed 15/2/2041 back as 2/15/2041 (JET's default converter, en-US)
  setChromeLanguage('es-ES')
  try {
    assert.equal(dateLocale(), 'es-ES')
    assert.deepEqual(dateConverterOptions('date'), { locale: 'es-ES', year: 'numeric', month: 'numeric', day: 'numeric' })
    assert.deepEqual(dateConverterOptions('dateTime'),
      { locale: 'es-ES', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    // the page form, the drawer, the row editor (one widget resolution): in Node the converter is its spec
    const date = fieldWidgetOf({ type: 'FormField', fieldId: 'd', label: 'D', dataType: 'date' }, {}, { value: '2041-02-15' })
    assert.equal(date.isDate, true)
    assert.deepEqual(date.converter, { type: 'datetime', options: dateConverterOptions('date') })
    const dateTime = fieldWidgetOf({ type: 'FormField', fieldId: 't', label: 'T', dataType: 'dateTime' }, {}, {})
    assert.deepEqual(dateTime.converter, { type: 'datetime', options: dateConverterOptions('dateTime') })
    // the same instance on every projection: JET does not re-format the field on unrelated changes
    assert.equal(fieldWidgetOf({ type: 'FormField', fieldId: 'e', label: 'E', dataType: 'date' }, {}, {}).converter, date.converter)
    assert.equal(fieldWidgetOf({ type: 'FormField', fieldId: 's', label: 'S', dataType: 'string' }, {}, {}).converter, null)
    // a date range: both ends
    const range = layoutFieldOf({ type: 'FormField', fieldId: 'r', label: 'R', dataType: 'dateRange', stereotype: 'dateRange' }, {})
    assert.deepEqual(range.rangeParts.map((p) => p.converter), [date.converter, date.converter])
    // a listing's range filter: oj-dynamic builds the converter from module + class + options; its ends are chrome
    const filter = smartFilterValueMetadataOf({ label: 'Fecha', isRange: true, inputType: 'date' })
    assert.deepEqual(filter.properties.gte.converter,
      { path: 'ojs/ojconverter-datetime', name: 'IntlDateTimeConverter', options: dateConverterOptions('date') })
    assert.deepEqual([filter.properties.gte.labelHint, filter.properties.lte.labelHint], ['Desde', 'Hasta'])
    assert.equal(smartFilterValueMetadataOf({ label: 'N', isRange: true, inputType: 'number' }).properties.gte.converter, undefined)
  } finally { setChromeLanguage('') }
  setChromeLanguage('en')
  try {
    assert.match(dateLocale(), /^en(-|$)/)
    assert.deepEqual(smartFilterValueMetadataOf({ label: 'D', isRange: true, inputType: 'date' }).properties.lte.labelHint, 'To')
  } finally { setChromeLanguage('') }
  // the page's (or the explicit) language refined by the browser's region; junk → en-US
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'es-MX' }, configurable: true })
  try {
    setChromeLanguage('es')
    assert.equal(dateLocale(), 'es-MX')
    setChromeLanguage('en')
    assert.equal(dateLocale(), 'en')
    setChromeLanguage('??')
    assert.equal(dateLocale(), 'en-US')
  } finally {
    setChromeLanguage('')
    if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator
  }
})

test('a page of only buttons paints them; under fields the generic form does', () => {
  const button = node({ type: 'Button', label: 'Go', actionId: 'go' })
  const tooltip = node({ type: 'Tooltip', text: 'Saves', wrapped: node({ type: 'Button', label: 'Save', actionId: 'save' }) })
  const lone = islandContentOf({ tree: node({ type: 'VerticalLayout' }, [button]), state: {}, data: {} })
  assert.deepEqual(lone.flatMap((b) => flatAtoms(b.items)).flatMap((a) => a.buttons || []).map((b) => b.label), ['Go'])
  assert.ok(islandContentOf({ tree: node({ type: 'VerticalLayout' }, [tooltip]), state: {}, data: {} }))
  const withField = node({ type: 'VerticalLayout' }, [node({ type: 'FormField', fieldId: 'born', dataType: 'date' }), button])
  assert.equal(islandContentOf({ tree: withField, state: {}, data: {} }), null)
})

test('a Form toolbar reaches the header like a Page one, a ButtonGroup with its buttons', () => {
  const group = { type: 'Button', label: 'Actions', actionId: null,
    children: [{ type: 'Button', label: 'Print', actionId: 'print' }, { type: 'Button', label: 'Duplicate', actionId: 'dup' }] }
  const tree = node({ type: 'VerticalLayout' }, [node({ type: 'Form', title: 'Order', toolbar: [group, { type: 'Button', label: 'Save', actionId: 'save' }] })])
  assert.deepEqual(pageToolbarOf({ tree, state: {} }).map((b) => b.actionId), ['print', 'dup', 'save'])
})

test('a ButtonGroup in CONTENT (a Button with children) is a menu button holding its buttons (hierarchical actions)', () => {
  const tree = node({ type: 'VerticalLayout' }, [
    node({ type: 'Text', text: 'Hello' }),
    node({ type: 'Button', label: 'More', children: [
      { type: 'Button', label: 'Export', actionId: 'export' },
      { type: 'Button', label: 'Home', actionId: 'home', route: 'home' },
    ] }),
  ])
  const buttons = atomsOf(tree).filter((a) => a.isButtons).flatMap((a) => a.buttons)
  assert.equal(buttons.length, 1)
  assert.equal(buttons[0].isMenu, true)
  assert.equal(buttons[0].label, 'More')
  assert.deepEqual(buttons[0].menuItems.map((i) => i.label), ['Export', 'Home'])
  assert.deepEqual(menuChoiceOf(buttons[0].menuItems, '0'), { kind: 'action', actionId: 'export', parameters: {} })
  assert.deepEqual(menuChoiceOf(buttons[0].menuItems, '1'), { kind: 'navigate', route: '/home' })
})

test('a SPLIT button in content is ONE button carrying its menu; in a header it lays out primary first', () => {
  const split = { type: 'Button', label: 'Save', actionId: 'save', buttonStyle: 'primary', split: true, children: [
    { type: 'Button', label: 'Save as draft', actionId: 'saveDraft', parameters: { draft: true } },
    { type: 'Button', label: 'Home', actionId: 'home', route: 'home' },
  ] }
  const buttons = atomsOf(node({ type: 'VerticalLayout' }, [node(split)])).filter((a) => a.isButtons).flatMap((a) => a.buttons)
  assert.equal(buttons.length, 1)
  const [b] = buttons
  assert.ok(b.isSplit)
  assert.equal(b.actionId, 'save')
  assert.equal(b.chroming, 'callToAction')
  assert.equal(b.moreLabel, 'More actions')
  assert.deepEqual(b.menuItems.map((i) => i.label), ['Save as draft', 'Home'])
  assert.deepEqual(menuChoiceOf(b.menuItems, '0'), { kind: 'action', actionId: 'saveDraft', parameters: { draft: true } })
  assert.deepEqual(menuChoiceOf(b.menuItems, '1'), { kind: 'navigate', route: '/home' })
  // the Spectra header has its own primary slot and overflow: the primary first, then the rest
  const tree = node({ type: 'VerticalLayout' }, [node({ type: 'Form', title: 'Order', toolbar: [split] })])
  assert.deepEqual(pageToolbarOf({ tree, state: {} }).map((x) => x.actionId), ['save', 'saveDraft', 'home'])
  assert.equal(pageToolbarOf({ tree, state: {} })[0].chroming, 'callToAction')
  // and the page's atoms surfaces carry the split markup with the menu listener
  const page = webApp('flows/main/pages/main-start-page.html')
  assert.ok(page.includes('$current.data.isSplit ]]') && page.includes('mateu-split-more'))
})

test('a RouteLink button in content keeps its route (it navigates); a plain one does not get one', () => {
  // the served wire of the starters' home.yaml: a hero holding a Button whose actionable is a
  // RouteLink — the server's ButtonMapper puts the link's route on the button
  const tree = node({ type: 'VerticalLayout' }, [
    node({ type: 'HeroSection', title: 'My app', centered: true }, [
      node({ type: 'Button', label: 'Browse products', actionId: 'browseProducts', buttonStyle: 'primary', route: 'products' }),
      node({ type: 'Button', label: 'Greet', actionId: 'greet' }),
    ]),
  ])
  // a hero's buttons are drawn inside its band (heroAtomOf.buttons)
  const buttons = atomsOf(tree).filter((a) => a.isButtons || a.isHero).flatMap((a) => a.buttons)
  const browse = buttons.find((b) => b.actionId === 'browseProducts')
  assert.equal(browse.route, 'products')
  assert.equal(browse.chroming, 'callToAction')
  assert.equal(buttons.find((b) => b.actionId === 'greet').route, undefined)
  // a page whose hero holds the CTAs is painted as the Redwood WELCOME banner: its CTAs carry
  // the route too (the starters' YAML home page is exactly that)
  const welcome = welcomeOf({ tree, state: {}, data: {} })
  assert.equal(welcome.primaryCtaId, 'browseProducts')
  assert.equal(welcome.primaryCtaRoute, 'products')
  assert.equal(welcome.secondaryCtaRoute, '')
  // the page's block-action and welcome listeners hand the route to the dispatchers
  const page = JSON.parse(webApp('flows/main/pages/main-start-page.json'))
  const primary = page.eventListeners.welcomePrimary.chains[0]
  assert.equal(primary.chain, 'dispatchHostBlockAction')
  assert.equal(primary.parameters.route, '{{ $application.variables.mateuWelcome.primaryCtaRoute }}')
  // a secondary CTA is told apart by the id oj-sp-welcome-page's spSecondaryAction carries
  const secondary = page.eventListeners.welcomeSecondary.chains[0]
  assert.equal(secondary.chain, 'dispatchHostBlockAction')
  assert.equal(secondary.parameters.ctaId, '{{ $event.detail.actionId }}')
  assert.equal(secondary.parameters.ctas, '{{ $application.variables.mateuWelcome.secondaryById }}')
  assert.deepEqual(welcome.secondaryById.cta1, { actionId: welcome.secondaryCtaId, route: '' })
  for (const listener of ['hostBlockAction', 'islandBlockAction']) {
    assert.equal(page.eventListeners[listener].chains[0].parameters.route, '{{ $current.data.route }}', listener + ' passes the route')
  }
})

test('a button route resolves its ${state.x}; a missing or blank value disables the button', () => {
  assert.equal(buttonRouteOf('/p/${state.id}', { id: 7 }), '/p/7')
  assert.equal(buttonRouteOf('/p/${state.id}', {}), null)
  assert.equal(buttonRouteOf('/p/${state.id}', { id: '  ' }), null)
  assert.equal(buttonRouteOf('products', {}), 'products')
  const tree = node({ type: 'VerticalLayout' }, [node({ type: 'Button', label: 'Open', actionId: 'open', route: '/p/${state.id}' })])
  const open = (state) => {
    const ctx = { id: HOST_ID, kind: 'host', tree, state, data: {} }
    return (islandContentOf(ctx) || []).flatMap((b) => flatAtoms(b.items)).filter((a) => a.isButtons).flatMap((a) => a.buttons)[0]
  }
  assert.deepEqual([open({ id: 3 }).route, open({ id: 3 }).disabled], ['/p/3', false])
  assert.deepEqual([open({}).route, open({}).disabled], [undefined, true])
})

// ── the actions walkthrough (design/walkthrough/actions.md): answers the shell dropped ─────────────

test('actions: PageBanners an action returns reach the message band, title and description', () => {
  const reg = reduceContexts({ contexts: {}, stack: [] }, {
    fragments: [], messages: [],
    banners: [{ theme: 'SUCCESS', title: 'Checks passed', description: 'System is healthy' }, { theme: 'DANGER', title: 'Boom', description: '' }],
  })
  const notes = reg.effects.toasts.map(bannerNotificationOf)
  assert.deepEqual(notes, [
    { summary: 'Checks passed', message: 'System is healthy', type: 'confirmation', displayMode: 'persist' },
    { summary: 'Boom', message: '', type: 'error', displayMode: 'persist' },
  ])
})

test('actions: a returned ConfirmDialog is asked, not drawn as an empty drawer', () => {
  const inc = { fragments: [{ action: 'Add', targetComponentId: 'x', component: {
    type: 'ClientSide', id: 'fieldId',
    metadata: { type: 'ConfirmDialog', header: 'Proceed?', confirmText: 'Yes', rejectText: 'No', canReject: true, canCancel: true,
      confirmActionId: 'confirmed', rejectActionId: 'rejected', openedCondition: 'true' },
    children: [{ type: 'ClientSide', metadata: { type: 'Text', text: 'Pick one' } }],
  } }] }
  assert.deepEqual(returnedConfirmDialogsOf(inc), [{
    title: 'Proceed?', message: 'Pick one', confirmText: 'Yes', denyText: 'No', confirmActionId: 'confirmed', denyActionId: 'rejected',
  }])
  const reg = reduceContexts({ contexts: {}, stack: [] }, inc)
  assert.equal(reg.stack.length, 0, 'no overlay stacked for it')
  assert.deepEqual(returnedConfirmDialogsOf({ fragments: [] }), [])
})

test('actions: an answer carrying an error message FAILED — its OnError triggers apply, not its OnSuccess', () => {
  assert.equal(isErrorAnswer({ messages: [{ variant: 'error', text: 'fail ran' }] }), true)
  assert.equal(isErrorAnswer({ messages: [{ variant: 'success', text: 'ok' }] }), false)
  assert.equal(isErrorAnswer(null), false)
  const ctx = { tree: { triggers: [
    { type: 'OnError', actionId: 'afterFail', calledActionId: 'fail' },
    { type: 'OnSuccess', actionId: 'afterOk', calledActionId: 'fail' },
  ] } }
  assert.deepEqual(onErrorTriggers(ctx, 'fail').map((t) => t.actionId), ['afterFail'])
})

// The display gallery: every display component as the Java server renders the YAML gallery
// (libs/mateu expander fixture display-gallery.golden.json, written by YamlDisplayGallerySyncTest).
test('display gallery: every display component projects to its atom, nothing left behind', () => {
  const golden = JSON.parse(readFileSync(join(here, '..', '..', '..', 'libs', 'mateu', 'src', 'mateu', 'ui',
    'infra', 'expander', '__fixtures__', 'display-gallery.golden.json'), 'utf8'))
  const atoms = atomsOf(golden.fragments[0].component)
  const flags = new Set(atoms.flatMap((a) => Object.keys(a).filter((k) => k.startsWith('is') && a[k] === true)))
  for (const flag of ['isEntityHeader', 'isRichText', 'isImage', 'isBadge', 'isAvatar', 'isChart', 'isFunnel',
    'isHeatmap', 'isGantt', 'isKanban', 'isPlanning', 'isMatrix', 'isActionPanel', 'isMap', 'isTimeline',
    'isOrgChart', 'isBpmn', 'isStatusList', 'isBullets', 'isCollapsible', 'isPricing', 'isOffer', 'isTestimonials',
    'isFeatureGrid', 'isProgress', 'isMeter', 'isEmptyStateAtom', 'isSkeleton', 'isNotice', 'isCallout',
    'isSeparator', 'isHero', 'isStat', 'isComparison', 'isScoreboard', 'isCalendar', 'isQueue']) {
    assert.ok(flags.has(flag), flag + ' missing')
  }
  // a ProgressSteps on a page that is no wizard is just a display: the ProgressBar beside it stays
  // (it was dropped as the "wizard's own" bar)
  assert.ok(atoms.some((a) => a.isProgressBar), 'the ProgressBar')
  // a Notice keeps its own action and its content
  const notice = atoms.find((a) => a.isNotice && a.text === 'Two complaints pending')
  assert.deepEqual(notice.buttons.map((b) => [b.actionId, b.label]), [['reviewComplaints', 'Review']])
  assert.ok(atoms.some((a) => a.isText && a.text === 'Inside the notice'))
})

test('a BPMN without diagram interchange is laid out left to right along its flows — a rework loop included', () => {
  const d = bpmnDiagramOf(`<bpmn:definitions><bpmn:process>
    <bpmn:startEvent id="s" name="Start"/>
    <bpmn:userTask id="t" name='Check &amp; approve'/>
    <bpmn:exclusiveGateway id="g"/>
    <bpmn:endEvent id="e"/>
    <bpmn:textAnnotation id="n"><bpmn:text> A note </bpmn:text></bpmn:textAnnotation>
    <bpmn:sequenceFlow id="f1" sourceRef="s" targetRef="t"/>
    <bpmn:sequenceFlow id="f2" sourceRef="t" targetRef="g"/>
    <bpmn:sequenceFlow id="f3" sourceRef="g" targetRef="e" name="yes"/>
    <bpmn:sequenceFlow id="f4" sourceRef="g" targetRef="t"/>
  </bpmn:process></bpmn:definitions>`)
  const at = Object.fromEntries(d.nodes.map((n) => [n.id, n]))
  assert.equal(at.t.label, 'Check & approve')
  assert.equal(at.n.label, 'A note', 'an annotation\'s text comes from its child')
  assert.ok(at.s.x < at.t.x && at.t.x < at.g.x && at.g.x < at.e.x, 'columns follow the flow (the loop back does not move the task)')
  assert.equal(d.flows.length, 4, 'every flow is drawn from its source to its target')
  assert.ok(d.flows.every((f) => f.points.length === 2))
  assert.equal(bpmnDiagramOf('').nodes.length, 0)
  assert.deepEqual([bpmnDiagramOf('').width, bpmnDiagramOf('').height], [100, 80], 'an empty diagram keeps a minimal box')
})

test('FileList → oj-sp-attachment-chip fed locally; Timeline events → oj-sp-timeline-event-template', () => {
  const files = fileListAtomOf({ files: [
    { name: 'Contract.pdf', size: '1.2 MB', type: 'application/pdf', url: '/files/c.pdf' },
    { name: 'Rooming.xlsx', size: '48 KB', type: 'xlsx', url: 'javascript:alert(1)' },
    { name: 'Plan.png', size: 'big', type: 'PNG', actionId: 'openPlan' },
  ] }).files
  assert.equal(files[0].fileSize, Math.round(1.2 * 1024 * 1024), 'the chip takes a number of bytes')
  assert.equal(files[0].fileType, 'application/pdf')
  assert.deepEqual(files[0].chipActions, { preview: 'external', download: 'on', delete: 'off' }, 'a URL opens on a click, downloads from the menu')
  assert.equal(files[1].fileType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'a type word → its MIME')
  assert.deepEqual(files[1].chipActions, { preview: 'off', download: 'off', delete: 'off' }, 'an unsafe URL is neither')
  assert.equal(files[2].fileSize, undefined, 'an unreadable size is left to the chip')
  assert.equal(files[2].fileType, 'image/png')
  assert.deepEqual(files[2].chipActions, { preview: 'external', download: 'off', delete: 'off' }, 'an action opens through the preview')
  assert.equal(fileBytesOf(2048), 2048)
  assert.equal(fileMimeOf('', 'notes.txt'), 'text/plain')
  const chip = { closest: (sel) => (sel.indexOf('data-mateu-href') >= 0 ? { getAttribute: () => '/files/c.pdf' } : null) }
  assert.equal(attachmentDownloadOf(chip), '/files/c.pdf')
  assert.equal(attachmentDownloadOf({ closest: () => null }), '')
  const forged = { closest: () => ({ getAttribute: () => 'javascript:alert(1)' }) }
  assert.equal(attachmentDownloadOf(forged), '', 'a forged attribute is no link')
  const atoms = readFileSync(join(here, 'templates', 'atoms.html'), 'utf8')
  const fl = atoms.slice(atoms.indexOf('$current.data.isFileList'), atoms.indexOf('$current.data.isChecklist'))
  assert.match(fl, /<oj-sp-attachment-chip[^>]*file-size="\[\[ \$current\.data\.fileSize \]\]"/)
  assert.match(fl, /on-sp-preview="\[\[ \$listeners\.\{\{blockAction\}\} \]\]"/)
  assert.match(fl, /:data-mateu-href="\[\[ \$current\.data\.href \]\]"/)
  const tl = timelineAtomOf({ items: [{ title: 'Paid', description: 'Deposit', timestamp: 'Oct 21' }, { title: 'Moved', actionId: 'open' }] }).items
  assert.deepEqual(tl[0].primaryActions, [], 'a plain event has no action menu')
  assert.equal(tl[1].primaryActions.length, 1)
  const tm = atoms.slice(atoms.indexOf('$current.data.isTimeline'), atoms.indexOf('$current.data.isPricing'))
  assert.match(tm, /<oj-sp-timeline-event-template primary-text="\[\[ \$current\.data\.title \]\]"/)
  assert.match(tm, /on-sp-primary-action="\[\[ \$listeners\.\{\{blockAction\}\} \]\]"/)
})

test('a field\'s help (@Help → the wire\'s description) reaches every field widget and every copy of the templates', () => {
  // Redwood never drew it: Vaadin shows it as helper text under the field. It is JET's own
  // instruction text now (help.instruction), or the same text under a widget JET does not own.
  const md = (extra) => ({ type: 'FormField', fieldId: 'x', label: 'X', dataType: 'string', description: 'Shown under the field.', ...extra })
  const kinds = [{}, { stereotype: 'textarea' }, { dataType: 'integer' }, { dataType: 'date' }, { dataType: 'dateTime' },
    { dataType: 'bool' }, { options: [{ value: 'a', label: 'A' }] }, { stereotype: 'password' }, { stereotype: 'email' },
    { stereotype: 'link' }, { stereotype: 'money' }, { stereotype: 'radio', options: [{ value: 'a', label: 'A' }] },
    { dataType: 'integer', stereotype: 'slider' }, { dataType: 'integer', stereotype: 'stars' }, { stereotype: 'color' },
    { stereotype: 'richText' }, { stereotype: 'markdown' }, { stereotype: 'fileUpload' },
    { dataType: 'array', stereotype: 'multiSelect', options: [{ value: 'a', label: 'A' }] },
    { dataType: 'array', stereotype: 'checkbox', options: [{ value: 'a', label: 'A' }] }, { stereotype: 'searchable' }]
  for (const extra of kinds) {
    const f = layoutFieldOf(md(extra), {})
    assert.ok(f, JSON.stringify(extra))
    // JET's own widgets carry it as an always-visible info message (help.instruction only shows on focus)
    const shown = f.help || ((f.messagesCustom || [])[0] || {}).summary
    assert.deepEqual([shown, f.hasHelp], ['Shown under the field.', true], JSON.stringify(extra))
  }
  // none: an empty instruction (JET draws nothing), never "undefined"
  const plain = layoutFieldOf(md({ description: undefined }), {})
  assert.deepEqual([plain.help, plain.hasHelp], ['', false])
  assert.deepEqual([fieldHelpOf({ description: '  ' }), fieldHelpOf(null)], ['', ''])
  // a date range: its FIRST end carries it (one instruction for the pair)
  const range = layoutFieldOf(md({ dataType: 'dateRange', stereotype: 'dateRange' }), {})
  assert.equal(range.isDateRange, true)
  assert.deepEqual(range.rangeParts.map((p) => p.help), ['Shown under the field.', ''])
  // the row editor's fields (rowFieldsOf → fieldWidgetOf) and a nested list carry it too
  assert.equal(fieldWidgetOf(md({}), {}, { lookups: true, value: 'v' }).help, 'Shown under the field.')
  const nested = nestedListWidgetOf(md({ dataType: 'array', columns: [{ metadata: { id: 'label', label: 'Label', dataType: 'string' } }] }), [])
  assert.deepEqual([nested.help, nested.hasHelp], ['Shown under the field.', true])
  // every copy: each field widget bound to the field's label carries the instruction (the nested
  // table's cells are not fields), and each widget JET does not own draws the help under its value
  const here = dirname(fileURLToPath(import.meta.url))
  const page = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page.html'), 'utf8')
  const fieldTags = page.match(/<(oj-[\w-]+)\s+(?:class="[^"]*"\s+)?label-hint="\[\[ \$current\.data\.label \]\]"\n\s*help\.instruction="\[\[ \$current\.data\.help \]\]"/g) || []
  const allTags = page.match(/<(oj-[\w-]+)\s+(?:class="[^"]*"\s+)?label-hint="\[\[ \$current\.data\.label \]\]"/g) || []
  const cells = (page.match(/data\.isCell(Text|Number|Boolean) \]\]/g) || []).length
  assert.ok(fieldTags.length > 100)
  assert.equal(fieldTags.length, allTags.length - cells)
  const count = (re) => (page.match(re) || []).length
  for (const flag of ['isCapture', 'isColor', 'isRichEditor', 'isMarkupEditor', 'isStars']) {
    const copies = count(new RegExp('data\\.' + flag + ' \\]\\]', 'g'))
    assert.ok(copies > 0, flag)
    const blocks = page.split('<oj-bind-if test="[[ $current.data.' + flag + ' ]]">').slice(1)
    assert.equal(blocks.filter((b) => b.split('</oj-label-value>')[0].includes('mateu-field-help')).length, copies, flag)
  }
  const searchables = page.split('<oj-bind-if test="[[ $current.data.isSearchable ]]">').slice(1)
  assert.ok(searchables.length > 0)
  assert.ok(searchables.every((b) => b.split('</oj-label-value>')[0].includes('mateu-field-help')))
  assert.ok(page.split('<oj-bind-if test="[[ $current.data.isNestedList ]]">')[1].split('</oj-bind-for-each>')[0].includes('mateu-field-help'))
})

test('a read-only value reads like the listing: money formatted, an option by its label, a status as a chip', () => {
  // a YAML record page: the values come raw from a REST source (249, AVAILABLE)
  assert.deepEqual(readOnlyDisplayOf({ fieldId: 'price', dataType: 'string', stereotype: 'money' }, 249), { text: '249.00', badgeClass: '' })
  assert.deepEqual(readOnlyDisplayOf({ fieldId: 'price', dataType: 'money' }, { value: 89.5 }), { text: '89.50', badgeClass: '' })
  const options = [{ value: 'AVAILABLE', label: 'Available' }, { value: 'OUT_OF_STOCK', label: 'Out of stock' }]
  assert.equal(readOnlyDisplayOf({ fieldId: 'status', dataType: 'string', options }, 'OUT_OF_STOCK').text, 'Out of stock')
  assert.equal(readOnlyDisplayOf({ fieldId: 'status', dataType: 'string', options }, 'OTHER').text, 'OTHER')
  const chip = readOnlyDisplayOf({ fieldId: 'status', dataType: 'status' }, 'AVAILABLE')
  assert.deepEqual(chip, { text: 'Available', badgeClass: 'oj-badge oj-badge-success oj-badge-subtle' })
  assert.equal(readOnlyDisplayOf({ fieldId: 'status', dataType: 'status', options }, 'OUT_OF_STOCK').text, 'Out of stock')
  assert.deepEqual(readOnlyDisplayOf({ fieldId: 's', dataType: 'status' }, { type: 'DANGER', message: 'Late' }),
    { text: 'Late', badgeClass: 'oj-badge oj-badge-danger oj-badge-subtle' })
  assert.equal(readOnlyDisplayOf({ fieldId: 'pw', stereotype: 'password' }, 'secret').text, '••••••••')
})

test('a YAML record page: property rows and a status field read formatted (they showed 249 / AVAILABLE)', () => {
  const field = (m) => node({ type: 'FormField', readOnly: true, ...m })
  const tree = node({ type: 'VerticalLayout' }, [
    field({ fieldId: 'price', label: 'Price', dataType: 'string', stereotype: 'money', propertyRow: true }),
    field({ fieldId: 'kind', label: 'Kind', dataType: 'string', propertyRow: true, options: [{ value: 'K1', label: 'Kettle' }] }),
    field({ fieldId: 'status', label: 'Status', dataType: 'status' }),
  ])
  const atoms = atomsOf(tree, { price: 249, kind: 'K1', status: 'AVAILABLE' })
  const rows = atoms.filter((a) => a.isPropertyRow)
  assert.deepEqual(rows.map((a) => [a.label, a.value, a.valueClass]), [
    ['Price', '249.00', ''], ['Kind', 'Kettle', ''], ['Status', 'Available', 'oj-badge oj-badge-success oj-badge-subtle']])
  assert.equal(rows[2].stacked, true)
})

test('a read-only boolean property row is a check / a dash named Yes / No, like Vaadin — never the raw `true` (Museums «On view»)', () => {
  const field = (m) => node({ type: 'FormField', readOnly: true, propertyRow: true, ...m })
  const tree = node({ type: 'VerticalLayout' }, [
    field({ fieldId: 'onView', label: 'On view', dataType: 'bool' }),
    field({ fieldId: 'highlight', label: 'Highlight', dataType: 'boolean' }),
    field({ fieldId: 'loaned', label: 'Loaned', dataType: 'bool' }),
    field({ fieldId: 'gallery', label: 'Gallery' }),
  ])
  const rows = atomsOf(tree, { onView: true, highlight: false, gallery: 'true' }).filter((a) => a.isPropertyRow)
  assert.deepEqual(rows.map((a) => [a.label, a.value, a.isBoolValue, a.boolIconClass]), [
    ['On view', chromeText('yes'), true, 'oj-ux-ico-check'],
    ['Highlight', chromeText('no'), true, 'oj-ux-ico-minus'],
    ['Loaned', chromeText('no'), true, 'oj-ux-ico-minus'],
    ['Gallery', 'true', false, ''],
  ])
  assert.deepEqual(readOnlyDisplayOf({ fieldId: 'x', dataType: 'string' }, true), { text: chromeText('yes'), badgeClass: '', bool: { checked: true } })
  // the template draws the icon with the value as its accessible name, in both property-row branches
  const atomsHtml = readFileSync(new URL('./templates/atoms.html', import.meta.url), 'utf8')
  assert.equal((atomsHtml.match(/role="img" :class="\[\[ \$current\.data\.boolIconClass \]\]" :aria-label="\[\[ \$current\.data\.value \]\]"/g) || []).length, 2)
})

test('date / dateTime / time listing cells read in the UI locale, the ISO components taken literally', () => {
  assert.equal(temporalText('2026-11-05', 'date', 'en-US'), '11/5/2026')
  assert.equal(temporalText('2026-11-05', 'date', 'es-ES'), '5/11/2026')
  assert.equal(temporalText('2026-11-05', 'date', 'de-DE'), '5.11.2026')
  assert.equal(temporalText('2026-11-05', 'date', 'en-GB'), '05/11/2026')
  // never shifted to another time zone: the wall clock the row carries
  // nothing the value says is dropped: its seconds, their fraction, the zone it names
  assert.equal(temporalText('2026-11-05T23:15:30.123Z', 'dateTime', 'es-ES'), '5/11/2026 23:15:30.123 UTC')
  assert.equal(temporalText('2026-11-05T23:15:00+02:00', 'dateTime', 'de-DE'), '5.11.2026 23:15 +02:00')
  assert.equal(temporalText('2026-11-05T23:15:00', 'dateTime', 'de-DE'), '5.11.2026 23:15')
  assert.equal(temporalText('2026-11-05T09:05:00+05:00', 'dateTime', 'en-GB'), '05/11/2026 09:05 +05:00')
  assert.equal(temporalText('2026-11-05', 'dateTime', 'es-ES'), '5/11/2026')
  assert.equal(temporalText('10:15:30', 'time', 'es-ES'), '10:15:30')
  // not that ISO text, or not a temporal column: as it came
  assert.equal(temporalText('soon', 'date', 'es-ES'), 'soon')
  assert.equal(temporalText('2026-13-05', 'date', 'es-ES'), '2026-13-05')
  assert.equal(temporalText('2026-11-05', 'string', 'es-ES'), '2026-11-05')
  assert.equal(temporalText(null, 'date', 'es-ES'), null)
  // the listing cell reads <id>__labelCell (the UI locale: English here); the row keeps the ISO value
  const columns = [{ id: 'added', dataType: 'date' }, { id: 'at', dataType: 'time' }, { id: 'name', dataType: 'string' }]
  const [row] = labelCellRows([{ added: '2026-11-05', at: '10:15:30', name: '2026-11-05' }], columns)
  assert.equal(row.added, '2026-11-05')
  assert.equal(row.added__labelCell, temporalText('2026-11-05', 'date'))
  assert.match(row.added__labelCell, /2026/)
  assert.notEqual(row.added__labelCell, '2026-11-05')
  assert.equal(row.name__labelCell, undefined)
  assert.equal(valueLabelOf({ dataType: 'dateTime' }, 'not a date'), 'not a date')
})
test('KPIs: an arrow and a colour only for a real trend; lower is better swaps the colour (3.4)', () => {
  // "▲ of 5" was a count drawn as growth
  const count = kpiMetricOf({ title: 'Healthy', value: '3', trend: 'up', trendLabel: 'of 5' })
  assert.equal(count.trendText, 'of 5')
  assert.match(count.trendClass, /oj-text-color-secondary/)
  assert.deepEqual(kpiScoreboardTrendOf('up', 'of 5', false), { badge: { text: 'of 5', status: 'neutral' }, trendColor: 'neutral' })
  const growth = kpiMetricOf({ title: 'Incidents', value: '9', trend: 'up', trendLabel: '+2', lowerIsBetter: true })
  assert.equal(growth.trendText, '▲ +2')
  assert.match(growth.trendClass, /mateu-trend-down/)
  // a Stat's delta is a change; with no trend its sign says which way (a missing trend used to read as up)
  assert.equal(kpiStatAtomOf({ label: 'Runs', value: '9', delta: '5' }).deltaText, '5')
  assert.equal(kpiStatAtomOf({ label: 'Runs', value: '9', delta: '-5', lowerIsBetter: true }).deltaText, '▼ -5')
  assert.match(kpiStatAtomOf({ label: 'Runs', value: '9', delta: '-5', lowerIsBetter: true }).deltaClass, /oj-text-color-success/)
  // a ComparisonCard takes lowerIsBetter too
  assert.match(kpiComparisonAtomOf({ delta: '+2', trend: 'up', lowerIsBetter: true }).deltaClass, /oj-text-color-danger/)
})

test('a read-only @Status field is a badge in the tone it declares for the value (3.4)', () => {
  const field = { fieldId: 'state', dataType: 'status', tones: { SHIPPED: 'success', LOST: 'danger', OPEN: 'warning', QUEUED: 'info' },
    options: [{ value: 'SHIPPED', label: 'Shipped' }] }
  assert.deepEqual(readOnlyDisplayOf(field, 'SHIPPED'), { text: 'Shipped', badgeClass: BADGE.SUCCESS })
  assert.deepEqual(readOnlyDisplayOf(field, 'LOST'), { text: 'Lost', badgeClass: BADGE.DANGER })
  // QUEUED has no tone of its own as a word: declared, it is info
  assert.equal(readOnlyDisplayOf(field, 'QUEUED').badgeClass, BADGE.INFO)
})

console.log(`\n${passed} display tests OK`)

test('the collapsed subheader takes no line: no border width either, only its colour was cleared', () => {
  const css = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'resources', 'css', 'app.css'), 'utf8')
  const start = css.indexOf('.mateu-subheader.mateu-subheader-empty {')
  assert.ok(start > 0)
  const rule = css.slice(start, css.indexOf('}', start))
  assert.match(rule, /height: 0;/)
  assert.match(rule, /border-bottom-width: 0;/)
})

test('a page with the sections index stays as wide as the window: the clipped drawer boxes do not grow to their content', () => {
  const css = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'resources', 'css', 'app.css'), 'utf8')
  assert.match(css, /\.oj-drawer-layout-middle-section:has\(\.mateu-has-toc\) \{ overflow: clip; min-width: 0; \}/)
})

test('OrgChart over Spectra\'s hierarchy viewer: the root in focus, a picked person\'s manager, chain and reports', async () => {
  const { setOrgHierarchyProviderFactory, orgChartAtomOf, orgFocusOf, orgCardActionOf, ORG_CARD_TEMPLATE } = await import('./core/display.mjs')
  setOrgHierarchyProviderFactory((rows) => ({ rows }))
  try {
    const atom = orgChartAtomOf({ display: 'focus', root: { id: 'p:rosa', title: 'Rosa Camps', subtitle: 'CEO', actionId: 'open', children: [
      { id: 'p:elena', title: 'Elena Rodríguez', actionId: 'open', children: [{ id: 'p:carlos', title: 'Carlos Díaz', actionId: 'open' }] },
      { title: 'Recepción' },
    ] } })
    assert.equal(atom.isOrgHierarchy, true)
    assert.equal(atom.template, ORG_CARD_TEMPLATE)
    // the root in focus: no manager, no chain, its two reports in the one child view
    assert.deepEqual(atom.current.rows.map((c) => c.title), ['Rosa Camps'])
    assert.deepEqual(atom.parent.rows, [])
    assert.deepEqual(atom.hierarchy.rows, [])
    assert.equal(atom.childViews.length, 1)
    assert.equal(atom.childViews[0].template, ORG_CARD_TEMPLATE)
    assert.deepEqual(atom.childViews[0].data.rows.map((c) => c.title), ['Elena Rodríguez', 'Recepción'])
    assert.equal(atom.selectedChildView, atom.childViews[0].id)
    assert.equal(atom.childViews[0].count, 2)
    // Carlos in focus: Elena is his manager, the chain runs from the top down to her, he heads nobody
    const carlos = Object.values(atom.byKey).find((c) => c.title === 'Carlos Díaz')
    const focus = orgFocusOf(atom, carlos.id)
    assert.deepEqual(focus.current.rows.map((c) => c.title), ['Carlos Díaz'])
    assert.deepEqual(focus.parent.rows.map((c) => c.title), ['Elena Rodríguez'])
    assert.deepEqual(focus.hierarchy.rows.map((c) => c.title), ['Rosa Camps', 'Elena Rodríguez'])
    assert.deepEqual(focus.childViews, [])
    assert.equal(orgFocusOf(atom, 'nope'), null)
    // the card: initials for its avatar, a link only when its node has an action, which sends the node
    assert.deepEqual(carlos.avatar, { initials: 'CD' })
    assert.equal(carlos.navigation, 'on')
    const recepcion = Object.values(atom.byKey).find((c) => c.title === 'Recepción')
    assert.equal(recepcion.navigation, 'off')
    assert.equal(orgCardActionOf(recepcion), null)
    // OrgChart.focus opens on that node, by its id; an unknown one falls back to the root
    const onCarlos = orgChartAtomOf({ display: 'focus', focus: 'p:carlos', root: { id: 'p:rosa', title: 'Rosa', children: [
      { id: 'p:elena', title: 'Elena', children: [{ id: 'p:carlos', title: 'Carlos' }] }] } })
    assert.deepEqual(onCarlos.current.rows.map((c) => c.title), ['Carlos'])
    assert.deepEqual(onCarlos.hierarchy.rows.map((c) => c.title), ['Rosa', 'Elena'])
    assert.deepEqual(orgChartAtomOf({ display: 'focus', focus: 'nobody', root: { title: 'Rosa' } }).current.rows.map((c) => c.title), ['Rosa'])
    const call = orgCardActionOf(carlos)
    assert.equal(call.actionId, 'open')
    assert.equal(call.parameters._clickedNode.id, 'p:carlos')
    assert.equal(call.parameters._clickedNode.children, undefined)
  } finally {
    setOrgHierarchyProviderFactory(null)
  }
})

test('notices: a screen change takes away the errors and warnings the band holds — except those of the answer that navigated', () => {
  // a menu click, the browser's back…: nothing named, all of them go
  assert.deepEqual(staleNoticesOf(['0', '1'], undefined), ['0', '1'])
  // an action whose answer navigates names the ones before it: its own (2) stay on the new screen
  assert.deepEqual(staleNoticesOf(['0', '1', '2'], ['0', '1']), ['0', '1'])
  // one already closed by the user is not removed twice
  assert.deepEqual(staleNoticesOf(['2'], ['0', '1']), [])
  assert.deepEqual(staleNoticesOf(undefined, undefined), [])
  // the chain's step: the ones that go leave the app's list, the rest stay for the next change
  const vars = { mateuNoticeKeys: ['0', '1', '2'] }
  assert.deepEqual(takeStaleNotices(vars, ['0', '1']), ['0', '1'])
  assert.deepEqual(vars.mateuNoticeKeys, ['2'])
  assert.deepEqual(takeStaleNotices(vars, undefined), ['2'])
  assert.deepEqual(vars.mateuNoticeKeys, [])
})

test('a @Multiline string is an oj-text-area: an oj-input-text turned its line breaks into spaces', () => {
  const flagOnly = fieldWidgetOf({ type: 'FormField', fieldId: 'n', label: 'N', dataType: 'string', multiline: true }, {}, { value: 'a\nb' })
  assert.equal(flagOnly.isTextArea, true)
  assert.equal(flagOnly.isText, false)
  const declared = fieldWidgetOf({ type: 'FormField', fieldId: 'n', label: 'N', dataType: 'string', stereotype: 'textarea', multiline: true }, {}, {})
  assert.equal(declared.isTextArea, true)
  // another widget named, or a number: the flag changes nothing
  assert.equal(fieldWidgetOf({ type: 'FormField', fieldId: 'p', label: 'P', dataType: 'string', stereotype: 'password', multiline: true }, {}, {}).isTextArea, false)
  assert.equal(fieldWidgetOf({ type: 'FormField', fieldId: 'i', label: 'I', dataType: 'integer', multiline: true }, {}, {}).isTextArea, false)
  assert.equal(fieldWidgetOf({ type: 'FormField', fieldId: 's', label: 'S', dataType: 'string' }, {}, {}).isTextArea, false)
})
