// "Open in a new tab / window" (newTab.mjs): the shared rule replayed from
// conformance/client/new-tab-gestures.json (the same corpus libs/mateu and the React renderers run),
// the helpers (followAppLink, openInNewTab, the intent's scope and the per-request NavigateTo), the
// URLs of routes and menu entries, the listing's row links and the DOM wiring (installNavLinkGuard).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  MIDDLE_BUTTON, NEW_TAB_WINDOW_MS, isPlainClick, wantsNewTab, followAppLink, openInNewTab, installNewTabTracker,
  newTabIntentOfInput, withNewTabIntent, navigationWantsNewTab, middleClickAsClick, resetNewTabIntent, noteClickForTest,
  noteNewTabNavigation, takeNewTabNavigation, navigationOpensNewTab, openedInNewTab, appHrefOfRoute, menuHrefOf, installNavLinkGuard,
  navLinkOf, rowLinkOf, ROW_LINK_CLASS,
} from './newTab.mjs'
import { setMount, leftMountFor } from './mount.mjs'
import { inAppRouteOfLink } from './links.mjs'
import { MENU_RULE_PREFIX, rowActionIsRows, withRowHrefs, rowHrefResolverOf, listingOf, HOST_ID } from './reduceContexts.mjs'
import { makeDom, FakeEvent } from './test-harness-dom.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const corpus = JSON.parse(readFileSync(join(here, '..', '..', '..', '..', '..', '..', 'conformance', 'client', 'new-tab-gestures.json'), 'utf8'))

let passed = 0
const test = (name, fn) => { resetNewTabIntent(); setMount(null); fn(); passed++; console.log('  ✓', name) }

// ── the shared corpus ────────────────────────────────────────────────────────────────────────────
for (const c of corpus.cases) {
  test(`corpus: ${c.name}`, () => {
    assert.equal(isPlainClick(c.event) ? 'app' : 'browser', c.link, 'link')
    assert.equal(wantsNewTab(c.event) ? 'newTab' : 'here', c.action, 'action')
  })
}
test('the corpus covers both outcomes of both rules', () => {
  assert.ok(corpus.cases.length >= 8)
  for (const [k, values] of [['link', ['app', 'browser']], ['action', ['newTab', 'here']]]) {
    for (const v of values) assert.ok(corpus.cases.some((c) => c[k] === v), `${k}: ${v}`)
  }
})
test('no event is a plain click, and asks for no new tab', () => {
  assert.equal(isPlainClick(null), true)
  assert.equal(wantsNewTab(undefined), false)
  assert.equal(MIDDLE_BUTTON, 1)
})

// ── followAppLink / openInNewTab ─────────────────────────────────────────────────────────────────
test('followAppLink: a plain click is the app\'s (preventDefault + navigate), any other the browser\'s', () => {
  let navigated = 0; let prevented = 0
  const ev = (init) => ({ ...init, preventDefault: () => { prevented++ } })
  assert.equal(followAppLink(ev({}), () => navigated++), true)
  assert.equal(followAppLink(ev({ ctrlKey: true }), () => navigated++), false)
  assert.equal(followAppLink(ev({ button: 1 }), () => navigated++), false)
  assert.equal(followAppLink(ev({ shiftKey: true }), () => navigated++), false)
  assert.deepEqual([navigated, prevented], [1, 1])
})
test('openInNewTab: http(s) and relative only, always noopener', () => {
  const opened = []
  const win = { open: (...a) => opened.push(a) }
  assert.equal(openInNewTab('/console/customers/5', win), true)
  assert.equal(openInNewTab('#/customers/5', win), true)
  assert.equal(openInNewTab(' https://example.com/x ', win), true)
  assert.equal(openInNewTab('javascript:alert(1)', win), false)
  assert.equal(openInNewTab('data:text/html,x', win), false)
  assert.equal(openInNewTab('', win), false)
  assert.equal(openInNewTab('/x', {}), false)
  assert.deepEqual(opened, [['/console/customers/5', '_blank', 'noopener'], ['#/customers/5', '_blank', 'noopener'], ['https://example.com/x', '_blank', 'noopener']])
})

