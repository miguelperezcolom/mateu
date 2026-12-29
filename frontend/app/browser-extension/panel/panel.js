import { withScreen } from '../core/screen.js'
import { labelOf, matchTree, NOT_SEEN } from '../core/match.js'
import { matchesFilter, toCopy } from '../core/requests.js'
import { isInstanceId, pathOf, stateOf, viewsOnPage } from '../core/model.js'
import { behaviourOf, countOf } from '../core/behaviour.js'
import { aboutValue } from '../core/schema.js'
import { definitionOf } from '../core/definition.js'
import { isWhole } from '../core/redact.js'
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

let chosenElsewhere = false // an element chosen in the Elements panel while this one was hidden

function attach() {
  if (recorder === window.mateuRecorder) return
  recorder = window.mateuRecorder
  recorder.addEventListener('change', () => { if (visible) { drawActions(); void readPage() } })
  const { panels } = recorder.api.devtools
  setTheme(panels.themeName)
  panels.onThemeChanged?.addListener?.(setTheme)
  panels.setThemeChangeHandler?.(setTheme)
  panels.elements?.onSelectionChanged?.addListener?.(() => { if (visible) void takeElementsSelection(); else chosenElsewhere = true })
}

const setTheme = (name) => { document.documentElement.dataset.theme = name === 'dark' ? 'dark' : 'light' }

function shown() {
  attach()
  visible = true
  drawActions()
  drawComponent()
  drawData()
  const take = selected === null || chosenElsewhere
  chosenElsewhere = false
  void readPage().then(() => take && takeElementsSelection())
}

window.addEventListener('mateu-shown', shown)
window.addEventListener('mateu-hidden', () => { visible = false; void stopPicking(); void ask('highlight', null) })
window.addEventListener('pagehide', () => { void ask('bye') })
if (window.mateuRecorder) shown()

const ask = (command, arg) => (recorder ? recorder.page(command, arg).catch(() => null) : Promise.resolve(null))

setInterval(() => { if (visible && view !== 'actions' && !document.hidden) void readPage() }, 1000)

let reading = false
async function readPage() {
  if (reading || !recorder) return
  reading = true
  try {
    let next
    try { next = await recorder.page('tree') } catch { next = { error: true, roots: [] } }
    if (next.href && next.isMateu) await recorder.visit(next.href)
    const text = JSON.stringify(next)
    if (text !== pageText || drawnVersion !== recorder.model.version) {
      page = next; pageText = text
      matches = matchTree(page.roots, recorder.model)
      if (await readUnseen()) matches = matchTree(page.roots, recorder.model)
      page.roots = withScreen(page.roots, matches, recorder.model)
      drawnVersion = recorder.model.version
      drawTree()
    }
    await readLive()
    drawComponent()
    drawData()
    drawBehaviour()
  } finally { reading = false }
}

// ── tabs ─────────────────────────────────────────────────────────────────────────────────────────

