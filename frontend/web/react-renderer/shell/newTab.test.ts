import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  answerNavigates, appHref, identifierFieldOf, appLinkProps, armNewTabNavigation, carryNewTabIntent, crudViewHref, followNavigation,
  linkHref, menuEntryHref, navigationOpensNewTab, noteClickForTest, routeButtonAuxClick,
  resetNewTabIntent, resetNewTabNavigation, rowHrefAt, rowHrefOnPath, rowNewTabHandlers, rowPressHref, ROW_LINK_ATTRIBUTE, setRouteBase,
  withNewTabIntent, ARMED_NAVIGATION_MS,
} from './newTab.ts'

// "Open in a new tab" on the React renderers: the hrefs every navigation draws, the click rule of
// every kit (shell/newTab.ts), the listing rows, the middle click on actions and the per-request
// intent an action's NavigateTo reads.

const opened: string[] = []
const g = globalThis as unknown as { window?: unknown }
beforeEach(() => {
  opened.length = 0
  g.window = { open: (url: string, target: string, features: string) => { opened.push(`${url} ${target} ${features}`) } }
  setRouteBase('')
  resetNewTabIntent()
  resetNewTabNavigation()
})

// ── hrefs ──

test('an app route is written under the page mount, as the shell pushes it', () => {
  assert.equal(appHref('orders/5'), '/orders/5')
  setRouteBase('/crm')
  assert.equal(appHref('orders/5'), '/crm/orders/5')
  assert.equal(appHref('/orders'), '/crm/orders')
  assert.equal(appHref(''), '/crm/')
  // a route the server already spells with the mount is where it says
  assert.equal(appHref('/crm/orders'), '/crm/orders')
})

test('a wire link: a route of the app under the mount, a whole http(s) URL as it is, nothing else', () => {
  setRouteBase('/shell')
  assert.equal(linkHref('page'), '/shell/page')
  assert.equal(linkHref('/orders/5'), '/shell/orders/5')
  assert.equal(linkHref('https://example.com/x'), 'https://example.com/x')
  assert.equal(linkHref('javascript:alert(1)'), undefined)
  assert.equal(linkHref('mailto:a@b.c'), undefined)
  assert.equal(linkHref('//evil.example'), undefined)
  assert.equal(linkHref('#top'), undefined)
  assert.equal(linkHref(''), undefined)
  assert.equal(linkHref(undefined), undefined)
})

test('a menu entry that navigates links to its route; an action, disabled or route-less entry does not', () => {
  setRouteBase('/shell')
  assert.equal(menuEntryHref({ route: '/shell/page' }), '/shell/page')
  assert.equal(menuEntryHref({ route: 'page' }), '/shell/page')
  assert.equal(menuEntryHref({ route: '', actionId: 'logout' }), undefined)
  assert.equal(menuEntryHref({ route: 'page', disabled: true }), undefined)
  assert.equal(menuEntryHref({ separator: true }), undefined)
  assert.equal(menuEntryHref({}), undefined)
  // an entry with both a route and an action navigates (useMenuActivation's rule)
  assert.equal(menuEntryHref({ route: 'page', actionId: 'x' }), '/shell/page')
})

test('a row press links to its route or whole URL, never to an action', () => {
  setRouteBase('/app')
  assert.equal(rowPressHref({ kind: 'route', route: 'people/7' }), '/app/people/7')
  assert.equal(rowPressHref({ kind: 'url', url: 'https://example.com/7' }), 'https://example.com/7')
  assert.equal(rowPressHref({ kind: 'url', url: 'ftp://example.com/7' }), undefined)
  assert.equal(rowPressHref({ kind: 'action', actionId: 'view' }), undefined)
  assert.equal(rowPressHref(undefined), undefined)
})

test("a CRUD row's view lands on the listing's route + '/' + the row's id (CrudNavigationAdjuster)", () => {
  setRouteBase('/admin')
  const st = { idFieldForRow: 'id' }
  assert.equal(crudViewHref('/orders', st, { id: 5 }), '/admin/orders/5')
  assert.equal(crudViewHref('/orders/', { idFieldForRow: 'code' }, { code: 'A/B 1' }), '/admin/orders/A%2FB%201')
  assert.equal(crudViewHref('/orders?page=2', st, { id: 'x' }), '/admin/orders/x')
  assert.equal(crudViewHref('/orders', st, { id: '' }), undefined)
  assert.equal(crudViewHref('/orders', st, { name: 'no id' }), undefined)
  assert.equal(crudViewHref('/orders', {}, { id: 5 }), undefined)
  assert.equal(crudViewHref('/orders', st, { id: { nested: true } }), undefined)
  assert.equal(crudViewHref('/orders', st, { id: 5, viewable: false }), undefined)
})

