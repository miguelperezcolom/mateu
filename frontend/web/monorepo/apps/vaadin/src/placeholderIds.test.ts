// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { LitElement, render } from 'lit'
import { componentRenderer } from '@infra/ui/renderers/ComponentRenderer.ts'
import { renderComponent } from '@infra/ui/renderers/renderComponent.ts'
import { VaadinComponentRenderer } from './VaadinComponentRenderer'

/**
 * A component without an id of its own comes on the wire with the shared placeholder "fieldId"
 * (Icon, Details, a Div filling an empty slot, the Texts inside them…). Written as the DOM id, every
 * such element on a page shared id="fieldId" — axe's duplicate-id. The placeholder is never a DOM id;
 * a real id still is.
 */
class Host extends LitElement { createRenderRoot() { return this } }
customElements.define('placeholder-ids-host', Host)

beforeAll(() => componentRenderer.set(new VaadinComponentRenderer()))
afterEach(() => { document.body.innerHTML = '' })

const node = (type: string, metadata: Record<string, unknown> = {}, children: unknown[] = [], id = 'fieldId') =>
    ({ type: 'ClientSide', id, metadata: { type, ...metadata }, children })

describe('the wire placeholder id "fieldId"', () => {
    it('is never written as a DOM id — a real id is', () => {
        const host = document.createElement('placeholder-ids-host') as Host
        document.body.appendChild(host)
        const tree = node('VerticalLayout', {}, [
            node('Icon', { icon: 'vaadin:user' }),
            node('Icon', { icon: 'vaadin:home' }),
            node('Details', { summary: node('Text', { text: 'Summary' }), content: node('Text', { text: 'Content', container: 'div' }), opened: true }),
            node('Details', { summary: node('Text', { text: 'Summary 2' }), content: node('Text', { text: 'Content 2' }) }),
            node('Div', {}),
            node('Div', {}),
            node('Text', { text: 'A', container: 'div' }),
            node('Text', { text: 'B', container: 'p' }),
            node('Card', { content: node('Text', { text: 'card' }) }),
            node('Button', { label: 'Go', actionId: 'go' }),
            node('Button', { label: 'Again', actionId: 'again' }),
            node('Text', { text: 'kept' }, [], 'customer-name'),
        ], 'root')
        render(renderComponent(host, tree as never, '', {}, {}, {}, {}), host)
        expect(host.textContent).toContain('Content 2')
        expect(host.querySelectorAll('[id="fieldId"]')).toHaveLength(0)
        expect(host.querySelector('#customer-name')?.textContent).toContain('kept')
    })
})
