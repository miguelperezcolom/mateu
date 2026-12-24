import type UICommand from '../../../shared/apiClients/dtos/UICommand.ts'

/**
 * A declared flow that WAITS (Mateu 3.4): the steps of a `Flow` command, run one after another,
 * where a `RunAction` waits for its action to end and goes on with `onSuccess` or `onError`, and
 * any step may carry a `when:` condition. Not a workflow engine: no loops, no parallel steps,
 * nothing persistent. A flow without any of the three keys still travels as plain commands and is
 * run by flowRunner.ts as before.
 *
 * Pure and renderer-agnostic: the host applies commands, runs actions, evaluates conditions and
 * says whether the view that fired the flow is still on screen. It is the REFERENCE for the Redwood,
 * React Native and IntelliJ interpreters, all pinned by conformance/client/flow-steps.json.
 *
 * The host's duties (each renderer tests them):
 * - `run` settles, always: when its answer has been applied, when the request fails or times out,
 *   and when the view goes away while waiting (then `cancelled`). A run that rejects counts as
 *   `error`; only `ok` is a success.
 * - a flow the host starts while it applies a command or runs an action of a run (an event that
 *   fires another flow, an action whose flow travels as plain commands) is started with
 *   `runFlow(..., { within })`, or synchronously inside that call, so it shares the run's chain
 *   against self-calls and its step budget (a flow started later without `within` is a new run:
 *   each renderer tests that it passes `within` on). Whether the firing overlay closed is shared
 *   only by flows of the same host; a host names its `owner`, which qualifies flow ids.
 * - a step whose command can not be applied (apply throws or rejects) ends the run as an error,
 *   with a warning.
 * - a step's `when:` is read when its turn comes, against the state as it is then (`state` with
 *   the action's parameters on top, `data`, `appState`, `appData`, `route`), and a Navigate's
 *   route is interpolated at that moment too. A shell (menu) flow has no page: its `state` is
 *   empty, so a condition there reads `appState` / `appData`.
 */

/** How an action a flow waited for ended. `cancelled` (a confirmation or a step-up the user
 *  cancelled, a page left while waiting, a second click) runs no branch and nothing after it. */
export type FlowOutcome = 'ok' | 'error' | 'cancelled'

/** Why a run was stopped: a definition the browser refuses to run. No onError runs for these. */
export type FlowFailure = 'cycle' | 'depth' | 'budget' | 'unknown-step' | 'unknown-version' | 'invalid'

/** One step as it is authored and as it travels in the `Flow` command. */
export interface FlowStep {
    type: string
    route?: string
    event?: string
    payload?: unknown
    actionId?: string
    parameters?: Record<string, unknown>
    when?: string | boolean
    onSuccess?: FlowStep[]
    onError?: FlowStep[]
    [key: string]: unknown
}

/** The `Flow` command's data. */
export interface FlowData {
    v?: number
    steps?: FlowStep[]
}

/** The `Flow` command's type on the wire. */
export const FLOW_COMMAND = 'Flow'
/** The only version of the `Flow` data this interpreter runs. A new step type raises it, so that
 *  an older renderer runs none of such a flow rather than part of it. */
export const FLOW_VERSION = 1
/** How many flows a run may enter (through RunAction steps or flows it starts), one inside the other. */
export const MAX_NESTED_FLOWS = 5
/** How many steps one run may execute, counting the flows it starts (a skipped step does not count). */
export const MAX_FLOW_STEPS = 100
/** The most steps one flow may declare, branches included. */
export const MAX_DECLARED_STEPS = 500
/** How deep onSuccess / onError may nest inside one flow. */
export const MAX_BRANCH_DEPTH = 20
/** The longest `when:` a step may carry. */
export const MAX_CONDITION_LENGTH = 1000

const STEP_TYPES = new Set(['Navigate', 'Emit', 'CloseOverlay', 'RunAction', 'MarkClean', 'MarkDirty'])
/** What may still run once the overlay holding the firing component is closed. */
const AFTER_CLOSE = new Set(['Emit', 'Navigate'])

/**
 * One run, shared by every flow it starts: its chain of flow ids (against self-calls), its step
 * budget and whether the overlay holding the firing component has closed. Opaque to hosts: they
 * only pass it back as `within`.
 */
export interface FlowRun {
    readonly chain: readonly string[]
}

interface RunState extends FlowRun {
    chain: string[]
    counter: { executed: number }
    /** The overlay holding the firing component: shared only by flows of the same host. */
    overlay: { closed: boolean }
    host: FlowHost
}

/**
 * How an action the host ran ended. `closed`: its answer closed the overlay that holds the firing
 * component (a drawer's Save that closes it) — the action succeeded, so the run goes on, but as
 * after a CloseOverlay step: only Emit and Navigate may follow. That is not "the dialog was
 * closed while waiting" (the user closed it, or left the page): that is `cancelled`.
 */
