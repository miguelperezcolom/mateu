#!/usr/bin/env node
// Which jobs of the Tests workflow (run_tests.yml) a pull request needs, from the files it changes.
//
// Most PRs touch one corner of the repository — the docs, the Python port, the IntelliJ plugin, a
// renderer — and the full workflow (~23 jobs, ~3 h of runner time) was queued for every one of them.
// This decides, per GROUP of jobs, whether the PR can affect what that group tests. It is
// CONSERVATIVE on purpose:
//
//  - a path that no rule below names affects EVERY group (the backend, libs/mateu, the wire schema,
//    the conformance corpus, scripts/, the starters, this workflow…);
//  - anything that is not a pull request (the release's workflow_call, a manual dispatch) runs
//    everything, and so does any failure to read the diff;
//  - the cheap node-only jobs (bundle-freshness, tooling-tests) are not gated at all.
//
// The HEAVY legs (the extra Python and Node versions, the Python lowest-deps run, the e2e legs of the
// non-MVC adapters, the Micronaut 5 build, the IntelliJ plugin verifier's five IDEs) are EXTENDED
// groups: they run when the PR touches their own corner (or something nobody named), on a PR
// labelled `full-ci` (env FULL_CI=true), and on every non-PR run — the nightly schedule, the release's
// workflow_call, a manual dispatch. A Java source change under backend/ runs the representative leg
// of each area it can affect (backend-tests, the core e2e leg, frontend-lib and the IntelliJ tests,
// which read backend/shared), not the renderer browser suites, the ports or the adapter variants.
//
// A rule maps a path prefix to the groups that READ files under it. When a test starts reading a new
// corner of the repository (a core test reading doc/, a Python test reading ai/), add it here — the
// rule list is where "who reads what" is written down (scripts/ci-scopes.test.mjs pins the cases).
//
// CLI: `node scripts/ci-scopes.mjs` in a checkout of the PR's merge commit with its first parent
// (fetch-depth: 2). Env EVENT = github.event_name. Writes `<group>=true|false` to $GITHUB_OUTPUT.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The job groups, each the `needs.changes.outputs.<group>` a job of run_tests.yml reads. */
export const GROUPS = [
  'java', // backend-tests (the Java reactor with its tests, and the .NET suite)
  'micronaut5', // micronaut-5
  'e2e', // e2e-legs (+ the `e2e` aggregator)
  'intellij', // intellij-plugin
  'frontend', // frontend-lib
  'vb', // renderer-vb (Redwood)
  'aura', // renderer-vaadin-aura
  'primer', // renderer-primer
  'ui5', // renderer-ui5
  'slds', // renderer-slds
  'python', // python, python-lowest-deps
  'typescript', // typescript
]

/** Extended groups (see above): set only by their own paths, FULL_CI or a non-PR run. */
export const EXTENDED = [
  'docexamples', // backend-tests' slim leg: only the core/uidl tests that read doc/ (when `java` is off)
  'dotnet', // backend-tests' .NET steps (also on whenever `java` is)
  'pythonmatrix', // python on 3.11 and 3.12 too (3.13 always), and python-lowest-deps
  'tsmatrix', // typescript on Node 22 too (24 always)
  'e2eadapters', // the e2e legs webflux-quarkus and micronaut-helidon (core always)
  'intellijverify', // the IntelliJ plugin verifier (its tests always)
]
GROUPS.push(...EXTENDED)

/** The basic groups (all but the extended ones and the Micronaut 5 variant). */
const BASE = GROUPS.filter((g) => !EXTENDED.includes(g) && g !== 'micronaut5')
// A path nobody named: every basic group, the Java variants and the .NET suite (backend-tests runs
// it with the Java one anyway); not the other interpreters, the lowest deps or the plugin verifier.
const ALL = [...BASE, 'micronaut5', 'e2eadapters', 'dotnet']
const BROWSER = ['e2e', 'vb', 'aura', 'primer', 'ui5', 'slds']
// Java (or Kotlin) sources under backend/shared and the other Java modules: the Java suite, the core
// e2e leg, and the two jobs whose tests read backend/shared (frontend-lib's parity tests, IntelliJ's).
const JAVA_SRC = ['java', 'e2e', 'frontend', 'intellij']
// An adapter's own module: its suite, the core e2e leg and the e2e leg that serves it.
const ADAPTER = ['java', 'e2e', 'e2eadapters']

