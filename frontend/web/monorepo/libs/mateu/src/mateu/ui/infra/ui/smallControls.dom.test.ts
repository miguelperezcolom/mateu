// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openConfirmDialog } from './confirmDialog'
import { installDecimalComma } from './decimalComma'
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

    it('writes a comma typed in a number input as the decimal dot, and leaves an integer alone', () => {
        installDecimalComma()
        const insert = vi.fn()
        Object.defineProperty(document, 'execCommand', { value: insert, configurable: true })
        document.body.innerHTML = '<input type="number"><input type="text"><vaadin-integer-field><input type="number"></vaadin-integer-field>'
        const typed = [...document.querySelectorAll('input')].map((input) =>
            !input.dispatchEvent(new InputEvent('beforeinput', { data: ',', bubbles: true, cancelable: true, composed: true })))
        expect(typed).toEqual([true, false, false])
        expect(insert.mock.calls).toEqual([['insertText', false, '.']])
    })

    it('takes 1,234 as thousands where the language groups with the comma, and as decimals where it does not', () => {
        installDecimalComma()
        const type = (text: string, lang: string) => {
            document.documentElement.lang = lang
            document.body.innerHTML = '<input type="number">'
            const input = document.querySelector('input')!
            Object.defineProperty(document, 'execCommand', { value: (_: string, __: boolean, mark: string) => { input.value += mark + '0' }, configurable: true })
            for (const key of text) {
                // jsdom keeps no "12." in a number input: the digit after the mark replaces the 0
                if (input.dispatchEvent(new InputEvent('beforeinput', { data: key, bubbles: true, cancelable: true, composed: true })))
                    input.value = input.value.endsWith('.0') ? input.value.slice(0, -1) + key : input.value + key
            }
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }))
            return input.value
        }
        expect(['12,5', '1,234', '1,234,567', '0,125'].map((text) => type(text, 'en'))).toEqual(['12.5', '1234', '1234567', '0.125'])
        expect(['12,5', '1,234'].map((text) => type(text, 'es'))).toEqual(['12.5', '1.234'])
        document.documentElement.lang = ''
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