export type FlowRunAnswer = FlowOutcome | { outcome: FlowOutcome; closed?: boolean }

export interface FlowHost {
    /** Who owns the flows this host runs (a component, an overlay, the shell): a flow's id is
     *  qualified by it in the chain against self-calls, so a drawer's `save` firing the page's
     *  own `save` is no cycle. Hosts of different owners answer different values. Required. */
    readonly owner: string
    /** Applies a step's command (a renderer whose commands run asynchronously answers a promise,
     *  which is awaited). A CloseModal answers `closed` when it closed the overlay that holds the
     *  component that fired the flow. */
    apply(command: UICommand, run: FlowRun): 'stay' | 'closed' | Promise<'stay' | 'closed'>
    /** Runs an action (not a declared flow) and says how it ended, once its answer has been
     *  applied. Must settle (see the duties above). */
    run(actionId: string, parameters: Record<string, unknown> | undefined, run: FlowRun): Promise<FlowRunAnswer>
    /** The declared flow an action id names (a catalogue entry, a flow of the page), if any, also
     *  one that travels as plain commands ({@link flowOfCommands}). */
    flowOf?(actionId: string): FlowData | undefined
    /** A step's `when:` against the state as it is now (evaluateCondition). */
    condition(expr: string): { ok: true; value: unknown } | { ok: false }
    /** Whether the view that fired the flow is still on screen. */
    alive(): boolean
    /** A step skipped because its condition is unknown, or a run ended after its overlay closed. */
    warn(message: string): void
    /** The run is stopped and no onError runs. The user is told so in one translated sentence;
     *  `message` (English, with the detail) goes to the console. */
    fail(code: FlowFailure, message: string): void
}

/** The run whose command or action the host is handling right now (synchronously). */
let activeRun: RunState | null = null

/** Runs `call` as part of `run`: a flow started inside it (synchronously) joins the run. */
function within<T>(run: RunState, call: () => T): T {
    const outer = activeRun
    activeRun = run
    try {
        return call()
    } finally {
        activeRun = outer
    }
}

/** A plain step's command: the same lowering as the server's Step.toCommand (and lowerStep). */
export function stepCommand(step: FlowStep): UICommand | undefined {
    const command = (type: string, data: unknown): UICommand =>
        ({ targetComponentId: null as unknown as string, type, data })
    const event = (name: unknown, detail: unknown) => ({ eventName: name, detail: detail ?? null })
    switch (step?.type) {
        case 'Navigate': return command('NavigateTo', step.route ?? null)
        case 'Emit': return command('DispatchEvent', event(step.event, step.payload))
        case 'CloseOverlay': return command('CloseModal', step.event ? event(step.event, null) : null)
        case 'MarkClean': return command('MarkAsClean', null)
        case 'MarkDirty': return command('MarkAsDirty', null)
        default: return undefined
    }
}

/**
 * The steps of a flow that travels as plain commands (a flow with no `when`, `onSuccess` or
 * `onError`), so that a waiting flow naming it runs it INSIDE its own run: same chain against
 * self-calls, same depth, same step budget, and an outcome only once its RunActions ended. Run on
 * its own it stays as before (flowRunner.ts). A `Flow` command is read as it is. Undefined when a
 * command has no step (a command for another component, a download…): the host then runs the
 * action as before, inside the run (see the host's duties).
 */
export function flowOfCommands(commands: UICommand[] | undefined): FlowData | undefined {
    if (!Array.isArray(commands) || !commands.length) return undefined
    if (commands.length === 1 && commands[0]?.type === FLOW_COMMAND) return commands[0].data as FlowData
    const steps: FlowStep[] = []
    const named = (d: unknown) => (d && typeof d === 'object' && !Array.isArray(d) ? d as Record<string, unknown> : undefined)
    for (const command of commands) {
        if (!command || command.targetComponentId) return undefined
        const data = command.data as unknown
        switch (command.type) {
            case 'NavigateTo':
                if (typeof data !== 'string') return undefined
                steps.push({ type: 'Navigate', route: data })
                break
            case 'DispatchEvent': {
                const event = named(data)
                if (!event || typeof event.eventName !== 'string') return undefined
                steps.push(event.detail === null || event.detail === undefined
                    ? { type: 'Emit', event: event.eventName }
                    : { type: 'Emit', event: event.eventName, payload: event.detail })
                break
            }
            case 'CloseModal': {
                const event = named(data)
                steps.push(event && typeof event.eventName === 'string'
                    ? { type: 'CloseOverlay', event: event.eventName } : { type: 'CloseOverlay' })
                break
            }
            case 'MarkAsClean': steps.push({ type: 'MarkClean' }); break
            case 'MarkAsDirty': steps.push({ type: 'MarkDirty' }); break
            case 'RunAction': {
                const run = named(data)
                if (!run || typeof run.actionId !== 'string' || run.targetComponentId) return undefined
                const parameters = named(run.parameters)
                steps.push(parameters ? { type: 'RunAction', actionId: run.actionId, parameters } : { type: 'RunAction', actionId: run.actionId })
                break
            }
            default: return undefined
        }
    }
    return { v: FLOW_VERSION, steps }
}

