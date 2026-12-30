// Paints a converted component page and says what is visible: through a running Mateu server (the
// app's own route) or in the built visual editor with no server behind it.
import http from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

export function playwright() {
  const from = process.env.PLAYWRIGHT_FROM || join(import.meta.dirname, '..', 'package.json')
  try {
    return createRequire(from)('@playwright/test')
  } catch {
    return createRequire(join(process.env.HOME, 'IdeaProjects/mateu-34-candidate/e2e/package.json'))('@playwright/test')
  }
}

/** Runs in the page: visible texts, attributes of visible elements, what has ink, under `root`. */
function inspect(mode) {
  const root = mode === 'editor'
    ? document.querySelector('mateu-visual-editor').shadowRoot.querySelector('editor-canvas')
    : document.body
  const texts = [], hiddenTexts = [], attrs = []
  let ink = 0, inkW = 0, inkH = 0, canvas = 0
  const rgbaClear = (c) => c === 'transparent' || c === 'rgba(0, 0, 0, 0)'
  const shown = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1
  }
  const walk = (n) => {
    if (n.nodeType === 3) {
      const s = n.data.trim()
      if (!s) return
      const range = document.createRange()
      range.selectNodeContents(n)
      const r = range.getBoundingClientRect()
      const p = n.parentElement ?? n.parentNode?.host
      const ok = r.width > 1 && r.height > 1 && (!p || p.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false)
      ;(ok ? texts : hiddenTexts).push(n.data)
      return
    }
    if (n.nodeType === 1) {
      if (/^(STYLE|SCRIPT|TEMPLATE)$/.test(n.tagName)) return
      if (shown(n)) {
        for (const k of ['placeholder', 'value', 'title', 'aria-label', 'alt', 'src', 'label', 'data-text']) {
          if (n.getAttribute(k)) attrs.push(n.getAttribute(k))
        }
        if (typeof n.value === 'string' && n.value) attrs.push(n.value)
        const r = n.getBoundingClientRect()
        const s = getComputedStyle(n)
        const page = r.width > innerWidth * 0.9 && r.height > innerHeight * 0.8
        const drawn = /^(img|svg|canvas|input|textarea|hr|iframe)$/i.test(n.tagName) ||
          (!page && (parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0 || !rgbaClear(s.backgroundColor) || s.backgroundImage !== 'none'))
        if (n.tagName === 'CANVAS') canvas++
        if (drawn) { ink++; inkW = Math.max(inkW, r.width); inkH = Math.max(inkH, r.height) }
      }
    }
    if (n.shadowRoot) walk(n.shadowRoot)
    if (n.tagName === 'SLOT' && n.assignedNodes().length) return // walked where they live
    n.childNodes.forEach(walk)
  }
  walk(root)
  return { texts: texts.join(' ').replace(/\s+/g, ' '), hidden: hiddenTexts.join(' ').replace(/\s+/g, ' '), attrs: attrs.join(' '), ink, size: [Math.round(inkW), Math.round(inkH)], canvas }
}

const BAD = /Unknown metadata|Cannot display|not supported|Unsupported component/i

export function judge(seen, typed) {
  const missing = [], attrOnly = [], hiddenOnly = []
  for (const s of typed) {
    const t = s.replace(/\*\*/g, '')
    if (seen.texts.includes(t)) continue
    if (seen.attrs.includes(t)) attrOnly.push(s)
    else if (seen.hidden.includes(t)) hiddenOnly.push(s)
    else missing.push(s)
  }
  return { missing, attrOnly, hiddenOnly, bad: BAD.exec(seen.texts)?.[0] ?? null, empty: seen.ink === 0 && !seen.texts.trim(), size: seen.size, canvas: seen.canvas, text: seen.texts.slice(0, 160) }
}

async function settle(page, mode, typed, max) {
  const until = Date.now() + max
  let previous = '', seen
  for (;;) {
    await page.waitForTimeout(350)
    seen = await page.evaluate(inspect, mode)
    const now = seen.texts + seen.ink
    const all = typed.every((s) => seen.texts.includes(s.replace(/\*\*/g, '')) || seen.attrs.includes(s))
    if ((now === previous && (all || seen.ink > 0 || seen.texts) && (all || Date.now() > until - max / 2)) || Date.now() > until) return seen
    previous = now
  }
}

