// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-card-menu'
import type { MateuCardMenu } from './mateu-card-menu'

/** Card menus (`@Menu(display = cards)`): an entry with an href is a link (newTab.ts). */

afterEach(() => { document.body.innerHTML = '' })

const group = {
    text: 'Products', display: 'cards',
    children: [
        { text: 'Bookings', description: 'Make and change bookings', route: '/bookings', href: '/bo/bookings' },
        { text: 'Finance', children: [{ text: 'Invoices', route: '/invoices', href: '/bo/invoices' }] },
    ],
} as any

const click = (target: Element, init: MouseEventInit = {}) => {
    const ev = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, button: 0, ...init })
    target.dispatchEvent(ev)
    return ev
}

describe('card menu links', () => {
    it('a navigable card and a card action are anchors; a plain click selects, a Ctrl-click is the browser\'s', async () => {
        const el = document.createElement('mateu-card-menu') as MateuCardMenu
        el.item = group
        el.onSelect = vi.fn()
        document.body.appendChild(el)
        await el.updateComplete
        ;(el.shadowRoot!.querySelector('.trigger') as HTMLButtonElement).click()
        await el.updateComplete
        const card = el.shadowRoot!.querySelector('a.card') as HTMLAnchorElement
        expect(card.getAttribute('href')).toBe('/bo/bookings')
        expect(card.getAttribute('aria-label')).toBe('Bookings')
        expect(card.querySelector('a, button')).toBeNull()
        const action = el.shadowRoot!.querySelector('a.action') as HTMLAnchorElement
        expect(action.getAttribute('href')).toBe('/bo/invoices')

        expect(click(card, { ctrlKey: true }).defaultPrevented).toBe(false)
        expect(el.onSelect).not.toHaveBeenCalled()
        await el.updateComplete
        expect(el.open).toBe(false)
    })

    it('a plain click is the app\'s', async () => {
        const el = document.createElement('mateu-card-menu') as MateuCardMenu
        el.item = group
        el.onSelect = vi.fn()
        document.body.appendChild(el)
        await el.updateComplete
        ;(el.shadowRoot!.querySelector('.trigger') as HTMLButtonElement).click()
        await el.updateComplete
        const action = el.shadowRoot!.querySelector('a.action') as HTMLAnchorElement
        expect(click(action).defaultPrevented).toBe(true)
        expect(el.onSelect).toHaveBeenCalledWith(expect.objectContaining({ text: 'Invoices' }))
    })
})
