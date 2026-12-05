// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

// A stand-in grid that keeps what the tree hands it (dataProvider, expandedItems) and counts
// cache clears; stand-in columns keep their cell renderer so a test can paint a cell.
vi.hoisted(() => {
    class FakeGrid extends HTMLElement {
        clears = 0
        clearCache() { this.clears++ }
        requestContentUpdate() {}
    }
    for (const tag of ['vaadin-grid-column', 'vaadin-grid-tree-column']) {
        if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {})
    }
    if (!customElements.get('vaadin-grid')) customElements.define('vaadin-grid', FakeGrid)
})

import './mateu-vaadin-tree'
import type { MateuVaadinTree } from './mateu-vaadin-tree'

type Grid = HTMLElement & { dataProvider: any, expandedItems: any[], clears: number, itemHasChildrenPath: string }
type Col = HTMLElement & { renderer: (root: HTMLElement, column: unknown, model: unknown) => void }

/**
 * The tree layout of a crud (a tree lookup dialog): every group starts expanded, leaves carry no
 * caret (vaadin-grid reads an empty `children` array as "has children"), the Select cell picks the
 * row (`action-on-row-select`), the View cell opens it, and rows arriving later reach the grid.
 */
const ROWS = [
    { id: 'eu', name: 'Europe', children: [{ id: 'es', name: 'Spain', children: [] }, { id: 'fr', name: 'France', children: [], viewable: false }] },
    { id: 'as', name: 'Asia', children: [] },
]

const mount = async (props: Partial<MateuVaadinTree> = {}) => {
    const t = document.createElement('mateu-vaadin-tree') as MateuVaadinTree
    Object.assign(t, { rows: ROWS, columns: [{ id: 'name', label: 'Zone' }, { id: 'select', label: '' }], ...props })
    const actions: any[] = []
    t.addEventListener('action-requested', (e) => actions.push((e as CustomEvent).detail))
    document.body.appendChild(t)
    await t.updateComplete
    const grid = t.shadowRoot!.querySelector('vaadin-grid') as unknown as Grid
    const fetch = (parentItem?: any) => {
        let got: any[] = []
        grid.dataProvider({ parentItem }, (items: any[]) => { got = items })
        return got
    }
    const paint = (col: Col, item: any) => {
        const root = document.createElement('div')
        col.renderer(root, col, { item })
        return root
    }
    return { t, grid, actions, fetch, paint, cols: () => Array.from(t.shadowRoot!.querySelectorAll('vaadin-grid > *')) as Col[] }
}

afterEach(() => { document.body.innerHTML = '' })

