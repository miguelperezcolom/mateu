// The page's box and the Spectra page templates' own actions: margins beside the docked navigator, the
// collection as a list item and the item overview's buttons.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reduceContexts } from './core/reducer.mjs'
import { pageLayoutOf, pageWidthOf } from './pageProjection.mjs'
import { pageStyleOf, recordBodyStyleOf, setAppPageWidth } from './core/overviews.mjs'
import { itemOverviewActionsOf, itemOverviewPageHeaderOf, isEditButton, collectionDetailPageOf } from './core/spPages.mjs'
import { collectionListColumns, primaryCellRows } from './core/listing.mjs'

const app = (p) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../webApps/vbredwoodapp', p), 'utf-8')
const css = app('resources/css/app.css')

test('a page beside the docked navigator keeps its declared (or its type\'s) width, with margins', () => {
  assert.equal(pageWidthOf({ host: { pageWidth: 'fixed' } }), 'fixed')
  assert.equal(pageWidthOf({ host: { pageType: 'collection' } }), 'fullWidth')
  assert.equal(pageWidthOf({ host: null }), 'fixed')
  const fixed = pageLayoutOf({ host: { pageWidth: 'fixed' }, drawerNav: true }).vars
  // centred in the room the navigator leaves, never against its edge
  assert.equal(fixed.mateuPageMargin, '0 auto')
  assert.equal(fixed.mateuPageMaxWidth, 'min(1408px, calc(100% - 2 * var(--mateu-page-gutter, 24px)))')
  assert.equal(fixed.mateuPageHostClass, '')
  const full = pageLayoutOf({ host: { pageType: 'collection' }, drawerNav: true }).vars
  assert.equal(full.mateuPageMaxWidth, 'calc(100% - 2 * var(--mateu-page-gutter, 24px))')
  // the shell keeps placing its floating button for a page beside the navigator
  assert.equal(full.mateuShellPageLayout, 'edgeToEdge')
})

test('the old edge-to-edge look beside the navigator is asked for: the page or the whole app', () => {
  assert.deepEqual(pageStyleOf({ pageWidth: 'edgeToEdge' }, { drawerNav: true }), { maxWidth: 'none', margin: '0', padding: '0' })
  setAppPageWidth('edgeToEdge')
  try {
    assert.match(pageLayoutOf({ host: { pageType: 'detail' }, drawerNav: true }).vars.mateuPageHostClass, /mateu-page-edge/)
  } finally { setAppPageWidth(null) }
})

test('full width: Redwood\'s outer margins (24, 96 from 1584, none on a phone) and the inner gutters kept', () => {
  assert.match(css, /:root \{ --mateu-page-gutter: 24px; --mateu-page-outer: 24px; \}/)
  assert.match(css, /@media \(min-width: 1584px\) \{ :root \{ --mateu-page-outer: 96px; \} \}/)
  assert.match(css, /@media \(max-width: 599px\) \{\s*:root \{ --mateu-page-gutter: 0px; --mateu-page-outer: 0px; \}/)
  assert.doesNotMatch(css, /\.mateu-page-full \.oj-sm-padding-12x-horizontal/)
  assert.match(css, /\.mateu-page-edge \.oj-sm-padding-12x-horizontal/)
})

test('a record under a wider listing starts on the header\'s left edge', () => {
  assert.equal(recordBodyStyleOf({ header: 'fullWidth', body: 'fixed' }).margin, '0 auto 0 var(--mateu-page-outer, 24px)')
  assert.equal(recordBodyStyleOf({ header: 'fullWidth', body: 'fixed' }, { drawerNav: true }).margin, '0 auto 0 var(--mateu-page-gutter, 24px)')
  assert.deepEqual(recordBodyStyleOf({ header: 'edgeToEdge', body: 'fullWidth' }), { maxWidth: 'min(100%, calc(100% - 2 * 0px))', margin: '0 auto 0 0px', padding: '24px' })
})

test('a template that owns the page is not framed twice', () => {
  assert.equal(pageLayoutOf({ host: { pageWidth: 'fixed' }, ownsCard: true }).vars.mateuPageHostClass, 'mateu-iop-host')
  for (const chain of ['pages/shell-page-chains/onMateuNavigate.js', 'flows/main/pages/main-start-page-chains/runMateuAction.js']) {
    assert.match(app(chain), /ownsCard: !!\([^)]*archetypes\.cd \|\| archetypes\.todo\)/, chain)
  }
})

