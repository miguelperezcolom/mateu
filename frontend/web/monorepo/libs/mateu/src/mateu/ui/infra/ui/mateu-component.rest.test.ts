// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchExternalJson = vi.fn()
vi.mock('@infra/http/externalOptions.ts', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    fetchExternalJson: (...args: unknown[]) => fetchExternalJson(...args),
}))

import './mateu-component'
import type { MateuComponent } from './mateu-component'
import { setNotifier, ToastMessage } from '@application/Notifier.ts'
import { pendingActions } from './pendingActions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { RuleAction } from '@mateu/shared/apiClients/dtos/componentmetadata/RuleAction'
import { RuleResult } from '@mateu/shared/apiClients/dtos/componentmetadata/RuleResult'
import { RuleFieldAttribute } from '@mateu/shared/apiClients/dtos/componentmetadata/RuleFieldAttribute'

/**
 * A @RestAction runs in the browser: the endpoint is fetched with the live state interpolated,
 * the answer merged into the form, a toast shown and the declared route followed. A proxied source
 * goes through the server's reserved `__restfetch__` instead (the secret stays there). The fetch is
 * the seam mocked here.
 */

const toasts: ToastMessage[] = []
const sent: CustomEvent[] = []
const recordSent = (e: Event) => sent.push(e as CustomEvent)
const navigations: string[] = []
const recordNav = (e: Event) => navigations.push((e as CustomEvent).detail.route)

const mount = async (actions: unknown[], state: Record<string, unknown> = {}) => {
    const el = document.createElement('mateu-component') as MateuComponent & Record<string, any>
    el.id = 'c1'
    el.component = { id: 'c1', type: ComponentType.ServerSide, serverSideType: 'x.Form', children: [], actions } as any
    el.state = state
    document.body.appendChild(el)
    await el.updateComplete
    return el
}

const run = (el: HTMLElement, actionId: string) =>
    (el as any).manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId } }))

const flush = () => new Promise(r => setTimeout(r, 0))

beforeEach(() => {
    toasts.length = 0
    sent.length = 0
    navigations.length = 0
    fetchExternalJson.mockReset()
    setNotifier({ show: (m) => toasts.push(m) })
    document.addEventListener('server-side-action-requested', recordSent)
    document.addEventListener('navigate-to-requested', recordNav)
})

afterEach(() => {
    document.removeEventListener('server-side-action-requested', recordSent)
    document.removeEventListener('navigate-to-requested', recordNav)
    document.body.innerHTML = ''
    pendingActions.reset()
    setNotifier({ show: () => {} })
    vi.restoreAllMocks()
})

describe('a field announcing its initial value as it mounts', () => {
    const seed = (el: any, fieldId: string, value: unknown) =>
        el.valueChangedListener(new CustomEvent('value-changed', { detail: { fieldId, value, seed: true } }))

    it('fills the state, and the record the route loads afterwards replaces it', async () => {
        const dirty = vi.fn()
        fetchExternalJson.mockResolvedValue({ status: 'DONE', title: 'Close the review' })
        const el = await mount([{ id: '__restdata__', restAction: { source: { url: '/tasks/13' }, resultPath: '' } }], { id: '13' })
        el.addEventListener('dirty', dirty)
        seed(el, 'status', 'BACKLOG')
        expect(el.state.status).toBe('BACKLOG')
        run(el, '__restdata__')
        await flush()
        await el.updateComplete
        expect(el.state).toMatchObject({ status: 'DONE', title: 'Close the review' })
        expect(dirty).not.toHaveBeenCalled()
    })

    it('survives a parent re-binding an older state, which is what a new form would save', async () => {
        const el = await mount([], { id: '13' })
        seed(el, 'status', 'BACKLOG')
        el.state = { id: '13' }
        await el.updateComplete
        expect(el.state.status).toBe('BACKLOG')
    })

    it('leaves alone a value the state already has', async () => {
        const el = await mount([], { status: 'DONE' })
        seed(el, 'status', 'BACKLOG')
        expect(el.state.status).toBe('DONE')
    })

    it('a REPLACING seed (a matrix selection) updates the value every time and never makes the page dirty', async () => {
        const dirty = vi.fn()
        const el = await mount([], { id: '13' })
        el.addEventListener('dirty', dirty)
        const replace = (value: unknown) => (el.valueChangedListener as (e: Event) => void)(new CustomEvent('value-changed',
            { detail: { fieldId: 'grid_selection', value, seed: true, replace: true } }))
        replace([{ rowId: 'a', columnIds: ['d1'] }])
        replace([{ rowId: 'b', columnIds: ['d2'] }])
        expect(el.state.grid_selection).toEqual([{ rowId: 'b', columnIds: ['d2'] }])
        el.state = { id: '13' }
        await el.updateComplete
        expect(el.state.grid_selection).toEqual([{ rowId: 'b', columnIds: ['d2'] }])
        expect(dirty).not.toHaveBeenCalled()
    })
})

