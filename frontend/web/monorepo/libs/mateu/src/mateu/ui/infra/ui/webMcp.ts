import { focusOf } from './agentScreenSummary'
import { isIdempotentAction } from '@infra/http/idempotentActions.ts'

/**
 * WebMCP (`@App(webMcp = true)`, design/agent-ui-protocols/webmcp.md): the tools this page offers
 * the browser's own AI agent through `document.modelContext.registerTool`. PURE: what the tools
 * are, built from the screen summary (agentScreenSummary.ts) — the DOM side, registration and the
 * calls live in webMcpHost.ts.
 *
 * Two kinds:
 *  - FIXED, registered once while the app is open: read the screen, set fields, run an action,
 *    navigate to a menu route;
 *  - the SCREEN'S OWN: one tool per action the screen in front offers (at most
 *    {@link MAX_SCREEN_TOOLS}), with the editable fields as its input — an agent picks a named
 *    action far more reliably than an id it has to read first. Registered again when the screen
 *    changes.
 *
 * A tool never does more than the user could: every call goes through agentScreen.ts, which only
 * writes the fields and presses the actions the screen offers, the way the user does.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Chrome's advice: names ≤ 30, descriptions ≤ 500, parameter descriptions ≤ 150, output ≈ 1.5K. */
export const MAX_NAME = 30
export const MAX_DESCRIPTION = 500
export const MAX_PARAM_DESCRIPTION = 150
export const MAX_RESULT = 1_500
export const MAX_SCREEN_TOOLS = 20

export const DESCRIBE_TOOL = 'mateu_describe_screen'
export const SET_FIELDS_TOOL = 'mateu_set_fields'
export const RUN_ACTION_TOOL = 'mateu_run_action'
export const NAVIGATE_TOOL = 'mateu_navigate'

export interface ToolAnnotations {
    readOnlyHint?: boolean
    untrustedContentHint?: boolean
    consequentialHint?: boolean
}

export type ToolCall =
    | { kind: 'describe' }
    | { kind: 'setFields' }
    | { kind: 'runAction' }
    | { kind: 'navigate' }
    | { kind: 'action', actionId: string, fieldIds: string[] }

export interface ToolDef {
    name: string
    title?: string
    description: string
    inputSchema: Record<string, any>
    annotations: ToolAnnotations
    call: ToolCall
}

/** What the wire says about an action besides what the summary shows (`ActionDto`). */
export interface ActionMeta { confirmationRequired?: boolean, idempotent?: boolean }

const clip = (s: string, max: number) => s.length <= max ? s : s.substring(0, max - 1) + '…'

/** Never control characters in what reaches the agent's prompt from a label. */
const plain = (s: unknown): string =>
    (typeof s === 'string' || typeof s === 'number' ? String(s) : '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim()

/** `s` without leading and trailing `_` (a loop: no regex that backtracks). */
const trimUnderscores = (s: string): string => {
    let from = 0
    let to = s.length
    while (from < to && s[from] === '_') from++
    while (to > from && s[to - 1] === '_') to--
    return s.substring(from, to)
}

const EMPTY_INPUT = { type: 'object', properties: {} }

// ── the fixed tools ──────────────────────────────────────────────────────────────────────

export interface MenuRoute { route: string, label: string }

/** The navigable leaves of the app's menu, in order. */
export function menuRoutesOf(menu: any[] | undefined, trail = ''): MenuRoute[] {
    const out: MenuRoute[] = []
    for (const option of menu ?? []) {
        if (!option || option.separator) continue
        const label = plain(option.label)
        if (Array.isArray(option.submenus) && option.submenus.length) {
            out.push(...menuRoutesOf(option.submenus, trail ? `${trail} › ${label}` : label))
        } else if (typeof option.route === 'string') {
            out.push({ route: option.route, label: trail ? `${trail} › ${label}` : label })
        }
    }
    return out
}

export function fixedTools(appTitle: string | undefined, routes: MenuRoute[]): ToolDef[] {
    const app = appTitle ? ` of "${clip(plain(appTitle), 60)}"` : ''
    const tools: ToolDef[] = [
        {
            name: DESCRIBE_TOOL,
            title: 'Read the screen',
            description: `Reads what the user sees on the screen${app}: its fields and their values, the actions it offers, `
                + 'the listings with their rows, messages and validation errors. Hidden fields are left out and passwords shown as dots.',
            inputSchema: EMPTY_INPUT,
            annotations: { readOnlyHint: true, untrustedContentHint: true },
            call: { kind: 'describe' },
        },
        {
            name: SET_FIELDS_TOOL,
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
            name: RUN_ACTION_TOOL,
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
            name: NAVIGATE_TOOL,
            title: 'Go to a menu screen',
            description: clip('Opens a screen of the app menu, as a click on its menu entry. Entries: '
                + routes.map(r => `${r.label} (${r.route})`).join('; '), MAX_DESCRIPTION),
            inputSchema: {
                type: 'object',
                properties: { route: { type: 'string', enum: routes.map(r => r.route) } },
                required: ['route'],
            },
            annotations: { untrustedContentHint: true },
            call: { kind: 'navigate' },
        })
    }
    return tools
}