// ── the intent of the last click ─────────────────────────────────────────────────────────────────
test('the tracker: a Ctrl-click or a middle click within the window asks for a new tab; a key forgets it', () => {
  const on = {}
  installNewTabTracker({ addEventListener: (type, l, capture) => { assert.equal(capture, true); on[type] = l } })
  on.click({ button: 0, ctrlKey: true })
  assert.equal(navigationWantsNewTab(), true)
  on.click({ button: 0 })
  assert.equal(navigationWantsNewTab(), false)
  on.auxclick({ button: 1 })
  assert.equal(navigationWantsNewTab(), true)
  on.keydown({})
  assert.equal(navigationWantsNewTab(), false)
})
test('the window: an action requested too late (or before the click) is not the click\'s', () => {
  assert.equal(newTabIntentOfInput(1000, { newTab: true, at: 900 }), true)
  assert.equal(newTabIntentOfInput(1000 + NEW_TAB_WINDOW_MS + 1, { newTab: true, at: 1000 }), false)
  assert.equal(newTabIntentOfInput(900, { newTab: true, at: 1000 }), false)
  assert.equal(newTabIntentOfInput(1000, { newTab: false, at: 1000 }), false)
})
test('withNewTabIntent scopes a request\'s intent (nested, restored, also on a throw)', () => {
  noteClickForTest(true)
  assert.equal(withNewTabIntent(false, () => navigationWantsNewTab()), false)
  assert.equal(withNewTabIntent(true, () => withNewTabIntent(false, () => navigationWantsNewTab())), false)
  assert.throws(() => withNewTabIntent(false, () => { throw new Error('x') }))
  assert.equal(navigationWantsNewTab(), true)
})
test('middleClickAsClick: replays a middle click as a click with the intent; not a disabled control', () => {
  let clicks = 0; let intent = null
  const target = { disabled: false, getAttribute: () => null, click: () => { clicks++; intent = navigationWantsNewTab() } }
  const ev = { button: 1, defaultPrevented: false, currentTarget: target, preventDefault() { this.defaultPrevented = true } }
  middleClickAsClick(ev)
  assert.deepEqual([clicks, intent, ev.defaultPrevented], [1, true, true])
  middleClickAsClick({ button: 0, currentTarget: target, preventDefault() {} })
  middleClickAsClick({ button: 1, currentTarget: { ...target, disabled: true }, preventDefault() {} })
  assert.equal(clicks, 1)
})

