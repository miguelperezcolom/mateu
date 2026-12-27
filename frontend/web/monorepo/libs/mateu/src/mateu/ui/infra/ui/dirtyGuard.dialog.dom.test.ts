// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { dirtyGuard } from './dirtyGuard'

describe('unsaved changes are asked about in Mateu\'s own dialog', () => {
    let confirmMock: MockInstance<(message?: string) => boolean>
    beforeEach(() => { confirmMock = vi.spyOn(window, 'confirm') })
    afterEach(() => { vi.restoreAllMocks(); dirtyGuard.markClean(); document.body.innerHTML = '' })

    const question = () => document.querySelector('[role="alertdialog"]')
    const press = (which: 'accept' | 'deny') => (document.querySelector('.mateu-confirm-' + which) as HTMLButtonElement).click()

    it('leaving runs the same step again, with nothing unsaved any more', () => {
        dirtyGuard.markDirty()
        const went = vi.fn()
        const step = () => { if (dirtyGuard.confirmLeave(step)) went() }
        step()
        expect(confirmMock).not.toHaveBeenCalled()
        expect(question()!.textContent).toContain(dirtyGuard.message)
        expect(went).not.toHaveBeenCalled()
        press('accept')
        expect(went).toHaveBeenCalledTimes(1)
        expect(dirtyGuard.dirty).toBe(false)
        expect(question()).toBeNull()
    })

    it('staying (the button, Escape) keeps the changes and runs nothing', () => {
        dirtyGuard.markDirty()
        const again = vi.fn(), stayed = vi.fn()
        expect(dirtyGuard.confirmLeave(again, stayed)).toBe(false)
        press('deny')
        expect(dirtyGuard.confirmLeave(again, stayed)).toBe(false)
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        expect(question()).toBeNull()
        expect(stayed).toHaveBeenCalledTimes(2)
        expect(again).not.toHaveBeenCalled()
        expect(dirtyGuard.dirty).toBe(true)
    })

    it('asks one thing at a time: a second way out while it is asking stays', () => {
        dirtyGuard.markDirty()
        const first = vi.fn(), second = vi.fn(), stayed = vi.fn()
        dirtyGuard.confirmLeave(first)
        expect(dirtyGuard.confirmLeave(second, stayed)).toBe(false)
        expect(stayed).toHaveBeenCalledTimes(1)
        expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1)
        press('accept')
        expect(first).toHaveBeenCalledTimes(1)
        expect(second).not.toHaveBeenCalled()
    })

    it('mayLeave waits for the answer', async () => {
        await expect(dirtyGuard.mayLeave()).resolves.toBe(true)
        dirtyGuard.markDirty()
        const stay = dirtyGuard.mayLeave()
        press('deny')
        await expect(stay).resolves.toBe(false)
        const leave = dirtyGuard.mayLeave()
        press('accept')
        await expect(leave).resolves.toBe(true)
    })
})
