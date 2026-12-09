// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-chat'
import type { MateuChat } from './mateu-chat'
import { CHAT_CONVERSATION_KEY } from './chatConversations'

/**
 * Saved conversations (@AI(conversations)): the panel sends the conversation the agent named, offers
 * New conversation and History, reopens the tab's after a reload, and shows the agent's state.
 */

Element.prototype.scrollTo = () => {}
const sse = (payload: unknown) => `data:${JSON.stringify(payload)}\n\n`
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setTimeout(r, 0)) }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Call = [string, RequestInit | undefined]
let calls: Call[] = []

function server(routes: Record<string, () => Response>) {
    calls = []
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
        calls.push([url, init])
        const key = `${init?.method ?? 'GET'} ${url}`
        const route = Object.keys(routes).find(k => key.startsWith(k))
        return route ? Promise.resolve(routes[route]()) : Promise.reject(new Error('no route ' + key))
    }))
}

const turn = (id: string, ...more: unknown[]) => () => new Response([
    sse({ event: 'conversation', detail: { id, title: 't', agentId: 'a', agentName: 'A', started: true } }),
    ...more.map(sse),
    sse({ event: 'agent-delta', detail: { text: 'ok' } }),
].join(''), { status: 200 })

function chat(conversations?: string): MateuChat {
    const el = document.createElement('mateu-chat') as MateuChat
    el.sseUrl = '/ai/stream'
    if (conversations) el.conversationsUrl = conversations
    document.body.appendChild(el)
    return el
}

const say = (el: MateuChat, text: string) => el.send(new CustomEvent('submit', { detail: { value: text } }))
const bodies = () => calls.filter(([u]) => u === '/ai/stream').map(([, i]) => JSON.parse(String(i!.body)))
const items = (el: MateuChat) => (el as unknown as { items: { text: string, userColorIndex: number }[] }).items
const $ = (el: MateuChat, selector: string) => el.shadowRoot!.querySelector(selector) as HTMLElement | null

afterEach(() => {
    vi.unstubAllGlobals()
    sessionStorage.clear()
    document.body.innerHTML = ''
})

describe('mateu-chat conversations', () => {
    it('sends the conversation the agent named with the next message, and remembers it for the tab', async () => {
        server({ 'POST /ai/stream': turn('c-1') })
        const el = chat('/ai/api/conversations')
        await say(el, 'hola')
        await say(el, 'y mañana?')
        expect(bodies().map(b => b.conversationId)).toEqual([undefined, 'c-1'])
        expect(sessionStorage.getItem(CHAT_CONVERSATION_KEY)).toBe('c-1')
    })

    it('without conversations it still goes on with the conversation, but keeps nothing across reloads', async () => {
        server({ 'POST /ai/stream': turn('c-1') })
        const el = chat()
        await say(el, 'hola')
        await say(el, 'otra')
        expect(bodies()[1].conversationId).toBe('c-1')
        expect(sessionStorage.getItem(CHAT_CONVERSATION_KEY)).toBeNull()
        await el.updateComplete
        expect($(el, '.chat-new')).toBeNull()
    })

    it('New conversation empties the panel and asks the agent for a new one', async () => {
        server({ 'POST /ai/stream': turn('c-1') })
        const el = chat('/ai/api/conversations')
        await say(el, 'hola')
        el.newConversation()
        expect(items(el)).toEqual([])
        await say(el, 'otra cosa')
        expect(bodies()[1]).toMatchObject({ newConversation: true })
        expect(bodies()[1].conversationId).toBeUndefined()
    })

    it('History lists the conversations and opens one: its messages, and the next message continues it', async () => {
        server({
            'GET /ai/api/conversations?': () => json({ items: [{ id: 'c-9', title: 'Palma en mayo', agentName: 'Viajes', updated: new Date().toISOString() }] }),
            'GET /ai/api/conversations/c-9': () => json({
                conversation: { id: 'c-9' },
                messages: [{ role: 'USER', text: 'Palma' }, { role: 'STATE', text: '{}' }, { role: 'ASSISTANT', text: '¿Cuántas noches?' }],
                state: { destination: 'Palma' },
            }),
            'POST /ai/stream': turn('c-9'),
        })
        const el = chat('/ai/api/conversations')
        await el.updateComplete
        $(el, '.chat-history-toggle')!.click()
        await settle()
        await el.updateComplete
        expect($(el, '.chat-history-title')!.textContent).toBe('Palma en mayo')
        expect($(el, '.chat-history-meta')!.textContent).toContain('Viajes')

        $(el, '.chat-history-open')!.click()
        await settle()
        await el.updateComplete
        expect(items(el).map(i => [i.text, i.userColorIndex])).toEqual([['Palma', 1], ['¿Cuántas noches?', 2]])
        expect($(el, '.chat-history')).toBeNull()
        expect($(el, '.chat-state')!.textContent).toContain('Palma')

        await say(el, '4')
        expect(bodies()[0].conversationId).toBe('c-9')
    })

    it('after a reload the tab goes on with its conversation; a gone one is forgotten', async () => {
        sessionStorage.setItem(CHAT_CONVERSATION_KEY, 'c-5')
        server({ 'GET /ai/api/conversations/c-5': () => json({ conversation: { id: 'c-5' }, messages: [{ role: 'USER', text: 'antes' }], state: {} }) })
        const el = chat('/ai/api/conversations')
        await settle()
        expect(items(el).map(i => i.text)).toEqual(['antes'])
        expect(el.conversationId).toBe('c-5')

        document.body.innerHTML = ''
        sessionStorage.setItem(CHAT_CONVERSATION_KEY, 'gone')
        server({ 'GET /ai/api/conversations/gone': () => new Response('', { status: 404 }) })
        const again = chat('/ai/api/conversations')
        await settle()
        expect(items(again)).toEqual([])
        expect(sessionStorage.getItem(CHAT_CONVERSATION_KEY)).toBeNull()
    })

    it('shows the agent state as it changes, every field, the user-kept ones marked', async () => {
        const fields = [{ name: 'destination', type: 'string' }, { name: 'language', type: 'string', scope: 'user' }]
        server({
            'POST /ai/stream': turn('c-1',
                { event: 'state', detail: { fields, values: {} } },
                { event: 'state', detail: { fields, values: { destination: 'Palma', language: 'es' } } }),
        })
        const el = chat('/ai/api/conversations')
        await say(el, 'Palma, en español')
        await el.updateComplete
        const rows = [...el.shadowRoot!.querySelectorAll('.chat-state-row')].map(r => r.textContent!.replace(/\s+/g, ' ').trim())
        expect(rows).toEqual(['destination Palma', 'language ★ es'])
    })

    it('a state or conversation event is not passed on to the page as an agent event', async () => {
        server({ 'POST /ai/stream': turn('c-1', { event: 'state', detail: { fields: [], values: { a: 1 } } }) })
        const el = chat('/ai/api/conversations')
        const seen: string[] = []
        el.addEventListener('conversation', () => seen.push('conversation'))
        el.addEventListener('state', () => seen.push('state'))
        await say(el, 'x')
        expect(seen).toEqual([])
    })
})
