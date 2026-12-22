// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { AxiosMateuApiClient } from '@infra/http/AxiosMateuApiClient'
import { loopGuard } from '@infra/ui/loopGuard'
import { createRumController, setRumController } from './rum'
import { failureReportOf } from '@infra/http/clientErrorReporter'

/**
 * One click, one trace (design/rum.md §5): in a RUM-sampled tab every Mateu request carries a W3C
 * traceparent — the server's span joins the browser's trace — and a failure's client-error report
 * carries that same traceparent. RUM off: no header, the backend samples exactly as before.
 */
const answering = (client: AxiosMateuApiClient, status = 200, headers: Record<string, string> = {}) => {
    const sent: Record<string, unknown>[] = []
    client.axiosInstance.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
        sent.push({ ...config.headers })
        const response = { data: { fragments: [], commands: [], messages: [] }, status, statusText: String(status),
            headers: { 'content-type': 'application/json', ...headers }, config, request: {} } as AxiosResponse
        if (status >= 400) throw Object.assign(new Error('failed ' + status), { isAxiosError: true, response, config, code: 'ERR_BAD_RESPONSE' })
        return response
    }
    return sent
}

const run = (client: AxiosMateuApiClient, base = '/base', options: Record<string, unknown> = {}) => {
    const initiator = document.createElement('div')
    document.body.appendChild(initiator)
    return client.runAction(base, '/orders', '_empty', 'save', 'cmp-1', undefined, 'X', {}, {}, initiator, false, options)
}

const sampledController = () => {
    let n = 0
    return createRumController({
        send: () => 204, endpoint: () => '/base/mateu/v3/client-metrics', random: () => 0, storage: null,
        observe: () => undefined, newTraceparent: () => `00-${'1'.repeat(31)}${++n}-${'2'.repeat(16)}-01`,
    })
}

afterEach(() => { setRumController(null); loopGuard.reset(); document.body.innerHTML = '' })

describe('traceparent on Mateu requests', () => {
    it('RUM off: no traceparent', async () => {
        setRumController(createRumController({ send: () => 204, endpoint: () => null, storage: null, observe: () => undefined }), window.location.origin)
        const client = new AxiosMateuApiClient()
        const sent = answering(client)
        await run(client)
        expect(sent[0]).not.toHaveProperty('traceparent')
    })

    it('the first answer turns it on (X-Mateu-Rum); then every request carries a fresh one', async () => {
        const rum = sampledController()
        setRumController(rum, window.location.origin)
        const client = new AxiosMateuApiClient()
        const sent = answering(client, 200, { 'x-mateu-rum': 'sample=1;traces=1' })
        await run(client)
        expect(sent[0]).not.toHaveProperty('traceparent')
        expect(rum.active()).toBe(true)
        await run(client)
        await run(client)
        expect(sent[1].traceparent).toMatch(/^00-1{31}1-2{16}-01$/)
        expect(sent[2].traceparent).toMatch(/^00-1{31}2-2{16}-01$/)
    })

    it("an action's own traceparent (its RUM timing) wins, and is what its failure report carries", async () => {
        const rum = sampledController()
        rum.configure('sample=1;traces=1')
        setRumController(rum, window.location.origin)
        const client = new AxiosMateuApiClient()
        const sent = answering(client, 500)
        const tp = '00-' + 'c'.repeat(32) + '-' + 'd'.repeat(16) + '-01'
        const failure = await run(client, '/base', { traceparent: tp }).catch((e) => e)
        expect(sent[0].traceparent).toBe(tp)
        expect(failureReportOf({ kind: 'server', message: 'x' }, failure).traceparent).toBe(tp)
    })

    it('never to an origin not trusted with credentials', async () => {
        const rum = sampledController()
        rum.configure('sample=1;traces=1')
        setRumController(rum, window.location.origin)
        const client = new AxiosMateuApiClient()
        const sent = answering(client)
        await run(client, 'https://elsewhere.example/app')
        expect(sent[0]).not.toHaveProperty('traceparent')
    })

    it("another origin's X-Mateu-Rum does not decide for the page", async () => {
        const rum = sampledController()
        setRumController(rum, window.location.origin)
        const client = new AxiosMateuApiClient()
        answering(client, 200, { 'x-mateu-rum': 'sample=1;traces=1' })
        await run(client, 'https://elsewhere.example/app')
        expect(rum.active()).toBe(false)
    })
})
