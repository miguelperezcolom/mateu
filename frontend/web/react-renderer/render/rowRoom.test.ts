import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toolbarCapacity } from '../../../app/react-native/src/core/actionMenus.ts'
import { rowRoom, type BoxLike, type BoxStyle } from './rowRoom.ts'

const BASE: BoxStyle = { display: 'block', position: 'static', flexDirection: 'row', flexGrow: '0', flexWrap: 'nowrap', columnGap: 'normal', alignItems: 'normal', alignSelf: 'auto', paddingLeft: '0px', paddingRight: '0px', marginLeft: '0px', marginRight: '0px' }
type Box = BoxLike & { style: BoxStyle; children: Box[]; parentElement: Box | null }
const box = (width: number, style: Partial<BoxStyle> = {}, ...children: Box[]): Box => {
  const b: Box = { clientWidth: width, offsetWidth: width, parentElement: null, children, style: { ...BASE, ...style } }
  children.forEach((c) => { c.parentElement = b })
  return b
}
const layout = { styleOf: (b: Box) => b.style, parentOf: (b: Box) => b.parentElement }

test('a dialog footer: the row is as wide as "More", its room is the footer', () => {
  // what the browser measured: a 448px footer with 16px of padding, the row shrunk to 80px
  const row = box(80, { display: 'flex' })
  const footer = box(448, { display: 'flex', columnGap: '8px', paddingLeft: '16px', paddingRight: '16px' }, row)
  const { width, watch } = rowRoom(row, layout)
  assert.equal(width, 416)
  assert.deepEqual(watch, [footer], 'the footer is watched: the row itself only follows its content')
  assert.equal(toolbarCapacity(['Close', 'Request a loan'], width), 2, 'both buttons are drawn')
  assert.equal(toolbarCapacity(['Close', 'Request a loan'], row.clientWidth), 1, 'by its own width, only "More"')
})

test('a UI5 dialog: the footer sits in the end slot of a bar, itself in the popup\'s footer', () => {
  const row = box(65, { display: 'flex' })
  const end = box(72, { display: 'flex' }, box(65, { display: 'flex' }, row))
  // what the browser measured: the bar's empty middle grows over all that the end leaves
  const root = box(364, { display: 'flex' }, box(0, { display: 'flex' }), box(292, { display: 'flex', flexGrow: '1' }), end)
  box(364, { display: 'block' }, root)
  assert.equal(rowRoom(row, layout).width, 364)
})

test('a row as wide as its container is measured by itself', () => {
  const row = box(600, { display: 'flex' })
  box(600, {}, row)
  assert.deepEqual(rowRoom(row, layout), { width: 600, watch: [row] })
  const growing = box(300, { display: 'flex', flexGrow: '1' })
  box(600, { display: 'flex' }, growing, box(300))
  assert.equal(rowRoom(growing, layout).width, 300)
})

test('siblings in the same flex row keep their part; hidden and floating ones take none', () => {
  const row = box(80, { display: 'flex' })
  box(500, { display: 'flex', columnGap: '10px' }, box(100, { marginRight: '5px' }), row, box(90, { display: 'none' }), box(50, { position: 'absolute' }))
  assert.equal(rowRoom(row, layout).width, 500 - 100 - 5 - 10)
})

test('a growing sibling keeps what it holds, not what it grew to', () => {
  const row = box(80, { display: 'flex' })
  box(500, { display: 'flex' }, box(420, { flexGrow: '1' }, box(120)), row)
  assert.equal(rowRoom(row, layout).width, 380)
})

test('a column that does not stretch its items, and a shrunk row inside a shrunk row', () => {
  const inColumn = box(80, { display: 'flex' })
  box(400, { display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }, inColumn)
  assert.equal(rowRoom(inColumn, layout).width, 400)
  const stretched = box(400, { display: 'flex' })
  box(400, { display: 'flex', flexDirection: 'column' }, stretched)
  assert.deepEqual(rowRoom(stretched, layout).watch, [stretched])
  const inner = box(80, { display: 'flex' })
  const middle = box(80, { display: 'flex' }, inner)
  const outer = box(700, { display: 'flex' }, middle)
  assert.deepEqual(rowRoom(inner, layout), { width: 700, watch: [outer] })
})

test('a row overflowing its container has the container\'s room, not its own width', () => {
  const row = box(300, { display: 'flex' })
  box(200, { display: 'flex' }, row)
  assert.equal(rowRoom(row, layout).width, 200)
})
