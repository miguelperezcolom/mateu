// node --test frontend/reference-renderer — no dependency, as the renderer: a document of a few lines.
import { test } from 'node:test'
import assert from 'node:assert/strict'

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attributes = {}; this.text = '' }
  append(...nodes) { this.children.push(...nodes) }
  replaceChildren(...nodes) { this.children = nodes }
  setAttribute(name, value) { this.attributes[name] = String(value) }
  set textContent(text) { this.text = String(text); this.children = [] }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join('') }
  set innerHTML(_) { this.children = [] }
  all(tag) { return this.children.flatMap((c) => [...(c.tag === tag ? [c] : []), ...c.all(tag)]) }
}
globalThis.document = { createElement: (tag) => new Element(tag) }
const { applyIncrement } = await import('./renderer.mjs')

const field = (metadata) => ({ type: 'ClientSide', metadata: { type: 'FormField', ...metadata }, children: [] })
const paint = (...fields) => {
  const mount = new Element('div')
  applyIncrement({ mount, state: {} }, { fragments: [{ component:
    { type: 'ClientSide', metadata: { type: 'FormLayout' }, children: fields.map(field) } }] })
  return mount
}

test('every control has a label of its own, whatever its kind', () => {
  const mount = paint({ fieldId: 'name', label: 'Name' }, { fieldId: 'name', label: 'Name again' },
    { fieldId: 'notes', label: 'Notes', stereotype: 'textarea' }, { fieldId: 'city', label: 'City', options: [{ value: 'P' }] },
    { fieldId: 'done', label: 'Done', dataType: 'bool' })
  const controls = [...mount.all('input'), ...mount.all('textarea'), ...mount.all('select')]
  const labels = mount.all('label')
  assert.equal(controls.length, 5)
  assert.equal(new Set(controls.map((c) => c.id)).size, 5, 'one id each, also with a repeated fieldId')
  for (const c of controls) assert.equal(labels.filter((l) => l.htmlFor === c.id).length, 1)
})

test('a required field says so: a mark to see, `required` on the control to hear', () => {
  const mount = paint({ fieldId: 'name', label: 'Name', required: true }, { fieldId: 'nick', label: 'Nick' })
  assert.deepEqual(mount.all('label').map((l) => l.textContent), ['Name *', 'Nick'])
  assert.equal(mount.all('span')[0].attributes['aria-hidden'], 'true')
  assert.deepEqual(mount.all('input').map((i) => !!i.required), [true, false])
})