describe('mateu-vaadin-tree', () => {
    it('serves the roots, then each group\'s children; leaves have no children to expand', async () => {
        const { grid, fetch } = await mount()
        expect(grid.itemHasChildrenPath).toBe('children')
        const roots = fetch()
        expect(roots.map(r => r.name)).toEqual(['Europe', 'Asia'])
        expect(roots[1].children).toBeUndefined()
        expect(fetch(roots[0]).map(r => r.name)).toEqual(['Spain', 'France'])
        expect(fetch(roots[0])[0].children).toBeUndefined()
    })

    it('every group starts expanded; a collapse by the user sticks', async () => {
        const { t, grid } = await mount()
        expect(grid.expandedItems.map(r => r.name)).toEqual(['Europe'])
        grid.dispatchEvent(new CustomEvent('expanded-items-changed', { detail: { value: [] } }))
        await t.updateComplete
        expect(grid.expandedItems).toEqual([])
    })

    it('the first column is the tree column; Select picks the row', async () => {
        const { cols, paint, actions } = await mount()
        const [tree, select] = cols()
        expect(tree.localName).toBe('vaadin-grid-tree-column')
        expect(tree.getAttribute('header')).toBe('Zone')
        ;(paint(select, ROWS[1]).querySelector('vaadin-button') as HTMLElement).click()
        expect(actions).toEqual([{ actionId: 'action-on-row-select', parameters: { _clickedRow: ROWS[1] } }])
    })

    it('other columns are plain path columns', async () => {
        const { cols } = await mount({ columns: [{ id: 'name' }, { id: 'code', label: 'Code' }] })
        expect(cols()[1].getAttribute('path')).toBe('code')
    })

    it('a navigable tree has a View cell, except on rows flagged not viewable', async () => {
        const { cols, paint, actions } = await mount({ navigable: true })
        const view = cols().pop()!
        ;(paint(view, ROWS[1]).querySelector('vaadin-button') as HTMLElement).click()
        expect(actions).toEqual([{ actionId: 'view', parameters: ROWS[1] }])
        expect(paint(view, { viewable: false }).querySelector('vaadin-button')).toBeNull()
    })

    it('the whole row of a navigable tree opens the record — not its caret, nor its buttons', async () => {
        const { grid, actions } = await mount({ navigable: true })
        ;(grid as any).getEventContext = () => ({ item: ROWS[1] })
        grid.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(actions).toEqual([{ actionId: 'view', parameters: ROWS[1] }])
        // the caret is the tree toggle's `toggle` part; its text (slotted into the toggle) opens
        const toggle = document.createElement('vaadin-grid-tree-toggle')
        const caret = document.createElement('span')
        caret.setAttribute('part', 'toggle')
        toggle.appendChild(caret)
        grid.appendChild(toggle)
        caret.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(actions).toHaveLength(1)
        grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }))
        expect(actions).toHaveLength(2)
    })

    it('the open row is the grid\'s selected item; a headless tree has no View cell', async () => {
        const { grid, cols } = await mount({ navigable: true, idField: 'id', selectedId: 'es', columns: [{ id: 'name', label: '' }] })
        expect((grid as any).selectedItems.map((r: any) => r.id)).toEqual(['es'])
        expect(grid.classList.contains('headless')).toBe(true)
        expect(cols()).toHaveLength(1)
    })

    it('opening goes through the crud\'s open() when given; a group that does not open toggles', async () => {
        const opened: any[] = []
        const { t, grid, actions } = await mount({ navigable: true, open: (row: unknown) => opened.push(row) })
        ;(grid as any).getEventContext = () => ({ item: ROWS[1] })
        grid.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(opened).toEqual([ROWS[1]])
        expect(actions).toEqual([])
        const europe = grid.expandedItems[0]
        ;(grid as any).getEventContext = () => ({ item: { ...europe, viewable: false } })
        // a non-viewable group: not opened (the toggle works on the grid's own item identity)
        grid.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        await t.updateComplete
        expect(opened).toHaveLength(1)
    })

    it('a tree that is not navigable opens nothing on a row click', async () => {
        const { grid, actions } = await mount({ navigable: false })
        ;(grid as any).getEventContext = () => ({ item: ROWS[1] })
        grid.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))
        expect(actions).toEqual([])
    })

    it('rows arriving later make the grid refetch, and their groups expand', async () => {
        const { t, grid, fetch } = await mount({ rows: [] })
        const before = grid.clears
        t.rows = ROWS as never
        await t.updateComplete
        expect(grid.clears).toBeGreaterThan(before)
        expect(fetch().map(r => r.name)).toEqual(['Europe', 'Asia'])
        expect(grid.expandedItems.map(r => r.name)).toEqual(['Europe'])
    })

    it('the grid always knows its root size — 0 before the rows land (no "total number of items" warning)', async () => {
        const { t, grid } = await mount({ rows: [] })
        expect((grid as any).size).toBe(0)
        t.rows = ROWS as never
        await t.updateComplete
        expect((grid as any).size).toBe(2)
    })

    it('no columns: no tree column at all', async () => {
        const { cols } = await mount({ columns: [] })
        expect(cols()).toEqual([])
    })
})
