import type App from '@mateu/shared/apiClients/dtos/componentmetadata/App.ts'
import { describeScreen, readScreen, runAction, setFields, settled, type QueryAnswer } from './agentScreen'
import { noteAgentQuery, onAgentStop } from './agentOperating'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import {
    actionMetaOf, fixedTools, inputProblem, menuRoutesOf, refusalText, resultText, screenTools, toolSetKey,
    type ToolDef,
} from './webMcp'

/**
 * WebMCP in the browser (`@App(webMcp = true)`; tools in webMcp.ts): registers the page's tools
 * with `document.modelContext` while the app is open, and the screen's own tools again whenever the
 * screen in front changes. Every call goes through agentScreen.ts — the same code live UI push uses
 * — so the agent writes only the fields and presses only the actions the user could, and the "An AI
 * agent is operating this screen" notice with Stop is shown. Stop takes the tools away until the
 * page is loaded again.
 *
 * Nothing is registered when the browser has no `document.modelContext.registerTool` (no polyfill
 * is shipped: an app that wants one loads it itself). Tools are offered to the page's own origin
 * only (the default `exposedTo`).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

interface ModelContext {
    registerTool(tool: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<void> | void
    waitForToolsUntil?(promise: Promise<unknown>): void
}

const modelContext = (): ModelContext | undefined => {
    const mc = (typeof document !== 'undefined' ? (document as any).modelContext : undefined) as ModelContext | undefined
    return mc && typeof mc.registerTool === 'function' ? mc : undefined
}

/** How long the screen must be quiet before its tools are registered again. */
export const REFRESH_DEBOUNCE_MS = 300

let app: App | undefined
let host: Element | undefined
let fixed: AbortController | undefined
let screen: AbortController | undefined
let screenKey = ''
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let stopped = false
let unsubscribeStop: (() => void) | undefined

type ToolResult = { content: { type: 'text', text: string }[], isError?: boolean }

const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] })
const refused = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true })

const answerOf = (answer: QueryAnswer, full = false): ToolResult =>
    'error' in answer ? refused(refusalText(answer.error.code, answer.error.id)) : ok(resultText(answer.screen, full))

const valuesOf = (input: any): Record<string, unknown> =>
    input && typeof input === 'object' && !Array.isArray(input) ? input : {}

type Args = Record<string, any>

/** What each kind of tool does, given the app on show and the shell element (calls agentScreen.ts). */
const RUNNERS: Record<ToolDef['call']['kind'], (def: ToolDef, args: Args, on: { app: App, host: HTMLElement }) => Promise<ToolResult>> = {
    describe: async (_def, _args, { app }) => answerOf(describeScreen(app), true),
    setFields: async (_def, args, { app }) => answerOf(await setFields(app, valuesOf(args.values))),
    runAction: async (_def, args, { app, host }) => answerOf(await runAction(app, host, String(args.actionId),
        args.parameters && typeof args.parameters === 'object' ? args.parameters as Record<string, unknown> : undefined,
        Number.isInteger(args.row) ? args.row as number : undefined,
        typeof args.listingId === 'string' ? args.listingId : undefined)),
    navigate: async (_def, args, { app, host }) => {
        // as a click on the menu entry: the leave question about unsaved changes included
        if (!await dirtyGuard.mayLeave()) return refused('The user chose to stay on the screen (it has unsaved changes).')
        for (const type of ['route-changed', 'navigate-to-requested']) {
            host.dispatchEvent(new CustomEvent(type, { detail: { route: String(args.route) }, bubbles: true, composed: true }))
        }
        await settled()
        return answerOf(describeScreen(app))
    },
    action: async (def, args, { app, host }) => {
        const call = def.call as Extract<ToolDef['call'], { kind: 'action' }>
        const values = Object.fromEntries(Object.entries(args).filter(([k]) => call.fieldIds.includes(k)))
        if (Object.keys(values).length) {
            const typed = await setFields(app, values)
            if ('error' in typed) return answerOf(typed)
        }
        return answerOf(await runAction(app, host, call.actionId, undefined, undefined, undefined))
    },
}

