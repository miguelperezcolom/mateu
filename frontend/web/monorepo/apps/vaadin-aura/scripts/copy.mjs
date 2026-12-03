// Mateu — Apache License 2.0 (LICENSE.txt at the repository root)
//
// Builds the Aura renderer from apps/vaadin's sources (vite --mode aura) and packages it into the
// io.mateu:mateu-vaadin-aura jar, like apps/vaadin's `npm run copy` does for the Lumo one:
//   static/_index.html  the server template (core IndexPage fills its markers)
//   static/index.html   the deployable page for a CDN / static host (scripts/static-site-page.mjs)
//   static/assets/…     the bundle (entry assets/mateu-vaadin-aura.js) + THIRD-PARTY-LICENSES.txt
//
// Usage: npm run copy   (or: node scripts/copy.mjs --no-build, to package an existing dist-aura)
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const app = join(here, '..')
const vaadin = join(app, '..', 'vaadin')
const repo = join(app, '..', '..', '..', '..', '..')
const dist = join(vaadin, 'dist-aura')
const target = join(repo, 'backend/shared/frontend/vaadin-aura/src/main/resources/static')

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })

if (!process.argv.includes('--no-build')) {
    run('npx', ['--no', '--', 'tsc'], vaadin)
    run('npx', ['--no', '--', 'vite', 'build', '--mode', 'aura'], vaadin)
    run('node', [join(repo, 'scripts/third-party-notices.mjs'), 'vaadin-aura', '--out', join(dist, 'assets/THIRD-PARTY-LICENSES.txt')], app)
}
if (!existsSync(join(dist, 'assets/mateu-vaadin-aura.js'))) throw new Error(`no Aura build in ${dist}`)

if (existsSync(join(dist, 'index.html'))) renameSync(join(dist, 'index.html'), join(dist, '_index.html'))
run('node', [join(repo, 'scripts/static-site-page.mjs'), join(dist, '_index.html'), join(dist, 'index.html')], app)

// a fresh copy: files of an older build must not linger in the jar
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
cpSync(dist, target, { recursive: true })
console.log(`Aura renderer packaged into ${target}`)
