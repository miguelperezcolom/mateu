// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, ToastMessage } from '@application/Notifier.ts'
import { refusingGrids } from './matrixRefused'
import { pendingActions, pendingKey } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'

/**
 * A declared flow that WAITS (3.5) on a real mateu-component: the `Flow` command runs step by step
 * (flowSteps.ts); each RunAction goes down the component's ordinary path and the flow goes on once
 * the transport says how it ended (`flowSettle`, after the answer was applied). The transport is
 * the seam here: a listener stands in for mateu-ux.
 */
type Outcome = 'ok' | 'error' | 'cancelled'
const toasts: ToastMessage[] = []
const sent: CustomEvent[] = []
let answer: (detail: any) => void = () => {}
const onServerAction = (e: Event) => { sent.push(e as CustomEvent); answer((e as CustomEvent).detail) }
const emitted: string[] = []
const onEmit = (e: Event) => emitted.push(e.type)

const flowOf = (steps: unknown[]) => [{ targetComponentId: null, type: 'Flow', data: { v: 1, steps } }]

const mount = async (actions: unknown[], state: Record<string, unknown> = {}) => {
    const el = document.createElement('mateu-component') as MateuComponent & Record<string, any>
    el.id = 'c1'
    el.component = { id: 'c1', type: ComponentType.ServerSide, serverSideType: 'x.Form', children: [], actions } as any
    el.state = state
    document.body.appendChild(el)
    await el.updateComplete
    return el
}
const press = (el: HTMLElement, actionId: string) =>
    (el as any).manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId } }))
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) }

beforeEach(() => {
    toasts.length = 0
    sent.length = 0
    emitted.length = 0
    answer = () => {}
    setNotifier({ show: (m) => toasts.push(m) })
    document.addEventListener('server-side-action-requested', onServerAction)
    for (const name of ['saved', 'failed', 'never', 'after']) document.addEventListener(name, onEmit)
})

afterEach(() => {
    document.removeEventListener('server-side-action-requested', onServerAction)
    for (const name of ['saved', 'failed', 'never', 'after']) document.removeEventListener(name, onEmit)
    document.body.innerHTML = ''
    pendingActions.reset()
    setNotifier({ show: () => {} })
    vi.restoreAllMocks()
})

const saveThen = (extra: Record<string, unknown> = {}) => [
    { id: 'saveOrder', commands: flowOf([
        { type: 'RunAction', actionId: 'save', onSuccess: [{ type: 'Emit', event: 'saved' }], onError: [{ type: 'Emit', event: 'failed' }], ...extra },
        { type: 'Emit', event: 'after' },
    ]) },
    { id: 'save' },
]