const listen = (log) => (page) => {
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|status of 404/.test(m.text())) log.push(m.text().slice(0, 240)) })
  page.on('pageerror', (e) => log.push('PAGEERROR ' + e.message.slice(0, 240)))
}

async function reveal(page, design, mode, log) {
  const target = page.getByText(design.open[1]).first()
  await (design.open[0] === 'hover' ? target.hover({ timeout: 2000 }) : target.click({ timeout: 2000 })).catch(() => log.push('could not ' + design.open[0]))
  await page.waitForTimeout(900)
  return page.evaluate(inspect, mode)
}

/** The route `design.slug` of the app at `base`. */
export async function paintServer(browser, base, design, shot) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
  const log = []
  listen(log)(page)
  try {
    await page.goto(`${base}/${design.slug}`, { timeout: 8000 })
    let seen = await settle(page, 'server', design.typed, 3500)
    // what is folded away until the visitor opens it is looked for after opening it
    if (design.open && judge(seen, design.typed).missing.length) seen = await reveal(page, design, 'server', log)
    await page.screenshot({ path: shot })
    return { ...judge(seen, design.typed), errors: [...new Set(log)].slice(0, 3) }
  } catch (e) {
    return { missing: design.typed, attrOnly: [], hiddenOnly: [], errors: [e.message.slice(0, 200), ...log].slice(0, 3) }
  } finally {
    await page.close()
  }
}

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', woff2: 'font/woff2' }

/** Serves the built visual editor `root`; with `backend`, what it lacks goes to that server. */
export async function editorSite(root, backend) {
  const srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0])
    if (p === '/') p = '/index.html'
    const f = join(root, p)
    if (q.method !== 'GET' || !f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) {
      if (!backend) { r.statusCode = 404; return r.end() }
      const headers = { ...q.headers, host: new URL(backend).host }
      delete headers.origin
      delete headers.referer
      const u = http.request(backend + q.url, { method: q.method, headers }, (x) => { r.writeHead(x.statusCode, x.headers); x.pipe(r) })
      u.on('error', () => { r.statusCode = 502; r.end() })
      return q.pipe(u)
    }
    r.setHeader('content-type', TYPES[f.split('.').pop()] || 'application/octet-stream')
    r.end(readFileSync(f))
  })
  await new Promise((o) => srv.listen(0, '127.0.0.1', o))
  return { url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() }
}

/** The page's YAML open in the editor, with `project` as the folder's other files. */
export async function paintEditor(browser, url, design, files, project, shot) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 800 } })
  const log = []
  listen(log)(page)
  const path = files[0].path
  const all = { ...project, [path]: files[0].text }
  try {
    await page.addInitScript(({ path, all }) => {
      const send = (m) => setTimeout(() => window.postMessage(m, location.origin), 0)
      const list = () => Object.entries(all).map(([path, content]) => ({ path, content }))
      window.__mateuHost = { postMessage(m) {
        if (m.type === 'ready') send({ type: 'init', yaml: all[path], baseUrl: '', path })
        else if (m.type === 'listFiles') send({ type: 'files', files: list() })
        else if (m.type === 'listImages') send({ type: 'images', images: [] })
      } }
    }, { path, all })
    await page.goto(url, { timeout: 8000 })
    await page.waitForFunction(() => document.querySelector('mateu-visual-editor')?.shadowRoot?.querySelector('editor-canvas'), null, { timeout: 8000 })
    const seen = await settle(page, 'editor', design.typed, 3500)
    await page.locator('editor-canvas').screenshot({ path: shot, timeout: 4000 })
    return { ...judge(seen, design.typed), errors: [...new Set(log)].slice(0, 3) }
  } catch (e) {
    return { missing: design.typed, attrOnly: [], hiddenOnly: [], errors: [e.message.slice(0, 200), ...log].slice(0, 3) }
  } finally {
    await page.close()
  }
}
