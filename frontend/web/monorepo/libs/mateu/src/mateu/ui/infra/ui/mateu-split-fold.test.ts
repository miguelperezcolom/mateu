// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-split-fold'
import type { MateuSplitFold } from './mateu-split-fold'

let measure: (width: number) => void
vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (entries: unknown[]) => void) {
        measure = width => callback([{ contentRect: { width } }])
    }
    observe() {}
    disconnect() {}
})

const at = async (width: number) => {
    document.body.innerHTML = '<mateu-split-fold label="Conversations"><div><div data-split-master><button>One</button></div><div data-split-detail></div></div></mateu-split-fold>'
    const fold = document.querySelector('mateu-split-fold') as MateuSplitFold
    await fold.updateComplete
    measure(width)
    await fold.updateComplete
    const master = fold.querySelector('[data-split-master]') as HTMLElement
    master.hidePopover = vi.fn()
    master.togglePopover = vi.fn() as never
    return { fold, master, button: () => fold.shadowRoot!.querySelector('button') }
}

describe('a split layout whose master has a name', () => {
    beforeEach(() => { vi.useRealTimers() })

    it('is two panes where there is room, with no button', async () => {
        const { master, button } = await at(1200)
        expect(button()).toBeNull()
        expect(master.hasAttribute('popover')).toBe(false)
    })

    it('folds the master behind a button with its name, and unfolds it when there is room again', async () => {
        const { fold, master, button } = await at(390)
        expect(button()!.textContent!.trim()).toBe('Conversations')
        expect(master.getAttribute('popover')).toBe('auto')
        expect(master.getAttribute('aria-label')).toBe('Conversations')
        button()!.click()
        expect(master.togglePopover).toHaveBeenCalled()
        measure(1200)
        await fold.updateComplete
        expect(master.hasAttribute('popover')).toBe(false)
        expect(master.hasAttribute('role')).toBe(false)
    })

    it('closes when something in it is chosen, not with what a field asks for', async () => {
        const { master } = await at(390)
        const ask = () => master.dispatchEvent(new CustomEvent('action-requested', { bubbles: true }))
        ask()
        expect(master.hidePopover).not.toHaveBeenCalled()
        master.querySelector('button')!.click()
        ask()
        expect(master.hidePopover).toHaveBeenCalledTimes(1)
    })

    it('says nothing of the room there is while it is hidden', async () => {
        const { fold, button } = await at(390)
        measure(0)
        await fold.updateComplete
        expect(button()).not.toBeNull()
    })
})