const hostWith = (toolbar, extra = {}) => ({ state: {}, data: {}, windowTitle: 'Marta Oliver',
  tree: { type: 'ClientSide', metadata: { type: 'Page', title: 'Marta Oliver', toolbar, ...extra }, children: [] } })
const button = (actionId, label, more = {}) => ({ type: 'Button', actionId, label, ...more })

test('item overview: primary, three secondary actions and the rest in «More»', () => {
  const host = hostWith([button('back', 'Back'), button('a', 'A'), button('b', 'B'), button('c', 'C'), button('d', 'D', { disabled: true }), button('e', 'E'),
    button('checkOut', 'Check out', { buttonStyle: 'primary' })])
  const bar = itemOverviewActionsOf(host)
  assert.ok(bar.isButtons)
  assert.deepEqual(bar.buttons.map((b) => [b.label, b.chroming]), [['Check out', 'callToAction'], ['A', 'outlined'], ['B', 'outlined'], ['C', 'outlined'], ['More', 'outlined']])
  const more = bar.buttons[4]
  assert.ok(more.isMenu)
  assert.deepEqual(more.menuItems.map((m) => [m.label, m.disabled, m.target.actionId]), [['D', true, 'd'], ['E', false, 'e']])
  assert.equal(itemOverviewActionsOf(hostWith([button('back', 'Back')])), null)
  // a primary that edits is the component's own pencil
  const editing = hostWith([button('a', 'A'), button('edit', 'Edit', { buttonStyle: 'primary' })])
  assert.deepEqual(itemOverviewActionsOf(editing).buttons.map((b) => b.label), ['A'])
  assert.ok(isEditButton({ actionId: 'editGuest' }))
  assert.ok(!isEditButton({ actionId: 'creditNote', label: 'Credit note' }))
})

test('item overview: the title, subtitle and first badge are said once; what the entity adds stays', () => {
  const entity = { type: 'ClientSide', metadata: { type: 'EntityHeader', title: 'Marta Oliver', subtitle: 'Gold member', badges: [{ text: 'In house', color: 'success' }, { text: 'VIP', color: 'warning' }], facts: [{ label: 'Room', value: '206' }] }, children: [] }
  const host = hostWith([button('checkOut', 'Check out', { buttonStyle: 'primary' })])
  host.tree.children = [entity]
  const atom = { isEntityHeader: true, title: 'Marta Oliver', subtitle: 'Gold member', badges: [{ text: 'In house' }, { text: 'VIP' }], facts: [{ label: 'Room', value: '206' }] }
  const h = itemOverviewPageHeaderOf(host, { key: { title: '', items: [atom, { isText: true, text: 'x' }] } })
  assert.equal(h.itemTitle, 'Marta Oliver')
  assert.ok(h.keyItems[0].isButtons, 'the actions come first')
  const rest = h.keyItems.find((a) => a.isEntityHeader)
  assert.deepEqual([rest.title, rest.subtitle, rest.badges.map((b) => b.text), rest.facts.length], ['', '', ['VIP'], 1])
  // an entity that adds nothing leaves nothing
  const bare = itemOverviewPageHeaderOf({ ...host, tree: { ...host.tree, metadata: { ...host.tree.metadata, toolbar: [] } } },
    { key: { title: '', items: [{ isEntityHeader: true, title: 'Marta Oliver', badges: [{ text: 'In house' }] }, { isText: true, text: 'x' }] } })
  assert.deepEqual(bare.keyItems.map((a) => a.text), ['x'])
})

