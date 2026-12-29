import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { definitionOf } from '../core/definition.js'
import { HIDDEN } from '../core/redact.js'
import { readRequest } from '../core/requests.js'
import { yamlOf } from '../core/yaml.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const schema = JSON.parse(read('../schema/specs.json'))
const c = (type, props = {}, children = [], around = {}) => ({ type: 'ClientSide', metadata: { type, ...props }, children, ...around })
const file = (json) => definitionOf(json, schema).file

test('the schema is the one Mateu has', () => {
  assert.equal(read('../schema/specs.json'), read('../../../../backend/shared/uidl/specs-schema.json'))
})

test('children go where the definition has them, and a grown child is not grown twice', () => {
  const tree = c('HorizontalLayout', { spacing: false, flexGrows: [2] }, [c('SplitLayout', {}, [c('Text', { text: 'a', container: 'div' }), c('Text', { text: 'b' })], { style: 'color: red;flex-grow: 2;' })])
  assert.deepEqual(file(tree), { type: 'HorizontalLayout', spacing: false, flexGrows: [2], content: [
    { type: 'SplitLayout', style: 'color: red;', master: { type: 'Text', text: 'a' }, detail: { type: 'Text', text: 'b' } }] })
})

test('a page written in a class becomes a form, with the short names of its header', () => {
  const page = c('Page', { title: 'Order', level: 1, badges: [{ type: 'Badge', text: 'Paid', color: 'success' }], kpis: [{ title: 'Total', text: '12' }],
    toolbar: [{ type: 'Button', label: 'Back', actionId: 'back', route: '/orders', color: 'normal' }] }, [c('FormField', { fieldId: 'name', label: 'Name', dataType: 'string', stereotype: 'regular', required: true, readOnly: false })])
  assert.deepEqual(file(page), { type: 'Form', title: 'Order', badges: [{ label: 'Paid', color: 'success' }], kpis: [{ label: 'Total', value: '12' }],
    toolbar: [{ type: 'Button', label: 'Back', actionId: 'back', actionable: { type: 'RouteLink', route: '/orders' } }], content: [{ type: 'FormField', id: 'name', label: 'Name', required: true }] })
})

test('a listing, and lists with gaps', () => {
  const listing = c('Crud', { crudlType: 'table', searchable: true, columns: [c('GridColumn', { id: 'ref', label: 'Ref', dataType: 'integer', align: 'end' })], filters: [{ type: 'FormField', fieldId: 'from', label: 'From' }] })
  assert.deepEqual(file(listing), { type: 'Listing', searchable: true, columns: [{ type: 'GridColumn', id: 'ref', label: 'Ref', dataType: 'integer', align: 'end' }], filters: [{ type: 'FormField', id: 'from', label: 'From' }] })
  assert.deepEqual(file(c('RecordMerge', { fields: [{ label: 'Name', values: [null, 'x'] }] })).fields[0].values, [null, 'x'])
})

test('a view: what runs in the browser is in the file, what runs on the server is told', () => {
  const view = { type: 'ServerSide', serverSideType: 'a.Orders', children: [c('Text', { text: 'Hi' })], rules: [{ filter: 'true' }],
    actions: [{ id: 'save' }, { id: '__restfetch__' }, { id: 'go', commands: [{ type: 'MarkAsClean' }, { type: 'NavigateTo', data: '/x' }] }], triggers: [{ type: 'OnLoad', actionId: 'go' }] }
  const { file: made, notes } = definitionOf(view, schema)
  assert.deepEqual(made, { layout: { type: 'Text', text: 'Hi' }, actions: [{ id: 'go', steps: [{ type: 'MarkClean' }, { type: 'Navigate', route: '/x' }] }], triggers: [{ type: 'OnLoadTrigger', actionId: 'go' }] })
  assert.ok(notes.some((n) => n.includes('One action runs on the server') && n.includes('save') && !n.includes('restfetch')))
  assert.ok(notes.some((n) => n.includes('rules')))
})

test('what was hidden is not in the file, and it is said', () => {
  const { text, notes } = definitionOf(c('Text', { text: `token=${HIDDEN}`, container: 'p' }), schema)
  assert.equal(text, 'type: Text\ncontainer: p\n')
  assert.match(notes.join(), /Text\.text/)
})

test('what a definition cannot hold is said, and does not break the rest', () => {
  const { file: made, notes } = definitionOf(c('VerticalLayout', {}, [c('Unheard'), c('Text', { text: 'a', newThing: 1 })]), schema)
  assert.deepEqual(made, { type: 'VerticalLayout', content: [{ type: 'Text', text: 'a' }] })
  assert.match(notes.join(), /Unheard/)
  assert.match(notes.join(), /Text\.newThing/)
  assert.equal(definitionOf(c('Unheard'), schema).text, undefined)
})

test('texts that YAML would take for something else are quoted', () => {
  const lines = (values) => yamlOf(values).trimEnd().split('\n').map((l) => l.slice(2))
  assert.deepEqual(lines(['yes', 'No', '12', '1:30', '', ' a', 'a ', 'a: b', 'a #b', '- a', '#1', '2026-12-28', "it's", '{x}', '*a', 'null', '~', '@a', 'a:']),
    ["'yes'", "'No'", "'12'", "'1:30'", "''", "' a'", "'a '", "'a: b'", "'a #b'", "'- a'", "'#1'", "'2026-12-28'", "it's", "'{x}'", "'*a'", "'null'", "'~'", "'@a'", "'a:'"])
  assert.deepEqual(lines(['Hello, world', '${state.name}', 'vaadin:user', true, 1.5, null, 'tab\there', 'x\u0085y']), ['Hello, world', '${state.name}', 'vaadin:user', 'true', '1.5', 'null', '"tab\\there"', '"x\\u0085y"'])
  assert.equal(yamlOf({ y: 1, 'a b': { c: [] }, t: 'one\ntwo', l: [{ a: 1, b: [2] }] }), "'y': 1\n'a b':\n  c: []\nt: |-\n  one\n  two\nl:\n  - a: 1\n    b:\n      - 2\n")
})

test('no credential of an answer reaches the file, and the file says that something is hidden', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhbmEifQ.c2lnbmF0dXJl'
  const screen = c('Page', { title: 'Sign in' }, [
    c('FormField', { fieldId: 'word', label: 'Word', dataType: 'string', stereotype: 'password', initialValue: 'hunter2-a' }),
    c('FormField', { fieldId: 'apiKey', label: 'Key', dataType: 'string', initialValue: 'hunter2-b' }),
    c('Text', { text: `Your token is ${jwt}` }), c('Anchor', { text: 'Open', url: 'https://a.com/x?access_token=hunter2-c&page=2' }),
    c('Listing', { id: 'rows', rowsSource: { url: 'https://user:hunter2-d@a.com/rows', headers: { Authorization: 'Bearer hunter2-e-long', 'X-Api-Key': 'hunter2-f' } } })])
  const answer = { fragments: [{ targetComponentId: '', component: screen, action: 'Replace', state: { word: 'hunter2-g' } }] }
  const request = readRequest({ startedDateTime: '', request: { url: 'https://a.com/mateu/v3/sync/x', method: 'POST' }, response: { status: 200, content: {} } }, JSON.stringify(answer))
  const { text, notes } = definitionOf(request.increments[0].fragments[0].component, schema)
  assert.ok(text.includes('Sign in') && text.includes('apiKey'))
  assert.ok(!text.includes('hunter2') && !text.includes(jwt), text)
  assert.ok(notes.some((n) => /hidden|credential/i.test(n)), notes.join(' '))
})
