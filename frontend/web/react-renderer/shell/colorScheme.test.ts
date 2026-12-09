import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { colorSchemeChoice, pageColorScheme } from './colorScheme.ts'

// The colour-scheme corpus (conformance/client/color-scheme.json): the React web renderers' shell
// applies the same rule as every Mateu renderer.
interface Case { name: string; stored?: string; appDefault?: string; deviceDark: boolean; applied: string; followsDevice: boolean; afterToggle: string }
const corpus = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../../../conformance/client/color-scheme.json', import.meta.url)), 'utf8',
)) as { cases: Case[] }

for (const c of corpus.cases) {
  test(`color scheme: ${c.name}`, () => {
    assert.deepEqual(colorSchemeChoice({ stored: c.stored, appDefault: c.appDefault, deviceDark: c.deviceDark }),
      { applied: c.applied, followsDevice: c.followsDevice, afterToggle: c.afterToggle })
  })
}

test('the served page names the default scheme in a meta tag', () => {
  const doc = (content: string | null) => ({
    querySelector: (sel: string) => (sel === 'meta[name="mateu-color-scheme"]' && content !== null ? { getAttribute: () => content } : null),
  }) as unknown as Document
  assert.equal(pageColorScheme(doc('dark')), 'dark')
  assert.equal(pageColorScheme(doc('light')), 'light')
  assert.equal(pageColorScheme(doc('system')), null)
  assert.equal(pageColorScheme(doc(null)), null)
})
