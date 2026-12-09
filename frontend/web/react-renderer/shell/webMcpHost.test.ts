import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WebMcpHost, type AgentAnswer, type ToolDef, type WebMcpKit } from './webMcpHost.ts'

/**
 * WebMCP in the React renderers: the host registers the tools libs/mateu's webMcp.ts builds with
 * the browser's `document.modelContext` and runs each call as a live-push query (agentScreen.ts).
 * The kit here is a stand-in: what the tools are is libs/mateu's (webMcp.test.ts + the corpus).
 */

type Json = Record<string, any>

const tool = (name: string, call: ToolDef['call'], inputSchema: Json = { type: 'object', properties: {} }): ToolDef =>
  ({ name, description: name, inputSchema, annotations: {}, call })

const fakeKit = (): WebMcpKit => ({
  fixedTools: (_title, routes) => [
    tool('mateu_describe_screen', { kind: 'describe' }),
    tool('mateu_set_fields', { kind: 'setFields' }, { type: 'object', properties: { values: { type: 'object' } }, required: ['values'] }),
    tool('mateu_run_action', { kind: 'runAction' }, { type: 'object', properties: { actionId: { type: 'string' }, row: { type: 'integer' }, listingId: { type: 'string' } }, required: ['actionId'] }),
    ...(routes.length ? [tool('mateu_navigate', { kind: 'navigate' }, { type: 'object', properties: { route: { type: 'string' } }, required: ['route'] })] : []),
  ],
  screenTools: (summary) => (summary.actions ?? []).map((a: Json) =>
    tool(`action_${a.id}`, { kind: 'action', actionId: a.id, fieldIds: ['name'] }, { type: 'object', properties: { name: { type: 'string' } } })),
  menuRoutesOf: (menu) => (menu ?? []).filter((m: Json) => m.route).map((m: Json) => ({ route: m.route, label: m.label })),
  actionMetaOf: () => ({}),
  toolSetKey: (tools) => JSON.stringify(tools.map((t) => t.name)),
  inputProblem: (schema, input) => {
    for (const k of schema.required ?? []) if ((input as Json | undefined)?.[k] === undefined) return `"${k}" is required.`
    return undefined
  },
  refusalText: (code, id) => `refused:${code}${id ? ':' + id : ''}`,
  resultText: (screen) => JSON.stringify(screen),
})

function fakeContext() {
  const tools = new Map<string, { def: Json; signal?: AbortSignal }>()
  const mc = {
    registerTool(def: Json, options?: { signal?: AbortSignal }) {
      tools.set(def.name, { def, signal: options?.signal })
      options?.signal?.addEventListener('abort', () => { if (tools.get(def.name)?.def === def) tools.delete(def.name) })
    },
  }
  return { mc, tools, names: () => [...tools.keys()].sort() }
}

function setup(summary: Json = { route: '/orders', actions: [{ id: 'save' }] }) {
  const ctx = fakeContext()
  const queries: { event: string; detail: Json }[] = []
  const navigations: string[] = []
  let screen = summary
  let notes = 0
  const host = new WebMcpHost(fakeKit(), {
    modelContext: () => ctx.mc,
    peek: () => screen,
    frontComponents: () => [],
    query: async (event, detail) => {
      queries.push({ event, detail })
      notes++
      if (event === 'run-action' && detail.actionId === 'nope') return { error: { code: 'unknownAction', id: 'nope' } } as AgentAnswer
      return { screen }
    },
    navigate: async (route) => { navigations.push(route) },
    noteQuery: () => { notes++ },
  })
  return { host, ctx, queries, navigations, setScreen: (s: Json) => { screen = s }, notes: () => notes }
}

const app = { webMcp: true, title: 'Shop', menu: [{ label: 'Orders', route: '/orders' }] }

test('nothing is registered without the flag or without document.modelContext', async () => {
  const { host, ctx } = setup()
  host.sync({ ...app, webMcp: false })
  await host.refresh()
  assert.deepEqual(ctx.names(), [])

  const none = new WebMcpHost(fakeKit(), { ...({} as never), modelContext: () => undefined, peek: () => null, frontComponents: () => [] } as never)
  none.sync(app)
  assert.equal(none.active, false)
})

test('the fixed tools at once, the screen’s own once it settles, again only when they change', async () => {
  const { host, ctx, setScreen } = setup()
  host.sync(app)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(ctx.names(), ['mateu_describe_screen', 'mateu_navigate', 'mateu_run_action', 'mateu_set_fields'])
  await host.refresh()
  assert.ok(ctx.names().includes('action_save'))
  const first = ctx.tools.get('action_save')!.def
  await host.refresh()
  assert.equal(ctx.tools.get('action_save')!.def, first, 'same tools: not registered again')
  setScreen({ route: '/orders/new', actions: [{ id: 'create' }] })
  await host.refresh()
  assert.ok(ctx.names().includes('action_create'))
  assert.ok(!ctx.names().includes('action_save'), 'the previous screen’s tools are gone')
})

test('a call runs as a live-push query; a screen tool types its fields and then presses', async () => {
  const { host, ctx, queries } = setup()
  host.sync(app)
  await host.refresh()
  const run = (name: string, input: unknown) => ctx.tools.get(name)!.def.execute(input)

  const described = await run('mateu_describe_screen', {})
  assert.equal(described.isError, undefined)
  assert.deepEqual(JSON.parse(described.content[0].text), { route: '/orders', actions: [{ id: 'save' }] })

  await run('action_save', { name: 'Ada' })
  assert.deepEqual(queries.slice(-2), [
    { event: 'set-fields', detail: { values: { name: 'Ada' } } },
    { event: 'run-action', detail: { actionId: 'save' } },
  ])

  await run('mateu_run_action', { actionId: 'open-row', row: 2, listingId: 'orders' })
  assert.deepEqual(queries.at(-1), { event: 'run-action', detail: { actionId: 'open-row', row: 2, listing: 'orders' } })

  const refusedRun = await run('mateu_run_action', { actionId: 'nope' })
  assert.equal(refusedRun.isError, true)
  assert.equal(refusedRun.content[0].text, 'refused:unknownAction:nope')

  const bad = await run('mateu_set_fields', {})
  assert.equal(bad.isError, true)
  assert.equal(bad.content[0].text, '"values" is required.')
})

test('navigate opens the menu entry and answers the screen afterwards', async () => {
  const { host, ctx, navigations, queries } = setup()
  host.sync(app)
  await new Promise((r) => setTimeout(r, 0))
  const answer = await ctx.tools.get('mateu_navigate')!.def.execute({ route: '/orders' })
  assert.deepEqual(navigations, ['/orders'])
  assert.equal(queries.at(-1)!.event, 'describe-screen')
  assert.equal(answer.isError, undefined)
})

test('Stop takes every tool away and later calls are refused', async () => {
  const { host, ctx } = setup()
  host.sync(app)
  await host.refresh()
  const save = ctx.tools.get('action_save')!.def
  host.stop()
  assert.deepEqual(ctx.names(), [])
  host.sync(app)
  await host.refresh()
  assert.deepEqual(ctx.names(), [], 'not until the page is loaded again')
  const refusal = await save.execute({})
  assert.equal(refusal.isError, true)
  assert.equal(refusal.content[0].text, 'refused:stopped')
})
