// WebMCP on the Redwood/VB renderer (@App(webMcp), design/agent-ui-protocols/webmcp.md): the tools
// a page offers the browser's agent (webMcp.mjs, a port of libs/mateu's webMcp.ts held to
// conformance/client/webmcp-tools.json), their registration with document.modelContext, and every
// call run as a live-push query of the page's own (agentPush.mjs localAgentQuery → the content
// page's agentQueryRun chain → runAgentQuery), answered HERE instead of posted, with the
// "agent operating" band and its Stop. Run: node test-webmcp.mjs (npm test runs it).
import './test-locale.mjs' // first: off English the suite reruns in English (see the module)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  webMcpFixedTools, webMcpScreenTools, webMcpMenuRoutesOf, webMcpInputProblem, webMcpResultText, webMcpRefusalText,
  webMcpToolNameOf, syncWebMcp, refreshWebMcpTools, webMcpScreenChanged, resetWebMcp, callWebMcpTool,
} from './webMcp.mjs'
import {
  resetAgentPush, installAgentPush, setAgentQueryHost, runAgentQuery, localAgentQuery, stopAgentOperation,
  agentOperationState,
} from './agentPush.mjs'
import { setChromeLanguage } from './i18n.mjs'
import { makeDom, sleep } from './test-harness-dom.mjs'

setChromeLanguage('en')
const here = dirname(fileURLToPath(import.meta.url))
let passed = 0
const queue = []
const test = (name, fn) => queue.push({ name, fn })
const withDocument = async (doc, fn) => {
  const before = globalThis.document
  globalThis.document = doc
  try { await fn() } finally { if (typeof before === 'undefined') delete globalThis.document; else globalThis.document = before }
}

// ── the corpus: the same tools as the web's builder ──────────────────────────────────────────

const corpus = JSON.parse(readFileSync(join(here, '..', '..', '..', '..', '..', '..', 'conformance', 'client', 'webmcp-tools.json'), 'utf8'))
const answerOf = (c) => {
  const i = c.input
  switch (c.kind) {
    case 'tools': return structuredClone({ fixed: webMcpFixedTools(i.appTitle, webMcpMenuRoutesOf(i.menu)), screen: webMcpScreenTools(i.summary, i.actionMeta) })
    case 'inputProblem': return webMcpInputProblem(i.schema, i.value) ?? null
    case 'resultText': return webMcpResultText(i.screen, i.full)
    case 'refusal': return webMcpRefusalText(i.code, i.id)
    case 'toolName': return webMcpToolNameOf(i.actionId)
    default: throw new Error('unknown kind ' + c.kind)
  }
}

test('the corpus (conformance/client/webmcp-tools.json): every case answers what libs/mateu answers', () => {
  assert.ok(corpus.cases.length > 30)
  for (const c of corpus.cases) assert.deepEqual(answerOf(c), c.expected, c.name)
})

// ── the host ─────────────────────────────────────────────────────────────────────────────────

const fakeContext = () => {
  const tools = new Map()
  return {
    tools,
    names: () => [...tools.keys()].sort((a, b) => a.localeCompare(b)),
    registerTool(def, { signal } = {}) {
      tools.set(def.name, def)
      if (signal) signal.addEventListener('abort', () => { if (tools.get(def.name) === def) tools.delete(def.name) })
    },
  }
}
const shell = { webMcp: true, title: 'Shop', menu: [{ label: 'Orders', route: '/orders' }, { label: 'Other', route: '/other' }] }
const screen = (actions = [{ id: 'save', label: 'Save', enabled: true }]) => ({
  route: '/orders', focus: 'page', header: { title: 'Orders' },
  fields: [{ id: 'name', label: 'Name', type: 'string', required: true, value: '' }], actions,
})
const fakeQueries = (answers) => {
  const calls = []
  const query = async (event, detail, opts = {}) => {
    calls.push({ event, detail, silent: !!opts.silent })
    const a = answers(event, detail)
    return a
  }
  return { calls, query }
}

test('nothing without the flag or without document.modelContext.registerTool', async () => {
  const { doc } = makeDom()
  await withDocument(doc, async () => {
    resetWebMcp()
    assert.equal(syncWebMcp(shell), false, 'no modelContext')
    doc.modelContext = fakeContext()
    assert.equal(syncWebMcp({ ...shell, webMcp: false }), false)
    assert.deepEqual(doc.modelContext.names(), [])
  })
  resetWebMcp()
})