// ── the screen's own tools ───────────────────────────────────────────────────────────────

/** A tool name for an action id: letters, digits, `_` and `-`, at most {@link MAX_NAME}. */
export function toolNameOf(actionId: string): string {
    const safe = trimUnderscores(actionId.replace(/[^A-Za-z0-9_-]+/g, '_')) || 'action'
    return clip(`action_${safe}`, MAX_NAME).replace('…', '')
}

/** The JSON Schema of a summarised field (agentScreenSummary.ts `field`). */
export function fieldSchema(field: any): Record<string, any> {
    const type = String(field.type ?? '').toLowerCase()
    const out: Record<string, any> = {}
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
        const values = options.map((o: any) => String(o.value))
        if (out.type === 'array') out.items = { type: 'string', enum: values }
        else { out.type = 'string'; out.enum = values }
    }
    const label = plain(field.label)
    const help = plain(field.help)
    const description = [label, help].filter(Boolean).join(' — ')
    if (description) out.description = clip(description, MAX_PARAM_DESCRIPTION)
    return out
}

const flatActions = (list: any[] | undefined): any[] =>
    (list ?? []).flatMap((a: any) => [a, ...flatActions(a?.children)])

/** The editable fields of the part in front (the overlay when one is open, else the page). */
function inputOf(part: any): { schema: Record<string, any>, ids: string[] } {
    const properties: Record<string, any> = {}
    const required: string[] = []
    for (const f of part?.fields ?? []) {
        if (f.readOnly || !f.id) continue
        const id = String(f.id)
        properties[id] = fieldSchema(f)
        if (f.required && (f.value === undefined || f.value === null || f.value === '')) required.push(id)
    }
    const schema: Record<string, any> = { type: 'object', properties }
    if (required.length) schema.required = required
    return { schema, ids: Object.keys(properties) }
}

const titleOf = (summary: any): string => {
    const part = focusOf(summary)
    return plain(part?.title ?? part?.header?.title ?? summary?.windowTitle ?? '')
}

/** Whether an action of the summary gets a tool: enabled, not a group, not a bare navigation. */
const isToolAction = (a: any): boolean => {
    const id = String(a?.id ?? '')
    return !!id && a.enabled !== false && !a.children?.length && !(a.navigatesTo && id === a.navigatesTo)
}

/** The tool name of `id`, made distinct from `taken` with a `_2`, `_3`… suffix. */
const distinctName = (id: string, taken: Set<string>): string => {
    const base = toolNameOf(id)
    let name = base
    let n = 2
    while (taken.has(name)) {
        const suffix = '_' + n++
        name = base.substring(0, MAX_NAME - suffix.length) + suffix
    }
    return name
}

/** What the screen tool for an action says it does. */
const actionDescription = (label: string, where: string, a: any, meta: ActionMeta): string => {
    const on = where ? ' on the screen "' + where + '"' : ''
    const rows = a.needsSelectedRows ? ' (needs rows selected in the listing first)' : ''
    const confirm = meta.confirmationRequired ? '; the user is asked to confirm' : ''
    return clip('Presses "' + label + '"' + on + ', as a click by the user' + rows + confirm
        + '. Values given for fields are typed in first. Answers the screen afterwards.', MAX_DESCRIPTION)
}

/**
 * One tool per action the screen in front offers (enabled, not a bare navigation), at most
 * {@link MAX_SCREEN_TOOLS}. The input is the part's editable fields: whatever arrives is typed in
 * first, then the action is pressed.
 */
export function screenTools(summary: any, actionMeta: Record<string, ActionMeta> = {}): ToolDef[] {
    const part = focusOf(summary)
    const { schema, ids } = inputOf(part)
    const where = titleOf(summary)
    const actions = [
        ...flatActions(part?.actions),
        ...(part?.listings ?? []).flatMap((l: any) => flatActions(l.actions)),
    ].filter(isToolAction)
    const names = new Set<string>()
    return actions.slice(0, MAX_SCREEN_TOOLS).map((a: any): ToolDef => {
        const id = String(a.id)
        const name = distinctName(id, names)
        names.add(name)
        const meta = actionMeta[id] ?? {}
        const read = isIdempotentAction(id, meta.idempotent) && !meta.confirmationRequired
        const label = plain(a.label) || id
        return {
            name,
            title: clip(label, 60),
            description: actionDescription(label, where, a, meta),
            inputSchema: schema,
            annotations: read
                ? { readOnlyHint: true, untrustedContentHint: true }
                : { consequentialHint: true, untrustedContentHint: true },
            call: { kind: 'action', actionId: id, fieldIds: ids },
        }
    })
}

