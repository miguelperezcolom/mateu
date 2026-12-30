#!/usr/bin/env node
// "design → YAML → painted" for every component of contract.json (designs: src/components.mjs).
//
//   node bin/components.mjs --out <dir> [--mode server|editor|editor-server|all] [--only <regexp>]
//                           [--base http://localhost:PORT] [--java-cp <dir with an exploded Boot jar>]
//
// server: each page is a route of a Mateu app. With --java-cp the script writes the specs folder,
// starts the app's Start-Class on a free port with the specs first on the classpath, and stops it.
// editor: the built visual editor (VE_ROOT) with no server; editor-server: with the app behind it. Writes <out>/<mode>.json, a screenshot
// per component in <out>/<mode>/ and contact sheets <out>/sheet-<mode>-N.png. Exit 1 on any failure.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { convertComponents } from '../src/component-files.mjs'
import { editorSite, paintEditor, paintServer, playwright } from '../src/paint.mjs'
import { E2E } from '../src/pipeline.mjs'

const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const out = resolve(opt('--out', join(E2E, 'app', 'target', 'components')))
const mode = opt('--mode', 'all')
const only = opt('--only') && new RegExp(opt('--only'))
const VE = resolve(process.env.VE_ROOT || join(E2E, '../../../frontend/app/intellij-plugin/src/main/resources/visual-editor'))

const { results } = convertComponents()
const todo = results.filter((r) => !r.javaOnly && r.files.length && (!only || only.test(r.slug)))

const ROWS = { content: [{ id: '1', title: 'Las Meninas', artist: 'Diego Velázquez' }, { id: '2', title: 'The Kiss', artist: 'Gustav Klimt' }] }
const project = {
  'actions.yaml': 'type: Actions\nactions:\n' + ['save', 'remove'].map((id) => `  - id: ${id}\n    restAction:\n      source:\n        url: /data/kit-rows.json\n`).join(''),
  'sources.yaml': 'sources:\n  - name: kit-rows\n    source:\n      url: /data/kit-rows.json\n      itemsPath: content\n',
}

const specs = join(out, 'specs-root')
function writeSpecs() {
  rmSync(specs, { recursive: true, force: true })
  const ui = join(specs, 'specs', 'ui')
  mkdirSync(join(specs, 'static', 'data'), { recursive: true })
  mkdirSync(join(specs, 'static', 'images'), { recursive: true })
  mkdirSync(ui, { recursive: true })
  writeFileSync(join(specs, 'static/data/kit-rows.json'), JSON.stringify(ROWS))
  cpSync(join(E2E, 'app/src/main/resources/static/images/artwork.svg'), join(specs, 'static/images/artwork.svg'))
  writeFileSync(join(ui, 'kit.ui.yaml'), 'type: UI\nbasePath: /\nroutes:\n  - routes.yaml\n')
  const all = results.filter((r) => r.files.length)
  writeFileSync(join(ui, 'routes.yaml'), 'type: Routes\nroutes:\n' + [...all, { slug: 'zz-blank' }].map((r) => `  - route: ${r.slug}\n    layout: ${r.slug}.yaml\n`).join(''))
  writeFileSync(join(ui, 'zz-blank.yaml'), 'type: Form\ncontent: []\n')
  for (const r of all) writeFileSync(join(ui, `${r.slug}.yaml`), r.files[0].text)
  for (const [k, v] of Object.entries(project)) writeFileSync(join(ui, k), v)
}

const freePort = async () => {
  for (let port = 18840; port < 18890; port++) {
    const ok = await new Promise((o) => { const s = createServer(); s.once('error', () => o(false)); s.listen(port, () => s.close(() => o(true))) })
    if (ok) return port
  }
  throw new Error('no free port')
}

