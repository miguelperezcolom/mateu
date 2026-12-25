// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchExternalJson = vi.fn()
vi.mock('@infra/http/externalOptions.ts', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    fetchExternalJson: (...args: unknown[]) => fetchExternalJson(...args),
}))

import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'

/**
 * An AutoSave whose action is a REST call from the browser (`restAction`) takes turns like one the server runs: its
 * run ends when the call ends (no backend event comes for it), so the text typed meanwhile goes after it, and the next
 * edit after it is not held.
 */

type El = MateuComponent & Record<string, any>
/** The element's value-changed handler (typed as a listener, called as the field calls it). */
const changed = (el: El, e: Event) => (el.valueChangedListener as EventListener)(e)
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

/** Each call waits for the test; what the form held when it was made is noted. */
const calls: { name: unknown, resolve: (v: unknown) => void, reject: (e: unknown) => void }[] = []
let current: El | undefined

const mount = async () => {
    const el = document.createElement('mateu-component') as El
    el.id = 'c1'
    el.component = {
        id: 'c1', type: ComponentType.ServerSide, serverSideType: 'x.Form', route: '/form', children: [],
        actions: [{ id: 'save', restAction: { source: { url: '/api/guest', method: 'POST' }, resultPath: '' } }],
        triggers: [{ type: 'AutoSave', actionId: 'save', debounceMillis: 20 }],
    } as any
    el.state = { id: '42', name: 'Ann' }
    document.body.appendChild(el)
    await el.updateComplete
    current = el
    return el
}
const type = (el: El, value: string) =>
    changed(el, new CustomEvent('value-changed', { detail: { fieldId: 'name', value }, bubbles: true, composed: true }))
const names = () => calls.map((c) => c.name)

beforeEach(() => {
    calls.length = 0
    fetchExternalJson.mockReset()
    fetchExternalJson.mockImplementation(() => new Promise((resolve, reject) => calls.push({ name: current?.state.name, resolve, reject })))
    setNotifier({ show: () => {} })
})

afterEach(() => {
    document.body.innerHTML = ''
    pendingActions.reset()
    setNotifier({ show: () => {} })
})

describe('an AutoSave by REST call takes turns', () => {
    it('the text typed while the call runs goes when it ends; the next edit after that is not held', async () => {
        const el = await mount()
        type(el, 'Bob')
        await tick(60)
        type(el, 'Carl')
        await tick(60)
        expect(names()).toEqual(['Bob'])
        calls[0].resolve({})
        await tick(60)
        expect(names()).toEqual(['Bob', 'Carl'])
        calls[1].resolve({})
        await tick(60)
        type(el, 'Dan')
        await tick(60)
        expect(names()).toEqual(['Bob', 'Carl', 'Dan'])
    })

    it('control: one call at a time — nothing typed meanwhile, nothing more after it', async () => {
        const el = await mount()
        type(el, 'Bob')
        await tick(60)
        calls[0].resolve({})
        await tick(60)
        expect(names()).toEqual(['Bob'])
    })

    it('the call fails: the newer text goes once', async () => {
        const el = await mount()
        type(el, 'Bob')
        await tick(60)
        type(el, 'Carl')
        await tick(60)
        calls[0].reject(new Error('down'))
        await tick(60)
        expect(names()).toEqual(['Bob', 'Carl'])
    })
})
