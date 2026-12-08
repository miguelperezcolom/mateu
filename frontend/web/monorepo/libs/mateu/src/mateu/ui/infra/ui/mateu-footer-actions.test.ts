// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { footerButtonsOf, type MateuFooterActions } from './mateu-footer-actions'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import type Component from '@mateu/shared/apiClients/dtos/Component'

import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'

class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))
afterEach(() => { document.body.innerHTML = '' })

const button = (label: string, actionId: string, extra: Record<string, unknown> = {}) =>
    ({ type: ComponentType.ClientSide, id: actionId, children: [], metadata: { type: 'Button', label, actionId, ...extra } }) as unknown as Component
const row = (...children: Component[]) =>
    ({ type: ComponentType.ClientSide, id: 'f', children, metadata: { type: 'HorizontalLayout' } }) as unknown as Component

describe('a dialog or drawer footer', () => {
    it('is an action bar only when it is a row of two or more buttons', () => {
        expect(footerButtonsOf(row(button('A', 'a'), button('B', 'b')))?.length).toBe(2)
        expect(footerButtonsOf(row(button('A', 'a')))).toBeNull()
        expect(footerButtonsOf(row(button('A', 'a'), { type: ComponentType.ClientSide, id: 't', children: [], metadata: { type: 'Text' } } as unknown as Component))).toBeNull()
        expect(footerButtonsOf(button('A', 'a'))).toBeNull()
        expect(footerButtonsOf(undefined)).toBeNull()
    })

    it('puts what does not fit into "More" (the primary keeps its place) and runs it from there', async () => {
        const el = document.createElement('mateu-footer-actions') as MateuFooterActions
        el.buttons = footerButtonsOf(row(button('Reject', 'reject'), button('Note', 'note', { confirm: 'Sure?' }),
            button('Approve', 'approve', { buttonStyle: 'primary' })))!
        document.body.append(el)
        await el.updateComplete
        ;(el as any).fit.capacity = 2
        el.requestUpdate()
        await el.updateComplete
        const menu = el.shadowRoot!.querySelector('mateu-action-menu') as HTMLElement & { spec: any; updateComplete: Promise<unknown> }
        expect(menu.spec.items.map((n: any) => n.actionId)).toEqual(['reject', 'note'])
        const seen: any[] = []
        el.addEventListener('action-requested', e => seen.push((e as CustomEvent).detail))
        menu.spec.pick(menu.spec.items[1], true, menu)
        expect(seen).toEqual([{ actionId: 'note', parameters: undefined, _confirmed: true }])
    })
})
