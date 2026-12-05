import { isIdempotentAction } from './resilience.mjs'
import { screenFocusOf } from './agentScreen.mjs'
import { localAgentQuery, onAgentOperationStop, settleAgentScreen } from './agentPush.mjs'

// WebMCP (`@App(webMcp = true)`, design/agent-ui-protocols/webmcp.md): the tools this page offers
// the browser's own AI agent through `document.modelContext.registerTool` — four FIXED ones (read
// the screen, set fields, run an action, navigate to a menu route) and the SCREEN'S OWN, one per
// action the screen in front offers (at most WEBMCP_MAX_SCREEN_TOOLS) with its editable fields as
// input, registered again whenever the screen changes.
//
// What the tools ARE is a port of libs/mateu `infra/ui/webMcp.ts` (the reference), held to the same
// corpus (conformance/client/webmcp-tools.json) — change them together. Every call runs as a
// live-push query of the page's own (agentPush.mjs localAgentQuery → the content page's
// agentQueryRun chain → runAgentQuery): only the fields and actions the user could, as the user does
// (origin `agent`), with the "An AI agent is operating this screen" band and its Stop, which takes
// the tools away until the page is loaded again. Nothing is registered without
// `document.modelContext.registerTool` (no polyfill is shipped).
//
// Every top-level name is prefixed: the bridge concatenates every poc module into ONE scope.

/** Chrome's advice: names ≤ 30, descriptions ≤ 500, parameter descriptions ≤ 150, output ≈ 1.5K. */
export const WEBMCP_MAX_NAME = 30
export const WEBMCP_MAX_DESCRIPTION = 500
export const WEBMCP_MAX_PARAM_DESCRIPTION = 150
export const WEBMCP_MAX_RESULT = 1500
export const WEBMCP_MAX_SCREEN_TOOLS = 20
export const WEBMCP_DESCRIBE_TOOL = 'mateu_describe_screen'
export const WEBMCP_SET_FIELDS_TOOL = 'mateu_set_fields'
export const WEBMCP_RUN_ACTION_TOOL = 'mateu_run_action'
export const WEBMCP_NAVIGATE_TOOL = 'mateu_navigate'
/** How long the screen must be quiet before its tools are registered again. */
export const WEBMCP_REFRESH_DEBOUNCE_MS = 300

const wmClip = (s, max) => (s.length <= max ? s : s.substring(0, max - 1) + '…')

