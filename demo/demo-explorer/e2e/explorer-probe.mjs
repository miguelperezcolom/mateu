// The Explorer probe: opens EVERY entry page in a real browser and checks that it works.
//
//   cd demo/demo-explorer && mvn test        (writes target/explorer-entries.json, the list it opens)
//   start the Explorer (mvn spring-boot:run, or remotes/run.sh for the distributed entries too)
//   node e2e/explorer-probe.mjs
//
// Per entry: the page loads with no console error, no error marker ("Unknown metadata type",
// "Page not found", "Something went wrong"…), every example card shows something besides its title,
// and "View code" opens the drawer with the code of the example, in each language tab on screen. An entry that fails but declares a `knownIssue:` is
// REPORTED, not failed (KNOWN_BUGS=strict fails on them too). What an example does ON PURPOSE (a
// 403 of a permissions demo, a down remote) is listed in the entry's `probeAllows:`.
//
// With RENDERER=<name> (vaadin-lit, vaadin-aura, primer, ui5, slds, redwood) the same checks run on
// that renderer; without it, on the default one.
//
// Env: EXPLORER_URL (default http://localhost:${EXPLORER_PORT:-8640}), PROBE_ONLY=<substring of a
// route>, PROBE_CONCURRENCY (4), PROBE_REPORT=<file> (a markdown summary), PLAYWRIGHT_FROM=<dir
// whose node_modules has playwright> (default: the repo's e2e/).
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(resolve(process.env.PLAYWRIGHT_FROM || resolve(here, '../../../e2e'), 'package.json'))
const { chromium } = require('playwright')

const EXPLORER = process.env.EXPLORER_URL || `http://localhost:${process.env.EXPLORER_PORT || 8640}`
const strict = process.env.KNOWN_BUGS === 'strict'
const only = process.env.PROBE_ONLY
const renderer = process.env.RENDERER || ''
const LANGUAGES = ['C#', 'TypeScript', 'Python', 'Rust']
const concurrency = Number(process.env.PROBE_CONCURRENCY || 4)
const manifest = resolve(here, '../target/explorer-entries.json')

let entries
try {
  entries = JSON.parse(readFileSync(manifest, 'utf8'))
} catch {
  console.error(`No ${manifest}: run "mvn test" in demo/demo-explorer first.`)
  process.exit(2)
}
if (only) entries = entries.filter((e) => e.route.includes(only))

// texts that mean the screen is broken
const ERROR_MARKERS = [
  'Unknown metadata type',
  'Page not found',
  'Something went wrong',
  'An unexpected error occurred',
  'Cannot build ',
  'was not found in the jar',
  'There is no Explorer entry',
]
// console noise that is not the page's fault
const IGNORED_CONSOLE = [
  /Download the React DevTools/,
  /\[vite\]/,
  /favicon\.ico/,
]

const browser = await chromium.launch()

/** Deep text of the page and of every card, shadow roots and slots included. */
const snapshot = (page, examples) =>
  page.evaluate((examples) => {
    const textOf = (root) => {
      const out = []
      const walk = (n) => {
        if (n.nodeType === 3) {
          const t = n.textContent.trim()
          if (t) out.push(t)
          return
        }
        if (n.nodeType !== 1 && n.nodeType !== 11) return
        if (n.nodeType === 1 && ['STYLE', 'SCRIPT', 'TEMPLATE'].includes(n.tagName)) return
        if (n.shadowRoot) {
          walk(n.shadowRoot)
          return
        }
        if (n.tagName === 'SLOT') {
          n.assignedNodes().forEach(walk)
          return
        }
        n.childNodes.forEach(walk)
      }
      walk(root)
      return out.join(' | ')
    }
    const cards = []
    const visit = (n) => {
      if (n.nodeType !== 1 && n.nodeType !== 11) return
      if (n.nodeType === 1 && n.tagName === 'VAADIN-CARD') {
        const r = n.getBoundingClientRect()
        const titleEl = [...n.children].find((c) => c.getAttribute('slot') === 'title')
        const title = titleEl ? textOf(titleEl) : n.getAttribute('card-title') || ''
        const all = textOf(n)
        // the button of the card's header is not the example
        const body = (all.startsWith(title) ? all.slice(title.length).replace(/^ \| /, '') : all)
          .replace(/^View code( \| |$)/, '')
        cards.push({ title, body, visible: r.width > 0 && r.height > 0, height: r.height })
      }
      if (n.shadowRoot) visit(n.shadowRoot)
      n.childNodes.forEach(visit)
    }
    visit(document.body)
    if (!cards.length) {
      // another renderer: the card is what holds the example's title, whatever it is drawn with
      const parentOf = (n) => n.assignedSlot || n.parentElement || n.getRootNode().host || null
      const seek = (n, title) => {
        if (n.nodeType === 1 && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim() === title)) {
          for (let up = n; up; up = parentOf(up)) {
            if (up.nodeType === 1 && (up.dataset?.mateuType === 'Card' || up.classList.contains('oj-panel'))) return up
          }
        }
        for (const c of [...(n.shadowRoot ? n.shadowRoot.childNodes : []), ...n.childNodes]) {
          const found = c.nodeType === 1 || c.nodeType === 11 ? seek(c, title) : null
          if (found) return found
        }
        return null
      }
      for (const title of examples) {
        const card = seek(document.body, title)
        if (!card) continue
        const r = card.getBoundingClientRect()
        const body = textOf(card).split(' | ').filter((t) => t !== title && t !== 'View code').join(' | ')
        cards.push({ title, body, visible: r.width > 0 && r.height > 0, height: r.height })
      }
    }
    return { text: textOf(document.body), cards }
  }, examples)

