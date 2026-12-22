// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * "Open in a new tab" in the app shell (newTab.ts): every menu entry that goes somewhere is an
 * `<a href>` naming the place its click goes to, in every variant. A plain click stays in the app
 * (route-changed), a Ctrl/⌘/Shift/middle click is left to the browser (no route-changed: the
 * browser opens the href elsewhere).
 */

import './mateu-app'
import type { MateuApp } from './mateu-app'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { AppVariant } from '@mateu/shared/apiClients/dtos/componentmetadata/AppVariant'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'
import { RuleAction } from '@mateu/shared/apiClients/dtos/componentmetadata/RuleAction'
import { noteClickForTest, resetNewTabIntent } from './newTab'

class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

const menu = [
    { label: 'Orders', path: '/orders', route: '/orders' },
    { label: 'Customers', path: '/customers', route: '/customers' },
    { label: 'Admin', submenus: [{ label: 'Users', route: '/admin/users' }, { label: 'Roles', route: '/admin/roles' }] },
    { label: 'Refresh', rules: [{ action: RuleAction.RunAction, actionId: 'refresh' }] },
]

const app = (over: Record<string, unknown> = {}) => ({
    id: 'app', type: 'ClientSide', children: [],
    metadata: { type: ComponentMetadataType.App, title: 'Back office', variant: AppVariant.MENU_ON_TOP, route: '',
        homeRoute: '/orders', serverSideType: 'com.example.BackOffice', menu, ...over },
})

/** Mounted inside a top-level mateu-ui on the mount `/bo`, as a non-root app is. */
const mount = async (component: unknown) => {
    const ui = document.createElement('mateu-ui') as HTMLElement & { baseUrl?: string, pathPrefix?: string }
    ui.baseUrl = '/bo'
    ui.pathPrefix = '/bo'
    document.body.appendChild(ui)
    const el = document.createElement('mateu-app') as MateuApp
    el.component = component as never
    el.baseUrl = '/bo'
    el.state = {}
    el.data = {}
    ui.appendChild(el)
    await el.updateComplete
    return el
}

const $$ = (el: MateuApp, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel)) as HTMLElement[]
const byText = (el: MateuApp, sel: string, text: string) => $$(el, sel).find((n) => n.textContent?.trim() === text) as HTMLElement

let routes: string[]
const onRoute = (e: Event) => routes.push((e as CustomEvent).detail.route)
beforeEach(() => { routes = []; document.addEventListener('route-changed', onRoute) })
afterEach(() => {
    document.removeEventListener('route-changed', onRoute)
    document.body.innerHTML = ''
    resetNewTabIntent()
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
})

/** A click the way the browser sends it; jsdom does not follow a prevented-or-not href, so the default is read off the event. */
const click = (target: HTMLElement, init: MouseEventInit = {}) => {
    const ev = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, button: 0, ...init })
    target.dispatchEvent(ev)
    return ev
}

const linkBehaves = (link: HTMLElement, href: string, route: string) => {
    expect(link.tagName).toBe('A')
    expect(link.getAttribute('href')).toBe(href)
    // the accessible name is still the entry's label, and nothing interactive sits inside it
    expect(link.textContent?.trim().length).toBeGreaterThan(0)
    expect(link.querySelector('a, button, [role=button]')).toBeNull()
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
        const ev = click(link, mods)
        expect(ev.defaultPrevented).toBe(false)
    }
    expect(routes).toEqual([])
    const plain = click(link)
    expect(plain.defaultPrevented).toBe(true)
    expect(routes).toEqual([route])
}

describe('menu entries are links in every variant', () => {
    it('MENU_ON_TOP (neutral nav), its dropdown entries too', async () => {
        const el = await mount(app())
        linkBehaves(byText(el, '.menu-band .mateu-nav-item', 'Customers'), '/bo/customers', '/customers')
        routes.length = 0
        linkBehaves(byText(el, '.menu-band .mateu-nav-panel .mateu-nav-item', 'Roles'), '/bo/admin/roles', '/admin/roles')
    })

    it('a rule leaf is no link: it runs, it goes nowhere', async () => {
        const el = await mount(app())
        expect(byText(el, '.menu-band .mateu-nav-item', 'Refresh').tagName).toBe('BUTTON')
    })

    it('MENU_ON_LEFT', async () => {
        const el = await mount(app({ variant: AppVariant.MENU_ON_LEFT }))
        linkBehaves(byText(el, '.left-menu-item', 'Users'), '/bo/admin/users', '/admin/users')
    })

    it('HAMBURGER_MENU', async () => {
        const el = await mount(app({ variant: AppVariant.HAMBURGER_MENU }))
        linkBehaves(byText(el, '.side-nav-link', 'Customers'), '/bo/customers', '/customers')
    })

    it('TABS', async () => {
        const el = await mount(app({ variant: AppVariant.TABS }))
        const tab = byText(el, '.mateu-tab', 'Customers')
        expect(tab.getAttribute('role')).toBe('tab')
        linkBehaves(tab, '/bo/customers', '/customers')
    })

    it('RAIL: leaves and the sub-panel entries', async () => {
        const el = await mount(app({ variant: AppVariant.RAIL }))
        const orders = $$(el, '.rail-item')[0]
        expect(orders.getAttribute('aria-label')).toBe('Orders')
        linkBehaves(orders, '/bo/orders', '/orders')
        $$(el, '.rail-item')[2].click()
        await el.updateComplete
        routes.length = 0
        linkBehaves(byText(el, '.rail-sub-item', 'Users'), '/bo/admin/users', '/admin/users')
    })

    it('TILES: the tiles of a hub', async () => {
        const el = await mount(app({ variant: AppVariant.TILES }))
        byText(el, '.mateu-nav-item', 'Admin').click()
        await el.updateComplete
        const tile = $$(el, '.nav-tile').find((t) => t.textContent?.includes('Roles'))!
        linkBehaves(tile, '/bo/admin/roles', '/admin/roles')
    })
})

describe('an entry drawn without an anchor of its own (a renderer\'s menu bar)', () => {
    it('Ctrl/⌘-click on it opens its href in a new tab and the screen stays', async () => {
        const el = await mount(app())
        const open = vi.spyOn(window, 'open').mockReturnValue(null)
        noteClickForTest(true)
        el.itemSelected({ detail: { value: { route: '/customers', href: '/bo/customers' } } } as never)
        expect(open).toHaveBeenCalledWith('/bo/customers', '_blank', 'noopener')
        expect(routes).toEqual([])
        noteClickForTest(false)
        el.itemSelected({ detail: { value: { route: '/customers', href: '/bo/customers' } } } as never)
        expect(routes).toEqual(['/customers'])
    })
})