describe('a direct @RestAction', () => {
    it('fetches with the live state, merges the answer, toasts and follows the route', async () => {
        fetchExternalJson.mockResolvedValue({ result: { id: 42, status: 'sent' } })
        const el = await mount([{ id: 'send', restAction: {
            source: { url: '/api/orders/${state.ref}', method: 'POST' },
            resultPath: 'result', successMessage: 'Order ${state.id} sent', successRoute: '/orders/${state.id}',
        } }], { ref: 'A1' })
        run(el, 'send')
        await flush()
        const [source, resolve] = fetchExternalJson.mock.calls[0]
        expect(resolve(source.url)).toBe('/api/orders/A1')
        expect(el.state).toMatchObject({ ref: 'A1', id: 42, status: 'sent' })
        expect(toasts).toEqual([expect.objectContaining({ text: 'Order 42 sent', variant: 'success' })])
        expect(navigations).toEqual(['/orders/42'])
        expect(sent).toHaveLength(0)
    })

    it('landing on the route already on screen re-runs the listing search instead', async () => {
        fetchExternalJson.mockResolvedValue({})
        window.history.pushState({}, '', '/people')
        const el = await mount([{ id: 'delete', restAction: { source: { url: '/x', method: 'DELETE' }, successRoute: '/people' } }])
        const host = document.createElement('div')
        const shadow = host.attachShadow({ mode: 'open' })
        // the listing is a descendant, found by tag through shadow roots
        const search = vi.fn()
        shadow.appendChild(Object.assign(document.createElement('mateu-table-crud'), { search }))
        el.renderRoot.appendChild(host)
        run(el, 'delete')
        await flush()
        expect(navigations).toEqual([])
        expect(search).toHaveBeenCalled()
        window.history.pushState({}, '', '/')
    })

    it('a failed call shows an error toast and changes nothing', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        fetchExternalJson.mockRejectedValue(new Error('500'))
        const el = await mount([{ id: 'send', restAction: { source: { url: '/x' }, resultPath: '', successRoute: '/done' } }], { a: 1 })
        run(el, 'send')
        await flush()
        expect(toasts[0].variant).toBe('error')
        expect(el.state).toEqual({ a: 1 })
        expect(navigations).toEqual([])
    })

    it('a bulk action calls the endpoint once per selected row, and asks for a selection first', async () => {
        fetchExternalJson.mockResolvedValue({})
        const el = await mount([{ id: 'archive', restAction: {
            source: { url: '/api/${state.id}/archive' }, forEachSelectedRow: true, successMessage: 'Archived',
        } }])
        run(el, 'archive')
        expect(toasts[0].variant).toBe('error')
        expect(fetchExternalJson).not.toHaveBeenCalled()

        toasts.length = 0
        el.state = { crud_selected_items: [{ id: 1 }, { id: 2 }] }
        run(el, 'archive')
        await flush()
        expect(fetchExternalJson.mock.calls.map(([s, resolve]) => resolve(s.url))).toEqual(['/api/1/archive', '/api/2/archive'])
        expect(toasts.map(t => t.text)).toEqual(['Archived'])
    })
})

describe('a save settles the unsaved changes', () => {
    const cleansAfter = async (action: Record<string, unknown>) => {
        fetchExternalJson.mockResolvedValue({})
        const el = await mount([action], { name: 'typed' })
        const cleans: unknown[] = []
        el.addEventListener('clean', (e) => cleans.push((e as CustomEvent).detail))
        run(el, action.id as string)
        await flush()
        return cleans
    }
    const source = { url: '/api/x', method: 'PUT' }
    it('one that validated the form, or moves on, leaves nothing unsaved', async () => {
        expect(await cleansAfter({ id: 'save', validationRequired: true, restAction: { source } })).toHaveLength(1)
        expect(await cleansAfter({ id: 'send', restAction: { source, successRoute: 'loans' } })).toHaveLength(1)
    })
    it('an upload beside a half-edited form does not', async () => {
        expect(await cleansAfter({ id: 'upload', restAction: { source } })).toHaveLength(0)
    })
})

