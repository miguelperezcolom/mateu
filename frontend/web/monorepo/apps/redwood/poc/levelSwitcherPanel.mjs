// The breadcrumb's level switcher on the page (design/navigation-in-depth.md §7): the state and the
// DOM around the rule of core/levelSwitcher.mjs.
//
//  - Recents: per level key (levelKeyOf), for this tab — sessionStorage `mateu-level-recents`, at most
//    LEVEL_RECENTS_MAX_KEYS keys —, updated every time a page whose trail ends on a record is shown
//    (noteLevelVisit, from pageHeaderOf), with that level's label, else the page's title.
//  - The ▾ of a crumb (withLevelSwitchers, from pageHeaderOf): only on a switchable level whose list
//    has something besides the record on screen — or that can ask its collection's search.
//  - The panel (installLevelSwitchers, wired once by loadMateuShell): plain markup with Redwood's
//    tokens, like the trail it hangs from (Spectra has no breadcrumbs, hence no switcher). A text box
//    filters at once; after a pause it also asks the collection's own search (collectionReturn
//    fetchCollectionPage) when the collection the record was opened from was remembered with it.
//    Picking a record navigates like a crumb (navigation-requested → onMateuNavigate, which asks about
//    unsaved changes) to switchTarget; a record taken from the remembered collection is linked to it,
//    so the automatic previous / next keeps working at that level.
//
// Every name is prefixed: the bridge is ONE scope.

import {
  levelKeyOf, levelOfCrumb, siblingsOf, switchTarget, switchableLevels, switcherEntries, switcherEntriesAnswered,
  switcherHasChoices, trailEndsOnRecord, withRecent,
} from './core/levelSwitcher.mjs'
import { collectionOfRecord, linkRecordToCollection } from './collectionMemory.mjs'
import { fetchCollectionPage } from './collectionReturn.mjs'
import { chromeText } from './i18n.mjs'

export const LEVEL_RECENTS_KEY = 'mateu-level-recents'
export const LEVEL_RECENTS_MAX_KEYS = 30
/** The pause after typing before the collection's own search is asked (ms). */
export const LEVEL_SEARCH_DELAY = 300

// ── the recents ────────────────────────────────────────────────────────────────────────────────

let levelRecentsStoreOverride
let levelRecentsFallback = {}

/** Test seam: the storage to use (null = none, kept in memory); undefined = sessionStorage again. */
export function setLevelRecentsStorage(store) {
  levelRecentsStoreOverride = store
  levelRecentsFallback = {}
}

function levelRecentsStore() {
  if (levelRecentsStoreOverride !== undefined) return levelRecentsStoreOverride
  try { return globalThis.sessionStorage || null } catch (e) { return null }
}

function readLevelRecents() {
  const store = levelRecentsStore()
  if (store) {
    try {
      const parsed = JSON.parse(store.getItem(LEVEL_RECENTS_KEY) || 'null')
      if (parsed && typeof parsed === 'object') return parsed
    } catch (e) { /* unreadable: start again */ }
    return {}
  }
  return levelRecentsFallback
}

function writeLevelRecents(all) {
  const keys = Object.keys(all)
  if (keys.length > LEVEL_RECENTS_MAX_KEYS) {
    keys.sort((a, b) => ((all[b] && all[b].at) || 0) - ((all[a] && all[a].at) || 0))
    for (const k of keys.slice(LEVEL_RECENTS_MAX_KEYS)) delete all[k]
  }
  const store = levelRecentsStore()
  if (store) {
    try { store.setItem(LEVEL_RECENTS_KEY, JSON.stringify(all)); return } catch (e) { /* full: memory only */ }
  }
  levelRecentsFallback = all
}

/** The recent records of a level key ([{route, label}], newest first). */
export function levelRecentsOf(key) {
  const entry = readLevelRecents()[key]
  return entry && Array.isArray(entry.recents) ? entry.recents : []
}