const tabs = ['components', 'data', 'behaviour', 'actions'].map((name) => $('tab-' + name))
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
  if (name !== 'actions') void readPage()
  if (name !== 'components') { void stopPicking(); void ask('highlight', null) }
}
for (const tab of tabs) {
  tab.addEventListener('click', () => openTab(tab.id.slice(4)))
  tab.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (step) openTab(tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length].id.slice(4), true)
  })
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
  const unseen = view !== 'actions' && [...matches.values()].some((m) => m.why === NOT_SEEN)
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
  void readPage()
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
  if ($('component').querySelector('.editor')) return
  const now = node ? [node.h, match?.json, match?.view?.state, match?.view?.data, live.get(match?.view), match?.level, match?.why, match?.candidates?.length] : [selected, page?.roots.length]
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
    json ? h('button', { 'aria-expanded': String(asYaml === node.h), onclick: () => { asYaml = asYaml === node.h ? null : node.h; drawnComponent = null; drawComponent() } }, 'YAML') : null,
    node.unplaced ? null : h('button', { onclick: () => ask('show', node.h) }, 'Show in page'))]

  const facts = h('dl', { class: 'facts' })
  const fact = (name, ...value) => facts.append(h('dt', {}, name), h('dd', {}, ...value))
  fact('Id', node.id || h('span', { class: 'dim' }, 'None'))
  if (node.kind === 'view' && json?.serverSideType) fact('Class', json.serverSideType)
  if (!node.unplaced) fact('Element', `<${node.tag}>`)
  const LEVEL = { certain: 'Certain', position: 'By position, not certain', ambiguous: 'Not certain', missing: 'None' }
  fact('JSON', h('span', { class: level === 'certain' ? '' : 'unsure' }, LEVEL[level] + '. '), why)
  if (from) fact('Sent by', sourceLink(from.later.get(json) ?? from.source))
  const again = shownNode === node.h
  shownNode = node.h
  if (!again) metadataMemory = new Map()
  parts.push(facts)

  if (json && asYaml === node.h) parts.push(yamlPart(json, node))

  if (from) parts.push(...ownDataOf(node, from))
  if (json) parts.push(h('h2', {}, 'Metadata'), h('p', { class: 'dim' }, 'What the server says to draw.'), jsonTree(json, { openKeys: ['metadata'], memory: metadataMemory, ...editing(from, 'metadata', pathOf(from.root, json)) }))
  if (level === 'ambiguous') {
    parts.push(h('h2', {}, `Candidates (${candidates.length})`))
    for (const c of candidates.slice(0, 20)) parts.push(jsonTree({ [labelOf(c) || c.id || c.metadata?.type || 'component']: c }))
    if (candidates.length > 20) parts.push(h('p', { class: 'dim' }, `And ${candidates.length - 20} more.`))
  }
  const top = box.scrollTop
  box.replaceChildren(...parts)
  box.scrollTop = again ? top : 0
}
let shownNode
let asYaml = null // the component shown as a definition file, by its handle
let definitions // what a definition file can hold: Mateu's schema of them