describe('a proxied @RestAction', () => {
    it('goes through the server reserved action and merges what it answers', async () => {
        const el = await mount([
            { id: 'send', restAction: { source: { url: '/x', proxy: true }, resultPath: 'r', successMessage: 'Done' } },
            { id: '__restfetch__' },
        ])
        run(el, 'send')
        expect(fetchExternalJson).not.toHaveBeenCalled()
        expect(sent[0].detail).toMatchObject({ actionId: '__restfetch__', parameters: { _sourceKind: 'action', _sourceId: 'send' } })
        sent[0].detail.callback({ appData: { _restfetch: { r: { total: 3 } } } })
        expect(el.state.total).toBe(3)
        expect(toasts.map(t => t.text)).toEqual(['Done'])
    })

    it('an upstream failure is reported with its status and nothing is merged', async () => {
        const el = await mount([
            { id: '__restdata__', restAction: { source: { url: '/x', proxy: true }, resultPath: 'r', successMessage: 'Done' } },
            { id: '__restfetch__' },
        ])
        run(el, '__restdata__')
        expect(sent[0].detail.parameters._sourceKind).toBe('data')
        sent[0].detail.callback({ appData: { _restfetchError: { status: 401 } } })
        expect(toasts).toEqual([expect.objectContaining({ variant: 'error', text: 'Request failed (HTTP 401)' })])
        expect(el.state.total).toBeUndefined()
    })

    it('a bulk proxied action loops on the server in one round trip', async () => {
        const el = await mount([
            { id: 'archive', restAction: { source: { url: '/x', proxy: true }, forEachSelectedRow: true, successMessage: 'Archived' } },
            { id: '__restfetch__' },
        ], { crud_selected_items: [{ id: 1 }, { id: 2 }] })
        run(el, 'archive')
        expect(sent).toHaveLength(1)
        expect(sent[0].detail.parameters).toMatchObject({ _forEachSelectedRow: true, _sourceId: 'archive' })
        sent[0].detail.callback({ appData: {} })
        expect(toasts.map(t => t.text)).toEqual(['Archived'])
    })
})

describe('W-1: a REST write is guarded like a server action', () => {
    const press = (el: HTMLElement, actionId: string, button: Element) =>
        (el as any).manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId, _originElement: button } }))

    it('direct: a double press sends one request, the pressed control is busy until it answers', async () => {
        let answer: (v: unknown) => void = () => {}
        fetchExternalJson.mockImplementation(() => new Promise(r => { answer = r }))
        const el = await mount([{ id: 'save', restAction: { source: { url: '/people', method: 'POST' }, successMessage: 'Saved' } }])
        const button = document.createElement('vaadin-button')
        el.renderRoot.appendChild(button)
        press(el, 'save', button)
        press(el, 'save', button)
        expect(fetchExternalJson).toHaveBeenCalledTimes(1)
        expect(button.hasAttribute('data-mateu-pending')).toBe(true)
        answer({})
        await flush()
        expect(button.hasAttribute('data-mateu-pending')).toBe(false)
        expect(toasts.map(t => t.text)).toEqual(['Saved'])
        press(el, 'save', button)
        expect(fetchExternalJson).toHaveBeenCalledTimes(2)
    })

    it('a failed write gives its slot back', async () => {
        fetchExternalJson.mockRejectedValueOnce(new Error('down'))
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const el = await mount([{ id: 'save', restAction: { source: { url: '/people', method: 'POST' } } }])
        run(el, 'save')
        await flush()
        fetchExternalJson.mockResolvedValue({})
        run(el, 'save')
        expect(fetchExternalJson).toHaveBeenCalledTimes(2)
    })

    it('proxied: one __restfetch__ for a double press, not background (the page shows it), the slot back on its answer', async () => {
        const el = await mount([
            { id: 'send', restAction: { source: { url: '/x', proxy: true }, successMessage: 'Done' } },
            { id: '__restfetch__' },
        ])
        run(el, 'send')
        run(el, 'send')
        expect(sent).toHaveLength(1)
        expect(sent[0].detail.background).toBe(false)
        sent[0].detail.callback({ appData: { _restfetch: {} } })
        run(el, 'send')
        expect(sent).toHaveLength(2)
    })

    it('two different REST writes of a component do not block each other; a read is never exclusive', async () => {
        const el = await mount([
            { id: 'a', restAction: { source: { url: '/x', proxy: true } } },
            { id: 'b', restAction: { source: { url: '/y', proxy: true } } },
            { id: '__restdata__', restAction: { source: { url: '/z' }, resultPath: '' } },
            { id: '__restfetch__' },
        ])
        fetchExternalJson.mockImplementation(() => new Promise(() => {}))
        run(el, 'a'); run(el, 'b')
        expect(sent).toHaveLength(2)
        run(el, '__restdata__'); run(el, '__restdata__')
        expect(fetchExternalJson).toHaveBeenCalledTimes(2)
    })
})

