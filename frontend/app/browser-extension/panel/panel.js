import { labelOf, matchTree, NOT_SEEN } from '../core/match.js'
import { matchesFilter, toCopy } from '../core/requests.js'
import { copyText, h, jsonTree } from './dom.js'

const $ = (id) => document.getElementById(id)
const EARLIER = 'Requests made before the developer tools were opened are not visible.'

let recorder
let visible = false
let view = 'components'

let page = null // what the page agent read: {roots, isMateu}, {error} when it could not
let pageText = ''
let drawnVersion = -1
let matches = new Map()
let rows = [] // the tree rows on screen
let selected = null // handle
const closed = new Set()
let picking = false

let action = null // seq of the selected request

// ── starting and stopping ────────────────────────────────────────────────────────────────────────

function attach() {
  if (recorder === window.mateuRecorder) return
  recorder = window.mateuRecorder
  recorder.addEventListener('change', () => { if (visible) { drawActions(); void readPage() } })
  const { panels } = recorder.api.devtools
  setTheme(panels.themeName)
  panels.onThemeChanged?.addListener?.(setTheme)
  panels.setThemeChangeHandler?.(setTheme)
  panels.elements?.onSelectionChanged?.addListener?.(() => { if (visible) void takeElementsSelection() })
}

const setTheme = (name) => { document.documentElement.dataset.theme = name === 'dark' ? 'dark' : 'light' }

function shown() {
  attach()
  visible = true
  drawActions()
  drawComponent()
  void readPage().then(() => selected === null && takeElementsSelection())
}

window.addEventListener('mateu-shown', shown)
window.addEventListener('mateu-hidden', () => { visible = false; void stopPicking(); void ask('highlight', null) })
window.addEventListener('pagehide', () => { void ask('bye') })
if (window.mateuRecorder) shown()

const ask = (command, arg) => (recorder ? recorder.page(command, arg).catch(() => null) : Promise.resolve(null))

setInterval(() => { if (visible && view === 'components' && !document.hidden) void readPage() }, 1000)

let reading = false
async function readPage() {
  if (reading || !recorder) return
  reading = true
  try {
    let next
    try { next = await recorder.page('tree') } catch { next = { error: true, roots: [] } }
    const text = JSON.stringify(next)
    if (text === pageText && drawnVersion === recorder.model.version) return
    page = next; pageText = text; drawnVersion = recorder.model.version
    matches = matchTree(page.roots, recorder.model)
    drawTree()
    drawComponent()
  } finally { reading = false }
}

// ── tabs ─────────────────────────────────────────────────────────────────────────────────────────

const tabs = [$('tab-components'), $('tab-actions')]
function openTab(name, focus) {
  view = name
  for (const tab of tabs) {
    const on = tab.id === 'tab-' + name
    tab.setAttribute('aria-selected', String(on))
    tab.tabIndex = on ? 0 : -1
    $(tab.getAttribute('aria-controls')).hidden = !on
    if (on && focus) tab.focus()
  }
  drawNotice()
  if (name === 'components') void readPage(); else { void stopPicking(); void ask('highlight', null) }
}
for (const tab of tabs) {
  tab.addEventListener('click', () => openTab(tab.id.slice(4)))
  tab.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') openTab(view === 'components' ? 'actions' : 'components', true) })
}

let saidTimer
function say(text) {
  $('said').textContent = text
  clearTimeout(saidTimer)
  saidTimer = setTimeout(() => { $('said').textContent = '' }, 2500)
}
const copy = async (value) => say(await copyText(JSON.stringify(value, null, 2)) ? 'Copied' : 'The browser did not allow copying')

$('reload').addEventListener('click', () => void ask('reload'))

function drawNotice() {
  const requests = recorder?.entries.some((e) => !e.page)
  const unseen = view === 'components' && [...matches.values()].some((m) => m.why === NOT_SEEN)
  const text = !page || page.error || !page.isMateu ? ''
    : unseen ? `Some of this page has no JSON here. ${EARLIER}`
    : view === 'actions' && !requests ? EARLIER : ''
  $('notice').hidden = !text
  $('notice-text').textContent = text
}

// ── components ───────────────────────────────────────────────────────────────────────────────────

