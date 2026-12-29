import { readValue } from '../core/schema.js'

// Everything that comes from the page or the server gets here as text, and is written as text.

/** h('p', {class: 'dim', onclick}, 'text', child…). There is no way to give it markup. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value)
    else el.setAttribute(name, value === true ? '' : value)
  }
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false))
  return el
}

const LONG_TEXT = 600
const LONG_LIST = 100

/**
 * The JSON as a tree that opens and closes. `open`: how many levels are open; `openKeys`: those always open;
 * `marks`: top-level key → a short text beside it; `memory`: a Map that keeps what the reader opened;
 * `edit(path, before, after)`: makes the values editable, except where `fixed(key, value)`; it returns why not, if so.
 * `about(path)`: what the schema says of a value (core/schema.js).
 */
export function jsonTree(json, { open = 1, openKeys = [], marks, memory, edit, about, fixed = () => false } = {}) {
  const root = h('div', { class: 'json' })
  if (json !== null && typeof json === 'object') fill(root, json, 0, [])
  else root.append(leaf(undefined, json, []))
  return root

  function fill(into, value, from, path) {
    const isList = Array.isArray(value)
    const entries = isList ? value.map((v, i) => [i, v]) : Object.entries(value)
    if (!entries.length) into.append(h('div', { class: 'leaf p' }, isList ? '[ ]' : '{ }'))
    for (const [key, item] of entries.slice(from, from + LONG_LIST)) {
      const row = line(key, item, [...path, key])
      const mark = path.length ? undefined : marks?.get(key)
      if (mark) (row.localName === 'details' ? row.firstChild : row).append(h('span', { class: 'was' }, mark))
      into.append(row)
    }
    const left = entries.length - from - LONG_LIST
    if (left > 0) {
      const more = h('button', { onclick: () => { more.remove(); fill(into, value, from + LONG_LIST, path) } }, `Show ${Math.min(left, LONG_LIST)} more of ${left}`)
      into.append(more)
    }
  }

  function line(key, value, path) {
    const size = value !== null && typeof value === 'object' ? Object.keys(value).length : 0
    if (!size) return leaf(key, value, path)
    const inside = h('div', { class: 'in' })
    const at = path.join('/')
    const details = h('details', { ontoggle: () => {
      if (details.open && !inside.childNodes.length) fill(inside, value, 0, path)
      memory?.set(at, details.open)
    } }, h('summary', {}, name(key), h('span', { class: 'p' }, brief(value, size))), inside)
    if (memory?.get(at) ?? (path.length < open || openKeys.includes(key))) { fill(inside, value, 0, path); details.open = true }
    return details
  }

  function leaf(key, value, path) {
    const row = h('div', { class: 'leaf' }, key === undefined ? null : name(key))
    const kind = typeof value === 'string' ? 's' : value === null || value === undefined ? 'z' : typeof value === 'object' ? 'p' : 'b'
    const text = h('span', { class: kind }, kind === 's' ? JSON.stringify(value.slice(0, LONG_TEXT)) : kind === 'z' ? 'null' : kind === 'p' ? (Array.isArray(value) ? '[ ]' : '{ }') : String(value))
    row.append(text)
    if (edit && path.length && !path.some((k) => fixed(k, value))) {
      const start = () => editor(row, text, value, path)
      text.classList.add('edit')
      for (const [k, v] of Object.entries({ role: 'button', tabindex: '0', title: 'Click to edit', 'aria-label': `Edit ${key}: ${text.textContent}` })) text.setAttribute(k, v)
      text.addEventListener('click', start)
      text.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start() } })
    }
    if (kind === 's' && value.length > LONG_TEXT) {
      const more = h('button', { onclick: () => { text.textContent = JSON.stringify(value); more.remove() } }, `Show all (${value.length} characters)`)
      row.append(' … ', more)
    }
    return row
  }

  function editor(row, text, value, path) {
    const known = about?.(path)
    const label = `New value of ${path.at(-1)}`
    const why = h('span', { class: known?.description ? 'dim hint' : 'bad', role: 'status' }, known?.description ?? '')
    const input = known?.options
      ? h('select', { class: 'editor', 'aria-label': label }, ...[...new Set([value, null, ...known.options])].map((o) => h('option', {}, String(o))))
      : h('input', { class: 'editor', 'aria-label': label, spellcheck: 'false' })
    input.value = typeof value === 'string' ? value : JSON.stringify(value) ?? 'null'
    const first = input.value
    const close = () => { input.remove(); why.remove(); text.hidden = false }
    const refuse = (reason) => { why.className = 'bad'; why.textContent = reason }
    const save = async () => {
      if (input.value === first) { close(); text.focus(); return }
      const next = known?.options ? { value: [null, ...known.options].find((o) => String(o) === input.value) } : readValue(input.value, value, known)
      if (next.error) { refuse(next.error); return }
      const refused = await edit(path, value, next.value)
      if (refused) refuse(refused); else close()
    }
    if (known?.options) input.addEventListener('change', () => void save())
    input.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.key === 'Enter' && !known?.options) { e.preventDefault(); void save() }
      if (e.key === 'Escape') { e.preventDefault(); close(); text.focus() }
    })
    input.addEventListener('blur', () => { if (input.isConnected && input.value === first) close() })
    text.hidden = true
    text.after(input, why)
    input.focus()
    input.select?.()
  }
}

const name = (key) => h('span', {}, h('span', { class: 'k' }, String(key)), h('span', { class: 'p' }, ': '))

const brief = (value, size) => {
  if (Array.isArray(value)) return `[${size}]`
  const type = value.metadata?.type ?? value.type
  const id = typeof value.id === 'string' ? value.id : ''
  return typeof type === 'string' ? `{${size}} ${type}${id && id.length < 30 ? ' #' + id : ''}` : `{${size}}`
}

/** The clipboard API is closed to panels in some browsers: the old way works in all of them. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* below */ }
  const area = h('textarea', { style: 'position:fixed;opacity:0' })
  const back = document.activeElement
  area.value = text
  document.body.append(area)
  area.select()
  const done = document.execCommand('copy')
  area.remove()
  back?.focus?.()
  return done
}