// ── the per-request intent of an action that navigates ──────────────────────────────────────────
test('an answer of a new-tab request: its NavigateTo opens a tab once; an ordinary request\'s does not', () => {
  const answer = { commands: [{ type: 'NavigateTo', data: '/customers/7' }] }
  assert.equal(noteNewTabNavigation(answer, false, 100), answer)
  assert.equal(takeNewTabNavigation('/customers/7', 110), false)
  noteNewTabNavigation(answer, true, 100)
  assert.equal(takeNewTabNavigation('/orders', 110), false, 'another route')
  assert.equal(takeNewTabNavigation('customers/7', 110), true, 'leading slash is the same route')
  assert.equal(takeNewTabNavigation('/customers/7', 120), false, 'consumed')
  noteNewTabNavigation({ commands: [{ type: 'NavigateTo', data: 'https://example.com' }] }, true, 100)
  assert.equal(takeNewTabNavigation('https://example.com', 110), false, 'a whole URL opens in a tab anyway')
  noteNewTabNavigation(answer, true, 100)
  assert.equal(takeNewTabNavigation('/customers/7', 100 + 61000), false, 'expired')
})
test('navigationOpensNewTab: a request by its answer\'s intent, else (and a menu pick) by the last click', () => {
  noteNewTabNavigation({ commands: [{ type: 'NavigateTo', data: '/a' }] }, true)
  assert.equal(navigationOpensNewTab('/a', true), true)
  assert.equal(navigationOpensNewTab('/a', true), false)
  noteClickForTest(true)
  assert.equal(navigationOpensNewTab('/b', false), true)
  assert.equal(navigationOpensNewTab('', false), false)
})
test('openedInNewTab: opens the route\'s URL, puts the menu selection back; never a group, never unasked', () => {
  setMount('/shell')
  const opened = []
  const win = { open: (...a) => opened.push(a) }
  const later = []
  const vars = { mateuSelectedNavId: '/probe', mateuHomeRoute: '/probe', mateuMenuTree: [{ id: '/reports', hasChildren: true, children: [{ id: '/reports/monthly' }] }] }
  assert.equal(openedInNewTab('/page', false, vars, win, (fn) => later.push(fn)), false, 'no new-tab click')
  noteClickForTest(true)
  assert.equal(openedInNewTab('/reports', false, vars, win, (fn) => later.push(fn)), false, 'a group only expands')
  assert.equal(openedInNewTab('/reports/monthly', false, vars, win, (fn) => later.push(fn)), true)
  assert.deepEqual(opened, [['/shell/reports/monthly', '_blank', 'noopener']])
  assert.equal(vars.mateuSelectedNavId, '')
  later.forEach((fn) => fn())
  assert.equal(vars.mateuSelectedNavId, '/probe')
  resetNewTabIntent()
  noteNewTabNavigation({ commands: [{ type: 'NavigateTo', data: '/customers/7' }] }, true)
  assert.equal(openedInNewTab('/customers/7', true, vars, win, (fn) => later.push(fn)), true, 'an action\'s answer')
  assert.equal(opened[1][0], '/shell/customers/7')
})
test('leaving the mount (another @UI) after a new-tab request opens it in a tab, else in place', () => {
  setMount('/console')
  const opened = []; const assigned = []
  const win = { open: (...a) => opened.push(a), location: { assign: (p) => assigned.push(p) } }
  const reg = { shell: { remoteRoutes: [] }, contexts: {} }
  assert.equal(leftMountFor({ route: '/other-ui/x' }, reg, win), true)
  assert.deepEqual([opened.length, assigned], [0, ['/other-ui/x']])
  noteNewTabNavigation({ commands: [{ type: 'NavigateTo', data: '/other-ui/x' }] }, true)
  assert.equal(leftMountFor({ route: '/other-ui/x' }, reg, win), true)
  assert.deepEqual(opened, [['/other-ui/x', '_blank', 'noopener']])
  assert.equal(assigned.length, 1)
})

// ── URLs ────────────────────────────────────────────────────────────────────────────────────────
test('appHrefOfRoute: the address bar\'s URL — under the mount (home = the mount), or #route', () => {
  setMount('/shell')
  assert.equal(appHrefOfRoute('/page'), '/shell/page')
  assert.equal(appHrefOfRoute('reports/monthly'), '/shell/reports/monthly')
  assert.equal(appHrefOfRoute('/home', '/home'), urlOfRootHref())
  assert.equal(appHrefOfRoute('/customers?status=OPEN'), '/shell/customers?status=OPEN')
  setMount(null)
  assert.equal(appHrefOfRoute('/page'), '#/page')
  assert.equal(appHrefOfRoute('page'), '#/page')
})
function urlOfRootHref() {
  const h = appHrefOfRoute('')
  assert.ok(h === '/shell' || h === '/shell/', h)
  return h
}
test('menuHrefOf: a route entry → its URL; a rule leaf, nothing; a whole URL only when http(s)', () => {
  setMount('/shell')
  assert.equal(menuHrefOf('/page'), '/shell/page')
  assert.equal(menuHrefOf('/reports/monthly'), '/shell/reports/monthly')
  assert.equal(menuHrefOf(MENU_RULE_PREFIX + 'Ping'), '')
  assert.equal(menuHrefOf(''), '')
  assert.equal(menuHrefOf('null'), '')
  assert.equal(menuHrefOf('https://docs.example.com'), 'https://docs.example.com')
  assert.equal(menuHrefOf('javascript:alert(1)'), '')
})
test('the in-content link rule is the shared one: only a plain click is the app\'s', () => {
  const anchor = { getAttribute: (k) => (k === 'href' ? '/customers/5' : null) }
  const location = { href: 'http://h/x', origin: 'http://h', pathname: '/x', search: '' }
  assert.equal(inAppRouteOfLink(anchor, { button: 0 }, location), '/customers/5')
  for (const e of corpus.cases.filter((c) => c.link === 'browser')) assert.equal(inAppRouteOfLink(anchor, e.event, location), null, e.name)
})