// First match wins. [prefix-or-regexp, groups]
export const RULES = [
  // the workflow itself and its local actions: everything
  ['.github/workflows/run_tests.yml', GROUPS],
  ['.github/actions/', ALL],
  // the other workflows, dependabot.yml, templates: nothing here (scripts/release-gates.test.mjs, which
  // pins the workflows, runs in tooling-tests, which always runs)
  ['.github/', []],

  // the docs site: core's DocumentedYamlExamplesTest runs every YAML example of the pages; the site
  // build itself is docs.yml's
  // (and uidl's ApiStabilityListTest the stability page): backend-tests' slim docexamples leg
  ['doc/src/content/docs/', ['docexamples']],
  ['doc/', []],

  // the Figma contract is packaged into mateu-uidl and read by core, the IntelliJ plugin and the
  // tooling tests; the rest of design/ is prose
  ['design/figma/', [...ALL, 'intellijverify']],
  ['design/', []],

  // the ports: each has its own suite (the .NET one rides backend-tests)
  ['backend/python/', ['python', 'pythonmatrix']],
  ['backend/dotnet/', ['dotnet']],
  ['backend/typescript/', ['typescript', 'tsmatrix']],

  // the adapters: their sources run their suite and the e2e leg that serves them (Micronaut also
  // its Micronaut 5 build); their poms and resources fall through to everything below
  [/^backend\/(webflux|quarkus|helidon-mp)\/.+\.(java|kt)$/, ADAPTER],
  [/^backend\/micronaut\/.+\.(java|kt)$/, [...ADAPTER, 'micronaut5']],
  // any other Java source under backend/ (shared, the bundle plugin, the archetype…)
  [/^backend\/.+\.(java|kt)$/, JAVA_SRC],

  // the native apps
  ['frontend/app/intellij-plugin/', ['intellij', 'intellijverify', 'frontend']], // frontend-lib checks the visual editor's notices in it
  ['frontend/app/react-native/', ['frontend', 'primer']], // Primer's sources include the RN core
  ['frontend/app/vscode-extension/', ['frontend', 'intellij']], // the IntelliJ generator is held to the extension's

  // the shared frontend (libs/mateu, apps/vaadin, apps/visual-editor, the workspace lockfile):
  // every basic group, but not the Java adapter variants (the core e2e leg serves the renderer)
  ['frontend/web/monorepo/libs/', BASE],
  ['frontend/web/monorepo/apps/vaadin/', BASE],
  ['frontend/web/monorepo/apps/visual-editor/', BASE],
  ['frontend/web/monorepo/package-lock.json', BASE],
  ['frontend/web/monorepo/package.json', BASE],

  // the renderer apps
  ['frontend/web/monorepo/apps/redwood/', ['vb']],
  ['frontend/web/monorepo/apps/vaadin-aura/', ['frontend', 'aura']],
  ['frontend/web/monorepo/apps/primer/', ['frontend', 'primer']],
  ['frontend/web/monorepo/apps/ui5/', ['frontend', 'ui5']],
  ['frontend/web/monorepo/apps/slds/', ['frontend', 'slds']],

  // the browser suites and their SUT apps
  ['e2e/', BROWSER],

  // demos: built by examples.yml; these few are read here too
  ['demo/demo-vb/', ['vb']],
  ['demo/sites/', ['frontend']], // libs/mateu's pageIcons test, the notices check
  ['demo/demo-starwars/', ['frontend']], // the visual editor's tests read its specs/ui
  ['demo/', []],

  // the IntelliJ build wrapper: the plugin's tests and its verifier
  ['scripts/intellij-gradle.sh', [...ALL, 'intellijverify']],

  // the AI plugin: the Python suite reads a skill's reference page (bundle-freshness checks the rest)
  ['ai/', ['python']],

  // root-level prose (README.md, CHANGELOG.md, CLAUDE.md…): nothing
  [/^[^/]+\.md$/, []],
]

const matches = (rule, file) => {
  if (rule instanceof RegExp) return rule.test(file)
  return file.startsWith(rule)
}

/** The groups one changed file affects. */
export const groupsOf = (file) => {
  for (const [rule, groups] of RULES) if (matches(rule, file)) return groups
  return ALL
}

/** `{group: boolean}` for a list of changed files; an empty list (nothing to read) runs everything. */
export const scopesFor = (files) => {
  const scopes = Object.fromEntries(GROUPS.map((g) => [g, false]))
  const list = files.filter(Boolean)
  if (list.length === 0) return Object.fromEntries(GROUPS.map((g) => [g, true]))
  for (const file of list) for (const g of groupsOf(file)) scopes[g] = true
  return scopes
}

export const everything = () => Object.fromEntries(GROUPS.map((g) => [g, true]))

const main = () => {
  const out = process.env.GITHUB_OUTPUT
  let scopes
  let why
  if (process.env.EVENT !== 'pull_request') {
    scopes = everything()
    why = `event ${process.env.EVENT || 'unknown'}: everything runs`
  } else if (process.env.FULL_CI === 'true') {
    scopes = everything()
    why = 'labelled full-ci: everything runs'
  } else {
    try {
      // the PR's merge commit against its first parent (the base it was merged onto); git by its
      // absolute path (the runner's), not whatever PATH names
      const files = execFileSync('/usr/bin/git', ['diff', '--name-only', 'HEAD^1', 'HEAD'], { encoding: 'utf8' })
        .split('\n').filter(Boolean)
      scopes = scopesFor(files)
      why = `${files.length} changed file(s)`
      for (const f of files.slice(0, 50)) console.log(`  ${f} -> ${groupsOf(f).join(', ') || '(no job)'}`)
    } catch (e) {
      scopes = everything()
      why = `could not read the diff (${e.message.split('\n')[0]}): everything runs`
    }
  }
  console.log(why)
  for (const [g, on] of Object.entries(scopes)) {
    console.log(`${g}=${on}`)
    if (out) appendFileSync(out, `${g}=${on}\n`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
