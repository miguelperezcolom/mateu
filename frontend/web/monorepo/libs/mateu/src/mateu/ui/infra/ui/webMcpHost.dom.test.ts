// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * WebMCP in the page (webMcpHost.ts) against a stand-in `document.modelContext`: the tools are
 * registered only when the app asks for them, the screen's own follow the screen, a call types
 * and presses as the user would, and Stop takes every tool away.
 */

vi.mock('@infra/http/AxiosMateuApiClient.ts', () => ({ mateuCallsInFlight: () => 0, mateuApiClient: { runAction: vi.fn() } }))
vi.mock('@infra/ui/renderers/appHeaderActions.ts', () => ({ dispatchAppHeaderAction: () => Promise.resolve() }))
vi.mock('@infra/a11y/announcer.ts', () => ({ announce: () => undefined }))

import { callTool, refreshScreenTools, resetWebMcp, syncWebMcp } from './webMcpHost'
import { agentOperating, resetAgentOperating, stopAgent } from './agentOperating'
import { screenTools } from './webMcp'

/** Lets the sequential registration finish. */
const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0))

interface Registered { tool: Record<string, any>, signal?: AbortSignal }

/** A WebMCP host: what is registered and not yet aborted. */
const fakeModelContext = () => {
    const registered: Registered[] = []
    const mc = {
        registerTool: (tool: Record<string, any>, options?: { signal?: AbortSignal }) => {
            registered.push({ tool, signal: options?.signal })
        },
        live: () => registered.filter(r => !r.signal?.aborted).map(r => r.tool.name as string),
        tool: (name: string) => registered.filter(r => !r.signal?.aborted).find(r => r.tool.name === name)?.tool,
    }
    ;(document as any).modelContext = mc
    return mc
}

const field = (fieldId: string, over: Record<string, unknown> = {}) =>
    ({ type: 'ClientSide', metadata: { type: 'FormField', fieldId, label: fieldId, dataType: 'string', ...over } })

/** A form with a Name field and a Save button. */
const mount = () => {
    const component = document.createElement('mateu-component') as unknown as HTMLElement & Record<string, any>
    component.component = {
        type: 'ServerSide', id: 'form', actions: [{ id: 'save' }],
        children: [field('name'), { type: 'ClientSide', metadata: { type: 'Button', actionId: 'save', label: 'Save' } }],
    }
    component.state = { name: '' }
    component.data = {}
    const edits: any[] = []
    component.addEventListener('value-changed', (e) => edits.push((e as CustomEvent).detail))
    const nameField = document.createElement('x-field') as HTMLElement & Record<string, any>
    nameField.field = { fieldId: 'name' }
    component.appendChild(nameField)
    const save = document.createElement('button')
    save.setAttribute('data-action-id', 'save')
    const clicks: string[] = []
    save.addEventListener('click', () => clicks.push('save'))
    component.appendChild(save)
    document.body.appendChild(component)
    return { component, edits, clicks }
}

const app = (over: Record<string, unknown> = {}) =>
    ({ title: 'Shop', webMcp: true, menu: [{ label: 'Orders', route: '/orders' }], ...over }) as any

beforeEach(() => { vi.useRealTimers() })
afterEach(() => {
    resetWebMcp()
    resetAgentOperating()
    delete (document as any).modelContext
    document.body.innerHTML = ''
})

describe('WebMCP in the page', () => {
    it('registers nothing unless the app asks for it, or without the browser API', () => {
        const mc = fakeModelContext()
        syncWebMcp(app({ webMcp: false }), document.body)
        expect(mc.live()).toEqual([])
        delete (document as any).modelContext
        expect(() => syncWebMcp(app(), document.body)).not.toThrow()
    })

    it('registers the fixed tools, then the screen’s own', async () => {
        const mc = fakeModelContext()
        mount()
        syncWebMcp(app(), document.body)
        await flush()
        expect(mc.live()).toEqual(['mateu_describe_screen', 'mateu_set_fields', 'mateu_run_action', 'mateu_navigate'])
        await refreshScreenTools()
        expect(mc.live()).toContain('action_save')
        expect(mc.tool('action_save')!.inputSchema.properties).toHaveProperty('name')
    })

    it('registers the screen’s tools again only when the screen changed', async () => {
        const mc = fakeModelContext()
        const { component } = mount()
        syncWebMcp(app(), document.body)
        await refreshScreenTools()
        const first = mc.tool('action_save')
        await refreshScreenTools()
        expect(mc.tool('action_save')).toBe(first)
        component.component = { ...component.component, actions: [{ id: 'send' }],
            children: [field('name'), { type: 'ClientSide', metadata: { type: 'Button', actionId: 'send', label: 'Send' } }] }
        await refreshScreenTools()
        expect(mc.live()).toContain('action_send')
        expect(mc.live()).not.toContain('action_save')
    })

    it('a screen tool types the values in and presses the action, as the user', async () => {
        fakeModelContext()
        const { edits, clicks } = mount()
        syncWebMcp(app(), document.body)
        const read = screenTools({ fields: [{ id: 'name', type: 'string' }], actions: [{ id: 'save', label: 'Save', enabled: true }] })[0]
        const result = await callTool(read, { name: 'Ada' })
        expect(result.isError).toBeUndefined()
        expect(edits).toEqual([{ fieldId: 'name', value: 'Ada' }])
        expect(clicks).toEqual(['save'])
        expect(agentOperating()).toBe(true)
        expect(JSON.parse(result.content[0].text).route).toBeDefined()
    }, 10_000)

    it('refuses an input the schema does not allow, and an action the screen does not offer', async () => {
        const mc = fakeModelContext()
        mount()
        syncWebMcp(app(), document.body)
        await flush()
        const run = mc.tool('mateu_run_action')!
        expect((await run.execute({})).content[0].text).toBe('"actionId" is required.')
        const refused = await run.execute({ actionId: 'drop-database' })
        expect(refused.isError).toBe(true)
        expect(refused.content[0].text).toBe('Action "drop-database" is not offered by the screen.')
    }, 10_000)

    it('Stop takes every tool away and refuses calls already in the agent’s hands', async () => {
        const mc = fakeModelContext()
        mount()
        syncWebMcp(app(), document.body)
        await refreshScreenTools()
        const describe = mc.tool('mateu_describe_screen')!
        await stopAgent()
        expect(mc.live()).toEqual([])
        expect((await describe.execute({})).content[0].text).toBe('The user stopped AI agents on this screen.')
        syncWebMcp(app(), document.body)
        expect(mc.live()).toEqual([])
    })
})
