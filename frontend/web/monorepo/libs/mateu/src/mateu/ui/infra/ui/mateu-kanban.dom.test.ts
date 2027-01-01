// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-kanban'
import type { MateuKanban } from './mateu-kanban'

const columns = [
    { id: 'todo', title: 'To do', cards: [{ id: 't1', title: 'Write' }, { id: 't2', title: 'Review' }] },
    { id: 'done', title: 'Done', cards: [] },
]

const mount = async (props: Partial<MateuKanban>) => {
    const el = document.createElement('mateu-kanban') as MateuKanban
    Object.assign(el, props)
    document.body.appendChild(el)
    await el.updateComplete
    return el
}

const titlesOf = (el: MateuKanban) =>
    [...el.shadowRoot!.querySelectorAll('.column')].map(c => [...c.querySelectorAll('.card-title')].map(t => t.textContent))

afterEach(() => { document.body.innerHTML = '' })

describe('mateu-kanban', () => {
    it('a board without a move action stays as it was: no drag, no Move menu', async () => {
        const el = await mount({ columns })
        expect(el.shadowRoot!.querySelector('.card')!.getAttribute('draggable')).toBe('false')
        expect(el.shadowRoot!.querySelector('.move')).toBeNull()
    })

    it('a column with a limit says how many of how many, and when it goes past it', async () => {
        const el = await mount({ columns: [{ ...columns[0], limit: 1 }, { ...columns[1], limit: 3 }, { id: 'x', title: 'Free', cards: [] }] })
        const counts = [...el.shadowRoot!.querySelectorAll('.count')]
        expect(counts.map(c => [c.textContent, c.classList.contains('over')])).toEqual([['2/1', true], ['0/3', false], ['0', false]])
    })

    it('moves a card from the keyboard menu at once and sends where it went', async () => {
        const el = await mount({ columns, moveActionId: 'moveTask' })
        const sent: any[] = []
        el.addEventListener('action-requested', (e: Event) => sent.push((e as CustomEvent).detail))
        expect(el.shadowRoot!.querySelector('.card')!.getAttribute('draggable')).toBe('true')
        ;(el.shadowRoot!.querySelector('[data-move-for="t1"]') as HTMLElement).click()
        await el.updateComplete
        const items = [...el.shadowRoot!.querySelectorAll('.menu [role=menuitem]')].map(b => b.textContent)
        expect(items).toEqual(['Move down', 'Move to Done'])
        ;(el.shadowRoot!.querySelectorAll('.menu [role=menuitem]')[1] as HTMLElement).click()
        await el.updateComplete
        expect(titlesOf(el)).toEqual([['Review'], ['Write']])
        expect(sent).toHaveLength(1)
        expect(sent[0].actionId).toBe('moveTask')
        expect(sent[0].parameters).toEqual({ _cardId: 't1', _fromColumnId: 'todo', _toColumnId: 'done', _toIndex: 0 })
    })

    it('keeps the keyboard on the moved card after a pick from its menu', async () => {
        const el = await mount({ columns, moveActionId: 'moveTask' })
        ;(el.shadowRoot!.querySelector('[data-move-for="t1"]') as HTMLElement).click()
        await el.updateComplete
        ;(el.shadowRoot!.querySelectorAll('.menu [role=menuitem]')[1] as HTMLElement).click()
        await el.updateComplete
        await el.updateComplete
        expect((el.shadowRoot!.activeElement as HTMLElement | null)?.getAttribute('data-move-for')).toBe('t1')
    })

    it('never writes a colour that is not one into a style', async () => {
        const el = await mount({ columns: [{ id: 'c', title: 'C', color: 'red;background:url(x)', cards: [{ id: 'k', title: 'K', color: 'tomato' }] }] })
        expect(el.shadowRoot!.querySelector('.column')!.getAttribute('style')).toBe('')
        expect(el.shadowRoot!.querySelector('.card')!.getAttribute('style')).toContain('--mateu-kanban-card-accent: tomato')
        expect(el.shadowRoot!.querySelectorAll('.card-title .dot[aria-hidden=true]').length).toBe(1)
    })

    it('puts the card back when the move action fails', async () => {
        const el = await mount({ columns, moveActionId: 'moveTask' })
        let settled: ((ok: boolean) => void) | undefined
        el.addEventListener('action-requested', (e: Event) => { settled = (e as CustomEvent).detail.settled })
        el.commit({ cardId: 't2', fromColumnId: 'todo', toColumnId: 'todo', toIndex: 0 })
        await el.updateComplete
        expect(titlesOf(el)).toEqual([['Review', 'Write'], []])
        settled!(false)
        await el.updateComplete
        expect(titlesOf(el)).toEqual([['Write', 'Review'], []])
    })

    it('a move the SERVER refused (an error answer) puts the card back; another action failing does not', async () => {
        if (!customElements.get('mateu-component')) customElements.define('mateu-component', class extends HTMLElement {})
        const host = document.createElement('mateu-component')
        document.body.appendChild(host)
        const root = host.attachShadow({ mode: 'open' })
        const el = document.createElement('mateu-kanban') as MateuKanban
        Object.assign(el, { columns, moveActionId: 'moveTask' })
        root.appendChild(el)
        await el.updateComplete
        const failed = (actionId: string) => root.dispatchEvent(new CustomEvent('backend-call-failed', {
            detail: { actionId }, bubbles: true, composed: true,
        }))
        el.commit({ cardId: 't2', fromColumnId: 'todo', toColumnId: 'todo', toIndex: 0 })
        await el.updateComplete
        failed('save')
        await el.updateComplete
        expect(titlesOf(el)).toEqual([['Review', 'Write'], []])
        failed('moveTask')
        await el.updateComplete
        expect(titlesOf(el)).toEqual([['Write', 'Review'], []])
    })

    it('says "moved to" to a screen reader only once the server took the move', async () => {
        const said: string[] = []
        const watch = new MutationObserver(() => {
            for (const region of document.querySelectorAll('[aria-live]')) if (region.textContent) said.push(region.textContent)
        })
        watch.observe(document.body, { childList: true, subtree: true, characterData: true })
        const el = await mount({ columns, moveActionId: 'moveTask' })
        let settled: ((ok: boolean) => void) | undefined
        el.addEventListener('action-requested', (e: Event) => { settled = (e as CustomEvent).detail.settled })
        const wait = () => new Promise(resolve => setTimeout(resolve, 200))
        el.commit({ cardId: 't1', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
        await wait()
        expect(said.some(text => text.includes('moved to'))).toBe(false)
        settled!(true)
        await wait()
        expect(said.some(text => text.includes('Write moved to Done'))).toBe(true)
        watch.disconnect()
    })

    it('a server re-render replaces the moved board with its own', async () => {
        const el = await mount({ columns, moveActionId: 'moveTask' })
        el.commit({ cardId: 't1', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
        await el.updateComplete
        el.columns = [{ id: 'todo', title: 'To do', cards: [] }, { id: 'done', title: 'Done', cards: [{ id: 't1', title: 'Write (saved)' }] }]
        await el.updateComplete
        expect(titlesOf(el)).toEqual([[], ['Write (saved)']])
    })

    it('a live board draws its cards from the source and reads it again after a move', async () => {
        let status = 'todo'
        const fetchMock = vi.fn(async () => ({
            ok: true, status: 200,
            text: async () => JSON.stringify({ content: [{ id: 9, title: 'Varnish', status }] }),
        }))
        vi.stubGlobal('fetch', fetchMock)
        try {
            const el = await mount({
                columns: [{ id: 'todo', title: 'To do' }, { id: 'done', title: 'Done' }],
                rowsSource: { url: 'https://api.example.com/tasks', itemsPath: 'content' } as any,
                card: { title: '${row.title}' },
                moveActionId: 'moveTask',
            })
            await vi.waitFor(() => expect(titlesOf(el)).toEqual([['Varnish'], []]))
            let detail: any
            el.addEventListener('action-requested', (e: Event) => { detail = (e as CustomEvent).detail })
            el.commit({ cardId: '9', fromColumnId: 'todo', toColumnId: 'done', toIndex: 0 })
            // the item travels with the move: a PUT needs the whole record
            expect(detail.parameters).toMatchObject({ id: 9, title: 'Varnish', _toColumnId: 'done' })
            status = 'done'
            detail.settled(true)
            await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
            await vi.waitFor(() => expect(titlesOf(el)).toEqual([[], ['Varnish']]))
        } finally {
            vi.unstubAllGlobals()
        }
    })
})