/**
 * Why a flow's definition can not run, or undefined when it can: checked BEFORE anything runs, so
 * a broken flow runs none of its steps. Every step is an object with a known `type`; `steps`,
 * `onSuccess` and `onError` are lists; a RunAction names an action; a condition and the sizes are
 * bounded. (A `when` that is neither text nor a boolean is not refused here: that step is skipped
 * with a warning when its turn comes, and the validators report it.)
 */
function problemOf(steps: unknown): { code: FlowFailure, message: string } | undefined {
    let declared = 0
    const check = (list: unknown, depth: number): { code: FlowFailure, message: string } | undefined => {
        if (!Array.isArray(list)) return { code: 'invalid', message: 'A flow whose steps are not a list: nothing runs.' }
        if (depth > MAX_BRANCH_DEPTH) return { code: 'invalid', message: `A flow nested more than ${MAX_BRANCH_DEPTH} branches deep: nothing runs.` }
        for (const step of list as unknown[]) {
            if (++declared > MAX_DECLARED_STEPS) return { code: 'invalid', message: `A flow of more than ${MAX_DECLARED_STEPS} steps: nothing runs.` }
            if (!step || typeof step !== 'object' || Array.isArray(step)) return { code: 'invalid', message: 'A step that is not an object: nothing runs.' }
            const s = step as FlowStep
            if (typeof s.type !== 'string' || !STEP_TYPES.has(s.type)) {
                return { code: 'unknown-step', message: `A step of an unknown type (${String(s.type)}): nothing runs.` }
            }
            if (typeof s.when === 'string' && s.when.length > MAX_CONDITION_LENGTH) {
                return { code: 'invalid', message: `A condition longer than ${MAX_CONDITION_LENGTH} characters: nothing runs.` }
            }
            if (s.type === 'RunAction') {
                if (typeof s.actionId !== 'string' || !s.actionId) return { code: 'invalid', message: 'A RunAction step without an action: nothing runs.' }
                for (const branch of [s.onSuccess, s.onError]) {
                    if (branch === undefined || branch === null) continue
                    const problem = check(branch, depth + 1)
                    if (problem) return problem
                }
            } else if ((s.onSuccess !== undefined && s.onSuccess !== null) || (s.onError !== undefined && s.onError !== null)) {
                return { code: 'invalid', message: `A ${s.type} step with onSuccess or onError: nothing runs.` }
            }
        }
        return undefined
    }
    return check(steps, 0)
}

/** How a list of steps ended: ok / error / cancelled, `left` (a Navigate ran), `stopped`. */
type Ended = FlowOutcome | 'left' | 'stopped'

class Run {
    private readonly host: FlowHost
    private readonly state: RunState
    /** An action of this run failed: a Navigate in its onError still ends the run as an error. */
    private failed = false

    constructor(host: FlowHost, state: RunState) {
        this.host = host
        this.state = state
    }

    get didFail(): boolean {
        return this.failed
    }

    private stop(code: FlowFailure, message: string): Ended {
        this.host.fail(code, message)
        return 'stopped'
    }

    async steps(steps: FlowStep[] | undefined | null): Promise<Ended> {
        for (const step of steps ?? []) {
            const ended = await this.step(step)
            if (ended !== 'ok') return ended
        }
        return 'ok'
    }

    /** Whether the condition lets the step run: text is evaluated, a boolean means what it says. */
    private allows(step: FlowStep): boolean {
        const when = step.when
        if (when === undefined || when === null) return true
        if (typeof when === 'boolean') return when
        if (typeof when !== 'string') {
            this.host.warn('A condition that is not text: the step is skipped.')
            return false
        }
        if (when.trim() === '') return true
        let decided: { ok: true; value: unknown } | { ok: false }
        try {
            decided = this.host.condition(when)
        } catch {
            decided = { ok: false }
        }
        if (!decided.ok) {
            this.host.warn(`The condition "${when}" could not be decided: the step is skipped.`)
            return false
        }
        return !!decided.value
    }

