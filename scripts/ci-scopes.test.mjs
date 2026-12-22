// scripts/ci-scopes.mjs decides which groups of run_tests.yml a pull request needs. These cases pin
// the shapes that matter: the narrow PRs skip what they cannot affect, and everything that is shared
// (backend, libs/mateu, the wire, conformance, scripts, the workflow) still runs every job.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GROUPS, EXTENDED, scopesFor } from './ci-scopes.mjs'

const on = (files) => Object.entries(scopesFor(files)).filter(([, v]) => v).map(([g]) => g).sort()
const all = [...GROUPS].sort()
// every basic group (no extended one, no Micronaut 5)
const base = GROUPS.filter((g) => !EXTENDED.includes(g) && g !== 'micronaut5').sort()
// what a path nobody named runs: the basic groups, the Java variants and the .NET suite
const shared = [...base, 'micronaut5', 'e2eadapters', 'dotnet'].sort()

test('shared non-source files run every basic group and the Java variants', () => {
  for (const f of [
    'backend/pom.xml',
    'backend/shared/uidl/wire-schema.json',
    'backend/shared/frontend/vaadin-lit/src/main/resources/static/assets/mateu-vaadin.js',
    'conformance/cases/simple-form.json',
    'scripts/ci-e2e-leg.sh',
    'starters/spring-mvc/pom.xml',
    '.github/actions/restore-maven-repo/action.yml',
    'lombok.config',
    '.mvn/extensions.xml',
    'some/new/folder/nobody/named.txt',
  ]) assert.deepEqual(on([f]), shared, f)
})

test('the workflow itself runs everything, the extended legs included', () => {
  assert.deepEqual(on(['.github/workflows/run_tests.yml']), all)
})

test('the Figma contract and the IntelliJ build wrapper add the plugin verifier', () => {
  assert.deepEqual(on(['design/figma/contract.json']), [...shared, 'intellijverify'].sort())
  assert.deepEqual(on(['scripts/intellij-gradle.sh']), [...shared, 'intellijverify'].sort())
})

test('the shared frontend runs every basic group, not the Java variants', () => {
  for (const f of [
    'frontend/web/monorepo/libs/mateu/src/index.ts',
    'frontend/web/monorepo/apps/vaadin/src/main.ts',
    'frontend/web/monorepo/apps/visual-editor/src/main.ts',
    'frontend/web/monorepo/package-lock.json',
  ]) assert.deepEqual(on([f]), base, f)
})

test('a Java source runs the representative leg of each area that reads it', () => {
  assert.deepEqual(on(['backend/shared/core/src/main/java/io/mateu/core/Foo.java']), ['e2e', 'frontend', 'intellij', 'java'])
  assert.deepEqual(on(['backend/mateu-bundle-maven-plugin/src/main/java/X.java']), ['e2e', 'frontend', 'intellij', 'java'])
  assert.deepEqual(on(['backend/webflux/webflux-core/src/main/java/X.java']), ['e2e', 'e2eadapters', 'java'])
  assert.deepEqual(on(['backend/quarkus/quarkus-core/src/test/java/XTest.java']), ['e2e', 'e2eadapters', 'java'])
  assert.deepEqual(on(['backend/micronaut/micronaut-core/src/main/java/X.java']), ['e2e', 'e2eadapters', 'java', 'micronaut5'])
  // an adapter's pom is not a source: everything shared runs
  assert.deepEqual(on(['backend/micronaut/micronaut-core/pom.xml']), shared)
})

test('an empty diff runs everything (nothing to decide on)', () => {
  assert.deepEqual(on([]), all)
})

test('docs-only: the core tests that read the pages, nothing else', () => {
  assert.deepEqual(on(['doc/src/content/docs/guide.md', 'doc/package.json']), ['docexamples'])
  assert.deepEqual(on(['doc/package-lock.json', 'doc/astro.config.mjs']), [])
})

test('design prose, root prose and other workflows: no gated job', () => {
  assert.deepEqual(on(['design/ga-review/notes.md', 'README.md', 'CHANGELOG.md', '.github/dependabot.yml', '.github/workflows/docs.yml']), [])
})

test('each port runs its own suite only', () => {
  assert.deepEqual(on(['backend/python/mateu_ui/core/mapper/x.py']), ['python', 'pythonmatrix'])
  assert.deepEqual(on(['backend/dotnet/src/Mateu.Core/X.cs']), ['dotnet'])
  assert.deepEqual(on(['backend/typescript/src/x.ts']), ['tsmatrix', 'typescript'])
})

test('native apps and renderer apps', () => {
  assert.deepEqual(on(['frontend/app/intellij-plugin/build.gradle.kts']), ['frontend', 'intellij', 'intellijverify'])
  assert.deepEqual(on(['frontend/app/react-native/package-lock.json']), ['frontend', 'primer'])
  assert.deepEqual(on(['frontend/app/vscode-extension/package.json']), ['frontend', 'intellij'])
  assert.deepEqual(on(['frontend/web/monorepo/apps/redwood/poc/core/listing.mjs']), ['vb'])
  assert.deepEqual(on(['frontend/web/monorepo/apps/slds/src/x.ts']), ['frontend', 'slds'])
  assert.deepEqual(on(['frontend/web/monorepo/apps/ui5/src/x.ts']), ['frontend', 'ui5'])
  assert.deepEqual(on(['frontend/web/monorepo/apps/primer/src/x.ts']), ['frontend', 'primer'])
  assert.deepEqual(on(['frontend/web/monorepo/apps/vaadin-aura/src/x.ts']), ['aura', 'frontend'])
})