const probe = async (entry) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 2000 } })
  const page = await ctx.newPage()
  const consoleErrors = []
  const failedCalls = []
  page.on('console', (m) => {
    if (m.type() !== 'error') return
    const t = m.text()
    if (IGNORED_CONSOLE.some((r) => r.test(t))) return
    consoleErrors.push(t.slice(0, 300))
  })
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${String(e.message).slice(0, 300)}`))
  page.on('response', (r) => {
    if (r.url().includes('/mateu/') && r.status() >= 500) failedCalls.push(`${r.status()} ${r.url()}`)
  })
  const problems = []
  let snap = { text: '', cards: [] }
  try {
    await page.goto(`${EXPLORER}/${entry.route}${renderer ? '?renderer=' + renderer : ''}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    // settle: the title is drawn, every example card has content (islands load on their own). Where
    // the examples are tabs, one is drawn at a time: each is opened in turn.
    const tabs = entry.tabs?.length ? entry.tabs : [null]
    for (const [i, tab] of tabs.entries()) {
      if (tab) {
        const handle = page.getByRole('tab', { name: tab, exact: true }).first()
        await handle.waitFor({ timeout: 25000 })
        await handle.click()
      }
      const titles = tab ? [entry.examples[i]] : entry.examples
      const until = Date.now() + 25000
      let now
      for (;;) {
        await page.waitForTimeout(500)
        now = await snapshot(page, titles)
        const ready = now.text.includes(entry.title) && titles.every((t) => cardOf(now, t)?.body)
        if (ready || Date.now() > until) break
      }
      await page.waitForTimeout(tab ? 500 : 1000) // late errors
      now = await snapshot(page, titles)
      // one code button per example in view: a renderer may draw a card's header twice
      const buttons = await page.getByRole('button', { name: 'View code', exact: true }).filter({ visible: true }).count()
      if (buttons > Math.max(1, titles.length)) problems.push(`${buttons} "View code" buttons for ${titles.length} example(s)`)
      snap = { text: now.text, cards: tab ? [...snap.cards, ...now.cards.filter((c) => c.title === titles[0])] : now.cards }
    }
  } catch (e) {
    problems.push(`load: ${String(e.message).split('\n')[0]}`)
  }
  const body = snap.text
  const allowed = (text) => (entry.probeAllows || []).some((a) => text.includes(a))
  if (!snap.text.includes(entry.title)) problems.push('the entry title is not drawn')
  // error texts are looked for where the examples run (an entry's description may quote them)
  const drawn = snap.cards.length ? snap.cards.map((c) => c.body).join(' | ') : body
  for (const m of ERROR_MARKERS) if (drawn.includes(m) && !allowed(m)) problems.push(`shows "${m}"`)
  for (const t of entry.examples) {
    const card = cardOf(snap, t)
    if (!card) problems.push(`example "${t}": no card (cards: ${snap.cards.map((c) => c.title.slice(0, 40)).join(" / ")})`)
    else if (!card.body) problems.push(`example "${t}": the card is empty`)
    else if (!card.visible) problems.push(`example "${t}": the card is not visible`)
  }
  if (entry.notDemonstrable && !body.includes('Not demonstrable live')) problems.push('no "not demonstrable" notice')
  if (entry.codeFiles > 0 && !problems.length) {
    try {
      await page.getByRole('button', { name: 'View code', exact: true }).filter({ visible: true }).first().click({ timeout: 5000 })
      const code = page.locator('explorer-code-view pre code').filter({ visible: true }).first() // the open tab
      await code.waitFor({ timeout: 10000 })
      const text = await code.textContent()
      if (text.length < 40 || text.includes('could not be read')) problems.push('the code is (almost) empty')
      if ((await code.locator('span').count()) === 0) problems.push('the code has no colours')
      // each language on screen shows ITS code (those behind a strip's overflow menu are not opened)
      let before = text
      for (const language of LANGUAGES) {
        const tab = page.getByRole('tab', { name: language, exact: true }).filter({ visible: true }).last()
        if (!(await tab.count()) || (await tab.getAttribute('aria-selected')) === 'true') continue // the open one: read above
        await tab.click({ timeout: 5000 })
        const shown = () => page.locator('explorer-code-view pre code').filter({ visible: true }).first().textContent({ timeout: 1000 }).catch(() => '')
        const limit = Date.now() + 8000
        let now = await shown()
        while ((now === before || now.length < 40) && Date.now() < limit) {
          await page.waitForTimeout(100)
          now = await shown()
        }
        if (now === before || now.length < 40) problems.push(`the ${language} tab does not show its code`)
        before = now
      }
      await page.waitForTimeout(300) // late errors
    } catch (e) {
      problems.push(`View code: ${String(e.message).split('\n')[0]}`)
    }
  }
  for (const c of consoleErrors) if (!allowed(c)) problems.push(`console: ${c}`)
  for (const c of failedCalls) problems.push(`server error: ${c}`)
  await ctx.close()
  const status = problems.length === 0 ? 'pass' : entry.knownIssue && !strict ? 'known' : 'fail'
  return { entry, status, problems }
}