test('with no idFieldForRow in the state, the id field is the identifier column, else the `id` column', () => {
  assert.equal(identifierFieldOf([{ id: 'name' }, { id: 'code', identifier: true }, { id: 'id' }]), 'code')
  assert.equal(identifierFieldOf([{ metadata: { id: 'isbn', identifier: true } }]), 'isbn')
  assert.equal(identifierFieldOf([{ id: 'title' }, { id: 'id' }]), 'id')
  assert.equal(identifierFieldOf([{ id: 'title' }, null]), undefined)
  // sample1's /capability-books: the 'id' column carries actionId 'view', the state no idFieldForRow
  assert.equal(crudViewHref('/capability-books', {}, { id: 'B-01' }, { idField: identifierFieldOf([{ id: 'id' }, { id: 'title' }]) }), '/capability-books/B-01')
  assert.equal(crudViewHref('/capability-books', { idFieldForRow: 'code' }, { id: 'B-01', code: 'C' }, { idField: 'id' }), '/capability-books/C')
})

test('no record link for a CRUD that edits in a drawer or an embedded listing (libs/mateu recordLink.ts)', () => {
  const st = { idFieldForRow: 'id' }
  assert.equal(crudViewHref('/orders', st, { id: 5 }, { triggers: [{ eventName: 'mateu-crud:saved-in-drawer' }] }), undefined)
  assert.equal(crudViewHref('/orders', { ...st, _embeddedMediator: true }, { id: 5 }), undefined)
  assert.equal(crudViewHref('/orders', st, { id: 5 }, { route: '/x/_embeddedMediator/y' }), undefined)
  assert.equal(crudViewHref('/orders', st, { id: 5 }, { triggers: [{ eventName: 'other' }], route: '/orders' }), '/orders/5')
})

// ── the click rule ──

const anchor = { closest: (s: string) => (s === 'a[href]' ? anchor : null) }
const button = { closest: () => null }
function click(extra: Record<string, unknown>) {
  const e = { type: 'click', button: 0, prevented: false, preventDefault() { e.prevented = true }, ...extra }
  return e
}

test('a plain click on an app link navigates in place; a modified one on the anchor is the browser\'s', () => {
  let n = 0
  const plain = click({ currentTarget: anchor })
  assert.equal(followNavigation(plain, '/x', () => n++), 'app')
  assert.equal(plain.prevented, true)
  const ctrl = click({ currentTarget: anchor, ctrlKey: true })
  assert.equal(followNavigation(ctrl, '/x', () => n++), 'browser')
  assert.equal(ctrl.prevented, false)
  assert.equal(n, 1)
  assert.deepEqual(opened, [])
})

test('a kit that prevented the anchor\'s default: the new tab is opened here', () => {
  const e = click({ currentTarget: anchor, metaKey: true, defaultPrevented: true })
  assert.equal(followNavigation(e, '/x', () => assert.fail('navigated')), 'newTab')
  assert.deepEqual(opened, ['/x _blank noopener'])
})

test('a control that cannot be an anchor opens the href in a new tab on Ctrl/⌘ or Shift, nothing on Alt or the right button', () => {
  assert.equal(followNavigation(click({ currentTarget: button, ctrlKey: true }), '/a', () => assert.fail()), 'newTab')
  assert.equal(followNavigation(click({ currentTarget: button, shiftKey: true }), '/b', () => assert.fail()), 'newTab')
  assert.equal(followNavigation(click({ currentTarget: button, altKey: true }), '/c', () => assert.fail()), 'browser')
  assert.equal(followNavigation(click({ currentTarget: button, button: 2 }), '/d', () => assert.fail()), 'browser')
  assert.deepEqual(opened, ['/a _blank noopener', '/b _blank noopener'])
})

test('a UI5 custom event: the modifiers in its detail, its own anchor marked by the kit', () => {
  let n = 0
  const custom = (detail: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ type: 'click', detail, preventDefault() {}, ...extra })
  assert.equal(followNavigation(custom({ ctrlKey: false }), '/x', () => n++), 'app')
  assert.equal(followNavigation(custom({ ctrlKey: true }, { mateuAnchor: true }), '/x', () => n++), 'browser')
  assert.equal(followNavigation(custom({ metaKey: true }), '/y', () => n++), 'newTab')
  assert.equal(n, 1)
  assert.deepEqual(opened, ['/y _blank noopener'])
})

test('an event with no modifiers of its own (a ui5 tab-select) follows the click that caused it', () => {
  let n = 0
  const select = { type: 'tab-select', detail: { tabIndex: 1 }, preventDefault() {} }
  assert.equal(followNavigation(select, '/t', () => n++), 'app')
  noteClickForTest(true)
  assert.equal(followNavigation(select, '/t', () => n++), 'newTab')
  assert.equal(n, 1)
})