/** A page is shown: when its trail ends on a record, that record joins its level's recents. */
export function noteLevelVisit(trail, title, now = Date.now()) {
  if (!trailEndsOnRecord(trail)) return false
  const index = trail.length - 1
  const level = trail[index]
  const label = String(level.label || '').trim() || String(title || '').trim() || null
  const key = levelKeyOf(trail, index)
  const all = readLevelRecents()
  const before = all[key] && Array.isArray(all[key].recents) ? all[key].recents : []
  all[key] = { at: now, recents: withRecent(before, { route: level.route, label }) }
  writeLevelRecents(all)
  return true
}

// ── the ▾ of the crumbs ────────────────────────────────────────────────────────────────────────

// the trail on screen: the panel reads it when a ▾ is pressed
let levelTrailOnScreen = []

/** The trail levels of a page as the header reads them (objects only, `siblings` kept). */
export function trailLevelsOf(trail) {
  return Array.isArray(trail) ? trail.filter((l) => l && typeof l === 'object') : []
}

/** Whether the collection a record route was opened from can be asked with a search text. */
const levelSearchOf = (route) => {
  const found = collectionOfRecord(route)
  return found && found.entry && found.entry.search ? found : null
}

/** What the switcher of level `index` lists now (query = the text typed; answer = the search's rows). */
export function levelEntriesOf(trail, index, { query = '', answer = null } = {}) {
  const level = trail[index]
  const found = collectionOfRecord(level.route)
  const p = {
    current: level.route,
    declared: Array.isArray(level.siblings) ? level.siblings : null,
    siblings: answer || siblingsOf(found && found.entry ? found.entry.page : null, level.route),
    recents: levelRecentsOf(levelKeyOf(trail, index)),
    query,
  }
  return answer ? switcherEntriesAnswered(p) : switcherEntries(p)
}

/**
 * The drawn crumbs (headerCrumbsOf) with the ▾ of the switchable levels: `hasSwitch`, its name
 * (`switchLabel`, «Switch ACME Corp») and the level (`switchLevel`). `trail` = the server's trail the
 * crumbs were drawn from ([] for a declared trail: nothing to switch).
 */
export function withLevelSwitchers(crumbs, trail, lang) {
  const levels = trailLevelsOf(trail)
  levelTrailOnScreen = levels
  const switchable = new Set(switchableLevels(levels))
  return (crumbs || []).map((crumb, c) => {
    const level = levelOfCrumb(c, crumbs.length, levels.length)
    const offers = level >= 0 && switchable.has(level)
      && switcherHasChoices(levelEntriesOf(levels, level), !!levelSearchOf(levels[level].route))
    return offers
      ? { ...crumb, hasSwitch: true, switchLevel: String(level), switchLabel: chromeText('switchLevel', { label: crumb.text }, lang) }
      : { ...crumb, hasSwitch: false, switchLevel: '', switchLabel: '' }
  })
}

/** Test seam: the trail the ▾ read. */
export function levelTrailShown() {
  return levelTrailOnScreen
}

// ── the panel ──────────────────────────────────────────────────────────────────────────────────

const LEVEL_PANEL_CLASS = 'mateu-level-switcher'
let levelPanelSeq = 0

/**
 * Wires the ▾ buttons of the trail (delegated: VB repaints the crumbs). `fetchPage` = the collection's
 * own search (tests pass a double), `delay` = the pause before asking it.
 */
