// Every contract entry has a design (src/components.mjs) and it converts with no warning. The
// painted half needs a browser and an app: node bin/components.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { convertComponents } from '../src/component-files.mjs'

test('every component of the contract has a design that converts with no warning', () => {
  const { results, missing } = convertComponents()
  assert.deepEqual(missing, [])
  // the designs drawn wrong on purpose are told; the others have nothing to say
  const wrong = (r) => /--(alone|no-action)$/.test(r.slug)
  assert.deepEqual(results.filter((r) => !wrong(r)).flatMap((r) => r.warnings.map((w) => `${r.slug}: ${w}`)), [])
  assert.deepEqual(results.filter((r) => /--alone$/.test(r.slug)).map((r) => r.warnings.length), [1, 1])
  assert.equal(results.filter((r) => /--no-action$/.test(r.slug) && r.warnings.length).length, 3)
  for (const r of results) if (!r.javaOnly) assert.equal(r.files.length, 1, `${r.slug}: ${r.files.length} files`)
})