/** Runs one tool call (exported for tests). Never throws: a failure is an error result. */
export async function callTool(def: ToolDef, input: unknown): Promise<ToolResult> {
    if (stopped || !app || !host) return refused(refusalText('stopped'))
    const problem = inputProblem(def.inputSchema, input)
    if (problem) return refused(problem)
    noteAgentQuery()
    try {
        return await RUNNERS[def.call.kind](def, valuesOf(input), { app, host: host as HTMLElement })
    } catch (e) {
        console.warn('[mateu] WebMCP tool', def.name, e)
        return refused(refusalText('failed'))
    }
}

const toolOf = (def: ToolDef) => ({
    name: def.name,
    title: def.title,
    description: def.description,
    inputSchema: def.inputSchema,
    annotations: def.annotations,
    execute: (input: unknown) => callTool(def, input),
})

/** Registers `tools` (all at once; one that fails is logged and the rest stay). */
const register = async (mc: ModelContext, tools: ToolDef[], signal: AbortSignal) => {
    if (signal.aborted) return
    await Promise.all(tools.map(async (def) => {
        try {
            await mc.registerTool(toolOf(def), { signal })
        } catch (e) {
            console.warn('[mateu] WebMCP could not register', def.name, e)
        }
    }))
}

/** Registers the screen's own tools again when they changed (exported for tests). */
export async function refreshScreenTools(): Promise<void> {
    const mc = modelContext()
    if (!mc || !app || stopped) return
    const read = readScreen(app)
    const tools = screenTools(read.summary, actionMetaOf(read.focusComponents))
    const key = toolSetKey(tools)
    if (key === screenKey && screen && !screen.signal.aborted) return
    screen?.abort()
    screenKey = key
    screen = new AbortController()
    const done = register(mc, tools, screen.signal)
    mc.waitForToolsUntil?.(done)
    await done
}

const scheduleRefresh = () => {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => { refreshTimer = undefined; void refreshScreenTools() }, REFRESH_DEBOUNCE_MS)
}

const SCREEN_EVENTS = ['backend-succeeded-event', 'backend-failed-event']

const uninstall = () => {
    fixed?.abort()
    screen?.abort()
    fixed = screen = undefined
    screenKey = ''
    clearTimeout(refreshTimer)
    refreshTimer = undefined
    if (typeof document !== 'undefined') SCREEN_EVENTS.forEach(t => document.removeEventListener(t, scheduleRefresh, true))
    if (typeof window !== 'undefined') window.removeEventListener('popstate', scheduleRefresh)
}

/**
 * Starts (or stops) WebMCP for the shell on show: `app.webMcp` on and the browser able → the
 * fixed tools now, the screen's own once it settles and after every answer the page applies.
 */
export function syncWebMcp(next: App | undefined, origin: Element): void {
    const mc = modelContext()
    const want = !!next?.webMcp && !!mc && !stopped
    if (!want) {
        if (fixed) uninstall()
        app = undefined
        host = undefined
        return
    }
    const menuChanged = JSON.stringify(menuRoutesOf(next!.menu)) !== JSON.stringify(menuRoutesOf(app?.menu))
    app = next
    host = origin
    unsubscribeStop ??= onAgentStop(() => { stopped = true; uninstall() })
    if (!fixed || menuChanged) {
        fixed?.abort()
        fixed = new AbortController()
        void register(mc!, fixedTools(next!.title, menuRoutesOf(next!.menu)), fixed.signal)
        // a request settles a moment after it answers (backend events bubble from inside shadow roots)
        SCREEN_EVENTS.forEach(t => document.addEventListener(t, scheduleRefresh, true))
        window.addEventListener('popstate', scheduleRefresh)
    }
    scheduleRefresh()
}

/** For tests. */
export function resetWebMcp(): void {
    uninstall()
    unsubscribeStop?.()
    unsubscribeStop = undefined
    app = undefined
    host = undefined
    stopped = false
}