const shortId = (id) => (/^[0-9a-f]{8}-/.test(id) && id.length === 36 ? id.slice(0, 8) + '…' : id)
const MARKS = { position: 'by position', ambiguous: 'not certain', missing: 'no JSON' }

function drawTree() {
  const tree = $('tree')
  const filter = $('tree-filter').value.trim().toLowerCase()
  rows = []
  let total = 0
  let found = 0
  const visit = (nodes, depth, parent) => {
    let any = false
    for (const node of nodes) {
      total++
      const match = matches.get(node.h)
      const label = match?.json ? labelOf(match.json) : ''
      const hit = !filter || `${node.type || 'view'} ${node.id} ${label}`.toLowerCase().includes(filter)
      if (hit) found++
      const row = { node, match, label, depth, parent, open: filter ? true : !closed.has(node.h) }
      const at = rows.push(row) - 1
      const below = visit(node.children, depth + 1, row)
      if (!row.open) rows.length = at + 1 // closed: counted, not shown
      if (!hit && !below) rows.length = at
      else any = true
    }
    return any
  }
  if (page) visit(page.roots, 0, null)
  $('tree-count').textContent = total ? (filter ? `${found} of ${total}` : `${total} elements`) : ''
  tree.replaceChildren(...rows.map(drawRow))
  if (!rows.length) tree.append(emptyTree(filter))
  tree.toggleAttribute('data-empty', !rows.length)
  markSelected(false)
  drawNotice()
}

function drawRow(row, i) {
  const { node, match, label, depth } = row
  const mark = match && MARKS[match.level]
  return h('div', {
    class: 'row', role: 'treeitem', id: 'row-' + i, 'aria-level': depth + 1, 'data-i': i,
    'aria-expanded': node.children.length ? String(row.open) : undefined, 'aria-selected': 'false',
    style: `padding-left:${6 + depth * 12}px`, title: mark ? match.why : undefined,
  },
  h('span', { class: 'twist', 'aria-hidden': 'true' }, node.children.length ? (row.open ? '▾' : '▸') : ''),
  node.kind === 'view' ? h('span', { class: 'view' }, 'View') : h('span', {}, node.type),
  node.id ? h('span', { class: 'id' }, '#' + shortId(node.id)) : null,
  h('span', { class: 'label' }, label),
  mark ? h('span', { class: 'mark' }, mark) : null)
}

function emptyTree(filter) {
  if (page?.error) return empty('This page cannot be read', 'The browser does not let extensions read its own pages, its store and some others.')
  if (!page) return empty('Reading the page…', '')
  if (filter && page.roots.length) return empty('Nothing found', 'No component of the page has that type, id or text.')
  if (!page.isMateu) return empty('This page is not a Mateu app', 'Open a page drawn by Mateu and its components appear here.')
  return empty('No components yet', 'The page is a Mateu app, but it has drawn nothing with the marks Mateu leaves since version 3.4 (data-mateu-type).')
}
const empty = (title, text) => h('div', { class: 'empty' }, h('strong', {}, title), text)

function markSelected(scroll) {
  const i = rows.findIndex((r) => r.node.h === selected)
  for (const el of $('tree').querySelectorAll('[aria-selected="true"]')) el.setAttribute('aria-selected', 'false')
  const el = i >= 0 && $('row-' + i)
  if (el) { el.setAttribute('aria-selected', 'true'); if (scroll) el.scrollIntoView({ block: 'nearest' }) }
  if (el) $('tree').setAttribute('aria-activedescendant', 'row-' + i); else $('tree').removeAttribute('aria-activedescendant')
}

function select(handle, { reveal = false } = {}) {
  selected = handle
  if (reveal) {
    const path = pathTo(handle)
    path?.slice(0, -1).forEach((n) => closed.delete(n.h))
    if (path) { if ($('tree-filter').value) $('tree-filter').value = ''; drawTree() }
  }
  markSelected(true)
  drawnComponent = null
  drawComponent()
}

function pathTo(handle, nodes = page?.roots ?? [], path = []) {
  for (const node of nodes) {
    const here = [...path, node]
    if (node.h === handle) return here
    const below = pathTo(handle, node.children, here)
    if (below) return below
  }
  return null
}

