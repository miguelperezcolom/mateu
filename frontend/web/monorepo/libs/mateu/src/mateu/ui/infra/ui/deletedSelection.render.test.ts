// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

// jsdom has no ResizeObserver; the page header observes itself to fit its toolbar
if (!(globalThis as any).ResizeObserver) {
    (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
}

import './mateu-component'
import './mateu-table-crud'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { SELECTION_CHANGED_EVENT } from './selectionGate'

/**
 * A bulk action whose answer brings the rows left (a delete in Python): the component around the
 * list keeps the ticked rows it sent, the list drops the ones that are gone. The component handed
 * them back on every render, the list dropped them again, and the page hung.
 */
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

// a loop never gives the test its turn back, so it is cut here
const ENOUGH = 20
let changes = 0
const count = (e: Event) => { if (++changes > ENOUGH) e.stopImmediatePropagation() }
beforeAll(() => window.addEventListener(SELECTION_CHANGED_EVENT, count, true))
afterAll(() => window.removeEventListener(SELECTION_CHANGED_EVENT, count, true))
afterEach(() => { document.body.innerHTML = ''; changes = 0 })

const rows = [{ id: '6', name: 'Six', _rowNumber: 0 }, { id: '7', name: 'Seven', _rowNumber: 1 }, { id: '8', name: 'Eight', _rowNumber: 2 }]
const answer = (content: unknown[]) => ({ crud: { page: { pageNumber: 0, pageSize: 10, totalElements: content.length, content } } })
const list = {
    id: 'crud', type: ComponentType.ClientSide, children: [],
    metadata: {
        type: ComponentMetadataType.Crud, title: 'Rooms', pageSize: 10, filters: [], toolbar: [],
        columns: [{ id: 'col-name', type: ComponentType.ClientSide, metadata: { type: 'GridColumn', id: 'name', label: 'Name', dataType: 'string' } }],
    },
}

const settle = () => new Promise(resolve => setTimeout(resolve, 20))

const mountRooms = async () => {
    const el = document.createElement('mateu-component') as HTMLElement & Record<string, any>
    el.id = 'rooms'
    el.route = '/rooms'
    el.consumedRoute = '_empty'
    el.component = { id: 'rooms', type: ComponentType.ServerSide, serverSideType: 'x.Rooms', route: '/rooms', children: [list], actions: [{ id: 'delete' }], triggers: [] }
    el.state = {}
    el.data = answer(rows)
    document.body.appendChild(el)
    await settle()
    return { el, crud: el.shadowRoot!.querySelector('mateu-table-crud') as HTMLElement & Record<string, any> }
}

/** Ticks rows, presses the button and brings the answer: the rows still there, numbered again. */
const bulk = async (el: Record<string, any>, ticked: typeof rows, left: typeof rows) => {
    el.manageActionRequestedEvent(new CustomEvent('action-requested', { detail: { actionId: 'delete', parameters: { crud_selected_items: ticked } }, bubbles: true, composed: true }))
    await settle()
    el.data = answer(left.map((row, i) => ({ ...row, _rowNumber: i })))
    await settle()
}

describe('the ticked rows after a bulk action that brings the rows left', () => {
    it.each([
        ['one row', [rows[0]], [rows[1], rows[2]]],
        ['two rows', [rows[0], rows[1]], [rows[2]]],
        ['every row', rows, []],
    ])('%s deleted: the list settles with nothing ticked', async (_, ticked, left) => {
        const { el, crud } = await mountRooms()
        await bulk(el, ticked, left)
        expect(changes).toBeLessThan(ENOUGH)
        expect(crud.state.crud_selected_items).toEqual([])
        expect(el.state.crud_selected_items).toEqual([])
    })

    it('a row still there stays ticked, as the row of the new answer', async () => {
        const { el, crud } = await mountRooms()
        await bulk(el, [rows[0], rows[1]], [rows[1], rows[2]])
        expect(changes).toBeLessThan(ENOUGH)
        expect(crud.state.crud_selected_items).toEqual([{ id: '7', name: 'Seven', _rowNumber: 0 }])
        expect(el.state.crud_selected_items).toEqual([{ id: '7', name: 'Seven', _rowNumber: 0 }])
    })
})
