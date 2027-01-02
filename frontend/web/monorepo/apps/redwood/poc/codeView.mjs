// `<mateu-code spec="{…}">`: the Code component — a piece of code as written, with its file name and
// Copy, line numbers that are not part of a selection (a button that runs an action when the code says
// so; with Shift, for all the lines from the last one), the difference with an earlier version (long
// unchanged runs folded, together or in two columns) and colours, from highlight.js on the CDN when there is code on the screen (without it the code reads the same).
// The text only ever becomes text nodes, or the highlighter's own escaped HTML: never a template.
// The rules (lines, difference, folding, notes) are the web renderer's own (libs/mateu codeText.ts, bundled).
// A note's content is drawn by the page, as any other: the code is cut under each noted line into parts,
// one <mateu-code> each, and the contents go between them (core/content.mjs).
import { chromeText } from './i18n.mjs'
import { mateuBundleResolver } from './vendor/bundleResolver.mjs'

export const HIGHLIGHT_JS = 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.11.1/highlight.min.js'
export const HIGHLIGHT_JS_INTEGRITY = 'sha512-EBLzUL8XLl+va/zAsmXwS7Z2B1F9HUHkZwyS/VKwh3S7T/U0nF4BaU29EP/ZSf6zgiIxYAnKLu6bJ8dqpmX5uw=='
/** Above this size the colours cost more than they help. */
const HIGHLIGHT_MOST = 500000

let highlighterLoading = null
/** highlight.js, once; undefined when it cannot be had (offline, a CSP): the next one tries again. */
function highlighterOf(win) {
  if (win.hljs) return Promise.resolve(win.hljs)
  if (!highlighterLoading) {
    highlighterLoading = new Promise((resolve) => {
      const script = win.document.createElement('script')
      script.src = HIGHLIGHT_JS
      script.integrity = HIGHLIGHT_JS_INTEGRITY
      script.crossOrigin = 'anonymous'
      script.onload = () => resolve(win.hljs)
      script.onerror = () => { highlighterLoading = null; resolve(undefined) }
      win.document.head.appendChild(script)
    })
  }
  return highlighterLoading
}

/** The highlighted HTML of a text, or undefined: no such language, too long, or no highlighter. */
export async function highlightedCode(win, text, language) {
  if (!language || text.length > HIGHLIGHT_MOST) return undefined
  const hljs = await highlighterOf(win)
  if (!hljs || !hljs.getLanguage(language)) return undefined
  return hljs.highlight(text, { language, ignoreIllegals: true }).value
}

/** A light text around it means a dark page, whatever the theme calls its dark mode. */
export function codeOnDark(win, el) {
  const color = win.getComputedStyle ? win.getComputedStyle(el).color : ''
  const [r, g, b] = (String(color).match(/[\d.]+/g) || ['0', '0', '0']).map(Number)
  return 0.299 * r + 0.587 * g + 0.114 * b > 140
}

/** Narrower than this (itself, not the window), two columns leave too little of each line. */
const TWO_COLUMNS = 700
const SIGNS = { same: ' ', added: '+', removed: '−' }

/**
 * The whole code laid out, and cut in parts under each noted line. The same however wide: in two columns
 * the removed and the added lines of a change face each other, together they go one after the other.
 */
export function codeLayout(spec, unfolded = new Set()) {
  const { linesOf, diffRows, placedNotes, codeItems } = mateuBundleResolver
  const firstLine = Number(spec.firstLine) || 1
  const now = linesOf(spec.code || '')
  const old = spec.before == null ? null : linesOf(spec.before)
  const rows = old ? diffRows(old, now) : now.map((_, after) => ({ kind: 'same', after }))
  const placed = placedNotes(rows, spec.notes || [], firstLine)
  const items = codeItems({ rows, notes: placed, folding: !!old, unfolded, sideBySide: !!(spec.sideBySide && old) })
  const parts = [{ items: [], notes: [] }]
  for (const item of items) {
    const part = parts[parts.length - 1]
    if (item.kind !== 'notes') { part.items.push(item); continue }
    part.notes = item.notes
    parts.push({ items: [], notes: [] })
  }
  if (parts.length > 1 && !parts[parts.length - 1].items.length) parts.pop()
  return { firstLine, now, old, placed, parts }
}

