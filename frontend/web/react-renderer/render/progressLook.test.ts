import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bgToken, bgValueState, progressBg, progressText } from './progressLook.ts'

test('a bar of the wire takes its theme colour in every kit', () => {
  assert.deepEqual(['success', 'error', 'warning', 'contrast', undefined].map(progressBg), ['success.emphasis', 'danger.emphasis', 'attention.emphasis', 'neutral.emphasis', 'accent.emphasis'])
  assert.equal(bgToken('danger.emphasis'), 'var(--bgColor-danger-emphasis)')
  assert.deepEqual([progressBg('error'), progressBg('warning'), progressBg('success'), progressBg(null)].map(bgValueState), ['Negative', 'Critical', 'Positive', 'None'])
})

test('the text of an indeterminate bar is drawn, not only read by a screen reader', () => {
  assert.equal(progressText({ indeterminate: true, text: 'Syncing…' }), 'Syncing…')
  const view = readFileSync(new URL('../views/render/ComponentRenderer.tsx', import.meta.url), 'utf8')
  const indeterminate = /if \(m\['indeterminate'\] === true\) \{[\s\S]*?\n {2}\}/.exec(view)?.[0] ?? ''
  assert.match(indeterminate, /<Text[^>]*>\{text\}<\/Text>/)
})
