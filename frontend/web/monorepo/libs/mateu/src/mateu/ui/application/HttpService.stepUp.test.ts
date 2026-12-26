// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import '@infra/ui/mateu-component'
import '@infra/ui/mateu-kanban'
import { AxiosMateuApiClient } from '@infra/http/AxiosMateuApiClient'
import { MAX_STEP_UP_ATTEMPTS, setStepUpAsker, STEP_UP_HEADER, STEP_UP_VERIFY_ACTION } from '@infra/http/stepUp'
import { loopGuard } from '@infra/ui/loopGuard'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { TriggerType } from '@mateu/shared/apiClients/dtos/componentmetadata/TriggerType'
import { httpService } from './HttpService'
import { sseService } from './SSEService'
import { taskStore } from '@infra/progress/taskStore'
import { setNotifier } from './Notifier'

/**
 * What follows a @StepUp action (its OnSuccess / OnError triggers), from the press to the requests
 * that reach the server: a real mateu-component, the real service and client, the network replaced.
 * The action runs only once the user is confirmed, so what waits for its success must not run before.
 */
const nothing = { fragments: [], commands: [], messages: [] }
const held = {
    fragments: [],
    commands: [{ type: 'StepUpRequired', data: { challenge: 'C', method: 'totp', input: 'code', prompt: null, actionId: 'pay' } }],
    messages: [{ variant: 'warning', title: "Confirm it's you", text: 'This action needs…', duration: 0 }],
}
const verdict = (value: unknown) => ({ ...nothing, fragments: [{ data: { _stepUp: value } }] })

let client: AxiosMateuApiClient
let sent: string[]
let toasts: string[]
const send = (e: Event) => {
    const d = (e as CustomEvent).detail
    void (d.sse ? sseService : httpService).runAction(client, '', d.route ?? '', d.consumedRoute, d.actionId, d.initiatorComponentId, {},
        d.serverSideType, d.componentState, d.parameters, d.initiator, d.background, d.callback, d.callbackonly, d.callbackToken)
}

const mount = async () => {
    const el = document.createElement('mateu-component') as any
    el.id = 'c1'
    el.route = '/pay'
    el.consumedRoute = '_empty'
    el.component = {
        id: 'c1', type: ComponentType.ServerSide, serverSideType: 'x.Pay', route: '/pay', children: [],
        actions: [{ id: 'pay' }, { id: 'receipt' }, { id: 'recover' }, { id: '__restfetch__' }, { id: 'import', sse: true }, {
            id: 'charge', restAction: { source: { url: '/payments', method: 'POST', proxy: true }, successMessage: 'Charged' },
        }],
        triggers: [
            { type: TriggerType.OnSuccess, calledActionId: 'pay', actionId: 'receipt' },
            { type: TriggerType.OnError, calledActionId: 'pay', actionId: 'recover' },
            { type: TriggerType.OnSuccess, calledActionId: 'import', actionId: 'receipt' },
            { type: TriggerType.OnError, calledActionId: 'import', actionId: 'recover' },
        ],
    }
    el.state = {}
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    return el
}
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 0)) }
const press = async (el: any, actionId = 'pay') => {
    el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId }, bubbles: true, composed: true }))
    await settle()
}

