/**
 * WebMCP in the React renderers (`@App(webMcp = true)`; Primer, UI5, SLDS): the tools the page
 * offers the browser's own AI agent through `document.modelContext`, registered while the app is
 * open — the four fixed ones once, the screen's own again whenever the screen in front changes.
 *
 * Every call goes through the RN core's agentScreen.ts (`answerQuery`), the code a live-push query
 * runs: the agent writes only the fields and presses only the actions the user could, as the user
 * does (origin `agent`), and the "An AI agent is operating this screen" notice shows. Stop takes
 * the tools away until the page is loaded again.
 *
 * Framework-free and alias-free (unit-tested with node): what the tools ARE comes in as `kit`
 * (libs/mateu `infra/ui/webMcp.ts`, the same builder the Vaadin renderers use), what the screen is
 * and how to act on it as `deps` (wired by webMcp.ts).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

type Json = Record<string, any>

export interface ToolDef {
  name: string
  title?: string
  description: string
  inputSchema: Json
  annotations: Json
  call: { kind: string; actionId?: string; fieldIds?: string[] }
}

/** The tool builders (libs/mateu `infra/ui/webMcp.ts`). */
export interface WebMcpKit {
  fixedTools(appTitle: string | undefined, routes: { route: string; label: string }[]): ToolDef[]
  screenTools(summary: any, actionMeta?: Record<string, any>): ToolDef[]
  menuRoutesOf(menu: any[] | undefined): { route: string; label: string }[]
  actionMetaOf(components: any[]): Record<string, any>
  toolSetKey(tools: ToolDef[]): string
  inputProblem(schema: Json, input: unknown): string | undefined
  refusalText(code: string | undefined, id?: string): string
  resultText(screen: Json, full?: boolean): string
}

/** `document.modelContext` as far as Mateu uses it. */
export interface ModelContext {
  registerTool(tool: Json, options?: { signal?: AbortSignal }): Promise<void> | void
  waitForToolsUntil?(promise: Promise<unknown>): void
}

export type AgentAnswer = { screen: Json } | { error: { code: string; id?: string } }

export interface WebMcpDeps {
  /** The browser's model context, or undefined when it has none. */
  modelContext(): ModelContext | undefined
  /** The screen summary now, WITHOUT counting as an agent's query (for refreshing the tools). */
  peek(): Json | null
  /** The components in front, for their actions' metadata (`[{component}]`). */
  frontComponents(): any[]
  /** Runs a live-push query (`describe-screen` | `set-fields` | `run-action`) as one from the agent. */
  query(event: 'describe-screen' | 'set-fields' | 'run-action', detail: Json): Promise<AgentAnswer>
  /** Opens a menu route as a click on its entry; resolves once the screen settled. */
  navigate(route: string): Promise<void>
  /** An agent called a tool: the notice shows (again). */
  noteQuery(): void
  /** Logs a failure (never thrown into the agent). */
  warn?(what: string, e: unknown): void
}

export type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean }

const ok = (text: string): ToolResult => ({ content: [{ type: 'text', text }] })
const refused = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true })
const objectOr = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})

/** A `run-action` query's detail from `mateu_run_action`'s input (`listingId` is the query's `listing`). */
function runActionDetail(args: Json): Json {
  const detail: Json = { actionId: String(args['actionId']) }
  if (args['parameters'] && typeof args['parameters'] === 'object') detail['parameters'] = args['parameters']
  if (Number.isInteger(args['row'])) detail['row'] = args['row']
  if (typeof args['listingId'] === 'string') detail['listing'] = args['listingId']
  return detail
}

/** One host per app shell: `sync` with each App, `refresh` after the screen settles, `stop` on Stop. */
export class WebMcpHost {
  private app: Json | undefined
  private fixed: AbortController | undefined
  private screen: AbortController | undefined
  private screenKey = ''
  private menuKey = ''
  private stopped = false
  private readonly kit: WebMcpKit
  private readonly deps: WebMcpDeps

  constructor(kit: WebMcpKit, deps: WebMcpDeps) {
    this.kit = kit
    this.deps = deps
  }

  get active(): boolean {
    return !!this.app && !this.stopped
  }

