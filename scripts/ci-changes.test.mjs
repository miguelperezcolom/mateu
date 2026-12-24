// scripts/ci-changes.sh: does a pull request touch what a workflow is about? `gh` is a stub that lists the files.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./ci-changes.sh', import.meta.url))

const run = (files, pattern) => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-changes-'))
  try {
    writeFileSync(join(dir, 'files'), files.join('\n') + '\n')
    writeFileSync(join(dir, 'gh'), '#!/bin/sh\ncat "$(dirname "$0")/files"\n')
    chmodSync(join(dir, 'gh'), 0o755)
    const out = join(dir, 'out')
    const r = spawnSync('bash', [script], {
      encoding: 'utf8',
      env: { ...process.env, PATH: dir + delimiter + process.env.PATH, EVENT: 'pull_request', PR: '1', REPO: 'o/r', PATTERN: pattern, GITHUB_OUTPUT: out },
    })
    return { status: r.status, said: r.stdout.trim(), errors: r.stderr.trim(), output: readFileSync(out, 'utf8').trim() }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// longer than a pipe holds: a grep that stops at its first match left the one writing to it with a broken pipe, and
// with `pipefail` that counted as "nothing matches"
const many = (first) => [first, ...Array.from({ length: 2500 }, (_, i) => `backend/shared/core/src/main/java/io/mateu/core/a/long/enough/path/File${i}.java`)]

test('a long list whose first file matches is relevant', () => {
  assert.deepEqual(run(many('starters/spring-mvc/pom.xml'), '^starters/'),
    { status: 0, said: 'relevant=true (matched: starters/spring-mvc/pom.xml )', errors: '', output: 'relevant=true' })
})

test('a long list where every file matches says the first three, without errors', () => {
  const r = run(many('backend/pom.xml'), '^backend/')
  assert.equal(r.output, 'relevant=true')
  assert.equal(r.errors, '')
  assert.equal(r.said.split(' ').filter((w) => w.endsWith('.java') || w.endsWith('.xml')).length, 3)
})

test('a list where nothing matches is not relevant, long or short', () => {
  assert.equal(run(many('README.md'), '^starters/').output, 'relevant=false')
  assert.equal(run(['README.md'], '^starters/').output, 'relevant=false')
})
