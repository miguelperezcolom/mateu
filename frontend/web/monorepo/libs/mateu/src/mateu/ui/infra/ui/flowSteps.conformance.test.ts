import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { evaluateCondition } from './expression'
import { flowOfCommands, runFlow, type FlowHost, type FlowOutcome, type FlowStep } from './flowSteps'
import type UICommand from '../../../shared/apiClients/dtos/UICommand.ts'

/**
 * The client conformance corpus for declared flows that wait (conformance/client/flow-steps.json),
 * run against the web interpreter and the web condition evaluator: the REFERENCE. The same file
 * runs in the Redwood, React Native and IntelliJ suites.
 */
type Context = Record<string, Record<string, unknown>>
interface ConditionCase { name: string; context: string; expr: string; expected: unknown }
interface Answer { outcome: FlowOutcome; state?: Record<string, unknown> }
interface FlowCase {
    name: string
    id?: string
    version?: number
    state?: Record<string, unknown>
    steps: FlowStep[]
    actions?: Record<string, Answer[]>
    flows?: Record<string, FlowStep[]>
    plainFlows?: Record<string, UICommand[]>
    leavesAfter?: string
    overlay?: boolean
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

/** A scripted host: each command and action run becomes a trace token. */
const scriptedHost = (c: FlowCase) => {
    const trace: string[] = []
    const state: Record<string, unknown> = { ...(c.state ?? {}) }
    const runs: Record<string, number> = {}
    let alive = true
    const token = (command: UICommand): string => {
        const data = command.data as Record<string, unknown> | string | null
        switch (command.type) {
            case 'NavigateTo': return 'navigate ' + String(data)
            case 'DispatchEvent': return 'emit ' + String((data as Record<string, unknown>).eventName)
            case 'CloseModal': return data ? 'close ' + String((data as Record<string, unknown>).eventName) : 'close'
            case 'MarkAsClean': return 'clean'
            case 'MarkAsDirty': return 'dirty'
            default: return 'command ' + command.type
        }
    }
    const host: FlowHost = {
        apply: (command) => {
            trace.push(token(command))
            return command.type === 'CloseModal' && c.overlay ? 'closed' : 'stay'
        },
        run: async (actionId) => {
            trace.push('run ' + actionId)
            const n = runs[actionId] ?? 0
            runs[actionId] = n + 1
            const answer = c.actions?.[actionId]?.[n]
            if (!answer) throw new Error(`the case scripts no answer #${n + 1} for ${actionId}`)
            Object.assign(state, answer.state ?? {})
            if (c.leavesAfter === actionId) alive = false
            return answer.outcome
        },
        flowOf: (actionId) => (c.flows?.[actionId] ? { v: 1, steps: c.flows[actionId] }
            : flowOfCommands(c.plainFlows?.[actionId])),
        condition: (expr) => evaluateCondition(expr, { state, data: {}, appState: {}, appData: {} }),
        alive: () => alive,
        warn: () => { trace.push('warn') },
        fail: (code) => { trace.push('fail ' + code) },
    }
    return { host, trace }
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
                const { host, trace } = scriptedHost(c)
                const outcome = await runFlow({ v: c.version ?? 1, steps: c.steps }, host, { id: c.id })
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