// ── the listing's rows ──────────────────────────────────────────────────────────────────────────
test('a row with a rowRoute links to that route; a navigable top-level listing to route/id (the crud\'s view)', () => {
  setMount('/shell')
  const viaRoute = rowHrefResolverOf({ state: {} }, { rowRoute: '/customers/${row.id}' }, false)
  assert.equal(viaRoute({ id: 'A 1' }), '/shell/customers/A%201')
  assert.equal(viaRoute({ id: 7, viewable: false }), '', 'a group node of a tree does not open')
  const view = rowHrefResolverOf({ state: { idFieldForRow: 'id' }, outbound: { route: '/customers' } }, {}, true)
  assert.equal(view({ id: 'a/b' }), '/shell/customers/a%2Fb')
  assert.equal(view({ id: null }), '')
  assert.equal(rowHrefResolverOf({ state: {}, outbound: { route: '/customers' } }, {}, true)({ id: 1 }), '', 'no id field at all')
  // no idFieldForRow (the server no longer sends it): the identifier column, else the `id` column
  const books = { columns: [{ metadata: { id: 'id', actionId: 'view' } }, { metadata: { id: 'title' } }] }
  assert.equal(rowHrefResolverOf({ state: {}, outbound: { route: '/capability-books' } }, books, true)({ id: 'B-01', title: 'Book 01' }), '/shell/capability-books/B-01')
  const coded = { columns: [{ metadata: { id: 'name', actionId: 'view' } }, { metadata: { id: 'code', identifier: true } }] }
  assert.equal(rowHrefResolverOf({ state: {}, outbound: { route: '/c' } }, coded, true)({ code: 'X 1', name: 'n' }), '/shell/c/X%201')
  // a listing embedded in a page, or a CRUD that edits in a drawer: no record page
  assert.equal(rowHrefResolverOf({ state: { _embeddedMediator: true }, outbound: { route: '/c' } }, books, true)({ id: 1 }), '')
  assert.equal(rowHrefResolverOf({ state: {}, outbound: { route: '/c/_embeddedMediator' } }, books, true)({ id: 1 }), '')
  const drawerTree = { type: 'ServerSide', id: 's', triggers: [{ type: 'OnCustomEvent', eventName: 'mateu-crud:saved-in-drawer', actionId: 'search' }], children: [] }
  assert.equal(rowHrefResolverOf({ state: {}, outbound: { route: '/c' }, tree: drawerTree }, books, true)({ id: 1 }), '')
  assert.equal(rowHrefResolverOf({ state: { idFieldForRow: 'id' }, outbound: { route: '/c' } }, {}, false)({ id: 1 }), '', 'not navigable')
  assert.equal(rowHrefResolverOf({ state: { idFieldForRow: 'id' }, outbound: { route: '/c', windowless: true } }, {}, true)({ id: 1 }), '', 'a list in a tab / micro frontend')
})
test('the primary column becomes the row link (field, sort key and width kept); no href, no link column', () => {
  const columns = [{ field: '_select' }, { field: 'name', id: 'name' }, { field: 'city', id: 'city' }]
  const tableColumns = [{ id: '_select' }, { id: 'name' }, { id: 'city' }]
  const rows = withRowHrefs([{ _rowNumber: 0, name: 'Ana', city: 'Palma' }, { _group: true }], () => '#/c/0', columns, tableColumns)
  assert.deepEqual(columns[1], { field: 'name', id: 'name', template: 'cellRowLink' })
  assert.equal(columns[2].template, undefined)
  assert.equal(rows[0].__rowHref, '#/c/0')
  assert.equal(rows[0].__rowLinkColumn, 'name')
  assert.equal(rows[1]._group, true)
  const plain = [{ field: 'name', id: 'name' }]
  withRowHrefs([{ name: 'x' }], () => '', plain, [{ id: 'name' }])
  assert.equal(plain[0].template, undefined)
  // a clipped / UUID / primary cell keeps its template and draws the link itself on that column
  for (const template of ['cellClip', 'cellUuid', 'cellPrimary']) {
    const cols = [{ field: 'n__x', id: 'n', template }]
    const out = withRowHrefs([{ n__x: {} }], () => '/x', cols, [{ id: 'n' }])
    assert.deepEqual([cols[0].template, cols[0].field, out[0].__rowLinkColumn], [template, 'n__x', 'n'])
  }
  // a status badge first: no link column (Ctrl/⌘ on the row still opens the record: mateuRowClicked)
  const badge = [{ field: 's', id: 's', template: 'cellStatusBadge' }]
  assert.equal(withRowHrefs([{ s: {} }], () => '/x', badge, [{ id: 's' }])[0].__rowLinkColumn, undefined)
})
test('a navigable CRUD listing on screen draws its rows as links to route/id', () => {
  setMount('/app')
  const ctx = {
    state: { idFieldForRow: 'id' },
    outbound: { route: '/customers' },
    tree: { type: 'ServerSide', id: 'p', metadata: { type: 'Page' }, children: [{ id: 'crud', type: 'ClientSide', metadata: { type: 'Crud',
      columns: [{ metadata: { id: 'name', label: 'Name', actionId: 'view', dataType: 'string' } }, { metadata: { id: 'city', label: 'City', dataType: 'string' } }] } }] },
    data: { crud: { page: { content: [{ id: 'c1', name: 'Ana', city: 'Palma', _rowNumber: 0 }], totalElements: 1, pageSize: 10, pageNumber: 0 } } },
  }
  const listing = listingOf(ctx)
  assert.ok(listing, 'a listing')
  assert.equal(listing.navigable, true)
  const row = listing.rows.find((r) => r && r._rowNumber === 0)
  assert.equal(row.__rowHref, '/app/customers/c1')
  const link = listing.columns.find((c) => c.template === 'cellRowLink')
  assert.ok(link, 'a link column')
  assert.deepEqual([link.id, link.field, row.__rowLinkColumn], ['name', 'name', 'name'])
  void HOST_ID
})
test('a plain click on the row link is the row\'s click (the row action opens the record)', () => {
  const { el } = makeDom()
  const link = el('a', { class: ROW_LINK_CLASS, href: '/x' })
  const row = el('tr', {}, el('td', {}, link))
  assert.equal(rowActionIsRows(link, null), true)
  const other = el('a', { href: '/y' })
  row.appendChild(el('td', {}, other))
  assert.equal(rowActionIsRows(other, null), false, 'another link in the row keeps its own click')
})

