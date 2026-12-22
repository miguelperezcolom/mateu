// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { html, render, type LitElement } from 'lit'
import { mapItems, onContentItemSelected, renderTopNav } from './renderMenu'
import { noteClickForTest, resetNewTabIntent } from '@infra/ui/newTab.ts'

/**
 * Vaadin menus and "open in a new tab" (newTab.ts): an entry that goes somewhere is drawn as an
 * `<a href>` inside the vaadin-menu-bar / context-menu item, so Ctrl/⌘-click, a middle click and
 * "Open link in new tab" work on it; the selection the menu bar still fires for a Ctrl-click is not
 * followed in place (the browser opened the link).
 */
afterEach(() => { document.body.innerHTML = ''; resetNewTabIntent(); vi.restoreAllMocks() })

const leaf = (label: string, extra: Record<string, unknown> = {}) =>
    ({ label, path: label.toLowerCase(), submenus: [], separator: false, ...extra })

describe('the shell\'s top navigation (vaadin-menu-bar)', () => {
    const mountNav = (items: unknown[], onSelect = vi.fn()) => {
        const host = document.createElement('div')
        document.body.appendChild(host)
        render(html`${renderTopNav(items as never, onSelect)}`, host)
        const bar = host.querySelector('vaadin-menu-bar') as HTMLElement & { items: any[] }
        return { bar, onSelect }
    }

    it('a leaf with an href is an anchor carrying its text; groups and rule leaves are left alone', () => {
        const { bar } = mountNav([
            { text: 'Orders', route: '/orders', href: '/bo/orders' },
            { text: 'Admin', children: [{ text: 'Users', route: '/admin/users', href: '/bo/admin/users' }] },
            { text: 'Refresh', rules: [{}] },
        ])
        const [orders, admin, refresh] = bar.items
        // Vaadin's own item element (a dropdown's list box only selects items) holding the link
        expect(orders.component.localName).toBe('vaadin-menu-bar-item')
        const a = orders.component.querySelector('a')
        expect(a).toBeInstanceOf(HTMLAnchorElement)
        expect(a.getAttribute('href')).toBe('/bo/orders')
        expect(a.tabIndex).toBe(-1)
        expect(a.textContent).toBe('Orders')
        // left unset: Vaadin would write it over the item's content
        expect(orders.text).toBeUndefined()
        expect(admin.component).toBeUndefined()
        expect(admin.text).toBe('Admin')
        const users = admin.children[0].component
        expect(users.localName).toBe('vaadin-menu-bar-item')
        expect(users.querySelector('a').getAttribute('href')).toBe('/bo/admin/users')
        expect(users.querySelector('a').textContent).toBe('Users')
        expect(refresh.component).toBeUndefined()
    })

    it('a Ctrl-click selection is not followed in place; a plain one is', () => {
        const { bar, onSelect } = mountNav([{ text: 'Orders', route: '/orders', href: '/bo/orders' }])
        const item = bar.items[0]
        noteClickForTest(true)
        bar.dispatchEvent(new CustomEvent('item-selected', { detail: { value: item } }))
        expect(onSelect).not.toHaveBeenCalled()
        noteClickForTest(false)
        bar.dispatchEvent(new CustomEvent('item-selected', { detail: { value: item } }))
        expect(onSelect).toHaveBeenCalledTimes(1)
    })

    it('a plain click on the anchor keeps the app\'s navigation: its default is cancelled once the click is through', () => {
        const { bar } = mountNav([{ text: 'Orders', route: '/orders', href: '/bo/orders' }])
        const a = (bar.items[0].component as HTMLElement).querySelector('a') as HTMLAnchorElement
        document.body.appendChild(a)
        let seenPrevented: boolean | undefined
        // the list box under a dropdown ignores a click whose default is already prevented
        document.body.addEventListener('click', (e) => { seenPrevented = e.defaultPrevented }, { once: true })
        const plain = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
        a.dispatchEvent(plain)
        expect(seenPrevented).toBe(false)
        expect(plain.defaultPrevented).toBe(true)
        const ctrl = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true })
        a.dispatchEvent(ctrl)
        expect(ctrl.defaultPrevented).toBe(false)
    })
})

describe('content MenuBar / ContextMenu', () => {
    it('a route leaf is an anchor; an action leaf is not', () => {
        const [home, refresh] = mapItems({} as LitElement, [
            leaf('Home', { route: '/home' }), leaf('Refresh', { actionId: 'refresh' }),
        ] as never, undefined, {}, {}, {}, {})
        const item = home.component as HTMLElement
        expect(item.localName).toBe('vaadin-context-menu-item')
        expect(item.querySelector('a')!.getAttribute('href')).toBe('/home')
        expect(item.querySelector('a')!.textContent).toBe('Home')
        expect(home.text).toBeUndefined()
        expect(refresh.component).toBeUndefined()
    })

    it('the selection of a route leaf opened by Ctrl-click is not followed in place', () => {
        const [home] = mapItems({} as LitElement, [leaf('Home', { route: '/home' })] as never, undefined, {}, {}, {}, {})
        const bar = document.createElement('vaadin-menu-bar')
        document.body.appendChild(bar)
        const routes: string[] = []
        document.body.addEventListener('route-changed', (e) => routes.push((e as CustomEvent).detail.route))
        const pick = () => {
            const e = new CustomEvent('item-selected', { detail: { value: home } })
            Object.defineProperty(e, 'currentTarget', { value: bar })
            onContentItemSelected(e)
        }
        noteClickForTest(true)
        pick()
        expect(routes).toEqual([])
        noteClickForTest(false)
        pick()
        expect(routes).toEqual(['/home'])
    })
})
