// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LitElement, render } from 'lit'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { renderDashboardLayout } from './dashboardRenderer'
import { componentRenderer, ComponentRenderer } from './ComponentRenderer'
import { BasicComponentRenderer } from './BasicComponentRenderer'

class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

/** A tile never makes a column of its own out of the page: where its span does not fit, it takes the row. */
describe('a dashboard narrower than its geometry', () => {
    const draw = (metadata: Record<string, unknown>, spans: number[]) => {
        const host = document.createElement('div')
        const children = spans.map((colSpan, i) => ({ type: 'ClientSide', id: `p${i}`, children: [], metadata: { type: 'DashboardPanel', title: `P${i}`, colSpan } }))
        render(renderDashboardLayout({} as LitElement, { type: 'ClientSide', id: 'd', slot: 'main', children, metadata: { type: 'DashboardLayout', ...metadata } } as unknown as ClientSideComponent, undefined, {}, {}, {}, {}), host)
        return host
    }

    it('gives a panel its row under the width its span needs', () => {
        const host = draw({}, [1, 2])
        expect(host.querySelector('style')!.textContent).toContain('@container (max-width: 42rem)')
        expect(host.querySelector('.mateu-dashboard')!.getAttribute('data-fit')).toBe('span-2')
        expect(host.firstElementChild!.getAttribute('slot')).toBe('main')
    })

    it('stacks a set number of columns on a phone', () => {
        const host = draw({ columns: 3 }, [1, 1, 1])
        expect(host.querySelector('style')!.textContent).toContain('@container (max-width: 30rem)')
        expect(host.querySelector('.mateu-dashboard')!.getAttribute('data-fit')).toBe('columns')
    })

    it('leaves alone one whose tiles already adapt', () => {
        const host = draw({}, [1, 1])
        expect(host.querySelector('.mateu-dashboard-container')).toBeNull()
        expect(host.querySelector('.mateu-dashboard')!.getAttribute('slot')).toBe('main')
    })
})
