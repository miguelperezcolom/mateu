// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parsePage } from '../model/pageModel'

// Dragging a row of Layers: it ends as the canvas's own `node-moved`; a press that does not travel
// stays a click that selects.

beforeAll(async () => { await import('./editor-outline') })
afterEach(() => { document.body.innerHTML = '' })

const PAGE = `type: VerticalLayout
content:
  - {type: Text, text: a}
  - type: HorizontalLayout
    content: [{type: Text, text: b}]
  - type: Listing
    toolbar: [{type: Button, label: one}, {type: Button, label: two}]
`

/** The panel with its rows laid out 20 px tall, one under the other, from y = 0. */
async function layers() {
    const el = document.createElement('editor-outline') as any
    el.doc = parsePage(PAGE)
    const events: { type: string; detail: any }[] = []
    for (const t of ['node-selected', 'node-moved', 'node-move']) el.addEventListener(t, (e: CustomEvent) => events.push({ type: t, detail: e.detail }))
    document.body.appendChild(el)
    await el.updateComplete
    const rows = [...el.shadowRoot.querySelectorAll('.row')] as HTMLElement[]
    const box = (top: number, height: number) => ({ left: 0, right: 200, width: 200, top, height, bottom: top + height }) as DOMRect
    rows.forEach((r, i) => { r.getBoundingClientRect = () => box(i * 20, 20) })
    el.shadowRoot.querySelector('.tree').getBoundingClientRect = () => box(0, 400)
    const row = (path: string) => rows.find((r) => r.dataset.path === path)!
    const middle = (path: string) => rows.indexOf(row(path)) * 20 + 10
    const press = (path: string) => row(path).dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: middle(path), bubbles: true }))
    const to = (y: number) => window.dispatchEvent(new MouseEvent('mousemove', { clientX: 10, clientY: y }))
    const release = () => window.dispatchEvent(new MouseEvent('mouseup'))
    return { el, events, row, middle, press, to, release }
}

describe('<editor-outline> dragging', () => {
    it('into a container, shown while it lasts', async () => {
        const { el, events, row, middle, press, to, release } = await layers()
        press('ve-0')
        to(middle('ve-1'))
        await el.updateComplete
        expect(row('ve-1').classList.contains('drop-inside')).toBe(true)
        expect(row('ve-0').classList.contains('dragged')).toBe(true)
        release()
        row('ve-1').click() // the click the browser sends after a drag
        await el.updateComplete
        expect(events).toEqual([{ type: 'node-moved', detail: { from: [0], to: { parentPath: [1], index: 1 } } }])
        expect(el.shadowRoot.querySelector('.drop-inside, .dragged, .drop-line')).toBeNull()
    })

    it('between two rows, with a line; after an open container is after all of it', async () => {
        const { el, events, middle, press, to, release } = await layers()
        press('ve-0')
        to(middle('ve-1') + 8)
        await el.updateComplete
        expect(el.shadowRoot.querySelector('.drop-line').style.top).toBe(middle('ve-1-0') + 10 - 1 + 'px')
        release()
        expect(events).toEqual([{ type: 'node-moved', detail: { from: [0], to: { parentPath: [], index: 2 } } }])
    })

    it('a toolbar button changes its place among its own', async () => {
        const { events, middle, press, to, release } = await layers()
        press('ve-2-toolbar.0')
        to(middle('ve-2-toolbar.1') + 8)
        release()
        expect(events).toEqual([
            { type: 'node-selected', detail: { path: [2, 'toolbar.0'] } },
            { type: 'node-move', detail: { delta: 1 } },
        ])
    })

    it('a press that does not travel is a click', async () => {
        const { events, row, middle, press, to, release } = await layers()
        press('ve-0')
        to(middle('ve-0') + 2)
        release()
        row('ve-0').click()
        expect(events).toEqual([{ type: 'node-selected', detail: { path: [0] } }])
    })
})