test('a key press always navigates in the app; no href: every click navigates (an action entry)', () => {
  let n = 0
  noteClickForTest(true)
  assert.equal(followNavigation({ type: 'keydown', preventDefault() {} }, '/k', () => n++), 'app')
  assert.equal(followNavigation(click({ currentTarget: button, ctrlKey: true }), undefined, () => n++), 'app')
  assert.equal(followNavigation(undefined, '/z', () => n++), 'app')
  assert.equal(n, 3)
})

test('appLinkProps: the href (or # when none) and the click rule', () => {
  let n = 0
  const p = appLinkProps('/q', () => n++)
  assert.equal(p.href, '/q')
  p.onClick(click({ currentTarget: anchor }))
  assert.equal(n, 1)
  assert.equal(appLinkProps(undefined, () => {}).href, '#')
})

// ── listing rows ──

type Fake = { tag: string; attrs?: Record<string, string>; parent?: Fake; children?: Fake[] }
const matches = (el: Fake, selector: string): boolean => selector.split(',').map((s) => s.trim()).some((s) => {
  const not = /^(.*):not\((.*)\)$/.exec(s)
  if (not) return matches(el, not[1]) && !matches(el, not[2])
  if (s === el.tag) return true
  const attr = /^\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(s)
  if (attr) return el.attrs?.[attr[1]] !== undefined && (attr[2] === undefined || el.attrs?.[attr[1]] === attr[2])
  const tagAttr = /^([a-z0-9-]+)\[([a-z-]+)\]$/.exec(s)
  if (tagAttr) return el.tag === tagAttr[1] && el.attrs?.[tagAttr[2]] !== undefined
  return false
})
const all = (el: Fake): Fake[] => [el, ...(el.children ?? []).flatMap(all)]
function dom(el: Fake): Fake & { closest: (s: string) => unknown; querySelector: (s: string) => unknown; getAttribute: (n: string) => string | null; matches: (s: string) => boolean } {
  const wrapped = el as never as ReturnType<typeof dom>
  wrapped.closest = (s) => { for (let x: Fake | undefined = el; x; x = x.parent) if (matches(x, s)) return dom(x); return null }
  wrapped.querySelector = (s) => { const hit = all(el).slice(1).find((x) => matches(x, s)); return hit ? dom(hit) : null }
  wrapped.getAttribute = (n) => el.attrs?.[n] ?? null
  wrapped.matches = (s) => matches(el, s)
  return wrapped
}
function row(): { tr: Fake; cell: Fake; link: Fake; checkbox: Fake } {
  const tr: Fake = { tag: 'tr', children: [] }
  const td1: Fake = { tag: 'td', parent: tr, children: [] }
  const link: Fake = { tag: 'a', parent: td1, attrs: { href: '/app/orders/5', [ROW_LINK_ATTRIBUTE]: '/app/orders/5' } }
  td1.children = [link]
  const cell: Fake = { tag: 'td', parent: tr }
  const td0: Fake = { tag: 'td', parent: tr, children: [] }
  const checkbox: Fake = { tag: 'input', parent: td0 }
  td0.children = [checkbox]
  tr.children = [td0, td1, cell]
  return { tr, cell, link, checkbox }
}

test('a click on a navigable row off its controls finds the row\'s href; on a control or a plain row, none', () => {
  const r = row()
  assert.equal(rowHrefAt(dom(r.cell)), '/app/orders/5')
  assert.equal(rowHrefAt(dom(r.link)), undefined)
  assert.equal(rowHrefAt(dom(r.checkbox)), undefined)
  const plainRow: Fake = { tag: 'tr', children: [] }
  const plainCell: Fake = { tag: 'td', parent: plainRow }
  plainRow.children = [plainCell]
  assert.equal(rowHrefAt(dom(plainCell)), undefined)
  assert.equal(rowHrefAt(null), undefined)
})

test('Ctrl/⌘- and middle click on a row open its href in a new tab, before the table hears it; a plain click is the table\'s', () => {
  const r = row()
  const handlers = rowNewTabHandlers()
  const ev = (extra: Record<string, unknown>) => {
    const e = { button: 0, target: dom(r.cell), stopped: false, prevented: false, preventDefault() { e.prevented = true }, stopPropagation() { e.stopped = true }, ...extra }
    return e
  }
  const plain = ev({})
  handlers.onClickCapture(plain)
  assert.equal(plain.stopped, false)
  const ctrl = ev({ ctrlKey: true })
  handlers.onClickCapture(ctrl)
  assert.equal(ctrl.stopped, true)
  const middle = ev({ button: 1 })
  handlers.onAuxClick(middle)
  assert.equal(middle.prevented, true)
  const onLink = ev({ ctrlKey: true, target: dom(r.link) })
  handlers.onClickCapture(onLink)
  assert.equal(onLink.stopped, false, 'the anchor itself: the browser opens it')
  assert.deepEqual(opened, ['/app/orders/5 _blank noopener', '/app/orders/5 _blank noopener'])
})