describe('rules that touch the rendered DOM', () => {
    const rule = (over: Record<string, unknown>) => ({
        filter: 'true', fieldName: 'f', fieldAttribute: RuleFieldAttribute.none, value: undefined,
        expression: undefined, result: RuleResult.Continue, actionId: '', ...over,
    })

    it('set attributes, disable/enable, classes and styles on the element with the field id', async () => {
        const el = await mount([])
        const target = document.createElement('input')
        target.id = 'f'
        el.renderRoot.appendChild(target)
        ;(el as unknown as { component: unknown }).component = { ...el.component, rules: [
            rule({ action: RuleAction.SetAttributeValue, fieldAttribute: 'placeholder', expression: "'Type ' + state.kind" }),
            rule({ action: RuleAction.SetAttributeValue, fieldAttribute: 'disabled', value: true }),
            rule({ action: RuleAction.SetCssClass, value: 'warn' }),
            rule({ action: RuleAction.SetStyle, expression: 'color', value: 'red' }),
        ] }
        el.state = { kind: 'name' }
        el.applyRules()
        expect(target.getAttribute('placeholder')).toBe('Type name')
        expect(target.hasAttribute('disabled')).toBe(true)
        expect(target.className).toBe('warn')
        expect(target.style.getPropertyValue('color')).toBe('red')

        ;(el as unknown as { component: unknown }).component = { ...el.component, rules: [rule({ action: RuleAction.SetAttributeValue, fieldAttribute: 'disabled', value: false })] }
        el.applyRules()
        expect(target.hasAttribute('disabled')).toBe(false)
    })
})

describe('a proxied call of a catalogue source, with a platform interceptor (offline sync)', () => {
    beforeEach(async () => {
        const { setRestSourceCatalogue } = await import('@infra/http/restSourceCatalogue.ts')
        setRestSourceCatalogue([{ name: 'part-update', source: { url: '/parts/${state.id}', method: 'PUT', proxy: true } } as any])
    })
    afterEach(async () => {
        const { registerRestSourceInterceptor } = await import('@infra/http/restInterceptor.ts')
        const { setRestSourceCatalogue } = await import('@infra/http/restSourceCatalogue.ts')
        registerRestSourceInterceptor(null)
        setRestSourceCatalogue([])
    })

    it('is answered by the interceptor, never reaching the server', async () => {
        const { registerRestSourceInterceptor } = await import('@infra/http/restInterceptor.ts')
        const calls: any[] = []
        registerRestSourceInterceptor(async (call) => { calls.push(call); return { r: { name: 'Saved here' } } })
        const el = await mount([
            { id: 'save', restAction: { source: { ref: 'part-update' }, resultPath: 'r', successMessage: 'Saved' } },
            { id: '__restfetch__' },
        ], { id: 'p1', name: 'x' })
        run(el, 'save')
        await flush()
        expect(sent).toHaveLength(0)
        expect(calls[0]).toMatchObject({ ref: 'part-update', method: 'PUT', proxied: true, state: { id: 'p1' }, template: { url: '/parts/${state.id}' } })
        expect(el.state.name).toBe('Saved here')
        expect(toasts.map(t => t.text)).toEqual(['Saved'])
    })

    it('goes to the server when the interceptor calls online, a refusal toasted with what the service said', async () => {
        const { registerRestSourceInterceptor } = await import('@infra/http/restInterceptor.ts')
        registerRestSourceInterceptor((_call, online) => online())
        const el = await mount([
            { id: 'save', restAction: { source: { ref: 'part-update' }, successMessage: 'Saved' } },
            { id: '__restfetch__' },
        ], { id: 'p1' })
        run(el, 'save')
        expect(sent[0].detail.parameters).toMatchObject({ _sourceKind: 'action', _sourceId: 'save' })
        sent[0].detail.callback({ appData: { _restfetchError: { status: 422, detail: 'Name taken' } } })
        await flush()
        expect(toasts).toEqual([expect.objectContaining({ variant: 'error', text: 'Name taken' })])
    })

    it('a bulk call goes row after row, each through the interceptor', async () => {
        const { registerRestSourceInterceptor } = await import('@infra/http/restInterceptor.ts')
        const states: unknown[] = []
        registerRestSourceInterceptor((call, online) => { states.push(call.state['id']); return online() })
        const el = await mount([
            { id: 'archive', restAction: { source: { ref: 'part-update' }, forEachSelectedRow: true, successMessage: 'Archived' } },
            { id: '__restfetch__' },
        ], { crud_selected_items: [{ id: 1 }, { id: 2 }] })
        run(el, 'archive')
        await flush()
        expect(sent).toHaveLength(1)
        expect(sent[0].detail.parameters).toMatchObject({ id: 1 })
        sent[0].detail.callback({ appData: { _restfetch: {} } })
        await flush()
        expect(sent).toHaveLength(2)
        expect(sent[1].detail.parameters).toMatchObject({ id: 2 })
        sent[1].detail.callback({ appData: { _restfetch: {} } })
        await flush()
        expect(states).toEqual([1, 2])
        expect(toasts.map(t => t.text)).toEqual(['Archived'])
    })
})
