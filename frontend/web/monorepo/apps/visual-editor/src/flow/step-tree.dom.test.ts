// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

beforeAll(async () => { await import('./step-tree') })
afterEach(() => { document.body.innerHTML = '' })

const FLOW = () => [
    { type: 'RunAction', actionId: 'store', onSuccess: [{ type: 'Emit', event: 'saved' }, { type: 'MarkClean', when: 'state.ok' }] },
    { type: 'Notify', event: 'kept' },
    { type: 'MarkDirty' },
]

async function tree(steps: unknown[] = FLOW()) {
    const el = document.createElement('step-tree') as any
    el.steps = steps
    const edits: any[][] = []
    el.addEventListener('steps-changed', (e: CustomEvent) => { edits.push(e.detail.steps); setTimeout(() => (el.steps = e.detail.steps), 5) }) // the editors answer in an update of their own
    document.body.appendChild(el)
    const settle = async () => { await el.updateComplete; await new Promise((r) => setTimeout(r, 8)); await el.updateComplete }
    await settle()
    const root = el.shadowRoot as ShadowRoot
    const row = (key: string) => root.querySelector(`.step[data-path="${key}"]`) as HTMLElement
    const focused = () => (root.activeElement as HTMLElement | null)?.dataset.path
    const press = async (key: string, more: KeyboardEventInit = {}) => {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...more })
        root.activeElement!.dispatchEvent(e)
        await settle()
        return e
    }
    return { el, root, row, focused, press, settle, edits, last: () => edits.at(-1)! as any[] }
}

describe('<step-tree>', () => {
    it('shows every step at its depth, says where it is, and one row takes the Tab', async () => {
        const { root, row } = await tree()
        expect([...root.querySelectorAll('.step')].map((r) => r.getAttribute('aria-level'))).toEqual(['1', '2', '2', '1', '1'])
        expect(row('0.onSuccess.1').getAttribute('aria-label')).toBe('Step 1.2, on success of step 1: MarkClean, only when state.ok')
        expect(root.querySelectorAll('.step[tabindex="0"]')).toHaveLength(1)
        expect(row('1').textContent).toContain('kept as written')
        expect(row('1').querySelector('ve-select')).toBeNull()
    })

    it('walks, folds and opens with the arrows', async () => {
        const { row, focused, press, root } = await tree()
        row('0').focus()
        await press('ArrowDown')
        expect(focused()).toBe('0.onSuccess.0')
        await press('ArrowLeft')
        expect(focused()).toBe('0')
        await press('ArrowLeft')
        expect(row('0').getAttribute('aria-expanded')).toBe('false')
        expect(root.querySelectorAll('.step')).toHaveLength(3)
        await press('ArrowDown')
        expect(focused()).toBe('1')
        await press('Home')
        await press('ArrowRight')
        expect(row('0').getAttribute('aria-expanded')).toBe('true')
        await press('End')
        expect(focused()).toBe('2')
    })

    it('moves a step in, on and out with Alt and the arrows; the focus and the announcement follow it', async () => {
        const { row, focused, press, last, root } = await tree([FLOW()[0], FLOW()[2]])
        row('1').focus()
        await press('ArrowRight', { altKey: true })
        expect(focused()).toBe('0.onSuccess.2')
        expect(last()).toHaveLength(1)
        expect(root.querySelector('.sr')!.textContent).toBe('Moved: now 3 of 3, on success of step 1.')
        await press('ArrowUp', { altKey: true })
        expect(last()[0].onSuccess.map((s: any) => s.type)).toEqual(['Emit', 'MarkDirty', 'MarkClean'])
        await press('ArrowLeft', { altKey: true })
        expect(focused()).toBe('1')
        expect(last()[1]).toEqual({ type: 'MarkDirty' })
    })

    it('adds, deletes with what is inside, and leaves undo to the editor', async () => {
        const { row, focused, press, last, edits, root } = await tree()
        row('0').focus()
        await press('Insert')
        expect(focused()).toBe('1')
        expect(last()[1]).toEqual({ type: 'Navigate' })
        await press('ArrowUp'); await press('ArrowUp'); await press('ArrowUp')
        expect(focused()).toBe('0')
        await press('Delete')
        expect(last().map((s) => s.type)).toEqual(['Navigate', 'Notify', 'MarkDirty'])
        expect(root.querySelector('.sr')!.textContent).toBe('Step removed with the 2 inside it. Undo brings them back.')
        expect(focused()).toBe('0')
        const n = edits.length
        expect((await press('z', { metaKey: true })).defaultPrevented).toBe(false)
        expect(edits).toHaveLength(n)
    })

    it('Enter goes into the fields, Escape comes back, and a field keeps its own keys', async () => {
        const { row, focused, press, edits, root } = await tree()
        row('0.onSuccess.1').focus()
        await press('Enter')
        expect(root.activeElement!.tagName).toBe('VE-SELECT')
        const when = row('0.onSuccess.1').querySelector('.when-input') as HTMLInputElement
        when.focus()
        await press('Delete'); await press('ArrowLeft', { altKey: true })
        expect(edits).toEqual([])
        await press('Escape')
        expect(focused()).toBe('0.onSuccess.1')
    })

    it('says while it is typed that no renderer would run a condition', async () => {
        const { row, settle, edits, last } = await tree()
        const when = () => row('2').querySelector('.when-input') as HTMLInputElement
        const type = async (v: string) => { when().value = v; when().dispatchEvent(new Event('input', { bubbles: true })); await settle() }
        await type('state.lines.some(l => l.x)')
        expect(when().getAttribute('aria-invalid')).toBe('true')
        expect(row('2').querySelector('.problem')!.textContent).toContain('may call only')
        expect(edits).toEqual([])
        await type('state.lines > 0')
        expect(row('2').querySelector('.problem')).toBeNull()
        when().dispatchEvent(new Event('change', { bubbles: true }))
        await settle()
        expect(last()[2]).toEqual({ type: 'MarkDirty', when: 'state.lines > 0' })
        await type('')
        when().dispatchEvent(new Event('change', { bubbles: true }))
        await settle()
        expect(last()[2]).toEqual({ type: 'MarkDirty' })
    })

    it('adds a branch, which can be emptied and only then removed', async () => {
        const { root, last, settle } = await tree([{ type: 'RunAction', actionId: 'a' }])
        const btn = (t: string) => [...root.querySelectorAll('button')].find((b) => b.textContent!.trim() === t) as HTMLButtonElement
        btn('+ on error').click()
        await settle()
        expect(last()[0].onError).toEqual([{ type: 'Navigate' }])
        const del = () => root.querySelector('[data-branch="0.onError"] .branch-head .del') as HTMLButtonElement
        expect(del()).toBeNull()
        ;(root.querySelector('.step[data-path="0.onError.0"] .del') as HTMLButtonElement).click()
        await settle()
        expect(last()[0]).toEqual({ type: 'RunAction', actionId: 'a', onError: [] })
        del().click()
        await settle()
        expect(last()[0]).toEqual({ type: 'RunAction', actionId: 'a' })
    })
})