// ── the DOM wiring ──────────────────────────────────────────────────────────────────────────────
function wired() {
  const dom = makeDom()
  const opened = []
  const win = { open: (...a) => opened.push(a) }
  installNavLinkGuard(dom.doc, win)
  return { ...dom, opened }
}
test('a menu entry anchor: a plain click is prevented and reaches its handler; Ctrl/⌘/Shift/middle never do', () => {
  const { doc, el, fire } = wired()
  const nav = el('nav', {}, el('a', { 'data-mateu-nav': '', href: '/shell/page', 'data-route': '/page', id: 'page' }, ))
  doc.body.appendChild(nav)
  const a = doc.getElementById('page')
  let handled = 0
  a.addEventListener('click', () => handled++)
  nav.addEventListener('click', () => handled++) // a component above it (the navigation list, the table)
  const plain = fire(a, 'click', { button: 0 })
  assert.equal(plain.defaultPrevented, true)
  assert.equal(handled, 2)
  for (const init of [{ button: 0, ctrlKey: true }, { button: 0, metaKey: true }, { button: 0, shiftKey: true }]) {
    const ev = fire(a, 'click', init)
    assert.equal(ev.defaultPrevented, false, JSON.stringify(init) + ': the browser follows the href')
  }
  assert.equal(handled, 2, 'neither the anchor\'s handler nor the component heard a modified click')
  assert.equal(navigationWantsNewTab(), false, 'Shift is a window, not a tab')
  fire(a, 'click', { button: 0, ctrlKey: true })
  assert.equal(navigationWantsNewTab(), true, 'the tracker still saw the Ctrl-click')
  const middle = fire(a, 'auxclick', { button: 1 })
  assert.equal(middle.defaultPrevented, false, 'a middle click on a link is the browser\'s')
})
test('an anchor that is no app navigation (no data-mateu-nav, or JET\'s #) is left alone', () => {
  const { doc, el, fire } = wired()
  const a = el('a', { href: '/elsewhere' })
  const hash = el('a', { 'data-mateu-nav': '', href: '#' })
  doc.body.appendChild(a); doc.body.appendChild(hash)
  assert.equal(navLinkOf(new FakeEvent('click', { path: [a] })), null)
  assert.equal(fire(a, 'click', { button: 0 }).defaultPrevented, false)
  let heard = 0
  doc.body.addEventListener('click', () => heard++)
  fire(hash, 'click', { button: 0, ctrlKey: true })
  assert.equal(heard, 1)
})
test('a listing row: Ctrl/⌘-click or a middle click outside its controls opens its link; a control keeps it', () => {
  const { doc, el, fire, opened } = wired()
  const table = el('oj-table', { 'data-selection-mode': 'none' })
  const cell = el('td', { text: 'Palma' })
  const button = el('button', { text: 'Delete' })
  const row = el('tr', {}, el('td', {}, el('a', { class: ROW_LINK_CLASS, 'data-mateu-nav': '', href: '/app/customers/c1' })), cell, el('td', {}, button))
  table.appendChild(row)
  doc.body.appendChild(table)
  let tableHeard = 0
  table.addEventListener('click', () => tableHeard++)
  const ctrl = fire(cell, 'click', { button: 0, ctrlKey: true })
  assert.deepEqual(opened, [['/app/customers/c1', '_blank', 'noopener']])
  assert.equal(ctrl.defaultPrevented, true)
  assert.equal(tableHeard, 0, 'the table did not toggle the row')
  fire(cell, 'auxclick', { button: 1 })
  assert.equal(opened.length, 2)
  fire(cell, 'click', { button: 0 })
  assert.equal(tableHeard, 1, 'a plain click is the row\'s')
  fire(button, 'click', { button: 0, ctrlKey: true })
  assert.equal(opened.length, 2, 'Ctrl-click on a control of the row is that control\'s')
  table.setAttribute('data-selection-mode', 'multiple')
  assert.equal(rowLinkOf(cell), null, 'a table you pick several rows on keeps Ctrl-click for its selection')
})
test('a middle click on an action control runs it with the new-tab intent; on a disabled one, nothing', () => {
  const { doc, el, fire } = wired()
  const inner = el('button', { text: 'Open' })
  const control = el('oj-button', { 'data-action-id': 'open' }, inner)
  const disabled = el('oj-button', { 'data-action-id': 'x', disabled: '' }, el('button', { text: 'X' }))
  const option = el('oj-option', { value: '/reports/monthly' }, el('a', { href: '#' }, el('span', { text: 'Monthly' })))
  doc.body.appendChild(control); doc.body.appendChild(disabled); doc.body.appendChild(option)
  const runs = []
  inner.addEventListener('click', () => runs.push(['open', navigationWantsNewTab()]))
  option.addEventListener('click', () => runs.push(['monthly', navigationWantsNewTab()]))
  const ev = fire(inner, 'auxclick', { button: 1 })
  assert.equal(ev.defaultPrevented, true)
  fire(disabled.children[0], 'auxclick', { button: 1 })
  const jetHash = fire(option.querySelector('span'), 'auxclick', { button: 1 })
  assert.equal(jetHash.defaultPrevented, true, 'JET\'s href="#" is not a tab of this same page')
  assert.deepEqual(runs, [['open', true], ['monthly', true]])
})
test('installNavLinkGuard installs once', () => {
  const dom = makeDom()
  let n = 0
  const doc = { addEventListener: () => n++ }
  installNavLinkGuard(doc)
  installNavLinkGuard(doc)
  void dom
  assert.equal(n, 5, 'tracker (click, auxclick, keydown) + guard (click, auxclick)')
})

