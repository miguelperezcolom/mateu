// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import './mateu-table-crud'
import type { MateuTableCrud } from './mateu-table-crud'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'
import { GRID_LAYOUTS_STORAGE_KEY, gridLayoutScope, readGridLayout } from '../gridLayoutStore'

/**
 * User-switchable result views: a listing that offers `gridLayouts` draws a view switcher; the
 * user's choice re-draws the SAME rows (no request), is remembered per listing, and is what a saved
 * view keeps and gives back.
 */
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

const col = (id: string, over: Record<string, unknown> = {}) => ({ id: 'col-' + id, type: 'ClientSide', metadata: { type: 'GridColumn', id, label: id.toUpperCase(), dataType: 'string', ...over } })

const crud = (over: Record<string, unknown> = {}) => ({
    id: 'products', type: 'ClientSide', children: [],
    metadata: {
        type: ComponentMetadataType.Crud, title: 'Products', pageSize: 10, filters: [], toolbar: [],
        columns: [col('name', { identifier: true }), col('category')],
        gridLayout: 'list', gridLayouts: ['list', 'cards', 'masterDetail'],
        ...over,
    },
})

const rows = [{ name: 'Desk', category: 'Furniture' }, { name: 'Lamp', category: 'Lighting' }]

const mount = async (component: unknown) => {
    const el = document.createElement('mateu-table-crud') as MateuTableCrud & Record<string, any>
    el.id = 'products'
    el.component = component as never
    el.state = {}
    el.appState = {}
    el.appData = {}
    el.data = { products: { page: { pageNumber: 0, pageSize: 10, totalElements: rows.length, content: rows } } }
    el.baseUrl = ''
    const actions: string[] = []
    el.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail.actionId))
    el.addEventListener('search-requested', () => actions.push('search'))
    document.body.appendChild(el)
    await el.updateComplete
    return { el, actions, root: (el.shadowRoot ?? el) as ParentNode }
}

afterEach(() => { document.body.innerHTML = ''; localStorage.clear() })

describe('mateu-table-crud user-switchable result views', () => {
    it('draws an accessible view switcher with the offered layouts, the default pressed', async () => {
        const { root } = await mount(crud())
        const group = root.querySelector('[role="group"].mateu-grid-layout-switcher') as HTMLElement
        expect(group).not.toBeNull()
        expect(group.getAttribute('aria-label')).toBe('View as')
        const buttons = Array.from(group.querySelectorAll('button'))
        expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual(['List', 'Cards', 'Master / detail'])
        expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false'])
        expect(root.querySelectorAll('.m-item')).toHaveLength(2)
    })

    it('switching re-draws the same rows client-side and remembers the choice per listing', async () => {
        const { el, root, actions } = await mount(crud())
        ;(root.querySelector('button[data-grid-layout="cards"]') as HTMLElement).click()
        await el.updateComplete
        expect(root.querySelectorAll('.crud-card')).toHaveLength(2)
        expect(root.querySelector('button[data-grid-layout="cards"]')!.getAttribute('aria-pressed')).toBe('true')
        expect(actions).toEqual([])
        expect(readGridLayout(gridLayoutScope('products'))).toBe('cards')
    })

    it('a remembered choice is drawn on the next visit; one no longer offered falls back to the default', async () => {
        localStorage.setItem(GRID_LAYOUTS_STORAGE_KEY, JSON.stringify({ [gridLayoutScope('products')]: 'cards' }))
        const first = await mount(crud())
        expect(first.root.querySelectorAll('.crud-card')).toHaveLength(2)
        document.body.innerHTML = ''
        localStorage.setItem(GRID_LAYOUTS_STORAGE_KEY, JSON.stringify({ [gridLayoutScope('products')]: 'table' }))
        const second = await mount(crud())
        expect(second.root.querySelectorAll('.m-item')).toHaveLength(2)
    })

    it('choosing the default again forgets the choice', async () => {
        const { el, root } = await mount(crud())
        ;(root.querySelector('button[data-grid-layout="cards"]') as HTMLElement).click()
        await el.updateComplete
        ;(root.querySelector('button[data-grid-layout="list"]') as HTMLElement).click()
        await el.updateComplete
        expect(readGridLayout(gridLayoutScope('products'))).toBeUndefined()
    })

    it('a saved view asks for the chosen layout and gives it back', async () => {
        const { el, root } = await mount(crud())
        ;(root.querySelector('button[data-grid-layout="masterDetail"]') as HTMLElement).click()
        await el.updateComplete
        const snapshot: { active?: string, default?: string } = {}
        el.dispatchEvent(new CustomEvent('grid-layout-snapshot', { detail: snapshot, bubbles: true, composed: true }))
        expect(snapshot).toEqual({ active: 'masterDetail', default: 'list' })
        el.dispatchEvent(new CustomEvent('grid-layout-apply', { detail: { gridLayout: 'cards' }, bubbles: true, composed: true }))
        await el.updateComplete
        expect(root.querySelectorAll('.crud-card')).toHaveLength(2)
        // a view saved without one: the listing's default
        el.dispatchEvent(new CustomEvent('grid-layout-apply', { detail: {}, bubbles: true, composed: true }))
        await el.updateComplete
        expect(root.querySelectorAll('.m-item')).toHaveLength(2)
    })

    it('no switcher when fewer than two layouts are offered', async () => {
        const { root } = await mount(crud({ gridLayouts: ['list', 'tree'] }))
        expect(root.querySelector('.mateu-grid-layout-switcher')).toBeNull()
        expect(root.querySelectorAll('.m-item')).toHaveLength(2)
    })
})
