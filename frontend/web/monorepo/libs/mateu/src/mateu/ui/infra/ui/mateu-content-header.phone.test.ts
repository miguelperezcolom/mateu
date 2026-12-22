// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import './mateu-content-header'
import type { MateuContentHeader } from './mateu-content-header'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

/** The header of a record on a phone: the title takes a line and the actions the one below. */
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks() })

/** jsdom has no layout: a row this wide, whose side block sits under the title and fits in it. */
const layout = (rowWidth: number) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const box = (top: number, bottom: number, right: number) => ({ top, bottom, left: 0, right, width: right, height: bottom - top } as DOMRect)
    if (this.classList.contains('form-header')) return box(0, 120, rowWidth)
    if (this.classList.contains('header-title-block')) return box(0, 60, rowWidth)
    if (this.classList.contains('header-side') || this.classList.contains('actions-cluster')) return box(70, 110, rowWidth - 20)
    return box(0, 0, 0)
})

const buttons = async () => {
    const el = document.createElement('mateu-content-header') as MateuContentHeader
    el.metadata = { type: ComponentMetadataType.Form, title: 'Order 7', kpis: [{ title: 'Total', text: '10' }],
        toolbar: ['Add', 'Pay', 'Send'].map(label => ({ actionId: label.toLowerCase(), label })) } as never
    el.state = {}
    el.data = {}
    document.body.appendChild(el)
    for (let i = 0; i < 6; i++) await el.updateComplete
    return [...el.shadowRoot!.querySelectorAll('.actions-cluster > .mtb')].map(b => b.textContent!.trim())
}

describe('the actions of a record', () => {
    it('stay on the page on a phone, on their own line below the title', async () => {
        layout(358)
        expect(await buttons()).toEqual(['Add', 'Pay', 'Send'])
    })

    it('still go into the menu when a wide header has no room beside its title', async () => {
        layout(1200)
        expect(await buttons()).not.toEqual(['Add', 'Pay', 'Send'])
    })
})
