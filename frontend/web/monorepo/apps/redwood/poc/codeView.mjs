// `<mateu-code spec="{…}">`: the Code component — a piece of code as written, with its file name and
// Copy, line numbers that are not part of a selection (a button that runs an action when the code says
// so), the difference with an earlier version (long unchanged runs folded) and colours, from
// highlight.js on the CDN when there is code on the screen (without it the code reads the same).
// The text only ever becomes text nodes, or the highlighter's own escaped HTML: never a template.
// The rules (lines, difference, folding) are the web renderer's own (libs/mateu codeText.ts, bundled).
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

export function defineCodeView(win = typeof window !== 'undefined' ? window : null) {
  if (!win || !win.customElements || win.customElements.get('mateu-code')) return
  const doc = win.document
  const make = (tag, className, text) => {
    const el = doc.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }
  class MateuCode extends win.HTMLElement {
    static get observedAttributes() { return ['spec'] }
    connectedCallback() { this.refresh() }
    attributeChangedCallback() { if (this.isConnected) this.refresh() }
    refresh() {
      const raw = this.getAttribute('spec') || '{}'
      if (raw === this.raw) return
      this.raw = raw
      let spec = {}
      try { spec = JSON.parse(raw) } catch (e) { /* nothing to draw */ }
      this.spec = spec
      this.coloured = {}
      this.unfolded = new Set()
      this.copied = false
      this.render()
      this.colour(spec, raw)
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
    render() {
      const { linesOf, diffRows, foldRows } = mateuBundleResolver
      const spec = this.spec
      const firstLine = Number(spec.firstLine) || 1
      const now = linesOf(spec.code || '')
      const old = spec.before == null ? null : linesOf(spec.before)
      this.textContent = ''
      this.classList.add('mateu-code')
      this.classList.toggle('mateu-code-dark', codeOnDark(win, this.parentElement || this))
      this.classList.toggle('mateu-code-wrap', !!spec.wrapLines)

      const header = make('div', 'mateu-code-header')
      header.appendChild(make('span', 'mateu-code-name', spec.fileName || ''))
      const copy = make('button', 'mateu-code-copy', chromeText(this.copied ? 'copied' : 'copy'))
      copy.type = 'button'
      copy.addEventListener('click', () => this.copy())
      header.appendChild(copy)
      this.appendChild(header)

      const box = make('div', 'mateu-code-scroll')
      box.setAttribute('tabindex', '0')
      box.setAttribute('role', 'group')
      box.setAttribute('aria-label', spec.fileName || chromeText('codeBlock'))
      const lines = make('div', 'mateu-code-lines')
      const numbered = !!(spec.lineNumbers || spec.lineActionId)
      const number = (index, side) => {
        if (index === undefined) return make('span', 'mateu-code-number')
        const line = index + firstLine
        if (!spec.lineActionId) return make('span', 'mateu-code-number', String(line))
        const button = make('button', 'mateu-code-number', String(line))
        button.type = 'button'
        button.setAttribute('aria-label', chromeText('codeLine', { line }))
        button.addEventListener('click', () => this.dispatchEvent(new win.CustomEvent('codeLine', { bubbles: true,
          detail: { actionId: spec.lineActionId, parameters: side ? { _line: line, _side: side } : { _line: line } } })))
        return button
      }
      const text = (plain, html) => {
        const el = make('span', 'mateu-code-text')
        if (html !== undefined) el.innerHTML = html
        else el.textContent = plain
        return el
      }
      const line = (kind, cells) => {
        const row = make('div', 'mateu-code-line' + (kind ? ' mateu-code-' + kind : ''))
        cells.forEach((cell) => row.appendChild(cell))
        lines.appendChild(row)
      }
      const coloured = this.coloured
      if (!old) {
        now.forEach((value, i) => line('', [...(numbered ? [number(i)] : []), text(value, coloured.code && coloured.code[i])]))
      } else {
        foldRows(diffRows(old, now)).forEach((group, at) => {
          if (group.folded && !this.unfolded.has(at)) {
            const fold = make('button', 'mateu-code-fold', chromeText('codeUnchanged', { count: group.rows.length }))
            fold.type = 'button'
            fold.addEventListener('click', () => { this.unfolded.add(at); this.render() })
            lines.appendChild(fold)
            return
          }
          group.rows.forEach((r) => {
            const removed = r.kind === 'removed'
            const index = removed ? r.before : r.after
            const html = removed ? coloured.before && coloured.before[index] : coloured.code && coloured.code[index]
            line(r.kind === 'same' ? '' : r.kind, [
              ...(numbered ? [number(r.before, 'before'), number(r.after, 'after')] : []),
              make('span', 'mateu-code-sign', r.kind === 'added' ? '+' : removed ? '−' : ' '),
              text(removed ? old[index] : now[index], html),
            ])
          })
        })
      }
      box.appendChild(lines)
      this.appendChild(box)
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