test('through the composed path: a control inside a row\'s shadow DOM is still a control', () => {
  const r = row()
  const shadowBox: Fake = { tag: 'ui5-checkbox' }
  assert.equal(rowHrefOnPath([dom(shadowBox), dom(r.tr)]), undefined)
  assert.equal(rowHrefOnPath([dom({ tag: 'div' }), dom(r.cell), dom(r.tr)]), '/app/orders/5')
  assert.equal(rowHrefOnPath([{}, 'text']), undefined)
})

// ── actions ──

test('a middle click on a route button replays a click with the new-tab intent; any other button is not wired', () => {
  let clicked = 0
  let prevented = false
  const target = { click: () => { clicked++; assert.equal(navigationOpensNewTab(), true) }, getAttribute: () => null }
  routeButtonAuxClick({ button: 1, defaultPrevented: false, currentTarget: target, preventDefault: () => { prevented = true } })
  assert.equal(clicked, 1)
  assert.equal(prevented, true)
  // not the middle button, or already handled: nothing
  routeButtonAuxClick({ button: 2, defaultPrevented: false, currentTarget: target, preventDefault: () => {} })
  routeButtonAuxClick({ button: 1, defaultPrevented: true, currentTarget: target, preventDefault: () => {} })
  assert.equal(clicked, 1)
  // a disabled one: nothing
  routeButtonAuxClick({ button: 1, defaultPrevented: false, currentTarget: { ...target, disabled: true }, preventDefault: () => {} })
  assert.equal(clicked, 1)
})

test('an answer navigates when it holds a NavigateTo', () => {
  assert.equal(answerNavigates({ commands: [{ type: 'SetWindowTitle' }, { type: 'NavigateTo', data: '/x' }] }), true)
  assert.equal(answerNavigates({ commands: [{ type: 'SetWindowTitle' }] }), false)
  assert.equal(answerNavigates(null), false)
})

test("an action sent by a new-tab click arms the shell's next navigation when its answer navigates", async () => {
  const api = { runAction: async (_p: unknown) => ({ commands: [{ type: 'NavigateTo', data: '/orders/9' }] }) }
  carryNewTabIntent(api as never)
  carryNewTabIntent(api as never) // wrapped once
  noteClickForTest(true)
  await api.runAction({ actionId: 'save' })
  noteClickForTest(false)
  assert.equal(navigationOpensNewTab(), true, 'the NavigateTo of that answer opens a new tab')
  assert.equal(navigationOpensNewTab(), false, 'spent: the next navigation is in place')
})

test('a plain click, a background request or an answer with no NavigateTo arms nothing', async () => {
  const answers: unknown[] = [{ commands: [{ type: 'NavigateTo', data: '/a' }] }, { commands: [] }]
  let i = 0
  const api = { runAction: async (_p: unknown) => answers[i++ % 2] }
  carryNewTabIntent(api as never)
  noteClickForTest(false)
  await api.runAction({})
  assert.equal(navigationOpensNewTab(), false)
  noteClickForTest(true)
  await api.runAction({})
  noteClickForTest(false)
  assert.equal(navigationOpensNewTab(), false)
  noteClickForTest(true)
  i = 0
  await api.runAction({ background: true })
  noteClickForTest(false)
  assert.equal(navigationOpensNewTab(), false)
})

test('a streamed answer (a long task) arms too', async () => {
  const api = {
    runAction: async () => null,
    runActionStream: async (_p: unknown, onIncrement: (x: unknown) => void) => { onIncrement({ commands: [{ type: 'NavigateTo', data: '/done' }] }) },
  }
  carryNewTabIntent(api as never)
  noteClickForTest(true)
  const seen: unknown[] = []
  await api.runActionStream({}, (x) => seen.push(x))
  noteClickForTest(false)
  assert.equal(seen.length, 1)
  assert.equal(navigationOpensNewTab(), true)
})

test('an arm expires; withNewTabIntent decides a navigation inside it', () => {
  armNewTabNavigation(0)
  assert.equal(navigationOpensNewTab(ARMED_NAVIGATION_MS + 1), false)
  assert.equal(withNewTabIntent(true, () => navigationOpensNewTab()), true)
  noteClickForTest(true)
  assert.equal(withNewTabIntent(false, () => navigationOpensNewTab()), false)
})
