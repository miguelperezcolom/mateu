// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-action-menu'
import type { MateuActionMenu } from './mateu-action-menu'
import type { ActionNode } from './actionTree'

afterEach(() => { document.body.innerHTML = '' })

const tree: ActionNode[] = [
    { label: 'Edit', actionId: 'edit' },
    { label: 'Csv', actionId: 'csv', section: 'Export' },
    { label: 'Pdf', actionId: 'pdf', section: 'Export', enabledWhen: 'selectionCount > 0', disabledReason: 'Select one row' },
    { label: 'Print', separatorBefore: true, children: [{ label: 'Label', actionId: 'label' }, { label: 'Sheet', actionId: 'sheet' }] },
]

const mount = async (picked: string[]) => {
    const el = document.createElement('mateu-action-menu') as MateuActionMenu
    el.spec = { label: 'More', trigger: 'more', items: tree, scope: { selection: [] }, pick: n => picked.push(n.actionId!) }
    document.body.append(el)
    await el.updateComplete
    return el
}
const root = (el: MateuActionMenu) => el.shadowRoot!
const key = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true }))

describe('the neutral action menu (a WAI-ARIA menu button)', () => {
    it('opens on the keyboard and draws sections, separators, a disabled item with its reason and a submenu', async () => {
        const el = await mount([])
        const trigger = root(el).querySelector('button.trigger')!
        expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
        key(trigger, 'ArrowDown')
        await el.updateComplete
        await el.updateComplete
        expect(trigger.getAttribute('aria-expanded')).toBe('true')
        const menu = root(el).querySelector('[role="menu"]')!
        expect([...menu.children].map(c => c.getAttribute('role') === 'menuitem' ? 'item:' + c.textContent!.trim()
            : c.localName === 'hr' ? 'sep' : 'heading:' + c.textContent)).toEqual(
            ['item:Edit', 'sep', 'heading:Export', 'item:Csv', 'item:Pdf', 'sep', 'item:Print›'])
        const pdf = root(el).querySelector('[data-action-id="pdf"]')!
        expect(pdf.getAttribute('aria-disabled')).toBe('true')
        expect(pdf.getAttribute('aria-description')).toBe('Select one row')
        expect(root(el).activeElement?.textContent).toBe('Edit')
    })

    it('arrows move, a letter jumps, → opens a submenu, ← closes it, Enter runs, Escape gives the focus back', async () => {
        const picked: string[] = []
        const el = await mount(picked)
        key(root(el).querySelector('button.trigger')!, 'Enter')
        await el.updateComplete
        await el.updateComplete
        const menu = root(el).querySelector('[role="menu"]')!
        key(menu, 'ArrowDown')
        expect(root(el).activeElement?.textContent).toBe('Csv')
        key(menu, 'p')
        expect(root(el).activeElement?.textContent).toBe('Pdf')
        key(root(el).activeElement!, 'Enter') // disabled: nothing runs
        expect(picked).toEqual([])
        key(menu, 'p')
        const print = root(el).activeElement as HTMLElement
        expect(print.textContent).toContain('Print')
        key(menu, 'ArrowRight')
        await el.updateComplete
        await el.updateComplete
        expect(print.getAttribute('aria-expanded')).toBe('true')
        expect(root(el).activeElement?.textContent).toBe('Label')
        key(menu, 'ArrowLeft')
        await el.updateComplete
        expect(root(el).activeElement).toBe(print)
        key(menu, 'ArrowRight')
        await el.updateComplete
        await el.updateComplete
        key(menu, 'ArrowDown')
        key(root(el).activeElement!, 'Enter')
        expect(picked).toEqual(['sheet'])
        await el.updateComplete
        expect(root(el).querySelector('[role="menu"]')).toBeNull()
        expect(root(el).activeElement).toBe(root(el).querySelector('button.trigger'))
        key(root(el).querySelector('button.trigger')!, 'ArrowUp')
        await el.updateComplete
        await el.updateComplete
        expect(root(el).activeElement?.textContent).toContain('Print')
        key(root(el).querySelector('[role="menu"]')!, 'Escape')
        await el.updateComplete
        expect(root(el).querySelector('[role="menu"]')).toBeNull()
        expect(root(el).activeElement).toBe(root(el).querySelector('button.trigger'))
    })
})
