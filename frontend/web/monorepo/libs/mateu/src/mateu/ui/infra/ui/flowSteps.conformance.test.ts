import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { evaluate, evaluateCondition } from './expression'
import { flowOfCommands, runFlow, type FlowData, type FlowHost, type FlowOutcome, type FlowRun, type FlowStep } from './flowSteps'
import type UICommand from '../../../shared/apiClients/dtos/UICommand.ts'

/**
 * The client conformance corpus for declared flows that wait (conformance/client/flow-steps.json),
 * run against the web interpreter and the web condition evaluator: the REFERENCE. The same file
 * runs in the Redwood, React Native and IntelliJ suites.
 */
type Context = Record<string, Record<string, unknown>>
interface ConditionCase { name: string; context: string; expr: string; expected: unknown }
interface Answer { outcome?: unknown; state?: Record<string, unknown>; rejects?: boolean; closes?: boolean }
interface FlowCase {
    name: string
    id?: string
    version?: unknown
    noVersion?: boolean
    state?: Record<string, unknown>
    parameters?: Record<string, unknown>
    route?: Record<string, unknown>
    steps: FlowStep[]
    actions?: Record<string, Answer[]>
    flows?: Record<string, FlowStep[]>
    plainFlows?: Record<string, UICommand[]>
    /** An Emit that starts a flow: of this host (a flow id), or of another host ({flow, host}). */
    triggers?: Record<string, string | { flow: string; host: string }>
    /** Other hosts (another component, overlay or the shell), each with its own flows and overlay. */
    hosts?: Record<string, { flows?: Record<string, FlowStep[]>; overlay?: boolean; closeKills?: boolean }>
    asyncApply?: boolean
    applyRejects?: string
    leavesAfter?: string
    leavesAfterCommand?: string
    overlay?: boolean
    closeKills?: boolean
    menu?: boolean
    appState?: Record<string, unknown>
    appData?: Record<string, unknown>
    expected: { trace?: string[]; traceCount?: Record<string, number>; traceEnd?: string[]; outcome: FlowOutcome }
}
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/flow-steps.json', import.meta.url)), 'utf8',
)) as { contexts: Record<string, Context>; conditions: ConditionCase[]; flows: FlowCase[] }

const isUnknown = (v: unknown) => !!v && typeof v === 'object' && (v as Record<string, unknown>).$unknown === true

/** What a step's `when:` decides: run, skip quietly, or skip with a warning (unknown). */
const decide = (expr: string, context: Context): unknown => {
    const result = evaluateCondition(expr, context)
    return result.ok ? !!result.value : { $unknown: true }
}

/** A scripted host: each command and action run becomes a trace token. Other hosts of the case
 *  share its trace, state and answers, but own their flows and their overlay. */
