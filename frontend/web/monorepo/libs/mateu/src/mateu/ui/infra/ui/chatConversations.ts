import { credentialHeadersFor } from '@infra/http/credentialScope.ts'
import { handleSessionExpired } from '@infra/http/sessionGuard.ts'
import { uiLocale } from '@infra/ui/uiLocale.ts'

/**
 * Saved conversations (@AI(conversations = "/ai/api/conversations"), YAML ai.conversations): the
 * agent keeps each conversation on its side, so the panel can list them, open one from another tab
 * or device, and start a new one. The wire:
 *
 * - the chat request carries `conversationId`; the stream answers the one it used with an event
 *   `conversation` ({id, title, agentId, agentName, started}) before anything else;
 * - `GET {url}?archived=false` → {items: Summary[], next}; `GET {url}/{id}` → {conversation,
 *   messages: [{seq, role: USER|ASSISTANT|STATE, text, created}], state}; `DELETE {url}/{id}`;
 * - an agent with declared state sends an event `state` ({fields: [{name, type, scope,
 *   description}], values}) at the start of a turn and after each change.
 */

/** One conversation in the History list. */
export interface ConversationSummary {
    id: string
    agentId?: string
    agentName?: string
    title?: string
    created?: string
    updated?: string
    messages?: number
    archived?: boolean
}

/** One field of the agent's state, as the `state` event declares it. */
export interface ChatStateField {
    name: string
    type?: string
    scope?: string
    description?: string
}

/** The agent's state: its fields (when the agent said) and what they hold. */
export interface ChatState {
    fields: ChatStateField[]
    values: Record<string, unknown>
}

/** A saved message, as the conversation's detail gives it. */
export interface SavedMessage {
    role: string
    text: string
    created?: string
}

/** A conversation opened from History: what it said, and its state. */
export interface OpenedConversation {
    conversation: ConversationSummary
    messages: SavedMessage[]
    state: Record<string, unknown>
}

/** The tab's current conversation (sessionStorage: a reload goes on, another tab starts its own). */
export const CHAT_CONVERSATION_KEY = 'mateu.chat.conversation'

export function loadConversationId(): string | undefined {
    try {
        return sessionStorage.getItem(CHAT_CONVERSATION_KEY) ?? undefined
    } catch {
        return undefined
    }
}

export function saveConversationId(id: string | undefined): void {
    try {
        if (id) sessionStorage.setItem(CHAT_CONVERSATION_KEY, id)
        else sessionStorage.removeItem(CHAT_CONVERSATION_KEY)
    } catch {
        // storage refused (private mode): the conversation lasts as long as the panel
    }
}

/** The id the `conversation` event names, or undefined for a malformed one. */
export function conversationIdOf(detail: unknown): string | undefined {
    const id = (detail as { id?: unknown } | null | undefined)?.id
    return typeof id === 'string' && id.trim() ? id : undefined
}

/** The `state` event, read defensively: an unexpected shape is no state, never an error. */
export function chatStateOf(detail: unknown): ChatState | undefined {
    if (!detail || typeof detail !== 'object') return undefined
    const d = detail as { fields?: unknown, values?: unknown }
    const fields = Array.isArray(d.fields)
        ? d.fields.filter((f): f is ChatStateField => !!f && typeof (f as ChatStateField).name === 'string')
        : []
    const values = d.values && typeof d.values === 'object' && !Array.isArray(d.values)
        ? d.values as Record<string, unknown>
        : {}
    return { fields, values }
}

/** The rows the state card shows: every declared field (set or not), then any value it did not declare. */
export function stateRows(state: ChatState): { name: string, value: string, set: boolean, user: boolean, description?: string }[] {
    const rows = state.fields.map(f => ({
        name: f.name,
        value: f.name in state.values ? formatStateValue(state.values[f.name]) : '—',
        set: f.name in state.values,
        user: f.scope === 'user',
        description: f.description,
    }))
    for (const [name, value] of Object.entries(state.values)) {
        if (!state.fields.some(f => f.name === name)) rows.push({ name, value: formatStateValue(value), set: true, user: false, description: undefined })
    }
    return rows
}

export function formatStateValue(value: unknown): string {
    if (value === null || value === undefined) return '—'
    if (Array.isArray(value)) return value.map(formatStateValue).join(', ')
    if (typeof value === 'boolean') return value ? '✓' : '✗'
    if (typeof value === 'object') return JSON.stringify(value)
    return String(value)
}

/** "5 min", "3 h", "2 d", or the date: how long ago a conversation was last used. */
export function ago(iso: string | undefined, now: number = Date.now(), justNow = 'now'): string {
    if (!iso) return ''
    const at = Date.parse(iso)
    if (Number.isNaN(at)) return ''
    const minutes = Math.max(0, Math.round((now - at) / 60000))
    if (minutes < 1) return justNow
    if (minutes < 60) return `${minutes} min`
    const hours = Math.round(minutes / 60)
    if (hours < 24) return `${hours} h`
    const days = Math.round(hours / 24)
    if (days < 7) return `${days} d`
    return new Date(at).toLocaleDateString(uiLocale())
}

/** A fetch with the credentials of the URL's scope, recovering from an expired session once. */
async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const send = () => fetch(url, {
        ...init,
        headers: { Accept: 'application/json', ...credentialHeadersFor(url), ...(init.headers ?? {}) },
    })
    let response = await send()
    if (response.status === 401) {
        response = await handleSessionExpired(new Error('401'), send).catch(() => response)
    }
    if (!response.ok && response.status !== 404) {
        // the status and the start of the body: an error page can be long, and it is shown in the panel
        const body = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 160)
        throw new Error(`${response.status} ${body}`.trim())
    }
    return response
}

const join = (base: string, id: string) => `${base.replace(/\/+$/, '')}/${encodeURIComponent(id)}`

/** The caller's conversations, newest first. */
export async function listConversations(url: string): Promise<ConversationSummary[]> {
    const response = await call(`${url}${url.includes('?') ? '&' : '?'}archived=false`)
    if (response.status === 404) return []
    const page = await response.json() as { items?: ConversationSummary[] }
    return (page.items ?? []).filter(c => c && typeof c.id === 'string')
}

/** One conversation with its messages; undefined when it is gone (or not the caller's). */
export async function openConversation(url: string, id: string): Promise<OpenedConversation | undefined> {
    const response = await call(join(url, id))
    if (response.status === 404) return undefined
    const detail = await response.json() as { conversation?: ConversationSummary, messages?: SavedMessage[], state?: Record<string, unknown> }
    return {
        conversation: detail.conversation ?? { id },
        messages: (detail.messages ?? []).filter(m => m && typeof m.text === 'string'),
        state: detail.state && typeof detail.state === 'object' ? detail.state : {},
    }
}

export async function deleteConversation(url: string, id: string): Promise<void> {
    await call(join(url, id), { method: 'DELETE' })
}

/** The messages a reopened conversation shows: what was said, not the state changes. */
export function shownMessages(messages: SavedMessage[]): { text: string, agent: boolean, created?: string }[] {
    return messages
        .filter(m => m.role === 'USER' || m.role === 'ASSISTANT')
        .map(m => ({ text: m.text, agent: m.role === 'ASSISTANT', created: m.created }))
}