beforeEach(() => {
    loopGuard.reset()
    sent = []
    toasts = []
    setNotifier({ show: (m) => toasts.push(m.text) })
    client = new AxiosMateuApiClient()
    // the server: holds `pay` (and the proxied call of a REST source) until a proof comes with it, and accepts only 123456
    client.axiosInstance.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
        const rq = JSON.parse(String(config.data))
        sent.push(rq.actionId)
        const data = rq.actionId === STEP_UP_VERIFY_ACTION
            ? verdict(rq.parameters.response === '123456' ? { proof: 'P' } : { error: 'Wrong' })
            : ['pay', '__restfetch__'].includes(rq.actionId) && !config.headers.get(STEP_UP_HEADER) ? held : nothing
        return { data, status: 200, statusText: 'OK', headers: { 'content-type': 'application/json' }, config, request: {} } as AxiosResponse
    }
    document.addEventListener('server-side-action-requested', send)
})
afterEach(() => {
    document.removeEventListener('server-side-action-requested', send)
    document.body.innerHTML = ''
    setStepUpAsker(undefined)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe('what follows a step-up', () => {
    it('confirmed: the action runs and its OnSuccess follows, once', async () => {
        setStepUpAsker(async () => '123456')
        await press(await mount())
        expect(sent).toEqual(['pay', STEP_UP_VERIFY_ACTION, 'pay', 'receipt'])
    })

    it('confirmed at the second try: a wrong answer in between runs nothing by itself', async () => {
        const answers = ['000000', '123456']
        setStepUpAsker(async () => answers.shift() ?? null)
        await press(await mount())
        expect(sent).toEqual(['pay', STEP_UP_VERIFY_ACTION, STEP_UP_VERIFY_ACTION, 'pay', 'receipt'])
    })

    it('the user says no: the action did not run, so neither its OnSuccess nor its OnError does', async () => {
        setStepUpAsker(async () => null)
        await press(await mount())
        expect(sent).toEqual(['pay'])
    })

    it('a no after a wrong answer is still a no', async () => {
        const answers = ['000000']
        setStepUpAsker(async () => answers.shift() ?? null)
        await press(await mount())
        expect(sent).toEqual(['pay', STEP_UP_VERIFY_ACTION])
    })

    it('every attempt refused: the action failed, its OnError runs once and its OnSuccess does not', async () => {
        setStepUpAsker(async () => '000000')
        await press(await mount())
        expect(sent).toEqual(['pay', ...Array(MAX_STEP_UP_ATTEMPTS).fill(STEP_UP_VERIFY_ACTION), 'recover'])
    })

    it('a REST action whose source asks for it says it worked only when it did', async () => {
        const el = await mount()
        setStepUpAsker(async () => null)
        await press(el, 'charge')
        expect(sent).toEqual(['__restfetch__'])
        expect(toasts).toEqual([])
        setStepUpAsker(async () => '000000')
        await press(el, 'charge')
        expect(toasts).toHaveLength(1)
        expect(toasts[0]).toMatch(/failed/i)
        setStepUpAsker(async () => '123456')
        await press(el, 'charge')
        expect(toasts.slice(1)).toEqual(['Charged'])
    })

    it('a streamed action the server holds did not run (a stream asks for nothing): its OnError follows, once', async () => {
        const streaming = (...answers: unknown[]) => vi.stubGlobal('fetch', vi.fn(async () => {
            sent.push('import')
            return new Response(answers.map(a => `data:${JSON.stringify(a)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } })
        }))
        setStepUpAsker(async () => '123456')
        const el = await mount()
        streaming(held)
        await press(el, 'import')
        expect(sent).toEqual(['import', 'recover'])
        expect(toasts).toEqual(['This action needs…']) // the server's notice says why
        sent.length = 0
        streaming(nothing, nothing)
        await press(el, 'import')
        expect(sent).toEqual(['import', 'receipt'])
    })

    const progress = (state: string) => ({ ...nothing, commands: [{ type: 'Progress', data: { taskId: 't1', title: 'Import', state } }] })
    const error = { ...nothing, messages: [{ variant: 'error', title: '', text: 'Row 2', duration: 0 }] }
    const event = (a: unknown) => `data:${JSON.stringify(a)}\n\n`
    /** Streams these chunks and closes, or breaks the connection after them. */
    const chunked = (chunks: string[], breaks = false) => vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
        if (JSON.parse(String(init.body)).actionId !== 'import') return new Response('', { headers: { 'Content-Type': 'text/event-stream' } })
        sent.push('import')
        let n = 0
        return new Response(new ReadableStream({
            pull(c) {
                if (n < chunks.length) c.enqueue(new TextEncoder().encode(chunks[n++]))
                else if (breaks) c.error(new TypeError('network error'))
                else c.close()
            },
        }), { headers: { 'Content-Type': 'text/event-stream' } })
    }))
    it.each([
        ['a task that ends well', [event(progress('running')), event(progress('done'))], false, ['receipt']],
        ['an error, and more after it', [event(nothing), event(error), event(nothing)], false, ['recover']],
        ['two errors', [event(error), event(error)], false, ['recover']],
        ['an error among other messages', [event({ ...error, messages: [...error.messages, { variant: 'success', text: '1 saved' }] })], false, ['recover']],
        ['a task that fails', [event(progress('running')), event(progress('failed'))], false, ['recover']],
        ['a task the user cancels', [event(progress('running')), event(progress('cancelled'))], false, []],
        ['the connection breaks', [event(nothing)], true, ['recover']],
        ['cut in the middle of an answer', [event(nothing), 'data:{"messa'], false, ['recover']],
    ] as [string, string[], boolean, string[]][])('what follows a stream: %s', async (_name, chunks, breaks, follows) => {
        taskStore.reset()
        chunked(chunks, breaks)
        await press(await mount(), 'import')
        expect(sent.filter(a => !a.startsWith('_progress'))).toEqual(['import', ...follows])
    })

    it.each([['the user says no', null], ['every attempt refused', '000000']])('a card moved on a board goes back: %s', async (_name, typed) => {
        setStepUpAsker(async () => typed)
        const el = await mount()
        const board = document.createElement('mateu-kanban') as any
        Object.assign(board, {
            moveActionId: 'pay',
            columns: [{ id: 'todo', title: 'To do', cards: [{ id: 't1', title: 'Write' }] }, { id: 'done', title: 'Done', cards: [] }],
        })
        el.shadowRoot.querySelector('mateu-api-caller').appendChild(board) // inside what the component listens on
        await board.updateComplete
        const cards = () => [...board.shadowRoot.querySelectorAll('.column')].map((c: any) => c.querySelectorAll('.card').length)
        board.commit({ cardId: 't1', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
        await board.updateComplete
        expect(cards()).toEqual([0, 1])
        await settle()
        expect(sent[0]).toBe('pay')
        expect(cards()).toEqual([1, 0])
    })
})
