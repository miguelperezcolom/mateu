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

/** The JSON as a tree that opens and closes. `open`: how many levels are open; `openKeys`: those always open;
 * `changed`: top-level key → the value before the last answer. */
export function jsonTree(json, { open = 1, openKeys = [], changed } = {}) {
  const root = h('div', { class: 'json' })
  if (json !== null && typeof json === 'object') fill(root, json)
  else root.append(leaf(undefined, json))
  return root

  function fill(into, value, from = 0, depth = 1) {
    const entries = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value)
    if (!entries.length) into.append(h('div', { class: 'leaf p' }, Array.isArray(value) ? '[ ]' : '{ }'))
    for (const [key, item] of entries.slice(from, from + LONG_LIST)) {
      const row = line(key, item, depth)
      if (depth === 1 && changed?.has(key)) mark(row, changed.get(key))
      into.append(row)
    }
    const left = entries.length - from - LONG_LIST
    if (left > 0) {
      const more = h('button', { onclick: () => { more.remove(); fill(into, value, from + LONG_LIST, depth) } }, `Show ${Math.min(left, LONG_LIST)} more of ${left}`)
      into.append(more)
    }
  }

  function mark(row, before) {
    const text = before === undefined ? 'new' : before !== null && typeof before === 'object' ? 'changed' : `was ${JSON.stringify(before).slice(0, 80)}`
    ;(row.localName === 'details' ? row.firstChild : row).append(h('span', { class: 'was' }, text))
  }

  function line(key, value, depth) {
    const size = value !== null && typeof value === 'object' ? Object.keys(value).length : 0
    if (!size) return leaf(key, value)
    const inside = h('div', { class: 'in' })
    const details = h('details', { ontoggle: () => { if (details.open && !inside.childNodes.length) fill(inside, value, 0, depth + 1) } },
      h('summary', {}, name(key), h('span', { class: 'p' }, brief(value, size))), inside)
    if (depth < open || openKeys.includes(key)) { fill(inside, value, 0, depth + 1); details.open = true }
    return details
  }

  function leaf(key, value) {
    const row = h('div', { class: 'leaf' }, key === undefined ? null : name(key))
    if (typeof value === 'string') {
      const text = h('span', { class: 's' }, JSON.stringify(value.slice(0, LONG_TEXT)))
      row.append(text)
      if (value.length > LONG_TEXT) {
        const more = h('button', { onclick: () => { text.textContent = JSON.stringify(value); more.remove() } }, `Show all (${value.length} characters)`)
        row.append(' … ', more)
      }
    } else if (value === null || value === undefined) row.append(h('span', { class: 'z' }, 'null'))
    else if (typeof value === 'object') row.append(h('span', { class: 'p' }, Array.isArray(value) ? '[ ]' : '{ }'))
    else row.append(h('span', { class: 'b' }, String(value)))
    return row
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