test('a flat collection is a list of items: caption under the title, badge beside it', () => {
  const cols = [{ id: 'title' }, { id: 'caption' }, { id: 'badges', dataType: 'status' }]
  const [only, ...none] = collectionListColumns(cols)
  assert.deepEqual([only.stereotype, only.captionPath, none.length], ['primary', 'caption', 0])
  const rows = primaryCellRows([{ title: 'A', caption: 'due today', badges: { type: 'DANGER', message: 'Urgent' } }, { title: 'B', caption: '' }], [only])
  assert.deepEqual([rows[0].title__primary.caption, rows[0].title__primary.badge.message, rows[1].title__primary.badge], ['due today', 'Urgent', null])
  assert.match(rows[0].title__primary.badge.badgeClass, /oj-badge/)
  // wrapped columns keep their wrapper; columns with nothing to fold, or a status first, are left alone
  assert.equal(collectionListColumns([{ metadata: { id: 'title' } }, { metadata: { id: 'caption' } }])[0].metadata.captionPath, 'caption')
  for (const alone of [[{ id: 'title' }, { id: 'zone' }], [{ id: 's', dataType: 'status' }, { id: 'caption' }], []]) assert.equal(collectionListColumns(alone), alone)
})

test('collection detail: the page\'s toolbar is its actions, the primary first', () => {
  const load = (name) => JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/real', name + '.json'), 'utf-8'))
  const host = reduceContexts({ contexts: {}, stack: [] }, load('tpl-collection-detail-list')).contexts.__root__
  assert.deepEqual(collectionDetailPageOf(host, { title: 'Catalogue' }).actions, [])
  const pageNode = (n) => n && (n.metadata && n.metadata.type === 'Page' ? n : (n.children || []).map(pageNode).find(Boolean))
  pageNode(host.tree).metadata.toolbar = [button('back', 'Back'), button('reject', 'Reject', { disabled: true }), button('approve', 'Approve', { buttonStyle: 'primary' })]
  assert.deepEqual(collectionDetailPageOf(host, { title: 'Catalogue' }).actions,
    [{ id: 'approve', value: 'approve', label: 'Approve' }, { id: 'reject', value: 'reject', label: 'Reject', display: 'disabled' }])
})

test('collection detail: an action on the open item is off, and says why, until one is open — also when a search dropped it', () => {
  const load = (name) => JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/real', name + '.json'), 'utf-8'))
  const host = reduceContexts({ contexts: {}, stack: [] }, load('tpl-collection-detail-tree')).contexts.__root__
  const pageNode = (n) => n && (n.metadata && n.metadata.type === 'Page' ? n : (n.children || []).map(pageNode).find(Boolean))
  pageNode(host.tree).metadata.toolbar = [button('approve', 'Approve', { enabledWhen: '!!state._selectedId', disabledReason: 'Select an item' })]
  const at = (id) => collectionDetailPageOf({ ...host, state: { ...host.state, _selectedId: id } }, { title: 'Catalogue' }).actions[0]
  const off = { id: 'approve', value: 'approve', label: 'Approve', display: 'disabled', reason: 'Select an item' }
  assert.deepEqual(at(''), off)
  assert.deepEqual(at('junior'), { id: 'approve', value: 'approve', label: 'Approve' })
  assert.deepEqual(at('nope'), off, 'the pane is empty: nothing to approve')
})

test('the listing\'s empty state waits for its page before it binds', () => {
  const body = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'templates/listing-body.html'), 'utf-8')
  assert.match(body, /slot="noData">[\s\S]{0,300}?oj-bind-if test="\[\[ !!\(\$data && \$data\.\$functions\) \]\]">\s*<oj-sp-empty-state/)
})