/** The action metadata of the components in front (`component.actions`), by id. */
export function actionMetaOf(components: any[]): Record<string, ActionMeta> {
    const out: Record<string, ActionMeta> = {}
    for (const c of components) {
        for (const a of c?.component?.actions ?? []) {
            if (!a?.id || out[a.id]) continue
            out[a.id] = { confirmationRequired: !!a.confirmationRequired, idempotent: a.idempotent === true }
        }
    }
    return out
}

/** A stable key of a tool set: registering again only when it changed. */
export const toolSetKey = (tools: ToolDef[]): string =>
    JSON.stringify(tools.map(t => [t.name, t.description, t.inputSchema, t.annotations]))

// ── input and output ─────────────────────────────────────────────────────────────────────

/** Whether `value` is of the JSON Schema `type` (a missing type is a string). */
function hasType(type: string | undefined, value: unknown): boolean {
    switch (type) {
        case 'integer': return Number.isInteger(value)
        case 'number': return typeof value === 'number' && Number.isFinite(value)
        case 'boolean': return typeof value === 'boolean'
        case 'array': return Array.isArray(value)
        case 'object': return typeof value === 'object' && !Array.isArray(value)
        default: return typeof value === 'string'
    }
}

/** `an integer`, `a string`… */
const withArticle = (type: string): string => (/^[aeiou]/.test(type) ? 'an ' : 'a ') + type

/** Why one value does not fit its property's schema, or undefined. */
function valueProblem(key: string, p: Record<string, any>, value: unknown): string | undefined {
    if (value === null) return undefined
    if (!hasType(p.type, value)) return '"' + key + '" must be ' + withArticle(p.type ?? 'string') + '.'
    if (Array.isArray(p.enum) && !p.enum.includes(value)) return '"' + key + '" must be one of: ' + p.enum.join(', ') + '.'
    return undefined
}

/**
 * Checks `input` against the tool's schema (the browser validates nothing): an object, the
 * required keys, primitive types and enums of the top level. Undefined when it passes, else why.
 */
export function inputProblem(schema: Record<string, any>, input: unknown): string | undefined {
    const given = input ?? {}
    if (typeof given !== 'object' || Array.isArray(given)) return 'The input must be an object.'
    const values = given as Record<string, unknown>
    const missing = (schema.required ?? []).find((key: string) => values[key] === undefined)
    if (missing) return '"' + missing + '" is required.'
    const properties = schema.properties ?? {}
    for (const [key, value] of Object.entries(values)) {
        const p = properties[key]
        if (!p) return '"' + key + '" is not an input of this tool.'
        const problem = valueProblem(key, p, value)
        if (problem) return problem
    }
    return undefined
}

/** The same texts the server gives a live-push refusal (AgentPush.refusal). */
export function refusalText(code: string | undefined, id?: string): string {
    const what = plain(id ?? '').substring(0, 80)
    switch (code) {
        case 'unknownField': return `Field "${what}" is not on the screen or cannot be edited.`
        case 'unknownAction': return `Action "${what}" is not offered by the screen.`
        case 'disabledAction': return `Action "${what}" is disabled.`
        case 'unknownRow': return `Row ${what} is not on the current page of the listing.`
        case 'unsupported': return 'This client does not support reading or operating its screen.'
        case 'stopped': return 'The user stopped AI agents on this screen.'
        default: return 'The UI could not complete the request.'
    }
}

/**
 * What a tool answers: the screen afterwards, as JSON. Over {@link MAX_RESULT} characters (and
 * `full` not asked), a short version — where the user is, messages, validation errors — and a
 * pointer to {@link DESCRIBE_TOOL}.
 */
export function resultText(screen: Record<string, any>, full = false): string {
    const json = JSON.stringify(screen)
    if (full || json.length <= MAX_RESULT) return json
    const part = focusOf(screen) ?? {}
    const short: Record<string, unknown> = { route: screen.route }
    if (screen.windowTitle) short.windowTitle = screen.windowTitle
    short.focus = screen.focus
    const title = part.title ?? part.header?.title
    if (title) short.title = title
    if (screen.messages) short.messages = screen.messages
    if (part.errors) short.errors = part.errors
    short.note = `The screen is larger than this answer: call ${DESCRIBE_TOOL} to read all of it.`
    const out = JSON.stringify(short)
    return out.length <= MAX_RESULT * 2 ? out : JSON.stringify({ route: screen.route, note: short.note })
}
