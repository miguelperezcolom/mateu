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
 */

/** How an action a flow waited for ended. `cancelled` (a confirmation or a step-up the user
 *  cancelled, a page left while waiting, a second click) runs no branch and nothing after it. */
export type FlowOutcome = 'ok' | 'error' | 'cancelled'

/** Why a run was stopped: a definition the browser refuses to run on. No onError runs for these. */
export type FlowFailure = 'cycle' | 'depth' | 'budget' | 'unknown-step' | 'unknown-version'

/** One step as it is authored and as it travels in the `Flow` command. */
export interface FlowStep {
    type: string
    route?: string
    event?: string
    payload?: unknown
    actionId?: string
    when?: string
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
/** The only version of the `Flow` data this interpreter runs. */
export const FLOW_VERSION = 1
/** How many flows a run may enter through RunAction steps, one inside the other. */
export const MAX_NESTED_FLOWS = 5
/** How many steps one run may execute (a skipped step does not count). */
export const MAX_FLOW_STEPS = 100

export interface FlowHost {
    /** Applies a step's command. A CloseModal answers `closed` when it closed the overlay that
     *  holds the component that fired the flow. */
    apply(command: UICommand): 'stay' | 'closed'
    /** Runs an action (not a flow) and says how it ended, once its answer has been applied. */
    run(actionId: string): Promise<FlowOutcome>
    /** The declared flow an action id names (a catalogue entry, a flow of the page), if any, also
     *  one that travels as plain commands ({@link flowOfCommands}). */
    flowOf?(actionId: string): FlowData | undefined
    /** A step's `when:` against the state as it is now (evaluateCondition). */
    condition(expr: string): { ok: true; value: unknown } | { ok: false }
    /** Whether the view that fired the flow is still on screen. */
    alive(): boolean
    /** A step skipped because its condition is unknown, or a run ended after its overlay closed. */
    warn(message: string): void
    /** The run is stopped: the user is told `message`, and no onError runs. */
    fail(code: FlowFailure, message: string): void
}

const PLAIN_STEPS = new Set(['Navigate', 'Emit', 'CloseOverlay', 'MarkClean', 'MarkDirty'])
/** What may still run once the overlay holding the firing component is closed. */
const AFTER_CLOSE = new Set(['Emit', 'Navigate'])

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
 * command has no step (a targeted RunAction, a download…): the host then runs the action as before.
 */
export function flowOfCommands(commands: UICommand[] | undefined): FlowData | undefined {
    if (!commands || !commands.length) return undefined
    if (commands.length === 1 && commands[0]?.type === FLOW_COMMAND) return commands[0].data as FlowData
    const steps: FlowStep[] = []
    for (const command of commands) {
        const data = command?.data as Record<string, unknown> | string | null | undefined
        const named = (d: unknown) => (d && typeof d === 'object' ? d as Record<string, unknown> : undefined)
        switch (command?.type) {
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
                if (!run || typeof run.actionId !== 'string' || run.targetComponentId || command.targetComponentId) return undefined
                steps.push({ type: 'RunAction', actionId: run.actionId })
                break
            }
            default: return undefined
        }
    }
    return { v: FLOW_VERSION, steps }
}

/** How a list of steps ended: ok / error / cancelled, `left` (a Navigate ran), `stopped`. */
type Ended = FlowOutcome | 'left' | 'stopped'

class Run {
    private executed = 0
    private overlayClosed = false

    constructor(private readonly host: FlowHost) {}

    private stop(code: FlowFailure, message: string): Ended {
        this.host.fail(code, message)
        return 'stopped'
    }

    async steps(steps: FlowStep[] | undefined, chain: string[]): Promise<Ended> {
        for (const step of steps ?? []) {
            const ended = await this.step(step, chain)
            if (ended !== 'ok') return ended
        }
        return 'ok'
    }

    private async step(step: FlowStep, chain: string[]): Promise<Ended> {
        const type = step?.type
        if (type !== 'RunAction' && !PLAIN_STEPS.has(type)) {
            return this.stop('unknown-step', `A step of an unknown type (${String(type)}): the steps stop here.`)
        }
        if (this.overlayClosed && !AFTER_CLOSE.has(type)) {
            this.host.warn(`A ${type} step after its overlay was closed: the steps end here.`)
            return 'left'
        }
        if (typeof step.when === 'string' && step.when.trim() !== '') {
            const decided = this.host.condition(step.when)
            if (!decided.ok) {
                this.host.warn(`The condition "${step.when}" could not be decided: the step is skipped.`)
                return 'ok'
            }
            if (!decided.value) return 'ok'
        }
        if (++this.executed > MAX_FLOW_STEPS) {
            return this.stop('budget', `These steps ran more than ${MAX_FLOW_STEPS} steps: stopped.`)
        }
        if (type !== 'RunAction') {
            const answer = this.host.apply(stepCommand(step)!)
            if (type === 'Navigate') return 'left'
            if (type === 'CloseOverlay' && answer === 'closed') this.overlayClosed = true
            return 'ok'
        }
        const actionId = String(step.actionId ?? '')
        let outcome: Ended
        const inner = actionId ? this.host.flowOf?.(actionId) : undefined
        if (inner) {
            if (chain.includes(actionId)) {
                const path = [...chain.filter(id => id !== ''), actionId]
                return this.stop('cycle', `These steps call themselves (${path.join(' → ')}): stopped.`)
            }
            // chain[0] is the flow the run started from; the rest, the flows entered since
            if (chain.length - 1 >= MAX_NESTED_FLOWS) {
                return this.stop('depth', `These steps go more than ${MAX_NESTED_FLOWS} flows deep: stopped.`)
            }
            if (inner.v !== undefined && inner.v !== FLOW_VERSION) {
                return this.stop('unknown-version', `A flow of an unknown version (${String(inner.v)}): stopped.`)
            }
            outcome = await this.steps(inner.steps, [...chain, actionId])
            if (outcome === 'left' || outcome === 'stopped') return outcome
        } else {
            outcome = await this.host.run(actionId)
        }
        if (!this.host.alive()) return 'cancelled'
        if (outcome === 'cancelled') return 'cancelled'
        if (outcome === 'error') {
            const after = await this.steps(step.onError, chain)
            return after === 'left' || after === 'stopped' || after === 'cancelled' ? after : 'error'
        }
        return this.steps(step.onSuccess, chain)
    }
}

/**
 * Runs a `Flow` command's steps on `host` and says how the run ended. `options.id` is the id of the
 * action the flow belongs to: a RunAction naming it again is a cycle.
 */
export async function runFlow(flow: FlowData | undefined, host: FlowHost, options: { id?: string } = {}): Promise<FlowOutcome> {
    if (!flow || (flow.v !== undefined && flow.v !== FLOW_VERSION)) {
        host.fail('unknown-version', `A flow of an unknown version (${String(flow?.v)}): nothing runs.`)
        return 'error'
    }
    const ended = await new Run(host).steps(flow.steps, [options.id ?? ''])
    switch (ended) {
        case 'left': return 'ok'
        case 'stopped': return 'error'
        default: return ended
    }
}