const rowOf = (event) => rows[event.target.closest?.('.row')?.dataset.i]
$('tree').addEventListener('click', (e) => {
  const row = rowOf(e)
  if (!row) return
  if (e.target.classList.contains('twist') && row.node.children.length) toggle(row); else select(row.node.h)
})
$('tree').addEventListener('dblclick', (e) => { const row = rowOf(e); if (row?.node.children.length && !e.target.classList.contains('twist')) toggle(row) })
let hovered
$('tree').addEventListener('mouseover', (e) => { const row = rowOf(e); if (row && row.node.h !== hovered) { hovered = row.node.h; void ask('highlight', hovered) } })
$('tree').addEventListener('mouseleave', () => { hovered = undefined; void ask('highlight', null) })
$('tree').addEventListener('blur', () => void ask('highlight', null))

function toggle(row) {
  if (closed.has(row.node.h)) closed.delete(row.node.h); else closed.add(row.node.h)
  drawTree()
}

$('tree').addEventListener('keydown', (e) => {
  if (!rows.length || e.altKey || e.ctrlKey || e.metaKey) return
  const i = rows.findIndex((r) => r.node.h === selected)
  const row = rows[i]
  let to
  if (e.key === 'ArrowDown') to = rows[Math.min(i + 1, rows.length - 1)]
  else if (e.key === 'ArrowUp') to = rows[Math.max(i - 1, 0)]
  else if (e.key === 'Home') to = rows[0]
  else if (e.key === 'End') to = rows.at(-1)
  else if (e.key === 'ArrowRight' && row?.node.children.length) { if (row.open) to = rows[i + 1]; else toggle(row) }
  else if (e.key === 'ArrowLeft' && row) { if (row.open && row.node.children.length) toggle(row); else to = row.parent }
  else return
  e.preventDefault()
  if (to) { select(to.node.h); void ask('show', to.node.h) }
})
$('tree-filter').addEventListener('input', drawTree)

let drawnComponent = null
function drawComponent() {
  const box = $('component')
  const node = selected === null ? null : pathTo(selected)?.at(-1)
  const match = node && matches.get(node.h)
  // the same thing again: what the reader has open stays open
  const now = node ? [node.h, match?.json, match?.view?.state?.json, match?.view?.data?.json, match?.level, match?.why, match?.candidates?.length] : [selected, page?.roots.length]
  if (drawnComponent && drawnComponent.length === now.length && drawnComponent.every((v, i) => v === now[i])) return
  drawnComponent = now
  if (!node) {
    box.replaceChildren(!page?.roots.length ? '' : empty(selected === null ? 'Nothing selected' : 'It is no longer on the page',
      'Choose a component in the tree, or pick one in the page.'))
    return
  }
  const { json, view: from, level, why, candidates } = match
  const parts = [h('header', {},
    h('h1', {}, node.type || 'View'),
    json ? h('button', { onclick: () => copy(json) }, 'Copy JSON') : null,
    h('button', { onclick: () => ask('show', node.h) }, 'Show in page'))]

  const facts = h('dl', { class: 'facts' })
  const fact = (name, ...value) => facts.append(h('dt', {}, name), h('dd', {}, ...value))
  fact('Id', node.id || h('span', { class: 'dim' }, 'None'))
  if (node.kind === 'view' && json?.serverSideType) fact('Class', json.serverSideType)
  fact('Element', `<${node.tag}>`)
  const LEVEL = { certain: 'Certain', position: 'By position, not certain', ambiguous: 'Not certain', missing: 'None' }
  fact('JSON', h('span', { class: level === 'certain' ? '' : 'unsure' }, LEVEL[level] + '. '), why)
  if (from) fact('Sent by', sourceLink(from.later.get(json) ?? from.source))
  parts.push(facts)

  if (from) parts.push(...ownValueOf(node, from))
  if (json) parts.push(h('h2', {}, 'JSON the server sent'), jsonTree(json, { openKeys: ['metadata'] }))
  if (level === 'ambiguous') {
    parts.push(h('h2', {}, `Candidates (${candidates.length})`))
    for (const c of candidates.slice(0, 20)) parts.push(jsonTree({ [labelOf(c) || c.id || c.metadata?.type || 'component']: c }))
    if (candidates.length > 20) parts.push(h('p', { class: 'dim' }, `And ${candidates.length - 20} more.`))
  }
  if (from) parts.push(...valuesOf(from))
  box.replaceChildren(...parts)
  box.scrollTop = 0
}