function yamlPart(json, node) {
  const box = h('section', { class: 'yaml', 'aria-label': 'YAML definition' })
  const draw = () => {
    let made
    try { made = definitionOf(json, definitions) } catch { made = { notes: ['It could not be turned into YAML.'] } }
    const { text, notes } = made
    const name = `${(node.id && !isInstanceId(node.id) ? node.id : node.type || 'view').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'view'}.yaml`
    box.replaceChildren(h('h2', {}, 'YAML definition'), h('p', { class: 'dim' }, 'A file for specs/ui that draws this without a class.'),
      ...(notes.length ? [h('ul', { class: 'limits' }, ...notes.map((n) => h('li', {}, n)))] : []),
      ...(text ? [h('p', { class: 'does' }, h('button', { onclick: async () => say(await copyText(text) ? 'Copied' : 'The browser did not allow copying') }, 'Copy YAML'), h('button', { onclick: () => download(name, text) }, 'Download')), h('pre', { tabindex: 0, 'aria-label': name }, text)] : []))
  }
  if (definitions) draw()
  else fetch(new URL('../schema/specs.json', import.meta.url)).then((r) => r.json()).then((s) => { definitions = s; draw() }).catch(() => box.replaceChildren('The schema of the definitions could not be read.'))
  return box
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/yaml' }))
  h('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
let metadataMemory = new Map()

function sourceLink(seq) {
  if (seq === undefined) return 'read from the page, not from a request'
  const request = recorder.find(seq)
  if (!request) return 'a request no longer in the list'
  return h('button', { class: 'link', onclick: () => { openTab('actions'); selectAction(seq, true) } }, `${nameOf(request)} ${request.route}, ${clock(request.startedAt)}`)
}


// ── what the page holds now, and editing it ──────────────────────────────────────────────────────

let live = new Map() // view → {type, state, data}; only for renderers that say it
let liveApp = null
let liveText = ''
let edits = [] // {handles, type, kind, path, before, after}, in order

const handlesOf = (from) => [...matches].filter(([h_, m]) => m.view === from && h_.startsWith('v')).map(([h_]) => h_)

/** The views whose answer was not recorded are read from the page, where it can be done. */
async function readUnseen() {
  let any = false
  const visit = async (nodes) => {
    for (const node of nodes) {
      if (node.kind === 'view' && node.id && matches.get(node.h)?.level === 'missing' && !recorder.model.views.has(node.id)) {
        any = await recorder.readView(node.h, node.id).catch(() => false) || any
      }
      await visit(node.children)
    }
  }
  await visit(page.roots)
  return any
}

async function readLive() {
  const wanted = new Set([selected !== null && matches.get(selected)?.view, holder !== APP && holder].filter(Boolean))
  const next = new Map()
  let app = null
  for (const from of wanted) {
    const answer = await recorder.live(handlesOf(from)).catch(() => null)
    if (answer?.view) next.set(from, answer.view)
    app ??= answer?.app
  }
  if (!wanted.size) app = (await recorder.live([]).catch(() => null))?.app
  if (edits.length) {
    const holds = await ask('holds', edits)
    // one the server has answered with is not a change any more
    const accepted = (e) => e.kind === 'state' && e.handles.some((x) => {
      const state = matches.get(x)?.view?.state
      return state && state.source > e.source && JSON.stringify(e.path.reduce((v, k) => v?.[k], state.json)) === JSON.stringify(e.after)
    })
    if (Array.isArray(holds)) edits = edits.filter((e, i) => holds[i] && !accepted(e))
  }
  drawEdits()
  const text = JSON.stringify([[...next.values()], app])
  // the same values: the same objects, so that nothing is drawn again
  if (text === liveText && next.size === live.size && [...next.keys()].every((k) => live.has(k))) return
  live = next; liveApp = app; liveText = text
}

let schema // what Mateu supports: which values each property takes
fetch(new URL('../schema/wire.json', import.meta.url)).then((r) => r.json()).then((json) => { schema = json }).catch(() => {})

const FIXED = new Set(['id', 'type', 'serverSideType', 'structureHash', 'initialData', '__proto__'])

/** The options that make a JSON tree editable; none when the page does not take changes. */
function editing(from, kind, base) {
  const now = live.get(from)
  if (!now || !base) return {}
  return {
    fixed: (key, value) => !isWhole(value) || key === '__proto__' || (kind === 'metadata' && FIXED.has(key)),
    about: kind === 'metadata' ? (path) => aboutValue(schema, from.root, [...base, ...path]) : undefined,
    edit: async (path, before, after) => {
      const change = { handles: handlesOf(from), type: now.type, kind, path: [...base, ...path], before, after, source: recorder.seq }
      if (!await ask('set', change)) return 'The page has changed: not applied'
      edits.push(change)
      await afterEdit(change)
      return ''
    },
  }
}

async function afterEdit(change) {
  // the metadata shown are those of the page now; the list of actions keeps what the server said
  if (change.kind === 'metadata') {
    for (const [key, from] of recorder.model.views) {
      if (change.handles.some((x) => matches.get(x)?.view === from)) { await recorder.readView(change.handles.at(-1), key).catch(() => false); break }
    }
  }
  setTimeout(() => void readPage(), 60) // once the editor is closed and the page has drawn it
}

function drawEdits() {
  $('edited').hidden = !edits.length
  const text = edits.length ? `${edits.length === 1 ? '1 change' : `${edits.length} changes`} made here, only in this browser. ${edits.some((e) => e.kind === 'state') ? 'The state goes to the server with the next action.' : 'Loading the page again removes them.'}` : ''
  if ($('edited-text').textContent !== text) $('edited-text').textContent = text
}

$('undo').addEventListener('click', async () => {
  const undone = edits.reverse()
  edits = []
  for (const e of undone) if (await ask('set', { ...e, before: e.after, after: e.before })) await afterEdit(e)
  drawEdits()
  say('Undone')
})

/** What to show of a view's values: those on the page now when it says them, or the last the server sent. */
function valuesOf(kind, sent, now, from) {
  if (!now) return sent && { ...sent, marks: new Map([...sent.changed].map(([k, before]) => [k, wasText(before)])) }
  if (!Object.keys(now).length) return undefined
  const marks = new Map()
  for (const [key, value] of Object.entries(now)) {
    const said = sent?.json[key]
    if (from && edits.some((e) => e.kind === kind && e.path[0] === key && e.handles.some((x) => matches.get(x)?.view === from))) marks.set(key, 'edited here')
    else if (sent && Object.hasOwn(sent.json, key) && comparable(said) !== comparable(value)) marks.set(key, `not sent yet, ${wasText(said)}`)
    else if (sent?.changed.has(key)) marks.set(key, wasText(sent.changed.get(key)))
  }
  return { json: now, source: sent?.source, sent: sent?.sent, marks }
}
// the browser adds keys of its own to the rows (_rowNumber…)
const comparable = (value) => JSON.stringify(value, (key, v) => (key.startsWith('_') ? undefined : v))
const wasText = (before) => (before === undefined ? 'new' : before !== null && typeof before === 'object' ? 'changed' : `was ${JSON.stringify(before).slice(0, 80)}`)
const stateNow = (from) => valuesOf('state', stateOf(from), live.get(from)?.state, from)
const dataNow = (from) => valuesOf('data', from.data, live.get(from)?.data, from)

/** A component has no data of its own: its view has. A field shows the value it takes from there. */
function ownDataOf(node, from) {
  const all = { state: stateNow(from), data: dataNow(from) }
  const kind = node.type === 'FormField' && node.id ? Object.keys(all).find((k) => all[k] && Object.hasOwn(all[k].json, node.id)) : undefined
  const parts = [h('h2', {}, 'Data')]
  if (kind) parts.push(jsonTree({ [node.id]: all[kind].json[node.id] }, { marks: all[kind].marks, memory: metadataMemory, ...editing(from, kind, []) }))
  parts.push(h('p', { class: 'dim' }, all.state || all.data
    ? h('button', { class: 'link', onclick: () => { holder = from; openTab('data', true); drawData(true) } }, `All the data of ${labelOf(from.root) || 'its view'}`)
    : 'Its view holds no data.'))
  return parts
}

// ── data ─────────────────────────────────────────────────────────────────────────────────────────

const APP = 'app'
let holder = APP // whose data is shown: the app, or a view
let holders = []
let drawnData = null
const memories = { state: new Map(), data: new Map() }
const keysOf = (values) => (values ? Object.keys(values.json).length : 0)

function drawData(scroll) {
  if ($('values').querySelector('.editor')) return
  const app = recorder?.model.app ?? {}
  const views = page ? viewsOnPage(page.roots, matches) : []
  // drawn again by an answer: another view for the model, the same one for who is reading
  if (holder !== APP && !views.some((v) => v.view === holder)) {
    holder = views.find((v) => (holder.root.id && v.view.root.id === holder.root.id) || (holder.root.serverSideType && v.view.root.serverSideType === holder.root.serverSideType))?.view ?? APP
    void readPage()
  }
  const now = [holder, page?.error, page?.isMateu, live.get(holder), liveApp, edits.length, app.state, app.data, ...views.flatMap(({ view: v }) => [v, v.state, v.data])]
  if (!scroll && drawnData?.length === now.length && drawnData.every((v, i) => v === now[i])) return
  const sameHolder = drawnData?.[0] === holder
  drawnData = now
  holders = [{ key: APP, name: 'App', label: '', depth: 0, state: valuesOf('', app.state, liveApp?.state), data: valuesOf('', app.data, liveApp?.data) },
    ...views.map(({ view: v, depth, h: handle }) => ({ key: v, handle, name: 'View', label: labelOf(v.root) || v.root.metadata?.type || '', depth: depth + 1, state: stateNow(v), data: dataNow(v) }))]

  const list = $('holders')
  if (!page || page.error || !page.isMateu) { list.replaceChildren(emptyTree('')); $('values').replaceChildren(); return }
  list.replaceChildren(...holders.map((x, i) => h('div', {
    class: 'row', role: 'option', id: 'holder-' + i, 'data-i': i, 'aria-selected': String(x.key === holder), style: `padding-left:${8 + x.depth * 12}px`,
  },
  h('span', { class: x.key === APP ? '' : 'view' }, x.name), h('span', { class: 'label' }, x.label),
  h('span', { class: 'mark' }, [x.state && `${keysOf(x.state)} state`, x.data && `${keysOf(x.data)} data`].filter(Boolean).join(' · ') || 'none'))))
  const at = holders.findIndex((x) => x.key === holder)
  list.setAttribute('aria-activedescendant', 'holder-' + at)
  if (scroll) $('holder-' + at).scrollIntoView({ block: 'nearest' })
  if (!sameHolder) { memories.state.clear(); memories.data.clear() }
  drawValues(holders[at], sameHolder)
}

function drawValues(x, keepPlace) {
  const box = $('values')
  const isApp = x.key === APP
  const isNow = isApp ? !!liveApp : live.has(x.key)
  const section = (title, what, kind) => [h('h2', {}, title), h('p', { class: 'dim' }, what),
    ...(x[kind] ? [x[kind].source === undefined ? null : h('p', { class: 'dim' }, x[kind].sent ? 'As the browser sent it with ' : recorder.find(x[kind].source)?.kind === 'bundle' ? 'From the static bundle, in answer to ' : 'Last sent by the server in answer to ', sourceLink(x[kind].source)),
      jsonTree(x[kind].json, { marks: x[kind].marks, memory: memories[kind], ...(isApp ? {} : editing(x.key, kind, [])) })]
      : [h('p', {}, isNow ? 'None.' : 'None recorded.')])]
  const top = box.scrollTop
  box.replaceChildren(...[
    h('header', {}, h('h1', {}, isApp ? 'App' : x.label || 'View'),
      x.state || x.data ? h('button', { onclick: () => copy({ state: x.state?.json ?? null, data: x.data?.json ?? null }) }, 'Copy JSON') : null,
      isApp ? null : h('button', { onclick: () => { openTab('components', true); select(x.handle, { reveal: true }) } }, 'See its metadata')),
    isApp && holders.length === 1 ? h('p', {}, `No view of this page has data here yet. ${EARLIER} Press Reload page to see it all.`) : null,
    ...section('State', isApp ? 'Values shared by every screen, sent back with each action.' : 'The values of its fields, sent back with each action.', 'state'),
    ...section('Data', isApp ? 'What the server gives every screen to show.' : 'What the server gives it to show, such as the rows of a listing.', 'data'),
    h('p', { class: 'dim' }, isNow ? (isApp ? 'These are the values on the page now. They cannot be edited here.' : 'These are the values on the page now. Click one to edit it.')
      : x.state || x.data ? 'What the user has typed since is not here, and it cannot be edited: this renderer does not say what it holds.' : '')].filter(Boolean))
  box.scrollTop = keepPlace ? top : 0
}

function selectHolder(i) { if (holders[i]) { holder = holders[i].key; drawData(true); void readPage() } }
$('holders').addEventListener('click', (e) => { const i = e.target.closest?.('.row')?.dataset.i; if (i) selectHolder(Number(i)) })
$('holders').addEventListener('mouseover', (e) => { const x = holders[e.target.closest?.('.row')?.dataset.i]; if (x) void ask('highlight', x.handle ?? null) })
$('holders').addEventListener('mouseleave', () => void ask('highlight', null))
$('holders').addEventListener('keydown', (e) => {
  const i = holders.findIndex((x) => x.key === holder)
  const to = { ArrowDown: Math.min(i + 1, holders.length - 1), ArrowUp: Math.max(i - 1, 0), Home: 0, End: holders.length - 1 }[e.key]
  if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  selectHolder(to)
})

// ── behaviour ────────────────────────────────────────────────────────────────────────────────────

const SECTIONS = [
  ['triggers', 'What starts by itself'], ['actions', 'Actions and flows'], ['rules', 'Rules'], ['validations', 'Validations'], ['sources', 'Data sources'],
]
let doer = null // the view whose behaviour is shown
let doers = []
let doerChosen = false // by the reader; until then, the innermost view that does something
let drawnDoes = null

function drawBehaviour(scroll) {
  const views = page ? viewsOnPage(page.roots, matches) : []
  if (!views.some((v) => v.view === doer)) doer = views.find((v) => doer?.root.serverSideType && v.view.root.serverSideType === doer.root.serverSideType)?.view ?? null
  if (!doer) doerChosen = false
  const now = [doer, page?.error, page?.isMateu, recorder?.entries.length, ...views.map((v) => v.view)]
  if (!scroll && drawnDoes?.length === now.length && drawnDoes.every((v, i) => v === now[i])) return
  doers = views.map((v) => ({ ...v, does: behaviourOf(v.view.root) }))
  if ((!doer || !doerChosen) && doers.length) doer = doers.findLast((d) => countOf(d.does))?.view ?? doers[0].view
  const same = drawnDoes?.[0] === doer
  drawnDoes = [doer, ...now.slice(1)]
  if (!doers.length) { $('doers').replaceChildren(page?.isMateu && !page.error ? empty('No view of this page is known yet', `${EARLIER} Press Reload page.`) : emptyTree('')); $('does').replaceChildren(); return }
  $('doers').replaceChildren(...doers.map((d, i) => h('div', { class: 'row', role: 'option', id: 'doer-' + i, 'data-i': i, 'aria-selected': String(d.view === doer), style: `padding-left:${8 + d.depth * 12}px` },
    h('span', { class: 'view' }, 'View'), h('span', { class: 'label' }, labelOf(d.view.root) || d.view.root.metadata?.type || ''), h('span', { class: 'mark' }, countOf(d.does) || 'none'))))
  const at = doers.findIndex((d) => d.view === doer)
  $('doers').setAttribute('aria-activedescendant', 'doer-' + at)
  const { does, view: from } = doers[at]
  const box = $('does')
  const top = box.scrollTop
  box.replaceChildren(
    h('header', {}, h('h1', {}, labelOf(from.root) || 'View'), h('button', { onclick: () => copy(Object.fromEntries(Object.entries(does).map(([k, items]) => [k, items.map((x) => x.json)]))) }, 'Copy JSON')),
    ...SECTIONS.filter(([key]) => does[key].length).flatMap(([key, title]) => [h('h2', {}, `${title} (${does[key].length})`), ...does[key].map(drawItem)]),
    countOf(does) ? '' : h('p', {}, 'It has no actions, rules, validations or data sources of its own.'))
  box.scrollTop = same ? top : 0
}

function drawItem(x) {
  const last = x.run && recorder.entries.findLast((e) => !e.page && e.action === x.run)
  return h('div', { class: 'item' }, h('div', { class: 'title' }, x.title), x.action ? h('div', {}, '→ ' + x.action) : null, x.note ? h('div', { class: 'note' }, x.note) : null,
    last ? h('div', { class: 'note' }, 'Last run: ', sourceLink(last.seq)) : null, jsonTree({ JSON: x.json }, { open: 0 }))
}

function selectDoer(i) { if (doers[i]) { doer = doers[i].view; doerChosen = true; drawBehaviour(true) } }
$('doers').addEventListener('click', (e) => { const i = e.target.closest?.('.row')?.dataset.i; if (i) selectDoer(Number(i)) })
$('doers').addEventListener('keydown', (e) => {
  const i = doers.findIndex((d) => d.view === doer)
  const to = { ArrowDown: Math.min(i + 1, doers.length - 1), ArrowUp: Math.max(i - 1, 0), Home: 0, End: doers.length - 1 }[e.key]
  if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return
  e.preventDefault()
  selectDoer(to)
})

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
      h('td', { title: nameOf(e) }, h('span', { class: e.isLoad ? 'dim' : '' }, nameOf(e)), e.kind === 'sse' ? h('span', { class: 'dim' }, ' (stream)') : e.kind === 'bundle' ? h('span', { class: 'dim' }, ' (static bundle)') : null),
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
