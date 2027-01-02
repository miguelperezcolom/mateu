// Expose the checked-in conformance fixtures alongside their requests and expected responses.
// Only files belonging to a known case are copied. Source paths and line numbers refer to this checkout.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const output = resolve(process.argv[2] || 'target/classes')
const read = file => readFileSync(join(root, file), 'utf8')
function write(file, content) {
  const path = join(output, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}
function files(dir, match) {
  return readdirSync(join(root, dir)).sort().filter(f => match.test(f)).map(f => dir + '/' + f)
}
const sources = {
  java: files('backend/shared/core/src/test/java/io/mateu/core/application', /(?:ConformanceFixtures|WireConformanceTest)\.java$/),
  cs: files('backend/dotnet/test/Mateu.Tests', /^(?:Backoffice|Parity|Wire)Fixtures\.cs$/),
  ts: files('backend/typescript/test/conformance', /(?:[Ff]ixtures[^/]*)\.ts$/),
  py: ['backend/python/tests/test_wire_conformance.py'],
  rs: files('backend/rust/mateu/tests/conformance/fixtures', /\.rs$/),
}
const code = new Map(Object.values(sources).flat().map(path => [path, read(path)]))
const all = ext => sources[ext].map(path => code.get(path)).join('\n')
const names = (text, pattern) => new Map([...text.matchAll(pattern)].map(([, id, name]) => [id, name]))
const types = {
  py: names(all('py'), /\("([\w-]+)", (\w+)\)/g),
  rs: names(all('rs'), /"([\w-]+)"\s*=>\s*(\w+)/g),
  ts: names(all('ts'), /"([\w-]+)":\s*(\w+),/g),
  cs: names(read('backend/dotnet/test/Mateu.Tests/WireConformanceTests.cs'), /"([\w-]+)",\s*typeof\((?:\w+\.)*(\w+)\)/g),
  java: names(all('java'), /"([\w-]+)",\s*(?:\w+\.)*(\w+)\.class/g),
}
// Deferred pages are looked up by route in WireConformanceTest.fixtureOf.
for (const [id, name] of Object.entries({
  'deferred-card': 'DeferredCardPage', 'deferred-column': 'OrdersListing',
  'deferred-column-stale': 'OrdersListing', 'deferred-column-batch': 'BatchOrdersListing',
  'deferred-hidden': 'DeferredHiddenPage',
})) types.java.set(id, name)

// A case that only Java answers is found by the route of its page.
for (const [, id, name] of all('java').matchAll(/@UI\("\/conformance\/([\w-]+)"\)[^{]*?\bclass (\w+)/g)) {
  if (!types.java.has(id)) types.java.set(id, name)
}

const lines = new Map([...code].map(([path, text]) => [path, text.split('\n')]))
function extract(ext, name, id) {
  if (!name || name === 'YamlCase') return
  const declaration = new RegExp('^( *)(?:public |static |export |sealed |partial |final |pub )*(?:class|record|struct) ' + name + '\\b')
  for (const path of sources[ext]) {
    // Two suites declare ShipmentsListing. Match the route and include its annotated row.
    const columns = id === 'listing-column-options'
    if (columns && !code.get(path).includes('/listing-column-options')) continue
    const source = lines.get(path)
    const at = source.findIndex(line => declaration.test(line))
    if (at === -1) {
      if (ext !== 'rs') continue
      const call = source.findIndex(line => new RegExp('^(sign_up|items_of_vcn)![(]' + name + ',').test(line))
      if (call < 0) continue
      const macro = source[call].split('!')[0]
      const start = source.findIndex(line => line.startsWith('macro_rules! ' + macro + ' '))
      if (start < 0) continue
      let end = call + 1
      while (source[end]?.startsWith(macro + '!')) end++
      return { path, line: start + 1, text: source.slice(start, end).join('\n') }
    }
    const indent = source[at].match(declaration)[1]
    let start = at
    while (start && source[start - 1].trim() && !/^\s*(?:}|\/\/|\*|\/\*)/.test(source[start - 1])) start--
    if (columns) {
      start = source.slice(0, at).findLastIndex(line => /(?:class|struct|record) Shipment\b/.test(line))
      if (start < 0) throw Error('Missing shipment row in ' + path)
      while (start && source[start - 1].startsWith('#[')) start--
    }
    let end = at + 1
    if (ext === 'py') {
      while (end < source.length && (!source[end].trim() || /^\s/.test(source[end]))) end++
    } else if (ext === 'rs') {
      // Include the defaults and action implementations up to the next top-level declaration.
      while (end < source.length && !/^(?:#\[(?:ui|model|derive)|struct |enum |cases!|\/\/\/|fn |const |macro_rules!)/.test(source[end])) end++
    } else if (!source[at].trimEnd().endsWith('}')) {
      while (end < source.length && !source[end].startsWith(indent + '}')) end++
      end++
    }
    const text = source.slice(start, end).map(l => l.slice(indent.length)).join('\n').trimEnd()
    return { path, line: start + 1, text }
  }
}

const cases = []
for (const id of files('conformance/cases', /^[a-z0-9-]+$/).map(path => path.split('/').pop())) {
  const directory = 'conformance/cases/' + id
  const optional = file => existsSync(join(root, directory, file)) ? read(directory + '/' + file) : ''
  const tabs = {}
  function collect(dir) {
    for (const file of files(dir, /./)) {
      if (/\.ya?ml$/.test(file)) tabs[relative(directory + '/specs/ui', file)] = { path: file, line: 1, text: read(file) }
      else if (!file.split('/').pop().includes('.')) collect(file)
    }
  }
  if (existsSync(join(root, directory, 'specs/ui'))) collect(directory + '/specs/ui')
  else {
    for (const ext of Object.keys(sources)) {
      const fixture = extract(ext, types[ext].get(id) || types.py.get(id) || types.rs.get(id), id)
      if (fixture) {
        tabs[ext] = fixture
        write('../contract-sources/' + id + '/fixture.' + ext, fixture.text + '\n')
      }
    }
  }
  if (!Object.keys(tabs).length) throw Error('Missing fixture for ' + id)
  const description = optional('case.md').replace(/^# .*\n/, '').trim()
  const expected = JSON.parse(optional('expected.json'))
  const request = optional('request.json')
  cases.push({ id, description, sources: Object.keys(tabs) })
  write('static/explorer/contracts/' + id + '.json', JSON.stringify({
    tabs, request: request && JSON.parse(request), expected,
  }))
}
write('static/explorer/contracts/index.json', JSON.stringify(cases))
console.log('Explorer contract examples:', cases.length)

// The Java gallery shell supplies the menu. Reuse all the matrix's leaf routes and state.
const matrix = 'conformance/matrix/specs/ui/'
const routes = read(matrix + 'gallery-routes.yaml')
const leaves = routes.replace(/  - route: ""\r?\n    layout: gallery\/app.yaml\r?\n/, '')
if (routes === leaves) throw Error('Cannot identify the root of the matrix gallery')
write('specs/ui/gallery-routes.yaml', leaves)
const pages = []
for (const [, id, layout] of leaves.matchAll(/  - route: ([\w-]+)\s+layout: (gallery\/[\w-]+\.yaml)/g)) {
  const path = matrix + layout
  const source = read(path)
  pages.push({ id, group: source.match(/^# matrix-group: (.+)/m)?.[1] || 'Gallery' })
  const title = source.match(/^title: (.+)$/m)?.[1]
  if (!title) throw Error('A gallery page needs a title: ' + path)
  const tabs = { YAML: source }
  for (const [label, ext] of Object.entries({ Java: 'java', 'C#': 'cs', TypeScript: 'ts', Python: 'py', Rust: 'rs' })) {
    const test = read('demo/demo-explorer/src/main/ports/gallery/GalleryTest.' + ext)
    tabs[label] = test.replace('/gallery/overview', '/gallery/' + id)
      .replace('"Overview"', JSON.stringify(title))
  }
  write('static/explorer/gallery/' + id + '.json', JSON.stringify({ title, path, tabs }))
}
if (!pages.length) throw Error('No gallery pages found')
write('static/explorer/gallery/index.json', JSON.stringify(pages))
console.log('Explorer gallery:', pages.length)

import { checks, sources as responseTests } from './response-tests.mjs'
for (const check of checks()) {
  for (const [ext, text] of Object.entries(responseTests(check))) {
    write('../contract-sources/wire-' + check.id + '/ResponseTest.' + ext, text)
  }
}