function sourceLink(seq) {
  const request = recorder.find(seq)
  if (!request) return 'a request no longer in the list'
  return h('button', { class: 'link', onclick: () => { openTab('actions'); selectAction(seq, true) } }, `${nameOf(request)} ${request.route}, ${clock(request.startedAt)}`)
}

const has = (o) => o !== null && typeof o === 'object' && Object.keys(o).length > 0

function ownValueOf(node, from) {
  if (node.type !== 'FormField' || !node.id) return []
  const holder = [from.state?.json, from.data?.json, from.root.initialData].find((o) => has(o) && Object.hasOwn(o, node.id))
  return holder ? [h('h2', {}, 'Value the server sent'), jsonTree(holder[node.id])] : []
}

function valuesOf(from) {
  const parts = []
  const born = from.root.initialData
  const section = (title, json, source) => {
    parts.push(h('h2', {}, title))
    if (source !== undefined) parts.push(h('p', { class: 'dim' }, 'From ', sourceLink(source)))
    parts.push(jsonTree(json))
  }
  if (has(from.state?.json)) section('State of its view', from.state.json, from.state.source)
  if (has(from.data?.json)) section('Data of its view', from.data.json, from.data.source)
  if (has(born)) section('Initial values of its view', born)
  parts.push(h('p', { class: 'dim' }, parts.length
    ? 'This is what the server sent last, not what the user has typed since.'
    : 'No state or data was sent with its view.'))
  return parts
}

// ── picking ──────────────────────────────────────────────────────────────────────────────────────

$('pick').addEventListener('click', () => { if (picking) void stopPicking(); else void startPicking() })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) void stopPicking() })

function setPicking(on) {
  picking = on
  $('pick').setAttribute('aria-pressed', String(on))
  if (on) { clearTimeout(saidTimer); $('said').textContent = 'Click an element in the page. Esc to stop.' } else $('said').textContent = ''
}
async function stopPicking() { if (picking) { setPicking(false); await ask('stop') } }
async function startPicking() {
  setPicking(true)
  await ask('pick')
  while (picking) {
    await new Promise((done) => setTimeout(done, 150))
    const answer = await ask('picked')
    if (!picking) return
    if (!answer || (!answer.picking && !answer.picked)) { setPicking(false); return } // the page was loaded again
    if (!answer.picked) continue
    setPicking(false)
    if (answer.picked === 'none') say('No Mateu component there')
    else if (answer.picked !== 'cancelled') { await readPage(); select(answer.picked, { reveal: true }) }
  }
}

async function takeElementsSelection() {
  const handle = await ask('selected')
  if (!handle || handle === selected) return
  await readPage()
  if (pathTo(handle)) select(handle, { reveal: true })
}

// ── actions ──────────────────────────────────────────────────────────────────────────────────────

const clock = (at) => { const d = new Date(at); return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':') + '.' + String(d.getMilliseconds()).padStart(3, '0') }
const duration = (ms) => (ms === undefined ? '' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`)
const bytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} kB` : `${(n / 1048576).toFixed(1)} MB`)
const nameOf = (r) => (r.isLoad ? 'load' : r.action)
const filtered = () => (recorder?.entries ?? []).filter((e) => (e.page ? !$('action-filter').value.trim() : matchesFilter(e, $('action-filter').value)))

