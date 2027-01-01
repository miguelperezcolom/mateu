import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// what scrolls is laid out by the browser; here, that the rule is there and aims at the class the page draws
test('the buttons of a form in a dialog stay while its body scrolls', () => {
  const css = readFileSync(new URL('../views/shell/overlays.css', import.meta.url), 'utf8')
  const page = readFileSync(new URL('../views/render/page/PageFrame.tsx', import.meta.url), 'utf8')
  const overlay = readFileSync(new URL('../views/shell/Overlays.tsx', import.meta.url), 'utf8')
  assert.match(css, /\.mateu-overlay \.mateu-page-buttons \{\s*position: sticky/)
  assert.match(page, /className="mateu-page-buttons"/)
  assert.match(overlay, /'mateu-overlay'/)
})