  /** Starts (or stops) for the App on show: `webMcp` on and the browser able → the fixed tools now. */
  sync(app: Json | undefined): void {
    const mc = this.deps.modelContext()
    if (!app?.['webMcp'] || !mc || this.stopped) {
      this.uninstall()
      this.app = undefined
      return
    }
    this.app = app
    const routes = this.kit.menuRoutesOf(app['menu'])
    const menuKey = JSON.stringify(routes)
    if (!this.fixed || menuKey !== this.menuKey) {
      this.fixed?.abort()
      this.fixed = new AbortController()
      this.menuKey = menuKey
      void this.register(mc, this.kit.fixedTools(app['title'] as string | undefined, routes), this.fixed.signal)
    }
  }

  /** Registers the screen's own tools again when they changed. */
  async refresh(): Promise<void> {
    const mc = this.deps.modelContext()
    if (!mc || !this.active) return
    const summary = this.deps.peek()
    const tools = summary ? this.kit.screenTools(summary, this.kit.actionMetaOf(this.deps.frontComponents())) : []
    const key = this.kit.toolSetKey(tools)
    if (key === this.screenKey && this.screen && !this.screen.signal.aborted) return
    this.screen?.abort()
    this.screenKey = key
    this.screen = new AbortController()
    const done = this.register(mc, tools, this.screen.signal)
    mc.waitForToolsUntil?.(done)
    await done
  }

  /** The user pressed Stop: every tool goes, until the page is loaded again. */
  stop(): void {
    this.stopped = true
    this.uninstall()
  }

  dispose(): void {
    this.uninstall()
    this.app = undefined
  }

  /** Runs one tool call. Never throws: a failure is an error result. */
  async call(def: ToolDef, input: unknown): Promise<ToolResult> {
    const { kit } = this
    if (!this.active) return refused(kit.refusalText('stopped'))
    const problem = kit.inputProblem(def.inputSchema, input)
    if (problem) return refused(problem)
    try {
      const run = this.runners[def.call.kind]
      return run ? await run(def, objectOr(input)) : refused(kit.refusalText('unsupported'))
    } catch (e) {
      this.deps.warn?.('WebMCP tool ' + def.name, e)
      return refused(kit.refusalText('failed'))
    }
  }

  private answer(a: AgentAnswer, full = false): ToolResult {
    return 'error' in a ? refused(this.kit.refusalText(a.error.code, a.error.id)) : ok(this.kit.resultText(a.screen, full))
  }

  /** What each kind of tool does: a live-push query (or two), or a click on a menu entry. */
  private readonly runners: Record<string, (def: ToolDef, args: Json) => Promise<ToolResult>> = {
    describe: async () => this.answer(await this.deps.query('describe-screen', {}), true),
    setFields: async (_def, args) => this.answer(await this.deps.query('set-fields', { values: objectOr(args['values']) })),
    runAction: async (_def, args) => this.answer(await this.deps.query('run-action', runActionDetail(args))),
    navigate: async (_def, args) => {
      this.deps.noteQuery()
      await this.deps.navigate(String(args['route']))
      return this.answer(await this.deps.query('describe-screen', {}))
    },
    action: async (def, args) => {
      const fieldIds = def.call.fieldIds ?? []
      const values = Object.fromEntries(Object.entries(args).filter(([k]) => fieldIds.includes(k)))
      if (Object.keys(values).length) {
        const typed = await this.deps.query('set-fields', { values })
        if ('error' in typed) return this.answer(typed)
      }
      return this.answer(await this.deps.query('run-action', { actionId: def.call.actionId }))
    },
  }

  /** Registers `tools` (all at once; one that fails is logged and the rest stay). */
  private async register(mc: ModelContext, tools: ToolDef[], signal: AbortSignal): Promise<void> {
    if (signal.aborted) return
    await Promise.all(tools.map(async (def) => {
      try {
        await mc.registerTool({
          name: def.name,
          title: def.title,
          description: def.description,
          inputSchema: def.inputSchema,
          annotations: def.annotations,
          execute: (input: unknown) => this.call(def, input),
        }, { signal })
      } catch (e) {
        this.deps.warn?.('WebMCP could not register ' + def.name, e)
      }
    }))
  }

  private uninstall(): void {
    this.fixed?.abort()
    this.screen?.abort()
    this.fixed = this.screen = undefined
    this.screenKey = ''
    this.menuKey = ''
  }
}