    private async step(step: FlowStep): Promise<Ended> {
        const type = step.type
        // once the overlay holding the firing component is closed, the component is gone by
        // design: only steps that do not need it may follow, and they need no live view
        if (this.state.overlay.closed) {
            if (!AFTER_CLOSE.has(type)) {
                this.host.warn(`A ${type} step after its overlay was closed: the steps end here.`)
                return 'left'
            }
        } else if (!this.host.alive()) {
            return 'cancelled'
        }
        if (!this.allows(step)) return 'ok'
        if (++this.state.counter.executed > MAX_FLOW_STEPS) {
            return this.stop('budget', `These steps ran more than ${MAX_FLOW_STEPS} steps: stopped.`)
        }
        if (type !== 'RunAction') {
            let answer: 'stay' | 'closed'
            try {
                answer = await within(this.state, () => this.host.apply(stepCommand(step)!, this.state))
            } catch {
                this.host.warn(`A ${type} step could not be applied: the steps end here.`)
                this.failed = true
                return 'error'
            }
            if (type === 'Navigate') return 'left'
            if (type === 'CloseOverlay' && answer === 'closed') this.state.overlay.closed = true
            return 'ok'
        }
        const actionId = String(step.actionId)
        let outcome: Ended
        const inner = this.host.flowOf?.(actionId)
        if (inner) {
            const entered = enter(this.host, this.state, actionId, inner)
            if (typeof entered === 'string') return entered
            const run = new Run(this.host, entered)
            outcome = await run.steps(inner.steps)
            if (run.didFail) this.failed = true
            if (outcome === 'left' || outcome === 'stopped') return outcome
        } else {
            const parameters = step.parameters && typeof step.parameters === 'object' && !Array.isArray(step.parameters)
                ? step.parameters : undefined
            try {
                const answered = await within(this.state, () => this.host.run(actionId, parameters, this.state))
                const said = answered && typeof answered === 'object' ? answered.outcome : answered
                outcome = said === 'ok' || said === 'cancelled' ? said : 'error'
                if (outcome === 'ok' && answered && typeof answered === 'object' && answered.closed === true) {
                    this.state.overlay.closed = true
                }
            } catch {
                outcome = 'error'
            }
        }
        if (!this.state.overlay.closed && !this.host.alive()) return 'cancelled'
        if (outcome === 'cancelled') return 'cancelled'
        if (outcome !== 'ok') {
            this.failed = true
            const after = await this.steps(step.onError)
            return after === 'left' || after === 'stopped' || after === 'cancelled' ? after : 'error'
        }
        return this.steps(step.onSuccess)
    }
}

/**
 * The state of a flow `id` entered from `outer` (or a new run), or why it may not be entered: a
 * self-call, too deep, an unknown version, a broken definition. The failure is reported here.
 */
function enter(host: FlowHost, outer: RunState | null, id: string, flow: FlowData): RunState | 'stopped' {
    const chain = outer ? outer.chain : []
    const key = id ? host.owner + '\u0000' + id : ''
    if (key && chain.includes(key)) {
        const shown = [...chain, key].filter(c => c !== '').map(c => c.slice(c.indexOf('\u0000') + 1))
        host.fail('cycle', `These steps call themselves (${shown.join(' → ')}): stopped.`)
        return 'stopped'
    }
    // chain[0] is the flow the run started from; the rest, the flows entered since
    if (outer && chain.length - 1 >= MAX_NESTED_FLOWS) {
        host.fail('depth', `These steps go more than ${MAX_NESTED_FLOWS} flows deep: stopped.`)
        return 'stopped'
    }
    if (!flow || flow.v !== FLOW_VERSION) {
        host.fail('unknown-version', `A flow of an unknown version (${String(flow?.v)}): nothing runs.`)
        return 'stopped'
    }
    const problem = problemOf(flow.steps)
    if (problem) {
        host.fail(problem.code, problem.message)
        return 'stopped'
    }
    // the chain and the budget are the run's; whether the firing overlay closed is the host's
    return {
        chain: [...chain, key],
        counter: outer ? outer.counter : { executed: 0 },
        overlay: outer && outer.host === host ? outer.overlay : { closed: false },
        host,
    }
}

/**
 * Runs a `Flow` command's steps on `host` and says how the run ended. `options.id` is the id of the
 * action the flow belongs to: a RunAction naming it again is a cycle. `options.within` is the run
 * this one is part of (a flow the host started while handling a step); a flow started
 * synchronously while the host handles a step joins that run by itself.
 */
export async function runFlow(flow: FlowData | undefined, host: FlowHost,
                              options: { id?: string, within?: FlowRun } = {}): Promise<FlowOutcome> {
    const outer = (options.within as RunState | undefined) ?? activeRun
    const state = enter(host, outer, options.id ?? '', flow as FlowData)
    if (state === 'stopped') return 'error'
    const run = new Run(host, state)
    let ended: Ended
    try {
        ended = await run.steps(flow!.steps)
    } catch {
        ended = 'error'
    }
    switch (ended) {
        case 'left': return run.didFail ? 'error' : 'ok'
        case 'stopped': return 'error'
        default: return ended
    }
}
