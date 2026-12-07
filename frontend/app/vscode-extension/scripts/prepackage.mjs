// Stages everything the .vsix needs that is NOT committed in this folder, so `vsce package` runs
// non-interactively from a clean checkout:
//   - LICENSE           ← repo-root LICENSE.txt (vsce warns/prompts without one)
//   - schema/specs-schema.json ← backend/shared/uidl/specs-schema.json (the generated authoring
//                         schema, contributed through `yamlValidation` for specs/ui/**) with its
//                         polymorphic families rewritten as `type` dispatches — the shape
//                         yaml-language-server validates in milliseconds (scripts/schema-dispatch.mjs)
//   - templates/        ← the New › Mateu catalogue + skeletons (intellij-plugin resources)
//   - starters/         ← repo starters/ (the New Project templates + starters/generator)
//   - media/            ← the shared visual-editor web bundle. Built fresh from
//                         frontend/web/monorepo/apps/visual-editor when that workspace is installed,
//                         otherwise copied from the bundle committed in the IntelliJ plugin
//                         (src/main/resources/visual-editor — the exact same `dist/`).
// All of them are gitignored: the sources of truth live elsewhere in the repo.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dispatchByType, dispatchedFamilyNames } from './schema-dispatch.mjs'

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const repo = resolve(here, '../../..')

function copy(from, to) {
    if (!existsSync(from)) throw new Error(`prepackage: missing ${from}`)
    mkdirSync(dirname(to), { recursive: true })
    cpSync(from, to, { recursive: true })
    console.log(`prepackage: ${from.replace(repo + '/', '')} -> ${to.replace(here + '/', '')}`)
}

function stageSchema(from, to) {
    if (!existsSync(from)) throw new Error(`prepackage: missing ${from}`)
    const schema = JSON.parse(readFileSync(from, 'utf8'))
    mkdirSync(dirname(to), { recursive: true })
    writeFileSync(to, JSON.stringify(dispatchByType(schema), null, 2))
    console.log(`prepackage: ${from.replace(repo + '/', '')} -> ${to.replace(here + '/', '')} (type dispatch: ${dispatchedFamilyNames(schema).join(', ')})`)
}

copy(join(repo, 'LICENSE.txt'), join(here, 'LICENSE'))
stageSchema(join(repo, 'backend/shared/uidl/specs-schema.json'), join(here, 'schema/specs-schema.json'))

// Import from Figma: the driver, the converter it calls, the contract and the authoring schema
// (src/FigmaImportCommand.ts runs figma/import/figma-import.mjs with node). Laid out as the driver
// expects (../to-yaml/src, ../contract.json, ../uidl-schema.json).
rmSync(join(here, 'figma'), { recursive: true, force: true })
copy(join(repo, 'design/figma/import/figma-import.mjs'), join(here, 'figma/import/figma-import.mjs'))
copy(join(repo, 'design/figma/to-yaml/src'), join(here, 'figma/to-yaml/src'))
copy(join(repo, 'design/figma/contract.json'), join(here, 'figma/contract.json'))
copy(join(repo, 'backend/shared/uidl/uidl-schema.json'), join(here, 'figma/uidl-schema.json'))

// New › Mateu: the file-kind catalogue and the skeletons, shared with the IntelliJ plugin (its
// resources are the single source of truth; see src/newFiles.ts).
const ijResources = join(repo, 'frontend/app/intellij-plugin/src/main/resources')
rmSync(join(here, 'templates'), { recursive: true, force: true })
copy(join(ijResources, 'mateu/new-file-kinds.json'), join(here, 'templates/new-file-kinds.json'))
copy(join(ijResources, 'fileTemplates/internal'), join(here, 'templates/internal'))

// New Project: the starters (the templates — compiled and booted by CI) and the generator's data
// (starters/generator), without build output.
rmSync(join(here, 'starters'), { recursive: true, force: true })
const skip = new Set(['target', 'node_modules', 'dist', 'bin', 'obj', '__pycache__', '.pytest_cache', '.venv', '.idea', '.DS_Store'])
cpSync(join(repo, 'starters'), join(here, 'starters'), {
    recursive: true,
    filter: (src) => !skip.has(src.split(/[\\/]/).pop()),
})
console.log('prepackage: starters -> starters')

const webApp = join(repo, 'frontend/web/monorepo/apps/visual-editor')
const committedBundle = join(repo, 'frontend/app/intellij-plugin/src/main/resources/visual-editor')
const media = join(here, 'media')
if (process.env.MATEU_SKIP_MEDIA === '1' && existsSync(join(media, 'index.html'))) {
    console.log('prepackage: keeping existing media/ (MATEU_SKIP_MEDIA=1)')
} else if (existsSync(join(repo, 'frontend/web/monorepo/node_modules'))) {
    execSync('npm run build', { cwd: webApp, stdio: 'inherit' })
    rmSync(media, { recursive: true, force: true })
    copy(join(webApp, 'dist'), media)
} else {
    console.log('prepackage: web workspace not installed — using the bundle committed in the IntelliJ plugin')
    rmSync(media, { recursive: true, force: true })
    copy(committedBundle, media)
}