/** Never control characters in what reaches the agent's prompt from a label. */
// eslint-disable-next-line no-control-regex
const wmPlain = (s) => (typeof s === 'string' || typeof s === 'number' ? String(s) : '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()

/** `s` without leading and trailing `_` (a loop: no regex that backtracks). */
function wmTrimUnderscores(s) {
  let from = 0
  let to = s.length
  while (from < to && s[from] === '_') from++
  while (to > from && s[to - 1] === '_') to--
  return s.substring(from, to)
}

const WM_EMPTY_INPUT = { type: 'object', properties: {} }

// ── the fixed tools ──────────────────────────────────────────────────────────────────────────

/** The navigable leaves of the app's menu, in order ({route, label}, the label with its trail). */
export function webMcpMenuRoutesOf(menu, trail = '') {
  const out = []
  for (const option of menu || []) {
    if (!option || option.separator) continue
    const label = wmPlain(option.label)
    const here = trail ? trail + ' › ' + label : label
    if (Array.isArray(option.submenus) && option.submenus.length) out.push(...webMcpMenuRoutesOf(option.submenus, here))
    else if (typeof option.route === 'string') out.push({ route: option.route, label: here })
  }
  return out
}

export function webMcpFixedTools(appTitle, routes) {
  const app = appTitle ? ' of "' + wmClip(wmPlain(appTitle), 60) + '"' : ''
  const tools = [
    {
      name: WEBMCP_DESCRIBE_TOOL,
      title: 'Read the screen',
      description: 'Reads what the user sees on the screen' + app + ': its fields and their values, the actions it offers, '
        + 'the listings with their rows, messages and validation errors. Hidden fields are left out and passwords shown as dots.',
      inputSchema: WM_EMPTY_INPUT,
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      call: { kind: 'describe' },
    },
    {
      name: WEBMCP_SET_FIELDS_TOOL,
      title: 'Fill in fields',
      description: 'Types values into editable fields of the screen in front (or of the dialog in front of it), '
        + 'as the user would: validation and rules run. Field ids come from mateu_describe_screen. Answers the screen afterwards.',
      inputSchema: {
        type: 'object',
        properties: { values: { type: 'object', description: 'field id → value' } },
        required: ['values'],
      },
      annotations: { untrustedContentHint: true },
      call: { kind: 'setFields' },
    },
    {
      name: WEBMCP_RUN_ACTION_TOOL,
      title: 'Press an action',
      description: 'Presses an action the screen offers, as a click by the user (a confirmation is shown to the user). '
        + 'With `row`, runs a row action of a listing (row = index on the current page; "open-row" opens it). Answers the screen afterwards.',
      inputSchema: {
        type: 'object',
        properties: {
          actionId: { type: 'string', description: 'an action id from mateu_describe_screen' },
          parameters: { type: 'object' },
          row: { type: 'integer', minimum: 0 },
          listingId: { type: 'string' },
        },
        required: ['actionId'],
      },
      annotations: { consequentialHint: true, untrustedContentHint: true },
      call: { kind: 'runAction' },
    },
  ]
  if (routes.length) {
    tools.push({
      name: WEBMCP_NAVIGATE_TOOL,
      title: 'Go to a menu screen',
      description: wmClip('Opens a screen of the app menu, as a click on its menu entry. Entries: '
        + routes.map((r) => r.label + ' (' + r.route + ')').join('; '), WEBMCP_MAX_DESCRIPTION),
      inputSchema: {
        type: 'object',
        properties: { route: { type: 'string', enum: routes.map((r) => r.route) } },
        required: ['route'],
      },
      annotations: { untrustedContentHint: true },
      call: { kind: 'navigate' },
    })
  }
  return tools
}

// ── the screen's own tools ───────────────────────────────────────────────────────────────────

/** A tool name for an action id: letters, digits, `_` and `-`, at most WEBMCP_MAX_NAME. */
export function webMcpToolNameOf(actionId) {
  const safe = wmTrimUnderscores(String(actionId).replace(/[^A-Za-z0-9_-]+/g, '_')) || 'action'
  return wmClip('action_' + safe, WEBMCP_MAX_NAME).replace('…', '')
}

/** The JSON Schema of a summarised field (agentScreen.mjs). */
export function webMcpFieldSchema(field) {
  const type = String(field.type ?? '').toLowerCase()
  const out = {}
  if (['integer', 'int', 'long'].includes(type)) out.type = 'integer'
  else if (['number', 'double', 'float', 'decimal', 'money'].includes(type)) out.type = 'number'
  else if (['bool', 'boolean'].includes(type)) out.type = 'boolean'
  else if (type === 'array') out.type = 'array'
  else {
    out.type = 'string'
    if (type === 'date') out.format = 'date'
    else if (type === 'datetime') out.format = 'date-time'
    else if (type === 'time') out.format = 'time'
  }
  const options = Array.isArray(field.options) ? field.options : []
  if (options.length) {
    const values = options.map((o) => String(o.value))
    if (out.type === 'array') out.items = { type: 'string', enum: values }
    else { out.type = 'string'; out.enum = values }
  }
  const description = [wmPlain(field.label), wmPlain(field.help)].filter(Boolean).join(' — ')
  if (description) out.description = wmClip(description, WEBMCP_MAX_PARAM_DESCRIPTION)
  return out
}

const wmFlatActions = (list) => (list || []).flatMap((a) => [a, ...wmFlatActions(a && a.children)])

/** The editable fields of the part in front: the input schema of its tools and their ids. */
function wmInputOf(part) {
  const properties = {}
  const required = []
  for (const f of (part && part.fields) || []) {
    if (f.readOnly || !f.id) continue
    const id = String(f.id)
    properties[id] = webMcpFieldSchema(f)
    if (f.required && (f.value === undefined || f.value === null || f.value === '')) required.push(id)
  }
  const schema = { type: 'object', properties }
  if (required.length) schema.required = required
  return { schema, ids: Object.keys(properties) }
}

function wmTitleOf(summary) {
  const part = screenFocusOf(summary)
  return wmPlain(part.title ?? (part.header && part.header.title) ?? summary.windowTitle ?? '')
}

/** Whether an action of the summary gets a tool: enabled, not a group, not a bare navigation. */
function wmIsToolAction(a) {
  const id = String((a && a.id) ?? '')
  return !!id && a.enabled !== false && !(a.children && a.children.length) && !(a.navigatesTo && id === a.navigatesTo)
}

/** The tool name of `id`, made distinct from `taken` with a `_2`, `_3`… suffix. */
function wmDistinctName(id, taken) {
  const base = webMcpToolNameOf(id)
  let name = base
  let n = 2
  while (taken.has(name)) {
    const suffix = '_' + n++
    name = base.substring(0, WEBMCP_MAX_NAME - suffix.length) + suffix
  }
  return name
}

function wmActionDescription(label, where, a, meta) {
  const on = where ? ' on the screen "' + where + '"' : ''
  const rows = a.needsSelectedRows ? ' (needs rows selected in the listing first)' : ''
  const confirm = meta.confirmationRequired ? '; the user is asked to confirm' : ''
  return wmClip('Presses "' + label + '"' + on + ', as a click by the user' + rows + confirm
    + '. Values given for fields are typed in first. Answers the screen afterwards.', WEBMCP_MAX_DESCRIPTION)
}

/** One tool per action the screen in front offers, at most WEBMCP_MAX_SCREEN_TOOLS. */
export function webMcpScreenTools(summary, actionMeta = {}) {
  const sum = summary || {}
  const part = screenFocusOf(sum)
  const { schema, ids } = wmInputOf(part)
  const where = wmTitleOf(sum)
  const actions = [
    ...wmFlatActions(part.actions),
    ...(part.listings || []).flatMap((l) => wmFlatActions(l.actions)),
  ].filter(wmIsToolAction)
  const names = new Set()
  return actions.slice(0, WEBMCP_MAX_SCREEN_TOOLS).map((a) => {
    const id = String(a.id)
    const name = wmDistinctName(id, names)
    names.add(name)
    const meta = actionMeta[id] || {}
    const read = isIdempotentAction(id, meta.idempotent) && !meta.confirmationRequired
    const label = wmPlain(a.label) || id
    return {
      name,
      title: wmClip(label, 60),
      description: wmActionDescription(label, where, a, meta),
      inputSchema: schema,
      annotations: read ? { readOnlyHint: true, untrustedContentHint: true } : { consequentialHint: true, untrustedContentHint: true },
      call: { kind: 'action', actionId: id, fieldIds: ids },
    }
  })
}

/** The action metadata of the components given (`[{component}]`, `component.actions`), by id. */
export function webMcpActionMetaOf(components) {
  const out = {}
  for (const c of components || []) {
    for (const a of (c && c.component && c.component.actions) || []) {
      if (!a || !a.id || out[a.id]) continue
      out[a.id] = { confirmationRequired: !!a.confirmationRequired, idempotent: a.idempotent === true }
    }
  }
  return out
}

/** A stable key of a tool set: registering again only when it changed. */
export const webMcpToolSetKey = (tools) => JSON.stringify(tools.map((t) => [t.name, t.description, t.inputSchema, t.annotations]))

// ── input and output ─────────────────────────────────────────────────────────────────────────

function wmHasType(type, value) {
  switch (type) {
    case 'integer': return Number.isInteger(value)
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'boolean': return typeof value === 'boolean'
    case 'array': return Array.isArray(value)
    case 'object': return typeof value === 'object' && !Array.isArray(value)
    default: return typeof value === 'string'
  }
}

const wmWithArticle = (type) => (/^[aeiou]/.test(type) ? 'an ' : 'a ') + type

function wmValueProblem(key, p, value) {
  if (value === null) return undefined
  if (!wmHasType(p.type, value)) return '"' + key + '" must be ' + wmWithArticle(p.type ?? 'string') + '.'
  if (Array.isArray(p.enum) && !p.enum.includes(value)) return '"' + key + '" must be one of: ' + p.enum.join(', ') + '.'
  return undefined
}

/** Checks `input` against the tool's schema (the browser validates nothing): undefined, or why not. */
export function webMcpInputProblem(schema, input) {
  const given = input ?? {}
  if (typeof given !== 'object' || Array.isArray(given)) return 'The input must be an object.'
  const missing = (schema.required || []).find((key) => given[key] === undefined)
  if (missing) return '"' + missing + '" is required.'
  const properties = schema.properties || {}
  for (const [key, value] of Object.entries(given)) {
    const p = properties[key]
    if (!p) return '"' + key + '" is not an input of this tool.'
    const problem = wmValueProblem(key, p, value)
    if (problem) return problem
  }
  return undefined
}

/** The same texts the server gives a live-push refusal (AgentPush.refusal). */
export function webMcpRefusalText(code, id) {
  const what = wmPlain(id ?? '').substring(0, 80)
  switch (code) {
    case 'unknownField': return 'Field "' + what + '" is not on the screen or cannot be edited.'
    case 'unknownAction': return 'Action "' + what + '" is not offered by the screen.'
    case 'disabledAction': return 'Action "' + what + '" is disabled.'
    case 'unknownRow': return 'Row ' + what + ' is not on the current page of the listing.'
    case 'unsupported': return 'This client does not support reading or operating its screen.'
    case 'stopped': return 'The user stopped AI agents on this screen.'
    default: return 'The UI could not complete the request.'
  }
}

/** What a tool answers: the screen afterwards as JSON, or a short version past WEBMCP_MAX_RESULT. */
export function webMcpResultText(screen, full = false) {
  const json = JSON.stringify(screen)
  if (full || json.length <= WEBMCP_MAX_RESULT) return json
  const part = screenFocusOf(screen)
  const short = { route: screen.route }
  if (screen.windowTitle) short.windowTitle = screen.windowTitle
  short.focus = screen.focus
  const title = part.title ?? (part.header && part.header.title)
  if (title) short.title = title
  if (screen.messages) short.messages = screen.messages
  if (part.errors) short.errors = part.errors
  short.note = 'The screen is larger than this answer: call ' + WEBMCP_DESCRIBE_TOOL + ' to read all of it.'
  const out = JSON.stringify(short)
  return out.length <= WEBMCP_MAX_RESULT * 2 ? out : JSON.stringify({ route: screen.route, note: short.note })
}

// ── the host: registration and calls ─────────────────────────────────────────────────────────

const webMcp = {
  shell: null, // the App on show (reducer shell) while WebMCP is on
  sinks: {}, // {navigate(route) → Promise}: the shell's in-app navigation (onMateuNavigate)
  fixed: null, // AbortController of the fixed tools
  screen: null, // AbortController of the screen's own
  screenKey: '',
  menuKey: '',
  stopped: false,
  timer: null,
  offStop: null,
  query: localAgentQuery, // replaced by the tests
}

const wmModelContext = () => {
  const doc = typeof document !== 'undefined' ? document : null
  const mc = doc && doc.modelContext
  return mc && typeof mc.registerTool === 'function' ? mc : null
}

const wmOk = (text) => ({ content: [{ type: 'text', text }] })
const wmRefused = (text) => ({ content: [{ type: 'text', text }], isError: true })
const wmObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const wmAnswer = (a, full = false) => (a && a.screen ? wmOk(webMcpResultText(a.screen, full)) : wmRefused(webMcpRefusalText(a && a.error && a.error.code, a && a.error && a.error.id)))

function wmRunActionDetail(args) {
  const detail = { actionId: String(args.actionId) }
  if (args.parameters && typeof args.parameters === 'object') detail.parameters = args.parameters
  if (Number.isInteger(args.row)) detail.row = args.row
  if (typeof args.listingId === 'string') detail.listing = args.listingId
  return detail
}

/** What each kind of tool does: a query of the page's own (or two), or a menu navigation. */
const WM_RUNNERS = {
  describe: async () => wmAnswer(await webMcp.query('describe-screen', {}), true),
  setFields: async (_def, args) => wmAnswer(await webMcp.query('set-fields', { values: wmObject(args.values) })),
  runAction: async (_def, args) => wmAnswer(await webMcp.query('run-action', wmRunActionDetail(args))),
  navigate: async (_def, args) => {
    if (typeof webMcp.sinks.navigate !== 'function') return wmRefused(webMcpRefusalText('unsupported'))
    // as a click on its menu entry: onMateuNavigate asks about unsaved changes first
    await webMcp.sinks.navigate(String(args.route))
    await settleAgentScreen(null)
    return wmAnswer(await webMcp.query('describe-screen', {}))
  },
  action: async (def, args) => {
    const values = Object.fromEntries(Object.entries(args).filter(([k]) => def.call.fieldIds.includes(k)))
    if (Object.keys(values).length) {
      const typed = await webMcp.query('set-fields', { values })
      if (!typed || !typed.screen) return wmAnswer(typed)
    }
    return wmAnswer(await webMcp.query('run-action', { actionId: def.call.actionId }))
  },
}

/** Runs one tool call. Never throws: a failure is an error result. */
export async function callWebMcpTool(def, input) {
  if (webMcp.stopped || !webMcp.shell) return wmRefused(webMcpRefusalText('stopped'))
  const problem = webMcpInputProblem(def.inputSchema, input)
  if (problem) return wmRefused(problem)
  try {
    const run = WM_RUNNERS[def.call.kind]
    return run ? await run(def, wmObject(input)) : wmRefused(webMcpRefusalText('unsupported'))
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[mateu] WebMCP tool', def.name, e)
    return wmRefused(webMcpRefusalText('failed'))
  }
}

/** Registers `tools` (all at once; one that fails is logged and the rest stay). */
async function wmRegister(mc, tools, signal) {
  if (signal.aborted) return
  await Promise.all(tools.map(async (def) => {
    try {
      await mc.registerTool({
        name: def.name,
        title: def.title,
        description: def.description,
        inputSchema: def.inputSchema,
        annotations: def.annotations,
        execute: (input) => callWebMcpTool(def, input),
      }, { signal })
    } catch (e) {
      if (typeof console !== 'undefined' && console.warn) console.warn('[mateu] WebMCP could not register', def.name, e)
    }
  }))
}

function wmUninstall() {
  if (webMcp.fixed) webMcp.fixed.abort()
  if (webMcp.screen) webMcp.screen.abort()
  webMcp.fixed = webMcp.screen = null
  webMcp.screenKey = ''
  webMcp.menuKey = ''
  if (webMcp.timer) clearTimeout(webMcp.timer)
  webMcp.timer = null
}

/**
 * Starts (or stops) WebMCP for the shell on show (loadMateuShell): `shell.webMcp` on and the browser
 * able → the fixed tools now, the screen's own once it settles (webMcpScreenChanged).
 */
export function syncWebMcp(shell, sinks = {}) {
  const mc = wmModelContext()
  if (!(shell && shell.webMcp) || !mc || webMcp.stopped) {
    wmUninstall()
    webMcp.shell = null
    return false
  }
  webMcp.shell = shell
  webMcp.sinks = sinks || {}
  if (!webMcp.offStop) webMcp.offStop = onAgentOperationStop(() => { webMcp.stopped = true; wmUninstall() })
  const routes = webMcpMenuRoutesOf(shell.menu)
  const menuKey = JSON.stringify(routes)
  if (!webMcp.fixed || menuKey !== webMcp.menuKey) {
    if (webMcp.fixed) webMcp.fixed.abort()
    webMcp.fixed = new AbortController()
    webMcp.menuKey = menuKey
    wmRegister(mc, webMcpFixedTools(shell.title, routes), webMcp.fixed.signal)
  }
  webMcpScreenChanged()
  return true
}

/** Registers the screen's own tools again when they changed (a silent read of the screen). */
export async function refreshWebMcpTools() {
  const mc = wmModelContext()
  if (!mc || !webMcp.shell || webMcp.stopped) return
  const read = await webMcp.query('describe-screen', {}, { silent: true })
  if (!read || !read.screen) return
  const tools = webMcpScreenTools(read.screen, webMcpActionMetaOf(read.front ? [{ component: read.front }] : []))
  const key = webMcpToolSetKey(tools)
  if (key === webMcp.screenKey && webMcp.screen && !webMcp.screen.signal.aborted) return
  if (webMcp.screen) webMcp.screen.abort()
  webMcp.screenKey = key
  webMcp.screen = new AbortController()
  const done = wmRegister(mc, tools, webMcp.screen.signal)
  if (typeof mc.waitForToolsUntil === 'function') mc.waitForToolsUntil(done)
  await done
}

/** The screen may have changed (a reduction, an answer): its tools are read again once it is quiet. */
export function webMcpScreenChanged() {
  if (!webMcp.shell || webMcp.stopped) return
  if (webMcp.timer) clearTimeout(webMcp.timer)
  webMcp.timer = setTimeout(() => { webMcp.timer = null; refreshWebMcpTools().catch(() => undefined) }, WEBMCP_REFRESH_DEBOUNCE_MS)
}

/** For the tests: back to a page that never saw WebMCP; `query` stands in for localAgentQuery. */
export function resetWebMcp({ query } = {}) {
  wmUninstall()
  if (webMcp.offStop) webMcp.offStop()
  Object.assign(webMcp, { shell: null, sinks: {}, stopped: false, offStop: null, query: query || localAgentQuery })
}