test('the fixed tools at once; the screen’s own after a silent read; again only when they change', async () => {
  const { doc } = makeDom()
  await withDocument(doc, async () => {
    let current = screen()
    const q = fakeQueries(() => ({ screen: current, front: { actions: [{ id: 'save', confirmationRequired: true }] } }))
    resetWebMcp({ query: q.query })
    doc.modelContext = fakeContext()
    assert.equal(syncWebMcp(shell, {}), true)
    await sleep(0)
    assert.deepEqual(doc.modelContext.names(), ['mateu_describe_screen', 'mateu_navigate', 'mateu_run_action', 'mateu_set_fields'])
    assert.deepEqual(doc.modelContext.tools.get('mateu_navigate').inputSchema.properties.route.enum, ['/orders', '/other'])
    await refreshWebMcpTools()
    assert.ok(doc.modelContext.names().includes('action_save'))
    assert.equal(q.calls.at(-1).silent, true, 'reading the screen for the tools is not an agent operating it')
    assert.match(doc.modelContext.tools.get('action_save').description, /asked to confirm/, 'the front component’s action metadata')
    const first = doc.modelContext.tools.get('action_save')
    await refreshWebMcpTools()
    assert.equal(doc.modelContext.tools.get('action_save'), first, 'same tools: not registered again')
    current = screen([{ id: 'create', label: 'Create', enabled: true }])
    await refreshWebMcpTools()
    assert.ok(doc.modelContext.names().includes('action_create'))
    assert.ok(!doc.modelContext.names().includes('action_save'))
    // a change of screen schedules a refresh, debounced
    current = screen([{ id: 'other', label: 'Other', enabled: true }])
    webMcpScreenChanged()
    webMcpScreenChanged()
    await sleep(400)
    assert.ok(doc.modelContext.names().includes('action_other'))
  })
  resetWebMcp()
})

test('calls: queries of the page’s own; a screen tool types then presses; refusals; navigate', async () => {
  const { doc } = makeDom()
  await withDocument(doc, async () => {
    const q = fakeQueries((event, detail) => (event === 'run-action' && detail.actionId === 'drop'
      ? { error: { code: 'unknownAction', id: 'drop' } }
      : { screen: screen() }))
    resetWebMcp({ query: q.query })
    doc.modelContext = fakeContext()
    const navigated = []
    syncWebMcp(shell, { navigate: async (route) => { navigated.push(route) } })
    await refreshWebMcpTools()
    const run = (name, input) => doc.modelContext.tools.get(name).execute(input)

    const described = await run('mateu_describe_screen', {})
    assert.equal(JSON.parse(described.content[0].text).route, '/orders')
    q.calls.length = 0
    await run('action_save', { name: 'Ada' })
    assert.deepEqual(q.calls.map((c) => [c.event, c.detail, c.silent]), [
      ['set-fields', { values: { name: 'Ada' } }, false],
      ['run-action', { actionId: 'save' }, false],
    ])
    await run('mateu_run_action', { actionId: 'open-row', row: 1, listingId: 'lines' })
    assert.deepEqual(q.calls.at(-1).detail, { actionId: 'open-row', row: 1, listing: 'lines' })
    const refused = await run('mateu_run_action', { actionId: 'drop' })
    assert.equal(refused.isError, true)
    assert.equal(refused.content[0].text, 'Action "drop" is not offered by the screen.')
    const bad = await run('action_save', { name: 42 })
    assert.deepEqual([bad.isError, bad.content[0].text], [true, '"name" must be a string.'])
    const nav = await run('mateu_navigate', { route: '/other' })
    assert.deepEqual(navigated, ['/other'])
    assert.equal(nav.isError, undefined)
    assert.equal((await callWebMcpTool({ name: 'x', inputSchema: { type: 'object', properties: {} }, call: { kind: 'nope' } }, {})).isError, true)
  })
  resetWebMcp()
})

// ── the local query path (agentPush.mjs) ─────────────────────────────────────────────────────

const fakeOps = (input) => ({ describe: () => input, edit: async () => true, press: async () => true, confirmationOpen: () => false })
const inputOf = () => ({
  route: '/orders', windowTitle: 'Orders', appState: {}, messages: [],
  view: {
    content: { type: 'ServerSide', id: 'host', actions: [{ id: 'save', idempotent: true }], children: [
      { type: 'ClientSide', id: 'f', metadata: { type: 'FormField', fieldId: 'name', label: 'Name', dataType: 'string' } },
      { type: 'ClientSide', id: 'b', metadata: { type: 'Button', actionId: 'save', label: 'Save' } },
    ] },
    state: { name: 'Ada' },
  },
})

