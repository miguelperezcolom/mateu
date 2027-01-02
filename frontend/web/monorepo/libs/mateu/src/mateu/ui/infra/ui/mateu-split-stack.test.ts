// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import './mateu-split-stack'
import type { MateuSplitStack } from './mateu-split-stack'

let measure: (width: number) => void
vi.stubGlobal('ResizeObserver', class {
    constructor(callback: (entries: unknown[]) => void) {
        measure = width => callback([{ contentRect: { width } }])
    }
    observe() {}
    disconnect() {}
})

const at = async (width: number) => {
    document.body.innerHTML = '<div id="page"><mateu-split-stack><div data-split-list-pane><button>Row</button></div><div slot="detail">Record</div></mateu-split-stack></div>'
    const stack = document.querySelector('mateu-split-stack') as MateuSplitStack
    await stack.updateComplete
    measure(width)
    await stack.updateComplete
    const back = () => stack.shadowRoot!.querySelector('button')
    const open = async (record: boolean) => { stack.record = record; await stack.updateComplete }
    return { stack, back, open, page: document.getElementById('page')! }
}

describe('the list and the record of a @SplitCrud', () => {

    it('are side by side where there is room, with no way back', async () => {
        const { stack, back, open } = await at(1200)
        await open(true)
        expect(stack.hasAttribute('narrow')).toBe(false)
        expect(back()).toBeNull()
    })

    it('are one at a time on a phone: the record has a button back to the list', async () => {
        const { stack, back, open } = await at(390)
        expect(stack.hasAttribute('narrow')).toBe(true)
        expect(back()).toBeNull()
        await open(true)
        expect(stack.hasAttribute('record')).toBe(true)
        const asked = vi.fn()
        stack.addEventListener('split-back', asked)
        back()!.click()
        expect(asked).toHaveBeenCalled()
        await open(false)
        expect(stack.hasAttribute('record')).toBe(false)
        expect(back()).toBeNull()
    })

    it('goes back to the place of the list where it was', async () => {
        const { stack, open, page } = await at(390)
        page.scrollTop = 900
        stack.querySelector('button')!.click()
        await open(true)
        expect(page.scrollTop).toBe(0)
        await open(false)
        expect(page.scrollTop).toBe(900)
    })
})