// ── the templates draw real anchors ─────────────────────────────────────────────────────────────
test('the shell\'s menus draw each navigating entry as a real link (every variant)', () => {
  const shell = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'pages', 'shell-page.html'), 'utf8')
  const links = shell.match(/<a [^>]*data-mateu-nav[^>]*>/g) || []
  assert.ok(links.length >= 6, 'subheader, header bar, sections list, navigator (3 levels): ' + links.length)
  for (const a of links) assert.match(a, /:href="\[\[ \$functions\.menuHrefOf\(\$current\.data\.id, \$application\.variables\.mateuHomeRoute\)/)
  assert.equal((shell.match(/oj-navigationlist-nofollow-link/g) || []).length >= 2, true, 'both navigation lists select instead of following')
  assert.match(shell, /<a data-nav-item data-mateu-nav[\s\S]*?on-click="\[\[ \$listeners\.topbarNavClicked \]\]"/)
  const js = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'pages', 'shell-page.js'), 'utf8')
  assert.match(js, /menuHrefOf\(id, home\) \{ return bridge\.menuHrefOf\(id, home\); \}/)
  const listing = readFileSync(join(here, 'templates', 'listing-body.html'), 'utf8')
  assert.match(listing, /<template slot="cellRowLink">[\s\S]*?<a class="mateu-row-link" data-mateu-nav :href="\[\[ \$current\.row\.__rowHref \]\]"/)
  for (const slot of ['cellUuid', 'cellClip', 'cellPrimary']) {
    assert.match(listing, new RegExp('<template slot="' + slot + '">[\\s\\S]*?\\$current\\.row\\.__rowLinkColumn === \\$current\\.columnKey[\\s\\S]*?<a class="mateu-row-link" data-mateu-nav'), slot)
  }
})
test('the shell boot installs the guard; onMateuNavigate honours the intent', () => {
  const boot = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'pages', 'shell-page-chains', 'loadMateuShell.js'), 'utf8')
  assert.match(boot, /bridge\.installNavLinkGuard\(\)/)
  const nav = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'pages', 'shell-page-chains', 'onMateuNavigate.js'), 'utf8')
  assert.match(nav, /if \(!fromUrl && !liveState && !target\.same && bridge\.openedInNewTab\(target\.full, requested, \$application\.variables\)\) return;/)
  const row = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'flows', 'main', 'pages', 'main-start-page-chains', 'mateuRowClicked.js'), 'utf8')
  assert.match(row, /bridge\.openInNewTab\(row\.__rowHref\)/)
})

console.log(`test-newtab: ${passed} passed`)
