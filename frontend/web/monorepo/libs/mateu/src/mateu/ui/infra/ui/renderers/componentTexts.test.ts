// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { LitElement, render } from 'lit'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { renderClientSideComponent } from './renderClientSideComponent'
import { withInterpolatedTexts } from './componentTexts'

/**
 * `${state.x}` / `${data.x}` in the string props of the components whose renderer draws them straight
 * from the metadata: a YAML `{type: Map, position: "${state.position}"}` handed the map the template
 * itself and showed open sea.
 */
const state = { position: '39.5, 2.6', name: 'Mirador', price: '120 €', note: 'with ${state.name}' }
const data = { position: '41.4, 2.1' }
const component = (metadata: Record<string, unknown>) =>
    ({ type: 'ClientSide', id: 'c', metadata, children: [] }) as unknown as ClientSideComponent
const draw = (metadata: Record<string, unknown>) => {
    const host = document.createElement('div')
    render(renderClientSideComponent({} as LitElement, component(metadata), undefined, state, data, {}, {}, undefined), host)
    return host
}
const texts = (metadata: Record<string, unknown>) =>
    withInterpolatedTexts(component(metadata), state, data, {}, {}).metadata as any

describe('${…} in the props of the components drawn from their metadata', () => {
    it('a Map: position from the state or the data, zoom, and its markers', () => {
        const map = draw({ type: 'Map', position: '${state.position}', zoom: '13' }).querySelector('mateu-map')!
        expect(map.getAttribute('position')).toBe('39.5, 2.6')
        expect(draw({ type: 'Map', position: '${data.position}' }).querySelector('mateu-map')!
            .getAttribute('position')).toBe('41.4, 2.1')
        expect(texts({ type: 'Map', markers: [{ id: 'a', label: '${state.name}', latitude: 1 }] }).markers[0])
            .toEqual({ id: 'a', label: 'Mirador', latitude: 1 })
    })

    it('a value that holds a template is shown as it is (a single pass)', () => {
        expect(texts({ type: 'EmptyState', title: '${state.note}' }).title).toBe('with ${state.name}')
    })

    it.each([
        ['EmptyState', { title: '${state.name}' }],
        ['CalloutCard', { description: '${state.name}' }],
        ['Timeline', { items: [{ title: '${state.name}' }] }],
        ['ProgressSteps', { steps: [{ title: '${state.name}' }] }],
        ['BulletedList', { items: ['${state.name}'] }],
        ['ComparisonCard', { leftValue: '${state.name}' }],
        ['OfferCard', { title: '${state.name}', features: ['${state.name}'] }],
        ['Faq', { items: [{ answer: '${state.name}' }] }],
        ['DashboardPanel', { title: '${state.name}' }],
        ['Checklist', { items: [{ label: '${state.name}' }] }],
        ['Meter', { label: '${state.name}' }],
        ['Breadcrumbs', { currentItemText: '${state.name}' }],
        ['PricingTable', { plans: [{ price: '${state.name}' }] }],
    ])('%s', (type, props) => {
        expect(JSON.stringify(texts({ type, ...props }))).toContain('Mirador')
        expect(JSON.stringify(texts({ type, ...props }))).not.toContain('${')
    })

    it('the same component while nothing changes (elements keep their own state by identity)', () => {
        const c = component({ type: 'Map', position: '${state.position}' })
        const first = withInterpolatedTexts(c, state, data, {}, {})
        expect(withInterpolatedTexts(c, { ...state }, data, {}, {})).toBe(first)
        expect(withInterpolatedTexts(c, { ...state, position: '0, 0' }, data, {}, {})).not.toBe(first)
        const plain = component({ type: 'Map', position: '1, 2' })
        expect(withInterpolatedTexts(plain, state, data, {}, {})).toBe(plain)
    })

    it('code and markdown are not touched here', () => {
        expect(texts({ type: 'Code', code: '${state.name}' }).code).toBe('${state.name}')
    })
})

describe('a ConfirmDialog component', () => {
    it('names the page in its header and buttons', () => {
        const dialog = draw({ type: 'ConfirmDialog', header: 'Cancel ${state.name}', confirmText: 'Pay ${state.price}',
            canReject: true, rejectText: 'Keep ${state.name}' })
        expect(dialog.querySelector('h3')!.textContent).toBe('Cancel Mirador')
        expect(dialog.textContent).toContain('Pay 120 €')
        expect(dialog.textContent).toContain('Keep Mirador')
    })
})