export function defineCodeView(win = typeof window !== 'undefined' ? window : null) {
  if (!win || !win.customElements || win.customElements.get('mateu-code')) return
  const doc = win.document
  const make = (tag, className, text) => {
    const el = doc.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }
  // what a person did with each code, shared by its parts and kept across the redraws
  const memories = new Map()
  const everyCode = new Set()
  class MateuCode extends win.HTMLElement {
    static get observedAttributes() { return ['spec'] }
    connectedCallback() {
      everyCode.add(this)
      this.refresh()
      if (!this.sizes && win.ResizeObserver) {
        this.sizes = new win.ResizeObserver(() => { if (this.spec && this.spec.sideBySide && this.columns !== this.wide()) this.render() })
        this.sizes.observe(this)
      }
    }
    disconnectedCallback() {
      everyCode.delete(this)
      if (this.sizes) { this.sizes.disconnect(); this.sizes = null }
    }
    attributeChangedCallback() { if (this.isConnected) this.refresh() }
    wide() { return this.clientWidth >= TWO_COLUMNS }
    refresh() {
      const raw = this.getAttribute('spec') || '{}'
      if (raw === this.raw) return
      this.raw = raw
      let spec = {}
      try { spec = JSON.parse(raw) } catch (e) { /* nothing to draw */ }
      this.spec = spec
      this.group = JSON.stringify([spec.fileName, spec.code, spec.before])
      if (!memories.has(this.group)) memories.set(this.group, { unfolded: new Set() })
      this.memory = memories.get(this.group)
      this.coloured = {}
      this.copied = false
      this.render()
      void this.colour(spec, raw)
    }
    async colour(spec, raw) {
      const language = spec.language || (/\.([a-z0-9]+)$/i.exec(spec.fileName || '') || [])[1]
      const code = await highlightedCode(win, spec.code || '', language)
      const before = spec.before == null ? undefined : await highlightedCode(win, spec.before, language)
      if (code === undefined || raw !== this.raw) return
      const { htmlLinesOf } = mateuBundleResolver
      this.coloured = { code: htmlLinesOf(code), before: before === undefined ? undefined : htmlLinesOf(before) }
      this.render()
    }
    /** All the parts of this code on the screen, in order. */
    siblings() {
      return [...everyCode].filter((el) => el.group === this.group)
        .sort((a, b) => (Number(a.spec.part) || 0) - (Number(b.spec.part) || 0))
    }
    numbers(side) {
      return this.siblings().flatMap((el) => [...el.querySelectorAll('.mateu-code-number')]
        .filter((b) => b.getAttribute('data-side') === side))
    }
    pick(to, upTo) {
      const { rangeTo } = mateuBundleResolver
      const memory = this.memory
      const [line, endLine] = upTo ? rangeTo(memory.picked, to) : [to.line, to.line]
      if (!upTo || (memory.picked && memory.picked.side) !== to.side) memory.picked = to
      memory.at = to
      this.dispatchEvent(new win.CustomEvent('codeLine', { bubbles: true, detail: { actionId: this.spec.lineActionId,
        parameters: { _line: line, _endLine: endLine, ...(this.spec.before != null ? { _side: to.side } : {}) } } }))
    }
    onNumberKey(event, button) {
      const side = button.getAttribute('data-side')
      const all = this.numbers(side)
      const across = (of) => button.parentElement.parentElement.querySelector('.mateu-code-number[data-side="' + of + '"]')
        || button.parentElement.querySelector('.mateu-code-number[data-side="' + of + '"]')
      const to = event.key === 'ArrowDown' ? all[all.indexOf(button) + 1]
        : event.key === 'ArrowUp' ? all[all.indexOf(button) - 1]
        : event.key === 'Home' ? all[0]
        : event.key === 'End' ? all[all.length - 1]
        : event.key === 'ArrowLeft' ? across('before')
        : event.key === 'ArrowRight' ? across('after') : undefined
      if (to === undefined && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      if (!to) return
      this.memory.at = { line: Number(to.getAttribute('data-n')), side: to.getAttribute('data-side') }
      // one stop of the keyboard in each part
      const owner = this.siblings().find((el) => [...el.querySelectorAll('.mateu-code-number')].includes(to))
      for (const b of owner.querySelectorAll('.mateu-code-number')) b.setAttribute('tabindex', b === to ? '0' : '-1')
      to.focus()
    }
    render() {
      const { markOf } = mateuBundleResolver
      const spec = this.spec
      const memory = this.memory
      const { firstLine, now, old, placed, parts } = codeLayout(spec, memory.unfolded)
      const at = Number(spec.part) || 0
      const part = parts[at] || { items: [], notes: [] }
      this.columns = !!(spec.sideBySide && old && this.wide())
      this.textContent = ''
      this.classList.add('mateu-code')
      this.classList.toggle('mateu-code-dark', codeOnDark(win, this.parentElement || this))
      this.classList.toggle('mateu-code-wrap', !!spec.wrapLines)
      this.classList.toggle('mateu-code-columns', this.columns)

      if (at === 0) {
        const header = make('div', 'mateu-code-header')
        header.appendChild(make('span', 'mateu-code-name', spec.fileName || ''))
        const copy = make('button', 'mateu-code-copy', chromeText(this.copied ? 'copied' : 'copy'))
        copy.type = 'button'
        copy.addEventListener('click', () => this.copy())
        header.appendChild(copy)
        this.appendChild(header)
      }

      const box = make('div', 'mateu-code-scroll')
      box.setAttribute('tabindex', '0')
      box.setAttribute('role', 'group')
      box.setAttribute('aria-label', spec.fileName || chromeText('codeBlock'))
      if (spec.lineActionId) box.setAttribute('aria-description', chromeText('codeKeys'))
      const lines = make('div', 'mateu-code-lines')
      const numbered = !!(spec.lineNumbers || spec.lineActionId)
      const buttons = []
      const markOn = (row, side) => (placed.length ? markOf(placed, row, side, firstLine) : undefined)
      const mark = (row, side) => {
        const el = make('span', 'mateu-code-mark')
        const kind = row && markOn(row, side)
        if (kind) el.setAttribute('data-m', kind)
        if (kind && !spec.lineActionId && (kind === 'one' || kind === 'start')) {
          el.setAttribute('role', 'img')
          el.setAttribute('aria-label', chromeText('codeMarked'))
        }
        return el
      }
      const number = (row, side) => {
        const index = row[side]
        if (index === undefined) return make('span', 'mateu-code-number')
        const line = index + firstLine
        if (!spec.lineActionId) return make('span', 'mateu-code-number', String(line))
        const button = make('button', 'mateu-code-number', String(line))
        button.type = 'button'
        button.setAttribute('data-n', String(line))
        button.setAttribute('data-side', side)
        button.setAttribute('aria-label', [chromeText('codeLine', { line }),
          ...(side === 'before' ? [chromeText('codePrevious')] : []),
          ...(markOn(row, side) ? [chromeText('codeMarked').toLowerCase()] : [])].join(', '))
        // Shift and a click would select the code between both
        button.addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault() })
        button.addEventListener('keydown', (e) => this.onNumberKey(e, button))
        button.addEventListener('click', (e) => this.pick({ line, side }, !!(e && e.shiftKey)))
        buttons.push({ button, line, side })
        return button
      }
      const text = (row) => {
        const removed = row.kind === 'removed'
        const index = removed ? row.before : row.after
        const html = removed ? this.coloured.before && this.coloured.before[index] : this.coloured.code && this.coloured.code[index]
        const el = make('span', 'mateu-code-text')
        if (html !== undefined) el.innerHTML = html
        else el.textContent = removed ? old[index] : now[index]
        return el
      }
      const cells = (parent, list) => list.filter(Boolean).forEach((cell) => parent.appendChild(cell))
      const sign = (row) => make('span', 'mateu-code-sign', SIGNS[row.kind])
      const marked = () => (placed.length ? true : false)
      const line = (row) => {
        const el = make('div', 'mateu-code-line' + (row.kind === 'same' ? '' : ' mateu-code-' + row.kind))
        cells(el, [marked() && mark(row), ...(numbered ? (old ? [number(row, 'before'), number(row, 'after')] : [number(row, 'after')]) : []),
          old && sign(row), text(row)])
        lines.appendChild(el)
      }
      const half = (row, side) => {
        const el = make('div', 'mateu-code-half' + (!row ? ' mateu-code-none' : row.kind === 'same' ? '' : ' mateu-code-' + row.kind))
        if (row) cells(el, [marked() && mark(row, side), numbered && number(row, side), sign(row), text(row)])
        return el
      }
      // removed and added lines waiting to be written one after the other (two columns asked, no room)
      let left = []
      let right = []
      const flush = () => { left.forEach(line); right.forEach(line); left = []; right = [] }
      for (const item of part.items) {
        if (item.kind === 'fold') {
          flush()
          const fold = make('button', 'mateu-code-fold', chromeText('codeUnchanged', { count: item.rows.length }))
          fold.type = 'button'
          fold.addEventListener('click', () => {
            for (const row of item.rows) memory.unfolded.add(row)
            for (const el of this.siblings()) el.render()
          })
          lines.appendChild(fold)
        } else if (item.kind === 'row') line(item.row)
        else if (this.columns) {
          const pair = make('div', 'mateu-code-pair')
          cells(pair, [half(item.left, 'before'), half(item.right, 'after')])
          lines.appendChild(pair)
        } else if (item.left && item.left === item.right) { flush(); line(item.left) }
        else {
          if (item.left) left.push(item.left)
          if (item.right) right.push(item.right)
        }
      }
      flush()
      // the keyboard's stop: where it was, if it is here, or the first number
      const stop = buttons.find((b) => memory.at && memory.at.line === b.line && memory.at.side === b.side) || buttons[0]
      for (const b of buttons) b.button.setAttribute('tabindex', b === stop ? '0' : '-1')
      box.appendChild(lines)
      this.appendChild(box)
      for (const note of part.notes) {
        const label = note.from === note.to ? chromeText('codeNote', { line: note.to })
          : chromeText('codeNoteLines', { line: note.from, endLine: note.to })
        this.appendChild(make('span', 'mateu-sr-only', note.side === 'before' ? label + ', ' + chromeText('codePrevious') : label))
      }
    }
    async copy() {
      try { await win.navigator.clipboard.writeText(this.spec.code || '') } catch (e) { return }
      this.copied = true
      this.render()
      win.setTimeout(() => { this.copied = false; this.render() }, 2000)
    }
  }
  win.customElements.define('mateu-code', MateuCode)
}
