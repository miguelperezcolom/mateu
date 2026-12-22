/**
 * Screenshots of an app template, one per screen, plus what each screen reported: console errors,
 * failed Mateu requests and the renderer's "unsupported component" placeholder.
 *
 *   node app-templates-screenshots.mjs <base-url> <out-dir> <route>[=name] [<route>[=name] …]
 *
 * e.g. (the admin panel running on :8660 with -Dmateu.renderer=mateu-vaadin or mateu-redwood)
 *   node app-templates-screenshots.mjs http://localhost:8660 ../doc/public/images/docs/app-templates/admin-panel/vaadin \
 *        home=home access/users=users settings=settings
 *
 * Exit code 1 when a screen shows an error, an unsupported placeholder or a failed request.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const [base, out, ...specs] = process.argv.slice(2)
if (!base || !out || specs.length === 0) {
  console.error('usage: node app-templates-screenshots.mjs <base-url> <out-dir> <route>[=name] …')
  process.exit(2)
}
const SETTLE = parseInt(process.env.SETTLE ?? '3500', 10)
const WIDTH = parseInt(process.env.WIDTH ?? '1440', 10)
const HEIGHT = parseInt(process.env.HEIGHT ?? '900', 10)
mkdirSync(out, { recursive: true })

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } })
let problems = 0
for (const spec of specs) {
  const [route, name = route.replaceAll('/', '-') || 'root'] = spec.split('=')
  const errors = []
  const onConsole = (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)) }
  const onPageError = (e) => errors.push('pageerror: ' + e.message.slice(0, 200))
  const onResponse = (r) => {
    if (r.url().includes('/mateu/') && r.status() >= 400) errors.push(`request ${r.status()}: ${r.url()}`)
  }
  page.on('console', onConsole)
  page.on('pageerror', onPageError)
  page.on('response', onResponse)
  await page.goto(`${base}/${route}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForTimeout(SETTLE)
  const text = await page.evaluate(() => {
    const walk = (root, acc) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) walk(el.shadowRoot, acc)
      }
      acc.push(root.textContent ?? '')
      return acc
    }
    return walk(document, []).join(' ')
  })
  for (const marker of ['Unsupported component', 'Something went wrong', 'Page not found', 'Not found', 'Error 500']) {
    if (text.includes(marker)) errors.push('shows: ' + marker)
  }
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: false })
  page.off('console', onConsole)
  page.off('pageerror', onPageError)
  page.off('response', onResponse)
  console.log(`${errors.length ? '✗' : '✓'} ${route} → ${out}/${name}.png`)
  for (const e of errors.slice(0, 8)) console.log('    ' + e)
  if (errors.length) problems++
}
await browser.close()
process.exit(problems ? 1 : 0)