describe('a flow that waits, on mateu-component', () => {
    it('waits for the server action, then runs onSuccess and the rest', async () => {
        const el = await mount(saveThen())
        answer = (detail) => setTimeout(() => detail.flowSettle('ok'))
        press(el, 'saveOrder')
        await flush()
        expect(sent.map(e => e.detail.actionId)).toEqual(['save'])
        expect(emitted).toEqual(['saved', 'after'])
    })

    it('runs onError when the answer carries an error, and stops there', async () => {
        const el = await mount(saveThen())
        answer = (detail) => setTimeout(() => detail.flowSettle('error'))
        press(el, 'saveOrder')
        await flush()
        expect(emitted).toEqual(['failed'])
    })

    it('runs no branch when the action was cancelled (a cancelled step-up, a view gone)', async () => {
        const el = await mount(saveThen())
        answer = (detail) => setTimeout(() => detail.flowSettle('cancelled'))
        press(el, 'saveOrder')
        await flush()
        expect(emitted).toEqual([])
    })

    it('a validation that refuses the action is an error, and nothing is sent', async () => {
        const el = await mount([saveThen()[0], { id: 'save', validationRequired: true }])
        ;(el as any).checkValidations = () => { (el as any).data = { ...(el as any).data, _valid: false } }
        ;(el as any).notifyValidationErrors = () => {}
        press(el, 'saveOrder')
        await flush()
        expect(sent).toHaveLength(0)
        expect(emitted).toEqual(['failed'])
    })

    it('a save refused for a value the browser cannot read is an error, and nothing is sent', async () => {
        const el = await mount([{ ...saveThen()[0], id: 'go' }, { id: 'save' }])
        ;(el as any).showServiceFieldErrors = () => true
        press(el, 'go')
        await flush()
        expect(sent).toHaveLength(0)
        expect(emitted).toEqual(['failed'])
    })

    it('a value a matrix grid of the page refuses is an error, and nothing is sent', async () => {
        const el = await mount(saveThen())
        const grid = Object.assign(document.createElement('div'), { holdsRefusedValue: () => refuses, refusedCell: () => 'Not a number' })
        let refuses = false
        el.renderRoot.appendChild(grid)
        refusingGrids.add(grid as never)
        answer = (detail) => { detail.flowSettle('ok') }
        // refused once the flow is under way: the action it runs is refused, not the press
        const settled = (el as any).runWaitingFlow
        ;(el as any).runWaitingFlow = (...args: unknown[]) => { refuses = true; return settled.apply(el, args) }
        try {
            press(el, 'saveOrder')
            await flush()
            expect(sent).toHaveLength(0)
            expect(emitted).toEqual(['failed'])
        } finally {
            refusingGrids.delete(grid as never)
        }
    })

    it('a REST action whose source asks for a step-up: a no is cancelled, refused attempts are an error', async () => {
        for (const [why, expected] of [['cancelled', []], ['failed', ['failed']]] as const) {
            emitted.length = 0
            const el = await mount([saveThen()[0], { id: 'save', restAction: { source: { url: '/pay', method: 'POST' } } }])
            ;(el as any).handleRestAction = (_r: unknown, _id: string, call: any) => call.settled(false, why)
            press(el, 'saveOrder')
            await flush()
            expect(emitted).toEqual(expected)
            el.remove()
            pendingActions.reset()
        }
    })

    it('a second click while the flow runs is ignored', async () => {
        const el = await mount(saveThen())
        let settle: ((o: Outcome) => void) | undefined
        answer = (detail) => { settle = detail.flowSettle }
        press(el, 'saveOrder')
        press(el, 'saveOrder')
        await flush()
        expect(sent).toHaveLength(1)
        settle!('ok')
        await flush()
        expect(emitted).toEqual(['saved', 'after'])
    })

    it('an action nobody runs is an error', async () => {
        const el = await mount([{ id: 'go', commands: flowOf([{ type: 'RunAction', actionId: 'nowhere', onError: [{ type: 'Emit', event: 'failed' }] }]) }])
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        press(el, 'go')
        await flush()
        expect(emitted).toEqual(['failed'])
    })

    it('a component that goes away while waiting ends the flow cancelled', async () => {
        const el = await mount(saveThen())
        press(el, 'saveOrder')
        await flush()
        expect(pendingActions.begin(pendingKey('c1', 'flow:saveOrder'))).toBe(false)
        el.remove()
        await flush()
        expect(emitted).toEqual([])
        // the slot is given back: the flow can run again once it is on screen again
        expect(pendingActions.begin(pendingKey('c1', 'flow:saveOrder'))).toBe(true)
    })

    it('a condition reads the state the answer left, when its turn comes', async () => {
        const el = await mount([
            { id: 'go', commands: flowOf([
                { type: 'RunAction', actionId: 'save' },
                { type: 'Emit', event: 'saved', when: 'state.pendingLines > 0' },
                { type: 'Emit', event: 'never', when: '!((state.pendingLines ?? 0) > 0)' },
            ]) },
            { id: 'save' },
        ])
        answer = (detail) => setTimeout(() => { (el as any).state = { ...(el as any).state, pendingLines: 2 }; detail.flowSettle('ok') })
        press(el, 'go')
        await flush()
        expect(emitted).toEqual(['saved'])
    })

    it('a definition with a mistake runs nothing and tells the user once', async () => {
        const el = await mount([{ id: 'go', commands: flowOf([{ type: 'Emit', event: 'never' }, { type: 'ForEach' }]) }])
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        press(el, 'go')
        await flush()
        expect(emitted).toEqual([])
        expect(toasts.map(t => t.text)).toEqual(['These steps stopped: the way they are defined has a mistake.'])
    })
})

describe('the command applier, as in a 3.3 renderer', () => {
    it('ignores a Flow command: nothing runs, nothing throws (on an old renderer the button does nothing)', async () => {
        const el = await mount([])
        expect(() => (el as any).applyCommand({ targetComponentId: null, type: 'Flow', data: { v: 1, steps: [{ type: 'Emit', event: 'saved' }] } })).not.toThrow()
        await flush()
        expect(emitted).toEqual([])
    })
})
