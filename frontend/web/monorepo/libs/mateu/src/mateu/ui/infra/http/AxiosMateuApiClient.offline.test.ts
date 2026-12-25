// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { AxiosMateuApiClient } from './AxiosMateuApiClient'
import { loopGuard } from '@infra/ui/loopGuard'
import { onSessionExpired } from '@infra/http/sessionGuard'
import { rememberOfflineApp, setOfflineStarter, type OfflineAnswerer, type OfflineCall } from '@infra/offline/web/offlineHook'

/**
 * An app that works offline (offline/web/offlineHook.ts): the client asks the server first and hands
 * the answer to the offline copy; a request the copy covers that cannot reach the server is answered
 * on the device — the busy/succeeded events as for any answer, no failure reported. The sync's own
 * calls carry their extra headers (the push's Idempotency-Key).
 */
const failing = (client: AxiosMateuApiClient, headersSeen: Record<string, unknown>[] = []) => {
    client.axiosInstance.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
        headersSeen.push({ ...config.headers })
        throw Object.assign(new Error('Network Error'), { isAxiosError: true, config, code: 'ERR_NETWORK' })
    }
    return headersSeen
}

afterEach(() => {
    setOfflineStarter(null)
    onSessionExpired(undefined)
    localStorage.clear()
    loopGuard.reset()
})

describe('the api client through the offline copy', () => {
    it('a covered request the server cannot reach is answered on the device', async () => {
        const seen: OfflineCall[] = []
        const answerer: OfflineAnswerer = {
            covers: () => true,
            offlineNow: () => false,
            observe: async (_c, inc) => inc,
            answer: async (c) => { seen.push(c); return { fragments: [], commands: [], messages: [{ text: 'local' }] } as never },
        }
        setOfflineStarter(async () => answerer)
        rememberOfflineApp('/base', { route: '', serverSideType: null })
        const client = new AxiosMateuApiClient()
        failing(client)
        const initiator = document.createElement('div')
        const events: string[] = []
        for (const t of ['backend-succeeded-event', 'backend-failed-event']) initiator.addEventListener(t, () => events.push(t))
        const answer = await client.runAction('/base', '/workOrders', '', 'search', 'cmp', undefined, 'X', { searchText: 'a' }, {}, initiator, false)
        expect((answer.messages as { text: string }[])[0].text).toBe('local')
        expect(seen[0]).toMatchObject({ route: '/workOrders', actionId: 'search', componentState: { searchText: 'a' }, serverSideType: 'X' })
        expect(events).toEqual(['backend-succeeded-event'])
    })

    it('the sync\'s own calls go to the server with their headers, never through the copy', async () => {
        setOfflineStarter(async () => { throw new Error('never asked') })
        rememberOfflineApp('/base', { route: '', serverSideType: null })
        const client = new AxiosMateuApiClient()
        const headers: Record<string, unknown>[] = []
        client.axiosInstance.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
            headers.push({ ...config.headers })
            return { data: { fragments: [] }, status: 200, statusText: '200', headers: {}, config, request: {} } as AxiosResponse
        }
        await client.runAction('/base', '', '_empty', '_offline-push', 'mateu-offline', undefined, 'Shell', {}, {}, document.createElement('span'), true, { quiet: true, headers: { 'Idempotency-Key': 'k1' } })
        expect(headers[0]['Idempotency-Key']).toBe('k1')
    })

    it.each([['the same person', true, 2], ['somebody else', false, 1]])('a change refused with 401 is sent again only if %s signs in', async (_who, same, sends) => {
        let sent = 0
        let theirs = true
        onSessionExpired(({ retry }) => { theirs = same as boolean; retry() })
        const client = new AxiosMateuApiClient()
        client.axiosInstance.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
            if (++sent === 1) throw Object.assign(new Error('401'), { isAxiosError: true, config, response: { status: 401, config } })
            return { data: { fragments: [] }, status: 200, statusText: '200', headers: {}, config, request: {} } as AxiosResponse
        }
        const push = client.runAction('/base', '', '_empty', '_offline-push', 'mateu-offline', undefined, 'Shell', {}, {}, document.createElement('span'), true, { quiet: true, stillTheirs: () => theirs })
        if (same) await push
        else await expect(push).rejects.toMatchObject({ response: { status: 401 } })
        expect(sent).toBe(sends)
    })
})
