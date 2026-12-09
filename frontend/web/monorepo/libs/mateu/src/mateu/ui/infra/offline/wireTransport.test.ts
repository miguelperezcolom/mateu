import { describe, expect, it } from 'vitest'
import { classifyRequestFailure } from '../http/requestPolicy'
import { createWireTransport, dataOf, IDEMPOTENCY_HEADER, isServerBusy, refusalOf, SERVER_BUSY_TITLE } from './wireTransport'
import type { WireChange } from './types'

const answer = (data: Record<string, unknown>) => ({ fragments: [{ action: 'Replace' }, { data }] })
const busy = { messages: [{ variant: 'error', title: SERVER_BUSY_TITLE }] }
const change: WireChange = { key: 'a', op: 'create', record: {}, changedFields: null, baseVersion: null, madeAt: 'x', changeId: 'c1' }

describe('wire transport', () => {
    it('calls the reserved actions and reads their data key', async () => {
        const calls: unknown[] = []
        const t = createWireTransport(async (actionId, parameters, headers) => {
            calls.push([actionId, parameters, headers])
            return answer({ [`_${actionId.slice(1).replace('-', '_')}`]: { ok: actionId } })
        })
        expect(await t.manifest()).toEqual({ ok: '_offline-manifest' })
        expect(await t.pack('/wo')).toEqual({ ok: '_offline-pack' })
        expect(await t.pull('wo', null, 500)).toEqual({ ok: '_offline-pull' })
        expect(await t.push('wo', change, 'c1')).toEqual({ ok: '_offline-push' })
        expect(calls).toEqual([
            ['_offline-manifest', {}, undefined],
            ['_offline-pack', { route: '/wo' }, undefined],
            ['_offline-pull', { dataset: 'wo', cursor: null, limit: 500 }, undefined],
            ['_offline-push', { dataset: 'wo', change }, { [IDEMPOTENCY_HEADER]: 'c1' }],
        ])
        expect(t.action).toBeUndefined()
    })

    it('the busy refusal is thrown as a 503 (wait), any other error message on a push is a refusal', async () => {
        const t = createWireTransport(async (actionId) => (actionId === '_offline-pull' ? busy : { messages: [{ variant: 'error', title: 'Nope', text: 'Not allowed' }] }))
        await expect(t.pull('wo', null, 1)).rejects.toMatchObject({ response: { status: 503 } })
        expect(classifyRequestFailure(await t.pull('wo', null, 1).catch((e) => e), { online: true }).kind).toBe('server')
        expect(await t.push('wo', change, 'k')).toEqual({ result: 'rejected', message: 'Nope: Not allowed' })
        const b = createWireTransport(async () => busy)
        await expect(b.push('wo', change, 'k')).rejects.toMatchObject({ response: { status: 503 } })
    })

    it('an answer without the data is a bad gateway', async () => {
        const t = createWireTransport(async () => ({ fragments: [] }))
        await expect(t.manifest()).rejects.toMatchObject({ response: { status: 502 } })
        await expect(t.push('wo', change, 'k')).rejects.toMatchObject({ response: { status: 502 } })
        await expect(createWireTransport(async () => null).pack('/x')).rejects.toMatchObject({ response: { status: 502 } })
    })

    it('queued actions: done, refused, busy', async () => {
        const sent: unknown[] = []
        const t = createWireTransport(async () => ({}), async (action, headers) => {
            sent.push(headers)
            return action.actionId === 'ok' ? { fragments: [] } : action.actionId === 'busy' ? busy : { messages: [{ variant: 'error', text: 'No' }] }
        })
        expect(await t.action!({ route: '/', actionId: 'ok' }, 'k1')).toEqual({ kind: 'done' })
        expect(await t.action!({ route: '/', actionId: 'bad' }, 'k2')).toEqual({ kind: 'rejected', message: 'No' })
        await expect(t.action!({ route: '/', actionId: 'busy' }, 'k3')).rejects.toMatchObject({ response: { status: 503 } })
        expect(sent).toEqual([{ [IDEMPOTENCY_HEADER]: 'k1' }, { [IDEMPOTENCY_HEADER]: 'k2' }, { [IDEMPOTENCY_HEADER]: 'k3' }])
    })

    it('helpers', () => {
        expect(isServerBusy(null)).toBe(false)
        expect(refusalOf({ messages: [{ variant: 'error' }] })).toBe('')
        expect(refusalOf({ messages: [{ variant: 'info', text: 'x' }] })).toBeNull()
        expect(dataOf({ fragments: [{ data: { a: 1 } }] }, 'b')).toBeUndefined()
    })
})
