import type UICommand from '../../../shared/apiClients/dtos/UICommand.ts'
import { evaluateCondition } from './expression.ts'
import { resolveFlowCommand } from './flowRunner.ts'
import { FLOW_COMMAND, flowOfCommands, type FlowData, type FlowHost, type FlowOutcome, type FlowRun } from './flowSteps.ts'

/**
 * The web host of a flow that waits (flowSteps.ts): what a mateu-component (or the shell) offers
 * the interpreter. The component keeps its own rules — validation, confirmation, step-up, the
 * double-submit guard, the busy button — because every RunAction of a flow goes through its
 * ordinary `action-requested` path, carrying a {@link FlowToken} that the path settles once.
 */
export interface FlowSurface {
    /** Who owns the flows this host runs (the component's id, the shell's). */
    owner: string
    /** What a `when:` and a route's placeholders read now. */
    scope(): { state: Record<string, unknown>, data: Record<string, unknown>, appState: Record<string, unknown>, appData: Record<string, unknown>, route: Record<string, unknown> }
    /** Applies one step's command (placeholders already resolved). */
    apply(command: UICommand): void
    /** Sends an action down the ordinary `action-requested` path, synchronously. */
    request(actionId: string, parameters: Record<string, unknown>, token: FlowToken): void
    /** The declared flow an action id names here (the component's, or the catalogue's), if any. */
    declared(actionId: string): { commands?: UICommand[] } | undefined
    /** Whether the view that fired the flow is still on screen. */
    alive(): boolean
    /** Whether the component that fired the flow sits in a dialog or a drawer. */
    inOverlay(): boolean
    /** Tells the user one translated sentence. */
    notify(text: string): void
    /** The translated sentence for a flow whose definition has a mistake. */
    stoppedText: string
    /** Called after each action of the flow settled while the flow goes on (the busy button). */
    stillRunning?(): void
}

/**
 * What an action run by a flow carries in its `action-requested` detail (`_flow`): whoever claims
 * the action marks it claimed, and its path settles it once — after its answer was applied, or
 * at the early return that ended it (validation, a cancelled confirmation, the double-submit guard…).
 */
export interface FlowToken {
    claimed: boolean
    settle(outcome: FlowOutcome, answer?: { closesOverlay?: boolean }): void
    /** the run the action belongs to: a flow it starts joins it */
    run: FlowRun
}

/** The `_flow` token of an `action-requested` detail, if a flow is waiting for that action. */
export const flowTokenOf = (detail: unknown): FlowToken | undefined => {
    const token = (detail as { _flow?: FlowToken } | undefined)?._flow
    return token && typeof token.settle === 'function' ? token : undefined
}

/** The `Flow` command's data an action carries, if its flow waits. */
export const waitingFlowOf = (action: { commands?: UICommand[] } | undefined): FlowData | undefined => {
    const commands = action?.commands
    return commands?.length === 1 && commands[0]?.type === FLOW_COMMAND ? commands[0].data as FlowData : undefined
}

/**
 * The host for one run started on `surface`. `pending` collects how to cancel the actions still
 * waiting: the component settles them `cancelled` when it goes away, so a run always ends.
 */
export function webFlowHost(surface: FlowSurface, parameters: Record<string, unknown> | undefined,
                            pending: Set<() => void>): FlowHost {
    const scope = () => {
        const s = surface.scope()
        return { ...s, state: { ...s.state, ...(parameters ?? {}) } }
    }
    return {
        owner: surface.owner,
        apply: (command) => {
            const s = scope()
            const resolved = resolveFlowCommand(command, { state: s.state, data: s.data, appState: s.appState, appData: s.appData })
            const closes = command.type === 'CloseModal' && surface.inOverlay()
            surface.apply(resolved)
            return closes ? 'closed' : 'stay'
        },
        run: (actionId, actionParameters, run) => new Promise((resolve) => {
            const wasInOverlay = surface.inOverlay()
            let done = false
            const cancel = () => token.settle('cancelled')
            const token: FlowToken = {
                claimed: false,
                run,
                settle: (outcome, answer) => {
                    if (done) return
                    done = true
                    pending.delete(cancel)
                    // a drawer's Save whose own answer closes it: ok, and the flow goes on as
                    // after a CloseOverlay step (only Emit and Navigate)
                    resolve(outcome === 'ok' && answer?.closesOverlay && wasInOverlay
                        ? { outcome: 'ok', closed: true } : outcome)
                    surface.stillRunning?.()
                },
            }
            pending.add(cancel)
            try {
                surface.request(actionId, { ...(actionParameters ?? {}) }, token)
            } catch (error) {
                console.warn('mateu: an action of a flow could not be sent', actionId, error)
                token.settle('error')
                return
            }
            if (!token.claimed) {
                console.warn(`mateu: no component on the way up runs the action '${actionId}' of a flow`)
                token.settle('error')
            }
        }),
        flowOf: (actionId) => {
            const action = surface.declared(actionId)
            return waitingFlowOf(action) ?? flowOfCommands(action?.commands)
        },
        condition: (expr) => evaluateCondition(expr, scope()),
        alive: () => surface.alive(),
        warn: (message) => console.warn('mateu flow:', message),
        fail: (_code, message) => {
            console.warn('mateu flow:', message)
            surface.notify(surface.stoppedText)
        },
    }
}
