// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { restoringWhenClosed } from './datePickerAria'

describe('the page a date picker hides from screen readers', () => {
    const show = () => vi.fn()

    it('comes back when the picker was closed before its calendar opened', () => {
        const back = show()
        const picker: any = { opened: false }
        restoringWhenClosed(function () { this.__showOthers = back }).call(picker)
        expect(back).toHaveBeenCalledTimes(1)
        expect(picker.__showOthers).toBeNull()
    })

    it('stays hidden while the calendar is open: the picker brings it back when it closes', () => {
        const back = show()
        const picker: any = { opened: true }
        restoringWhenClosed(function () { this.__showOthers = back }).call(picker)
        expect(back).not.toHaveBeenCalled()
        expect(picker.__showOthers).toBe(back)
    })
})
