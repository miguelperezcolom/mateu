import { describe, expect, it, vi } from 'vitest'
import { webFlowHost, waitingFlowOf, type FlowSurface, type FlowToken } from './flowHost'
import { runFlow } from './flowSteps'

/** The web host on a scripted surface: what a component or the shell gives the interpreter. */
const surface = (over: Partial<FlowSurface> = {}) => {
    const applied: string[] = []
    const requests: { actionId: string, token: FlowToken }[] = []
    const s: FlowSurface = {
        owner: 'shell',
        scope: () => ({ state: {}, data: {}, appState: { tenant: 't1' }, appData: {}, route: { section: 'orders' } }),
        apply: (c) => { applied.push(c.type + (c.data && typeof c.data === 'string' ? ' ' + c.data : '')) },
        request: (actionId, _p, token) => { token.claimed = true; requests.push({ actionId, token }) },
        declared: () => undefined,
        alive: () => true,
        inOverlay: () => false,
        notify: vi.fn(),
        stoppedText: 'stopped',
        ...over,
    }
    return { s, applied, requests }
}
const tick = () => new Promise(r => setTimeout(r, 0))

describe('the web flow host', () => {
    it('a menu flow reads the app state and the route; a page value is missing there', async () => {
        const { s, applied } = surface()
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const outcome = await runFlow({ v: 1, steps: [
            { type: 'MarkDirty', when: 'state.x > 0' },
            { type: 'MarkClean', when: "appState.tenant === 't1' && route.section === 'orders'" },
        ] }, webFlowHost(s, undefined, new Set()), { id: 'm' })
        expect(outcome).toBe('ok')
        expect(applied).toEqual(['MarkAsClean'])
    })

    it('an action whose own answer closes the firing drawer goes on as after a close', async () => {
        const { s, applied, requests } = surface({ inOverlay: () => true })
        const pending = new Set<() => void>()
        const run = runFlow({ v: 1, steps: [{ type: 'RunAction', actionId: 'save', onSuccess: [
            { type: 'Emit', event: 'saved' }, { type: 'MarkClean' }, { type: 'Emit', event: 'never' },
        ] }] }, webFlowHost(s, undefined, pending), { id: 'f' })
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        await tick()
        requests[0].token.settle('ok', { closesOverlay: true })
        expect(await run).toBe('ok')
        expect(applied).toEqual(['DispatchEvent'])
        expect(pending.size).toBe(0)
    })

    it('a pending action is cancelled by whoever owns the run going away', async () => {
        const { s, applied } = surface()
        const pending = new Set<() => void>()
        const run = runFlow({ v: 1, steps: [{ type: 'RunAction', actionId: 'save', onSuccess: [{ type: 'MarkClean' }] }] },
            webFlowHost(s, undefined, pending), { id: 'f' })
        await tick()
        expect(pending.size).toBe(1)
        pending.forEach((cancel) => cancel())
        expect(await run).toBe('cancelled')
        expect(applied).toEqual([])
    })

    it('a route is interpolated with the action parameters on top of the state, when its turn comes', async () => {
        const { s, applied } = surface({ scope: () => ({ state: { id: 3 }, data: {}, appState: {}, appData: {}, route: {} }) })
        await runFlow({ v: 1, steps: [{ type: 'Navigate', route: 'orders/${state._markerId}' }] },
            webFlowHost(s, { _markerId: 'm7' }, new Set()), { id: 'f' })
        expect(applied).toEqual(['NavigateTo orders/m7'])
    })

    it('tells which actions carry a flow that waits', () => {
        expect(waitingFlowOf({ commands: [{ type: 'Flow', data: { v: 1, steps: [] } } as any] })).toEqual({ v: 1, steps: [] })
        expect(waitingFlowOf({ commands: [{ type: 'MarkAsClean' } as any] })).toBeUndefined()
        expect(waitingFlowOf(undefined)).toBeUndefined()
    })
})