export function installLevelSwitchers(doc = typeof document !== 'undefined' ? document : null,
  { fetchPage = fetchCollectionPage, delay = LEVEL_SEARCH_DELAY } = {}) {
  if (!doc || doc.__mateuLevelSwitchers) return false
  doc.__mateuLevelSwitchers = true
  let open = null
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : null)
  const timers = {
    set: (fn, ms) => (win && win.setTimeout ? win.setTimeout(fn, ms) : setTimeout(fn, ms)),
    clear: (t) => (win && win.clearTimeout ? win.clearTimeout(t) : clearTimeout(t)),
  }

  const close = (focusBack) => {
    if (!open) return
    const { panel, button, timer } = open
    if (timer) timers.clear(timer)
    open = null
    panel.remove()
    button.setAttribute('aria-expanded', 'false')
    if (focusBack && typeof button.focus === 'function') button.focus()
  }

  const paint = () => {
    const o = open
    if (!o) return
    const entries = levelEntriesOf(o.trail, o.index, { query: o.query, answer: o.answer })
    o.entries = entries
    if (o.active >= entries.length) o.active = entries.length - 1
    if (o.active < 0 && entries.length) o.active = Math.max(0, entries.findIndex((e) => e.current))
    o.list.textContent = ''
    const own = entries.filter((e) => !e.recent)
    const recent = entries.filter((e) => e.recent)
    const option = (entry) => {
      const at = entries.indexOf(entry)
      const li = doc.createElement('li')
      li.setAttribute('role', 'option')
      li.setAttribute('id', o.id + '-o' + at)
      li.setAttribute('aria-selected', entry.current ? 'true' : 'false')
      li.setAttribute('data-level-entry', String(at))
      li.className = 'mateu-level-switcher-option' + (entry.current ? ' mateu-level-switcher-current' : '')
        + (at === o.active ? ' mateu-level-switcher-active' : '')
      li.textContent = entry.text
      return li
    }
    for (const e of own) o.list.appendChild(option(e))
    if (recent.length) {
      const group = doc.createElement('li')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-labelledby', o.id + '-recent')
      const heading = doc.createElement('div')
      heading.setAttribute('role', 'presentation')
      heading.setAttribute('id', o.id + '-recent')
      heading.className = 'mateu-level-switcher-heading oj-typography-body-xs oj-text-color-secondary'
      heading.textContent = chromeText('recentRecords')
      group.appendChild(heading)
      const inner = doc.createElement('ul')
      inner.setAttribute('role', 'none')
      for (const e of recent) inner.appendChild(option(e))
      group.appendChild(inner)
      o.list.appendChild(group)
    }
    o.empty.hidden = entries.length > 0
    if (o.active >= 0 && entries.length) o.input.setAttribute('aria-activedescendant', o.id + '-o' + o.active)
    else o.input.removeAttribute('aria-activedescendant')
  }

  const pick = (at) => {
    const o = open
    if (!o) return
    const entry = o.entries[at]
    if (!entry) return
    if (entry.current) { close(true); return }
    const { trail, index } = o
    // a record taken from the remembered collection: linked to it, so previous / next follow there
    if (!entry.recent) {
      const declared = switcherEntries({ current: '', declared: trail[index].siblings || [] }).some((d) => d.route === entry.route)
      const found = declared ? null : collectionOfRecord(trail[index].route)
      if (found) {
        const pool = o.answer || siblingsOf(found.entry.page, trail[index].route)
        const sibling = pool.find((s) => s.route === entry.route)
        if (sibling) linkRecordToCollection(entry.route, found.key, sibling.id)
      }
    }
    const route = switchTarget(trail, index, entry.route)
    close(false)
    doc.dispatchEvent(new CustomEvent('navigation-requested', { detail: { route }, bubbles: true, composed: true }))
  }

  const ask = () => {
    const o = open
    if (!o) return
    o.timer = null
    const found = levelSearchOf(o.trail[o.index].route)
    if (!found) return
    const text = o.query
    const seq = ++o.seq
    Promise.resolve().then(() => fetchPage(found.entry.search, 0, undefined, text)).then((fetched) => {
      if (open !== o || o.seq !== seq) return
      o.answer = text.trim() ? siblingsOf(fetched, o.trail[o.index].route) : null
      o.active = -1
      paint()
    }, (e) => {
      try { console.warn('mateu: the level switcher could not search its collection', e) } catch (ignored) { /* no console */ }
    })
  }

  const openFor = (button) => {
    const index = Number(button.getAttribute('data-mateu-level'))
    const trail = levelTrailOnScreen
    if (!(index >= 0) || !trail[index]) return
    const id = 'mateu-level-switcher-' + (++levelPanelSeq)
    const panel = doc.createElement('div')
    panel.className = LEVEL_PANEL_CLASS + ' oj-bg-neutral-0'
    panel.setAttribute('id', id)
    const input = doc.createElement('input')
    input.setAttribute('type', 'text')
    input.className = 'mateu-level-switcher-input oj-typography-body-md'
    input.setAttribute('aria-label', chromeText('findRecord'))
    input.setAttribute('placeholder', chromeText('findRecord'))
    input.setAttribute('autocomplete', 'off')
    input.setAttribute('aria-controls', id + '-list')
    const list = doc.createElement('ul')
    list.setAttribute('role', 'listbox')
    list.setAttribute('id', id + '-list')
    list.setAttribute('aria-label', button.getAttribute('aria-label') || '')
    list.className = 'mateu-level-switcher-list'
    const empty = doc.createElement('div')
    empty.className = 'mateu-level-switcher-empty oj-typography-body-sm oj-text-color-secondary'
    empty.textContent = chromeText('noRecordMatches')
    empty.hidden = true
    panel.appendChild(input)
    panel.appendChild(list)
    panel.appendChild(empty)
    const box = typeof button.getBoundingClientRect === 'function' ? button.getBoundingClientRect() : null
    if (box) {
      panel.style.top = Math.round(box.bottom + 4) + 'px'
      panel.style.left = Math.round(box.left) + 'px'
    }
    doc.body.appendChild(panel)
    button.setAttribute('aria-expanded', 'true')
    button.setAttribute('aria-controls', id)
    open = { panel, button, input, list, empty, id, trail, index, query: '', answer: null, entries: [], active: -1, timer: null, seq: 0 }
    paint()
    try { input.focus() } catch (e) { /* not focusable */ }
  }

  doc.addEventListener('click', (e) => {
    const t = e.target && e.target.closest ? e.target : null
    if (!t) return
    const button = t.closest('.mateu-level-switch')
    if (button) {
      e.preventDefault()
      const same = open && open.button === button
      close(false)
      if (!same) openFor(button)
      return
    }
    if (!open) return
    const option = t.closest('[data-level-entry]')
    if (option && open.panel.contains(option)) { pick(Number(option.getAttribute('data-level-entry'))); return }
    if (!open.panel.contains(t)) close(false)
  }, true)

  doc.addEventListener('input', (e) => {
    if (!open || e.target !== open.input) return
    open.query = String(open.input.value == null ? '' : open.input.value)
    // the answer belonged to the previous text: until the new one arrives, the local filter rules
    open.answer = null
    open.active = -1
    paint()
    if (open.timer) timers.clear(open.timer)
    open.timer = levelSearchOf(open.trail[open.index].route) ? timers.set(ask, delay) : null
  }, true)

  doc.addEventListener('keydown', (e) => {
    if (!open || !open.panel.contains(e.target)) return
    const n = open.entries.length
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!n) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      open.active = open.active < 0 ? (step > 0 ? 0 : n - 1) : (open.active + step + n) % n
      paint()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (open.active >= 0) pick(open.active)
    } else if (e.key === 'Tab') {
      close(false)
    }
  }, true)

  // a navigation (any): the panel belonged to the page that is going
  if (win && typeof win.addEventListener === 'function') win.addEventListener('popstate', () => close(false))
  return true
}

/** Test seam: whether a panel is open. */
export function levelSwitcherOpen(doc = typeof document !== 'undefined' ? document : null) {
  return !!(doc && doc.querySelector('.' + LEVEL_PANEL_CLASS))
}
