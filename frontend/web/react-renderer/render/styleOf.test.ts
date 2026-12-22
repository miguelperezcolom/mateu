import test from 'node:test'
import assert from 'node:assert/strict'
import { codeLines, markdownStyle, styleOf } from './styleOf.ts'

test('a layout keeps the distance to what is above it, and no value that loads or evaluates', () => {
  assert.deepEqual(styleOf({ style: 'margin-top: 1rem; color: red; width: 100%;' }), { marginTop: '1rem', width: '100%' })
  assert.deepEqual(styleOf({ style: 'width: url(x); position: fixed;' }), {})
})

test('Markdown caps its text, not its code blocks: only a declared max-width limits the whole', () => {
  assert.deepEqual(markdownStyle({}), { '--mateu-markdown-measure': '72ch', minWidth: 0 })
  assert.deepEqual(markdownStyle({ maxWidth: '40rem' }), { '--mateu-markdown-measure': 'none', minWidth: 0, maxWidth: '40rem' })
})

test('a paragraph that is only code keeps no reading width; one with text around it does', () => {
  assert.equal(codeLines('<p><code>src/a.yaml</code></p><p>Run <code>x</code></p>'), '<p class="mateu-md-code-line"><code>src/a.yaml</code></p><p>Run <code>x</code></p>')
})