test('e2e changes run every browser job, not the unit suites', () => {
  assert.deepEqual(on(['e2e/tests/shared/x.spec.ts']), ['aura', 'e2e', 'primer', 'slds', 'ui5', 'vb'])
})

test('demos: only those read here', () => {
  assert.deepEqual(on(['demo/demo-vb/src/main/java/X.java']), ['vb'])
  assert.deepEqual(on(['demo/sites/vaadin/index.html']), ['frontend'])
  assert.deepEqual(on(['demo/demo-starwars/src/main/resources/specs/ui/person.yaml']), ['frontend'])
  assert.deepEqual(on(['demo/demo-admin-panel/pom.xml']), [])
})

test('a skill change runs the Python suite (it reads a skill page)', () => {
  assert.deepEqual(on(['ai/claude-plugin/mateu/skills/mateu-python/reference/crud-and-listings.md']), ['python'])
})

test('the union of a mixed PR', () => {
  assert.deepEqual(on(['backend/python/x.py', 'frontend/web/monorepo/apps/redwood/poc/x.mjs']), ['python', 'pythonmatrix', 'vb'])
  assert.deepEqual(on(['backend/python/x.py', 'backend/shared/core/X.java']), ['e2e', 'frontend', 'intellij', 'java', 'python', 'pythonmatrix'])
})

test('a root file that is not prose runs everything', () => {
  assert.deepEqual(on(['NOTICE']), shared)
  assert.deepEqual(on(['docs/README.md']), shared) // only ROOT-level .md is prose
})

// The workflow side: every group is read by some job, every gated job is in ci-ok's needs, and the
// release (workflow_call) cannot skip anything because the script answers "everything" off a PR.
const workflow = readFileSync(new URL('../.github/workflows/run_tests.yml', import.meta.url), 'utf8')
const jobBlock = (job) => {
  const start = workflow.indexOf(`\n  ${job}:\n`)
  assert.ok(start >= 0, `run_tests.yml has job ${job}`)
  const rest = workflow.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n/)
  return next < 0 ? rest : rest.slice(0, next + 1)
}

test('run_tests.yml: every group is gating a job, and every gated job is aggregated by ci-ok', () => {
  const gated = [...workflow.matchAll(/\n {2}([a-z][a-z0-9-]*):\n(?:(?! {2}[a-z]).*\n)*? {4}if: (.*needs\.changes\.outputs\.[a-z0-9]+.*)/g)]
  // every group a job-level `if` reads (one `if` may read several: backend-tests)
  const groups = new Set(gated.flatMap((m) => [...m[2].matchAll(/needs\.changes\.outputs\.([a-z0-9]+)/g)].map((g) => g[1])))
  // the extended groups widen a job (a matrix, a step) rather than gate one
  for (const g of GROUPS) {
    if (EXTENDED.includes(g)) assert.match(workflow, new RegExp(`needs\\.changes\\.outputs\\.${g}\\b`), `run_tests.yml reads needs.changes.outputs.${g}`)
    else assert.ok(groups.has(g), `some job reads needs.changes.outputs.${g}`)
  }
  for (const g of groups) assert.ok(GROUPS.includes(g), `${g} is a group of ci-scopes.mjs`)
  const ciOk = jobBlock('ci-ok')
  assert.match(ciOk, /\n {6}- changes\n/, 'ci-ok needs changes (a failed filter must fail ci-ok)')
  // the preview renderers report on their own and were never part of ci-ok; gating them changes nothing there
  const notAggregated = ['renderer-primer', 'renderer-ui5', 'renderer-slds']
  for (const m of gated) {
    if (notAggregated.includes(m[1])) continue
    assert.match(ciOk, new RegExp(`\\n {6}- ${m[1]}\\n`), `ci-ok needs ${m[1]}`)
  }
})

test('run_tests.yml: the changes job runs the script with the event, on the merge commit and its parent', () => {
  const changes = jobBlock('changes')
  assert.match(changes, /fetch-depth: 2/)
  assert.match(changes, /EVENT: \$\{\{ github\.event_name \}\}/)
  assert.match(changes, /node scripts\/ci-scopes\.mjs/)
  assert.doesNotMatch(changes, /\n {4}if:/, 'the filter itself always runs')
})

test('off a pull request (the release calls this workflow) every group runs, whatever the diff', async () => {
  const { execFileSync } = await import('node:child_process')
  const { mkdtempSync, readFileSync: read } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  for (const [event, fullCi] of [['release'], ['workflow_dispatch'], ['push'], ['schedule'], [''], ['pull_request', 'true']]) {
    const out = join(mkdtempSync(join(tmpdir(), 'ci-scopes-')), 'out')
    execFileSync(process.execPath, [new URL('./ci-scopes.mjs', import.meta.url).pathname],
      { env: { ...process.env, EVENT: event, FULL_CI: fullCi ?? '', GITHUB_OUTPUT: out }, encoding: 'utf8' })
    const written = Object.fromEntries(read(out, 'utf8').trim().split('\n').map((l) => l.split('=')))
    assert.deepEqual(Object.keys(written).sort(), all, event)
    for (const g of GROUPS) assert.equal(written[g], 'true', `${event}: ${g}`)
  }
})
