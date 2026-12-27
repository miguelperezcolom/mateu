import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pressRow } from './rowPress.ts'

/** A table with one row; `over` says what the click finds on its way up and in its cell. */
const press = (over: { control?: boolean; cellControls?: { link: boolean }[]; editing?: boolean; noLink?: boolean; outside?: boolean; selection?: string; button?: number; prevented?: boolean } = {}) => {
  ;(globalThis as unknown as { window: unknown }).window = { getSelection: () => over.selection ?? '' }
  let pressed = 0
  const row = {
    querySelector: (s: string) => s === '.mateu-cell-link' ? (over.noLink ? null : { click: () => { pressed++ } }) : over.editing ? {} : null,
  }
  const cell = { querySelectorAll: () => (over.cellControls ?? []).map((c) => ({ matches: () => c.link })) }
  const target = { closest: (s: string) => s === 'td, th' ? cell : s === 'tbody tr' ? row : s === '.mateu-record' ? null : over.control ? {} : null }
  pressRow({ target, currentTarget: { contains: () => !over.outside }, button: over.button ?? 0, defaultPrevented: over.prevented })
  return pressed
}

test('a click on an empty part of a row presses the link that opens it', () => {
  assert.equal(press(), 1)
  // the link's own cell, beside its text
  assert.equal(press({ cellControls: [{ link: true }] }), 1)
})

test('a click meant for something else opens nothing', () => {
  assert.equal(press({ control: true }), 0, 'a control: it does its own job')
  assert.equal(press({ cellControls: [{ link: false }] }), 0, 'the space around a checkbox or an action')
  assert.equal(press({ editing: true }), 0, 'a row being edited')
  assert.equal(press({ selection: 'Ada' }), 0, 'the end of a text selection')
  assert.equal(press({ outside: true }), 0, 'a menu drawn outside the table')
  assert.equal(press({ button: 1 }), 0, 'another button of the mouse')
  assert.equal(press({ prevented: true }), 0)
})

test('a row that does not open has nothing to press', () => {
  assert.equal(press({ noLink: true }), 0)
})
