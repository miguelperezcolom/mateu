import assert from 'node:assert/strict'
import test from 'node:test'
import { inkOn } from './ink.ts'

test('a colour of the application takes the ink that reads on it', () => {
  assert.equal(inkOn('#1f4e79'), '#ffffff')
  assert.equal(inkOn('#d97706'), '#000000')
  assert.equal(inkOn('#059669'), '#000000')
  assert.equal(inkOn('#fff'), '#000000')
})

test('a tone, a token or nothing keeps the ink of the kit', () => {
  for (const v of ['success', 'var(--x)', undefined, 3]) assert.equal(inkOn(v), 'var(--fgColor-onEmphasis)')
})