// An example's card: the vaadin-card titled like it (its title slot). It has a body when it draws
// some text besides its title or, for content with no text (a chart, an image), is taller than a
// bare title.
function cardOf(snap, title) {
  const card = snap.cards.find((c) => c.title === title)
  if (!card) return null
  return { ...card, body: card.body.trim().length > 0 || card.height > 120 }
}

console.log(`Explorer ${EXPLORER} · ${renderer || 'default'} · ${entries.length} entries · concurrency ${concurrency}`)
const results = []
const queue = [...entries]
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (queue.length) {
      const entry = queue.shift()
      const r = await probe(entry)
      results.push(r)
      const mark = { pass: '✓', known: '!', fail: '✗' }[r.status]
      console.log(`  ${mark} ${entry.route}${r.status === 'known' ? '  [known issue]' : ''}`)
      for (const p of r.problems) console.log(`      ${p}`)
    }
  }),
)
await browser.close()

results.sort((a, b) => a.entry.route.localeCompare(b.entry.route))
const count = (s) => results.filter((r) => r.status === s).length
const areas = [...new Set(results.map((r) => r.entry.route.split('/')[0]))]
const lines = [
  `| Area | Entries | Pass | Failed, known issue (reported) | Fail | Known issues declared |`,
  `|---|---|---|---|---|---|`,
  ...areas.map((a) => {
    const rs = results.filter((r) => r.entry.route.startsWith(a + '/'))
    const c = (s) => rs.filter((r) => r.status === s).length
    return `| ${a} | ${rs.length} | ${c('pass')} | ${c('known')} | ${c('fail')} | ${rs.filter((r) => r.entry.knownIssue).length} |`
  }),
  `| **total** | **${results.length}** | **${count('pass')}** | **${count('known')}** | **${count('fail')}** | **${results.filter((r) => r.entry.knownIssue).length}** |`,
]
const failing = results.filter((r) => r.status !== 'pass')
const detail = failing.map(
  (r) =>
    `- ${r.status === 'known' ? 'known issue' : '**FAIL**'} \`${r.entry.route}\`: ${r.problems.join('; ').slice(0, 400)}`,
)
console.log('\n' + lines.join('\n'))
if (process.env.PROBE_REPORT) writeFileSync(process.env.PROBE_REPORT, [...lines, '', ...detail, ''].join('\n'))
process.exit(count('fail') > 0 ? 1 : 0)
