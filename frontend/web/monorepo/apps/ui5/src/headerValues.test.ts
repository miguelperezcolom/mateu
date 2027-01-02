import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('./overrides/shell/header/header.css', import.meta.url), 'utf8')
const rule = (selector: string) => css.split('\n').find((line) => line.startsWith(selector + ' {')) ?? ''

test('the header values are no indented list, and a long one breaks instead of running out of a phone', () => {
  for (const declaration of ['list-style: none', 'margin: 0', 'padding: 0', 'min-width: 0']) assert.ok(rule('.mateu-header-values').includes(declaration), declaration)
  for (const declaration of ['flex-wrap: wrap', 'min-width: 0', 'overflow-wrap: anywhere']) assert.ok(rule('.mateu-header-value').includes(declaration), declaration)
})
