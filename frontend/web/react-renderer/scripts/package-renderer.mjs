#!/usr/bin/env node
/**
 * Builds a React renderer app (Primer, SAP, Salesforce…) and packages it into its jar
 * (backend/shared/frontend/<name>/src/main/resources/static): `index.html` (the deployable page, see
 * scripts/static-site-page.mjs), `_index.html` (the page template the
 * server fills — title, favicon, the <mateu-ui> root between AQUIUI / HASTAAQUIUI) and `assets/`
 * (the bundle + THIRD-PARTY-LICENSES.txt + mateu-<name>-assets.json, the list the offline client warms
 * the service worker with). The folder is emptied first, so a file the build no
 * longer makes does not ship. ONE copy for every renderer app: its `npm run copy` names itself.
 *
 * Usage (from the app's folder, after its `npm ci`): node ../../../react-renderer/scripts/package-renderer.mjs
 * The renderer is the app's folder name, and only a known renderer is packaged (no argument is read).
 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { reactSitePage } from './site-page.mjs'

/** The commit checked out at `dir`, read off .git (no git process: a bare command name resolves through PATH). */
function headCommit(dir) {
  let gitDir = join(dir, '.git')
  if (!existsSync(join(gitDir, 'HEAD'))) {
    const pointer = /^gitdir: (.+)$/m.exec(readFileSync(gitDir, 'utf8'))
    gitDir = resolve(dir, pointer[1].trim())
  }
  const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim()
  if (!head.startsWith('ref: ')) return head
  const ref = head.slice(5)
  const common = existsSync(join(gitDir, 'commondir')) ? resolve(gitDir, readFileSync(join(gitDir, 'commondir'), 'utf8').trim()) : gitDir
  for (const base of [gitDir, common]) if (existsSync(join(base, ref))) return readFileSync(join(base, ref), 'utf8').trim()
  const packed = readFileSync(join(common, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`))
  return packed ? packed.split(' ')[0] : 'unknown'
}

// the React renderer apps this script packages — a new one is added here (and to the checklist)
const RENDERERS = new Set(['primer', 'ui5', 'slds'])
const app = process.cwd()
const name = [...RENDERERS].find((r) => r === basename(app))
if (!name) {
  console.error(`package-renderer.mjs runs from a renderer app's folder (${[...RENDERERS].join(', ')})`)
  process.exit(2)
}
const repo = resolve(app, '../../../../..')
const target = join(repo, 'backend/shared/frontend', name, 'src/main/resources/static')
const bin = (tool) => join(app, 'node_modules/.bin', tool)
const run = (cmd, args) => execFileSync(cmd, args, { cwd: app, stdio: 'inherit' })

run(bin('tsc'), ['-p', '.'])
run(bin('vite'), ['build'])
run(process.execPath, [join(repo, 'scripts/third-party-notices.mjs'), name, '--out', join(app, 'dist/assets/THIRD-PARTY-LICENSES.txt')])
// every file of the renderer, for an app that works offline: its offline client hands them to the
// service worker, so a screen whose lazy chunks were never loaded online still opens offline
const assetList = `${name}-assets.json`
writeFileSync(join(app, 'dist/assets', `mateu-${assetList}`), JSON.stringify(readdirSync(join(app, 'dist/assets'))
  .filter((f) => f !== 'THIRD-PARTY-LICENSES.txt' && f !== `mateu-${assetList}` && f !== 'mateu-build-info.json').sort()))
// the commit the bundle was built from: a rebuild whose output is byte-identical (a libs/mateu change it
// does not use) still lands as a commit, which is what scripts/check-bundle-freshness.sh compares
writeFileSync(join(app, 'dist/assets', 'mateu-build-info.json'), JSON.stringify({ renderer: name, builtFrom: headCommit(repo) }) + '\n')
renameSync(join(app, 'dist/index.html'), join(app, 'dist/_index.html'))
// the DEPLOYABLE page (any CDN or static host): the template without markers, the backend in one meta tag
writeFileSync(join(app, 'dist/index.html'), reactSitePage(readFileSync(join(app, 'dist/_index.html'), 'utf8'), name))

if (existsSync(target)) rmSync(target, { recursive: true })
mkdirSync(target, { recursive: true })
cpSync(join(app, 'dist'), target, { recursive: true })
console.log(`Packaged into ${target}`)