function drawActions() {
  const list = filtered()
  const all = recorder?.entries.filter((e) => !e.page).length ?? 0
  const requests = list.filter((e) => !e.page)
  const scroller = $('log-scroll')
  const atEnd = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 8
  const hadFocus = $('log').contains(document.activeElement)
  const reachable = requests.some((r) => r.seq === action) ? action : requests[0]?.seq
  $('log').tBodies[0].replaceChildren(...list.map((e) => (e.page
    ? h('tr', { class: 'page' }, h('td', {}, clock(e.startedAt)), h('td', { colspan: 5, title: e.url }, `Page loaded: ${e.url}`))
    : h('tr', { 'data-seq': e.seq, tabindex: e.seq === reachable ? 0 : -1, 'aria-selected': String(e.seq === action) },
      h('td', { class: 'dim' }, clock(e.startedAt)),
      h('td', { title: e.route }, e.route),
      h('td', { title: nameOf(e) }, h('span', { class: e.isLoad ? 'dim' : '' }, nameOf(e)), e.kind === 'sse' ? h('span', { class: 'dim' }, ' (stream)') : null),
      h('td', { class: e.status >= 200 && e.status < 400 ? '' : 'bad' }, e.status || 'Failed'),
      h('td', { class: 'n' }, duration(e.duration)),
      h('td', { class: 'n' }, bytes(e.size))))))
  $('log-empty').replaceChildren(requests.length ? '' : all ? empty('Nothing found', 'No request has that text in its route, action, status or content.')
    : page && !page.error && !page.isMateu ? empty('This page is not a Mateu app', 'The requests of a page drawn by Mateu appear here.')
    : empty('No requests yet', 'Use the page, and every request it makes to Mateu appears here.'))
  $('action-count').textContent = all ? (requests.length === all ? `${all} requests` : `${requests.length} of ${all}`) : ''
  $('copy-all').disabled = !requests.length
  $('clear').disabled = !recorder?.entries.length
  if (atEnd) scroller.scrollTop = scroller.scrollHeight
  if (hadFocus) $('log').querySelector('tr[tabindex="0"]')?.focus()
  drawAction()
  drawNotice()
}

let drawnAction
function drawAction() {
  const r = recorder?.find(action)
  if (drawnAction === (r ?? null)) return
  drawnAction = r ?? null
  const box = $('action')
  if (!r) { box.replaceChildren(empty('Nothing selected', 'Choose a request to see what was sent and what the server answered.')); return }
  const facts = h('dl', { class: 'facts' })
  const fact = (name, value) => value && facts.append(h('dt', {}, name), h('dd', {}, value))
  fact('Request', `${r.method} ${r.url}`)
  fact('Class', r.sent?.serverSideType)
  fact('Status', String(r.status || 'Failed'))
  fact('Time', [clock(r.startedAt), duration(r.duration), bytes(r.size)].filter(Boolean).join(', '))
  box.replaceChildren(
    h('header', {}, h('h1', {}, `${nameOf(r)} ${r.route}`), h('button', { onclick: () => copy(toCopy(r)) }, 'Copy as JSON')),
    facts,
    h('h2', {}, 'Sent'), r.sent === undefined ? h('p', { class: 'dim' }, r.sentNote || 'Nothing was sent.') : jsonTree(r.sent),
    h('h2', {}, r.kind === 'sse' && Array.isArray(r.answered) ? `Answered (${r.answered.length} parts)` : 'Answered'),
    ...(r.answeredNote ? [h('p', { class: 'dim' }, r.answeredNote)] : []),
    ...(r.answered === undefined ? [] : [jsonTree(r.answered, { openKeys: ['fragments'] })]))
  box.scrollTop = 0
}

function selectAction(seq, scroll) {
  action = seq
  if (scroll && !filtered().some((e) => e.seq === seq)) $('action-filter').value = ''
  drawActions()
  const row = $('log').querySelector(`tr[data-seq="${Number(seq)}"]`)
  if (scroll) { row?.scrollIntoView({ block: 'nearest' }); row?.focus() }
}
$('log').addEventListener('click', (e) => { const seq = e.target.closest?.('tr[data-seq]')?.dataset.seq; if (seq) selectAction(Number(seq), true) })
$('log').addEventListener('keydown', (e) => {
  const list = filtered().filter((r) => !r.page)
  const i = list.findIndex((r) => r.seq === action)
  const to = e.key === 'ArrowDown' ? Math.min(i + 1, list.length - 1) : e.key === 'ArrowUp' ? Math.max(i - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : e.key === 'Enter' ? Math.max(i, 0) : -1
  if (to < 0 || !list[to]) return
  e.preventDefault()
  selectAction(list[to].seq, true)
})
$('action-filter').addEventListener('input', drawActions)
$('clear').addEventListener('click', () => { action = null; recorder.clear() })
$('copy-all').addEventListener('click', () => copy(filtered().filter((r) => !r.page).map(toCopy)))
