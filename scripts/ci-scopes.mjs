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
  'java', // backend-tests (the Java reactor with its tests) and dotnet-tests (the .NET suite)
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
  'rust', // rust
]

const ALL = GROUPS
const BROWSER = ['e2e', 'vb', 'aura', 'primer', 'ui5', 'slds']

// First match wins. [prefix-or-regexp, groups]
export const RULES = [
  // the workflow itself and its local actions: everything
  ['.github/workflows/run_tests.yml', ALL],
  ['.github/actions/', ALL],
  // the other workflows, dependabot.yml, templates: nothing here (scripts/release-gates.test.mjs, which
  // pins the workflows, runs in tooling-tests, which always runs)
  ['.github/', []],

  // the docs site: core's DocumentedYamlExamplesTest runs every YAML example of the pages; the site
  // build itself is docs.yml's
  // each adapter's and port's suite runs the sign-in guide's recipe as the page prints it
  ['doc/src/content/docs/deploy/sign-in.mdx', ['java', 'micronaut5', 'python']],
  ['doc/src/content/docs/', ['java']],
  ['doc/', []],

  // the Figma contract is packaged into mateu-uidl and read by core, the IntelliJ plugin and the
  // tooling tests; the rest of design/ is prose
  ['design/figma/', ALL],
  ['design/', []],

  // the ports: each has its own suite (the .NET one is dotnet-tests, on the java scope)
  ['backend/python/', ['python']],
  ['backend/dotnet/', ['java']],
  ['backend/typescript/', ['typescript']],
  ['backend/rust/', ['rust']],

  // the native apps
  ['frontend/app/intellij-plugin/', ['intellij', 'frontend']], // frontend-lib checks the visual editor's notices in it
  ['frontend/app/react-native/', ['frontend', 'primer']], // Primer's sources include the RN core
  ['frontend/app/vscode-extension/', ['frontend', 'intellij']], // the IntelliJ generator is held to the extension's

  // the renderer apps (libs/mateu, apps/vaadin and apps/visual-editor fall through to ALL)
  ['frontend/web/monorepo/apps/redwood/', ['vb']],
  ['frontend/web/monorepo/apps/vaadin-aura/', ['frontend', 'aura']],
  ['frontend/web/monorepo/apps/primer/', ['frontend', 'primer']],
  ['frontend/web/monorepo/apps/ui5/', ['frontend', 'ui5']],
  ['frontend/web/monorepo/apps/slds/', ['frontend', 'slds']],

  // the browser suites and their SUT apps
  ['e2e/', BROWSER],

  // demos: built by examples.yml; these few are read here too
  // the Explorer's examples in the other languages: each port's suite compiles and answers its own
  // (.NET's is dotnet-tests, on the java scope)
  ['demo/demo-explorer/src/main/ports/', ['python', 'typescript', 'rust', 'java']],
  ['demo/demo-vb/', ['vb']],
  ['demo/sites/', ['frontend']], // libs/mateu's pageIcons test, the notices check
  ['demo/demo-starwars/', ['frontend']], // the visual editor's tests read its specs/ui
  ['demo/', []],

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
