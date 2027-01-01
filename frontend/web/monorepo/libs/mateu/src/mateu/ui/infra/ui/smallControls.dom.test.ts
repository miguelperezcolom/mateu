import { afterEach, describe, expect, it, vi } from 'vitest'
import { openConfirmDialog } from './confirmDialog'
import './mateu-pagination'

const click = (el: Element, detail: number) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }))

describe('small controls', () => {
    afterEach(() => { document.body.innerHTML = '' })

    it('a question stays open on the second click of the double click that asked it', () => {
        const cancelled = vi.fn()
        openConfirmDialog({ header: 'Copy?', message: '', confirmationText: 'Yes', denialText: 'No' } as any, () => {}, undefined, cancelled)
        const backdrop = document.querySelector('[role="alertdialog"]')!.parentElement!
        click(backdrop, 2)
        expect(cancelled).not.toHaveBeenCalled()
        click(backdrop, 1)
        expect(cancelled).toHaveBeenCalledOnce()
    })

    it('offers no page size when the server answers every row whatever is asked for', async () => {
        const mount = async (pageSize: number) => {
            const pager = Object.assign(document.createElement('mateu-pagination'), { totalElements: 44, pageSize, currentPageSize: 10, pageSizeOptions: [10, 25, 50] })
            document.body.appendChild(pager)
            await (pager as any).updateComplete
            return pager.shadowRoot!.querySelector('select')
        }
        expect(await mount(44)).toBeNull()
        expect(await mount(10)).not.toBeNull()
    })
})