const scriptedHost = (c: FlowCase) => {
    const trace: string[] = []
    const state: Record<string, unknown> = { ...(c.state ?? {}) }
    const runs: Record<string, number> = {}
    const started: Promise<unknown>[] = []
    const hosts: Record<string, FlowHost> = {}
    const main = hostOf(c, 'main', c.flows, c.overlay, c.closeKills)
    for (const [name, spec] of Object.entries(c.hosts ?? {})) hosts[name] = hostOf(c, name, spec.flows, spec.overlay, spec.closeKills)
    return { host: main, trace, started }

    function hostOf(c: FlowCase, owner: string, flows: Record<string, FlowStep[]> | undefined,
                    overlay: boolean | undefined, closeKills: boolean | undefined): FlowHost {
    let alive = true
    // a menu flow belongs to no page: its state is empty, it reads the app's state and the route
    const scope = () => ({
        state: c.menu ? {} : { ...state, ...(c.parameters ?? {}) }, data: {},
        appState: c.appState ?? {}, appData: c.appData ?? {}, route: c.route ?? {},
    })
    // a Navigate's route is interpolated when its turn comes, against the state as it is then
    const interpolate = (route: string) => route.replace(/\$\{([^}]+)\}/g, (_, e: string) => String(evaluate(e, scope())))
    const token = (command: UICommand): string => {
        const data = command.data as Record<string, unknown> | string | null
        switch (command.type) {
            case 'NavigateTo': return 'navigate ' + interpolate(String(data))
            case 'DispatchEvent': return 'emit ' + String((data as Record<string, unknown>).eventName)
            case 'CloseModal': return data ? 'close ' + String((data as Record<string, unknown>).eventName) : 'close'
            case 'MarkAsClean': return 'clean'
            case 'MarkAsDirty': return 'dirty'
            default: return 'command ' + command.type
        }
    }
    const flowOf = (actionId: string): FlowData | undefined =>
        flows?.[actionId] ? { v: 1, steps: flows[actionId] } : flowOfCommands(c.plainFlows?.[actionId])
    const applied = (command: UICommand): 'stay' | 'closed' => {
        const t = token(command)
        if (c.applyRejects === t) throw new Error('the command failed')
        trace.push(t)
        if (c.leavesAfterCommand === t) alive = false
        const event = command.type === 'DispatchEvent' ? String((command.data as Record<string, unknown>).eventName) : ''
        // an event that fires a flow (the renderer's event bus): started synchronously, it joins the run
        const fired = c.triggers?.[event]
        if (typeof fired === 'string') started.push(runFlow(flowOf(fired), host, { id: fired }))
        else if (fired) {
            const other = hosts[fired.host]
            started.push(runFlow(other.flowOf!(fired.flow), other, { id: fired.flow }))
        }
        if (command.type === 'CloseModal' && overlay) {
            if (closeKills) alive = false
            return 'closed'
        }
        return 'stay'
    }
    const host: FlowHost = {
        owner,
        apply: (command) => {
            if (!c.asyncApply) return applied(command)
            // a renderer whose commands run asynchronously (Redwood's chains): the command is
            // applied now, its answer comes later
            try {
                return Promise.resolve(applied(command))
            } catch (error) {
                return Promise.reject(error)
            }
        },
        run: async (actionId, parameters, run: FlowRun) => {
            trace.push('run ' + actionId + (parameters ? ' ' + JSON.stringify(parameters) : ''))
            const n = runs[actionId] ?? 0
            runs[actionId] = n + 1
            // an action whose flow travels as plain commands the interpreter can not run (a download…):
            // the host applies them as before, inside the run
            for (const command of c.plainFlows?.[actionId] ?? []) {
                if (command.type === 'RunAction') {
                    const id = String((command.data as Record<string, unknown>).actionId)
                    const inner = flowOf(id)
                    if (inner) await runFlow(inner, host, { id, within: run })
                    else await host.run(id, undefined, run)
                } else host.apply(command, run)
            }
            const answer = c.actions?.[actionId]?.[n]
            if (!answer) throw new Error(`the case scripts no answer #${n + 1} for ${actionId}`)
            Object.assign(state, answer.state ?? {})
            if (c.leavesAfter === actionId) alive = false
            if (answer.rejects) throw new Error('the network failed')
            if (answer.closes) {
                if (closeKills) alive = false
                return { outcome: answer.outcome as FlowOutcome, closed: true }
            }
            return answer.outcome as FlowOutcome
        },
        flowOf,
        condition: (expr) => evaluateCondition(expr, scope()),
        alive: () => alive,
        warn: () => { trace.push('warn') },
        fail: (code) => { trace.push('fail ' + code) },
    }
    return host
    }
}

describe('client conformance corpus — flow steps (web, the reference)', () => {
    it('has unique names', () => {
        expect(new Set(corpus.conditions.map(c => c.name)).size).toBe(corpus.conditions.length)
        expect(new Set(corpus.flows.map(c => c.name)).size).toBe(corpus.flows.length)
    })

    describe('when: conditions', () => {
        for (const c of corpus.conditions) {
            it(c.name + ' — ' + c.expr, () => {
                const context = corpus.contexts[c.context]
                expect(context, 'context ' + c.context).toBeDefined()
                const decided = decide(c.expr, context)
                if (isUnknown(c.expected)) expect(decided).toEqual({ $unknown: true })
                else expect(decided).toBe(c.expected)
            })
        }
    })

    describe('flows', () => {
        for (const c of corpus.flows) {
            it(c.name, async () => {
                const { host, trace, started } = scriptedHost(c)
                const flow = (c.noVersion ? { steps: c.steps } : { v: c.version ?? 1, steps: c.steps }) as FlowData
                const outcome = await runFlow(flow, host, { id: c.id })
                await Promise.all(started)
                expect(outcome).toBe(c.expected.outcome)
                if (c.expected.trace) expect(trace).toEqual(c.expected.trace)
                for (const [tokenName, count] of Object.entries(c.expected.traceCount ?? {})) {
                    expect(trace.filter(t => t === tokenName).length, tokenName).toBe(count)
                }
                if (c.expected.traceEnd) expect(trace.slice(-c.expected.traceEnd.length)).toEqual(c.expected.traceEnd)
            })
        }
    })
})
