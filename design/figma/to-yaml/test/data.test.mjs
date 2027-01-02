// The data properties of the kit (contract `yamlConventions.data`): what a designer types in the
// properties panel of a data component becomes its YAML data, and an untouched one stays empty.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FigmaToYaml, parseGroups, parseRecords, parseTree } from '../src/convert.mjs'
import { loadContract, loadSchema } from '../src/load.mjs'
import { syntheticFile } from '../../e2e/src/synthetic.mjs'

const contract = loadContract()

function convert(name, properties) {
  const screen = { name: 'page', description: '', instances: [{ component: `Mateu/Display/${name}`, properties }] }
  const converter = new FigmaToYaml({ contract, schema: loadSchema() })
  const { files, warnings } = converter.convert(syntheticFile(contract, [screen]))
  return { component: files[0].value.content[0], warnings }
}

test('records: fields in order, typed by the schema, trailing ones left out', () => {
  const { component, warnings } = convert('Gantt', { tasks: 'Lights, all rooms | 2027-01-04 | 2027-01-12 | 40; Walls' })
  assert.deepEqual(component.tasks, [{ title: 'Lights, all rooms', start: '2027-01-04', end: '2027-01-12', progress: 40 }, { title: 'Walls' }])
  assert.deepEqual(warnings, [])
})

test('groups, tree, series and pairs', () => {
  assert.deepEqual(convert('Kanban', { columns: 'To do: Posters, Labels; Done' }).component.columns,
    [{ title: 'To do', cards: [{ title: 'Posters' }, { title: 'Labels' }] }, { title: 'Done' }])
  assert.deepEqual(convert('OrgChart', { root: 'Director: Curator, Registrar; Curator: Assistant' }).component.root,
    { title: 'Director', children: [{ title: 'Curator', children: [{ title: 'Assistant' }] }, { title: 'Registrar' }] })
  const trend = convert('TrendChart', { values: 'Mon=12, Tue=18' }).component
  assert.deepEqual([trend.values, trend.labels], [[12, 18], ['Mon', 'Tue']])
  assert.deepEqual(convert('Funnel', { stages: 'Visits=120, Bookings=40' }).component.stages,
    [{ label: 'Visits', value: 120 }, { label: 'Bookings', value: 40 }])
  assert.deepEqual(convert('PricingTable', { plans: 'Friend | 30 | year | Entry, News' }).component.plans,
    [{ name: 'Friend', price: '30', period: 'year', features: ['Entry', 'News'] }])
})

test('a conversation: whose each message is, and the box', () => {
  const { component, warnings } = convert('Conversation', { items: 'You | Where is it? | | true; Guide | Second floor', actionId: 'ask', placeholder: 'Ask the guide', attachments: true })
  assert.deepEqual(component, {
    type: 'MessageList',
    items: [{ userName: 'You', text: 'Where is it?', mine: true }, { userName: 'Guide', text: 'Second floor' }],
    input: { type: 'MessageInput', actionId: 'ask', placeholder: 'Ask the guide', attachments: true },
  })
  assert.deepEqual(warnings, [])
})

test('a planning board by hours, and a chart that answers', () => {
  const { component, warnings } = convert('PlanningBoard', { resources: 'v1 | Van 1 | Vans', blocks: 'v1 | 2027-01-04 | 2027-01-04 | Transfer | 08:10 | 08:55', slotMinutes: '30', dayStart: '06:00', dayEnd: '22:00' })
  assert.equal(component.slotMinutes, 30)
  assert.deepEqual([component.dayStart, component.dayEnd], ['06:00', '22:00'])
  assert.deepEqual(component.blocks, [{ resourceId: 'v1', start: '2027-01-04', end: '2027-01-04', label: 'Transfer', startTime: '08:10', endTime: '08:55' }])
  assert.deepEqual(warnings, [])
  assert.equal(convert('Chart', { actionId: 'pick' }).component.actionId, 'pick')
})

test('an untouched data component reads as before: no data, no warning', () => {
  for (const [name, key] of [['Kanban', 'columns'], ['Gantt', 'tasks'], ['TrendChart', 'values'], ['OrgChart', 'root'], ['MessageList', 'items']]) {
    const { component, warnings } = convert(name, {})
    assert.equal(component[key], undefined, name)
    assert.deepEqual(warnings, [], name)
  }
})

test('what cannot be read is said and left out', () => {
  assert.deepEqual(parseRecords('a | 1 | extra; | b; c | many', ['name', 'count'], { count: 'integer' }), {
    records: [{ name: 'c' }],
    problems: ['"a | 1 | extra" is not name | count', '"| b" is not name | count', '"many" is not a number (count of "c")'],
  })
  assert.deepEqual(parseGroups(': x', ['title']).problems, ['": x" needs a name before the colon'])
  assert.deepEqual(parseTree('A: B; C: D; B: A', ['title']).problems,
    ['"C" is nobody\'s child: name it as a child first', '"A" is there twice'])
  const { component, warnings } = convert('Funnel', { stages: 'Visits' })
  assert.equal(component.stages, undefined)
  assert.equal(warnings.length, 2)
})