test('a local query runs on the content page and is answered here (never posted); silent = no band', async () => {
  resetAgentPush()
  const { doc, el } = makeDom()
  doc.body.appendChild(el('div', { id: 'mateuAgentOperating', hidden: true }, el('span', { id: 'mateuAgentOperatingText' }), el('oj-button', { id: 'mateuAgentStop' })))
  await withDocument(doc, async () => {
    installAgentPush(doc)
    setAgentQueryHost({ fire: (query) => runAgentQuery(query, fakeOps(inputOf()), { settle: { firstMs: 0, quietMs: 0, maxMs: 100 } }) })
    const silent = await localAgentQuery('describe-screen', {}, { silent: true })
    assert.equal(silent.screen.route, '/orders')
    assert.deepEqual(silent.front.actions, [{ id: 'save', idempotent: true }], 'the component in front, for the action metadata')
    assert.equal(agentOperationState().operating, false, 'a silent read shows no band')
    assert.equal(doc.getElementById('mateuAgentOperating').hasAttribute('hidden'), true)
    const loud = await localAgentQuery('set-fields', { values: { name: 'Grace' } })
    assert.ok(loud.screen, JSON.stringify(loud))
    assert.equal(agentOperationState().operating, true, 'an agent operating: the band')
    const refused = await localAgentQuery('set-fields', { values: { nope: 1 } })
    assert.deepEqual(refused, { error: { code: 'unknownField', id: 'nope' } })
    assert.equal(agentOperationState().pending, 0)
  })
  resetAgentPush()
})

test('nobody takes a local query: failed after the claim time; no host: unsupported', async () => {
  resetAgentPush()
  assert.deepEqual(await localAgentQuery('describe-screen'), { error: { code: 'unsupported' } })
  setAgentQueryHost({ fire: () => undefined })
  const started = Date.now()
  assert.deepEqual(await localAgentQuery('describe-screen'), { error: { code: 'failed' } })
  assert.ok(Date.now() - started >= 1900)
  resetAgentPush()
})

test('Stop: every tool goes, later calls and queries are refused (until the page loads again)', async () => {
  resetAgentPush()
  const { doc } = makeDom()
  await withDocument(doc, async () => {
    const q = fakeQueries(() => ({ screen: screen() }))
    resetWebMcp({ query: q.query })
    doc.modelContext = fakeContext()
    syncWebMcp(shell, {})
    await refreshWebMcpTools()
    const save = doc.modelContext.tools.get('action_save')
    assert.ok(save)
    await stopAgentOperation()
    assert.deepEqual(doc.modelContext.names(), [])
    assert.equal(syncWebMcp(shell, {}), false, 'not offered again')
    const r = await save.execute({ name: 'x' })
    assert.deepEqual([r.isError, r.content[0].text], [true, 'The user stopped AI agents on this screen.'])
    assert.deepEqual(await localAgentQuery('describe-screen'), { error: { code: 'stopped' } })
  })
  resetWebMcp()
  resetAgentPush()
})

// ── the VB wiring ────────────────────────────────────────────────────────────────────────────

test('wiring: the bridge carries the module; the shell syncs it and every settled call and reduction refreshes it', () => {
  const amd = readFileSync(join(here, 'make-amd.mjs'), 'utf8')
  assert.match(amd, /'agentPush\.mjs', 'webMcp\.mjs'/)
  assert.match(amd, /setAfterReduceHook\(\(reg\) => \{[\s\S]*?webMcpScreenChanged\(\)/)
  const shellChain = readFileSync(join(here, '..', 'webApps', 'vbredwoodapp', 'pages', 'shell-page-chains', 'loadMateuShell.js'), 'utf8')
  assert.match(shellChain, /bridge\.syncWebMcp\(reg\.shell, \{ navigate: navigateToRoute \}\)/)
  assert.match(shellChain, /onSettle: [\s\S]*?bridge\.webMcpScreenChanged\(\)/)
  const reducer = readFileSync(join(here, 'core', 'reducer.mjs'), 'utf8')
  assert.match(reducer, /webMcp: !!md\.webMcp/)
})

for (const { name, fn } of queue) {
  try {
    // one after the other: the tests share the module state and the fake document
    // eslint-disable-next-line no-await-in-loop
    await fn()
    passed++
    console.log('  ✓ ' + name)
  } catch (e) {
    console.error('  ✗ ' + name)
    console.error(e)
    process.exit(1)
  }
}
console.log(`\n${passed} WebMCP tests OK`)