async function startApp(dir) {
  const main = /^Start-Class: (.+?)\s*$/m.exec(readFileSync(join(dir, 'META-INF/MANIFEST.MF'), 'utf8'))[1]
  const lib = join(dir, 'BOOT-INF/lib')
  const cp = [specs, join(dir, 'BOOT-INF/classes'), ...readdirSync(lib).map((j) => join(lib, j))].join(':')
  const port = await freePort()
  const app = spawn('java', ['-cp', cp, main, `--server.port=${port}`], { stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  app.stdout.on('data', (d) => (log += d))
  app.stderr.on('data', (d) => (log += d))
  process.on('exit', () => app.kill())
  const base = `http://localhost:${port}`
  const until = Date.now() + 40_000
  while (Date.now() < until && app.exitCode === null) {
    try { if ((await fetch(base + '/')).ok) return { base, stop: () => { app.kill(); writeFileSync(join(out, 'app.log'), log) } } } catch {}
    await new Promise((r) => setTimeout(r, 300))
  }
  writeFileSync(join(out, 'app.log'), log)
  app.kill()
  throw new Error(`the app did not start, see ${out}/app.log`)
}

const failed = (p) => p.missing.length || p.bad || p.empty || p.blank || p.errors.length

async function pool(items, fn) {
  let next = 0
  await Promise.all([...Array(6)].map(async () => { while (next < items.length) await fn(items[next++]) }))
}

async function sheets(browser, name, rows) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  for (let i = 0, n = 1; i < rows.length; i += 24, n++) {
    const cells = rows.slice(i, i + 24).map((r) => {
      const png = join(out, name, `${r.slug}.png`)
      const img = existsSync(png) ? `data:image/png;base64,${readFileSync(png).toString('base64')}` : ''
      return `<figure><figcaption${failed(r.paint) ? ' class=x' : ''}>${r.slug}</figcaption><div><img src="${img}"></div></figure>`
    })
    await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(4,400px);font:13px sans-serif;background:#888;gap:2px}figure{margin:0;background:#fff}figcaption{background:#222;color:#fff;padding:2px 6px}.x{background:#a00}div{height:220px;overflow:hidden}img{width:400px}</style>${cells.join('')}`)
    await page.screenshot({ path: join(out, `sheet-${name}-${n}.png`), fullPage: true })
  }
  await page.close()
}

mkdirSync(out, { recursive: true })
writeSpecs()
const browser = await playwright().chromium.launch()
let bad = 0
for (const name of mode === 'all' ? ['server', 'editor', 'editor-server'] : [mode]) {
  mkdirSync(join(out, name), { recursive: true })
  let app, site
  if (name !== 'editor') app = opt('--base') ? { base: opt('--base'), stop() {} } : await startApp(resolve(opt('--java-cp') ?? '.'))
  if (name !== 'server') site = await editorSite(VE, app?.base)
  // what an empty page looks like: a component that paints the same pixels paints nothing
  const blankShot = join(out, name, '_blank.png')
  const blankDesign = { slug: 'zz-blank', typed: [] }
  if (name === 'server') await paintServer(browser, app.base, blankDesign, blankShot)
  else await paintEditor(browser, site.url, blankDesign, [{ path: 'zz-blank.yaml', text: 'type: Form\ncontent: []\n' }], project, blankShot)
  const rows = []
  await pool(todo, async (d) => {
    const shot = join(out, name, `${d.slug}.png`)
    const paint = name === 'server' ? await paintServer(browser, app.base, d, shot) : await paintEditor(browser, site.url, d, d.files, project, shot)
    paint.blank = existsSync(shot) && existsSync(blankShot) && readFileSync(shot).equals(readFileSync(blankShot))
    rows.push({ slug: d.slug, component: d.component, typed: d.typed, paint })
  })
  app?.stop()
  site?.close()
  rows.sort((a, b) => todo.findIndex((t) => t.slug === a.slug) - todo.findIndex((t) => t.slug === b.slug))
  writeFileSync(join(out, `${name}.json`), JSON.stringify(rows, null, 1))
  await sheets(browser, name, rows)
  const fails = rows.filter((r) => failed(r.paint))
  // the editor marks an empty page with a hint of its own, so BLANK is only told apart through the server
  bad += fails.length
  console.log(`${name}: ${rows.length - fails.length}/${rows.length} PASS`)
  console.log('  painted exactly like an empty page:', rows.filter((r) => r.paint.blank).map((r) => r.slug).join(', ') || 'none')
  for (const r of fails) console.log(`  ${r.slug}: ${[r.paint.missing.length && 'missing ' + r.paint.missing.join(' / '), r.paint.bad, r.paint.empty && 'EMPTY', r.paint.blank && 'BLANK PAGE', r.paint.errors[0]?.slice(0, 110)].filter(Boolean).join(' | ')}`)
}
await browser.close()
console.log('Java only (no YAML):', results.filter((r) => r.javaOnly).map((r) => r.component.replace('Mateu/', '')).join(', '))
console.log('converter warnings:', results.filter((r) => r.warnings.length).map((r) => `${r.slug}: ${r.warnings.join('; ').slice(0, 160)}`).join('\n') || 'none')
process.exit(bad ? 1 : 0)
