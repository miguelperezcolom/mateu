// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import './mateu-app'
import { NARROW_SHELL_QUERY, type MateuApp } from './mateu-app'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { AppVariant } from '@mateu/shared/apiClients/dtos/componentmetadata/AppVariant'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'
import { RuleAction } from '@mateu/shared/apiClients/dtos/componentmetadata/RuleAction'
import { configureRunJs, resetRunJs } from './runJs'

/**
 * mateu-app + appRenderer: the app shell. Each variant draws its chrome from the same metadata;
 * these pin what every variant must do (title, menu entries, no javascript: links), the theme
 * toggle (persisted, but never failing on blocked storage), the server-chosen language, and the
 * menu-leaf rules (RunJS stays behind its opt-in).
 */
class TestRenderer extends BasicComponentRenderer {}

beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

const app = (over: Record<string, unknown> = {}) => ({
    id: 'app', type: 'ClientSide', children: [],
    metadata: {
        type: ComponentMetadataType.App,
        title: 'Back office',
        variant: AppVariant.MENU_ON_TOP,
        route: '',
        homeRoute: '/orders',
        menu: [
            { label: 'Orders', path: '/orders', destination: { route: '/orders' } },
            { label: 'Customers', path: '/customers', destination: { route: '/customers' } },
        ],
        ...over,
    },
})

const mount = async (component: unknown) => {
    const el = document.createElement('mateu-app') as MateuApp
    el.component = component as never
    el.baseUrl = ''
    el.state = {}
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    return el
}

afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('lang')
    document.documentElement.removeAttribute('theme')
    resetRunJs()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

const text = (el: MateuApp) => el.shadowRoot!.textContent ?? ''

describe('the app shell variants', () => {
    for (const variant of [AppVariant.MENU_ON_TOP, AppVariant.HAMBURGER_MENU, AppVariant.MENU_ON_LEFT,
        AppVariant.TABS, AppVariant.TILES, AppVariant.RAIL, AppVariant.HAMBURGER_SECTIONS]) {
        it(`${variant} renders, with a main landmark and no javascript: links`, async () => {
            const el = await mount(app({ variant }))
            const root = el.shadowRoot!
            expect(root.innerHTML.length).toBeGreaterThan(0)
            expect(root.querySelectorAll('a[href^="javascript:"]')).toHaveLength(0)
            expect(root.querySelector('[role="main"], main')).not.toBeNull()
        })
    }

    it('shows the title and the menu entries', async () => {
        const el = await mount(app({ variant: AppVariant.MENU_ON_TOP }))
        const all = text(el) + JSON.stringify(Array.from(el.shadowRoot!.querySelectorAll('*')).map((n) => (n as { items?: unknown }).items).filter(Boolean))
        expect(all).toContain('Back office')
        expect(all).toContain('Orders')
        expect(all).toContain('Customers')
    })

    it('RAIL items are a navigation of buttons operable from the keyboard', async () => {
        // they were bare <div>s with a click handler: a RAIL shell could not be used without a mouse
        const el = await mount(app({ variant: AppVariant.RAIL }))
        const nav = el.shadowRoot!.querySelector('nav.nav-rail')
        expect(nav?.getAttribute('aria-label')).toBe('Back office')
        const items = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('.rail-item'))
        expect(items.map((i) => [i.getAttribute('role'), i.tabIndex])).toEqual([['button', 0], ['button', 0]])
        const picked = vi.fn()
        el.selectRoute = picked
        await el.updateComplete
        el.shadowRoot!.querySelectorAll<HTMLElement>('.rail-item')[1]
            .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
        expect(picked).toHaveBeenCalledTimes(1)
    })

    it('⌘K: the palette input owns the focus as soon as it opens — no key typed after ⌘K is lost', async () => {
        const el = await mount(app({ variant: AppVariant.MENU_ON_TOP }))
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))
        await el.updateComplete
        expect(el.shadowRoot!.activeElement).toBe(el.shadowRoot!.querySelector('.cmd-input'))
    })

    it('the title goes to the root of the app\'s own mount, not of the server', async () => {
        const el = await mount(app({ variant: AppVariant.MENU_ON_TOP }))
        el.baseUrl = '/back-office'
        const push = vi.spyOn(window.history, 'pushState')
        el.goHome()
        expect(push).toHaveBeenCalledWith(null, '', '/back-office')
    })

    it('the brand that goes home is a button, not a javascript: link', async () => {
        const el = await mount(app({ variant: AppVariant.MENU_ON_TOP, logo: '/logo.svg' }))
        const brand = el.shadowRoot!.querySelector('.mateu-app-brand')
        expect(brand?.tagName).toBe('BUTTON')
        expect(brand?.getAttribute('type')).toBe('button')
        const title = el.shadowRoot!.querySelector('.mateu-app-band-title')
        expect(title?.tagName).toBe('BUTTON')
        expect(title?.getAttribute('type')).toBe('button')
    })

    it('MENU_ON_TOP draws no empty band above the menu when there is neither a logo nor a widget', async () => {
        const bare = await mount(app({ variant: AppVariant.MENU_ON_TOP }))
        expect(bare.shadowRoot!.querySelector('.mateu-app-band1')).toBeNull()
        expect(bare.shadowRoot!.querySelector('.mateu-app-band2')).not.toBeNull()
        const withSwitch = await mount(app({ variant: AppVariant.MENU_ON_TOP, themeToggle: true }))
        expect(withSwitch.shadowRoot!.querySelector('.mateu-app-band1')).toBeNull()
        expect(withSwitch.shadowRoot!.querySelector('.mateu-app-band2 .mateu-theme-toggle')).not.toBeNull()
        const withLogo = await mount(app({ variant: AppVariant.MENU_ON_TOP, themeToggle: true, logo: '/l.svg' }))
        expect(withLogo.shadowRoot!.querySelector('.mateu-app-band1 .mateu-theme-toggle')).not.toBeNull()
    })
})

describe('the page language', () => {
    it("is the server's when the app shell carries one", async () => {
        await mount(app({ locale: 'es-ES' }))
        expect(document.documentElement.lang).toBe('es-ES')
    })

    it("is left to the browser when it carries none", async () => {
        document.documentElement.lang = 'en-GB'
        await mount(app())
        expect(document.documentElement.lang).toBe('en-GB')
    })
})

describe('the theme toggle', () => {
    it('flips the theme and remembers it', async () => {
        const store = new Map<string, string>()
        vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
        const el = await mount(app({ themeToggle: true }))
        el.isDark = false
        el.toggleTheme()
        expect(document.documentElement.getAttribute('theme')).toBe('dark')
        expect(store.get('mateu-theme')).toBe('dark')
        el.toggleTheme()
        expect(store.get('mateu-theme')).toBe('light')
    })

    it('still works when storage is blocked', async () => {
        const boom = () => { throw new Error('SecurityError') }
        vi.stubGlobal('localStorage', { getItem: boom, setItem: boom, removeItem: boom })
        const el = await mount(app({ themeToggle: true }))
        el.isDark = false
        expect(() => el.toggleTheme()).not.toThrow()
        expect(document.documentElement.getAttribute('theme')).toBe('dark')
    })
})

describe('menu-leaf rules', () => {
    it('RunAction leaves dispatch the action; RunJS leaves only run when enabled', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const el = await mount(app())
        const ran: string[] = []
        // the app's own action goes on the app-level rail (the header actions' one), not to the
        // on-screen component, which does not advertise it
        el.runAppAction = (actionId: string) => { ran.push(actionId) }
        el.runAction = () => { throw new Error('a menu rule must not go to the on-screen component') }
        const w = window as unknown as { __menuRan?: boolean }
        el.runMenuRules([
            { action: RuleAction.RunAction, actionId: 'refresh' },
            { action: RuleAction.RunJS, value: 'window.__menuRan = true' },
        ] as never)
        expect(ran).toEqual(['refresh'])
        expect(w.__menuRan).toBeUndefined()
        configureRunJs(true)
        el.runMenuRules([{ action: RuleAction.RunJS, value: 'window.__menuRan = true' }] as never)
        expect(w.__menuRan).toBe(true)
        delete w.__menuRan
    })
})

describe('MENU_ON_LEFT on a narrow viewport (NARROW_LEFT_MENU)', () => {
    const left = () => app({
        variant: AppVariant.MENU_ON_LEFT,
        menu: [{ label: 'Orders', path: '/orders', destination: { route: '/orders' }, route: '/orders' }],
    })
    const shell = (el: MateuApp) => el.shadowRoot!.querySelector('.mateu-left-shell')!
    const toggle = (el: MateuApp) => el.shadowRoot!.querySelector<HTMLButtonElement>('.mateu-left-menu-toggle')!

    it('the overlay menu starts closed; the toggle opens it with the focus on its first entry', async () => {
        const el = await mount(left())
        expect(shell(el).classList.contains('left-menu-open')).toBe(false)
        expect(toggle(el).getAttribute('aria-expanded')).toBe('false')
        expect(toggle(el).getAttribute('aria-controls')).toBe('mateu-left-menu')
        toggle(el).click()
        await el.updateComplete
        await el.updateComplete
        expect(shell(el).classList.contains('left-menu-open')).toBe(true)
        expect(toggle(el).getAttribute('aria-expanded')).toBe('true')
        expect(el.shadowRoot!.activeElement?.closest('#mateu-left-menu')).not.toBeNull()
    })

    it('Escape closes it and gives the focus back to the toggle', async () => {
        const el = await mount(left())
        // jsdom applies the stylesheet's wide-viewport rules (the ☰ is display: none there)
        el.shadowRoot!.querySelector<HTMLElement>('.mateu-left-menu-bar')!.style.display = 'flex'
        toggle(el).style.display = 'inline-flex'
        await el.openLeftMenu()
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        await el.updateComplete
        await new Promise(r => setTimeout(r, 0))
        expect(shell(el).classList.contains('left-menu-open')).toBe(false)
        expect(el.shadowRoot!.activeElement).toBe(toggle(el))
    })

    it('a navigation from the menu closes it', async () => {
        const el = await mount(left())
        await el.openLeftMenu()
        el.shadowRoot!.querySelector<HTMLButtonElement>('.left-menu-item')!.click()
        await el.updateComplete
        expect(el.leftMenuOpen).toBe(false)
        expect(shell(el).classList.contains('left-menu-open')).toBe(false)
    })

    it('the closed menu is hidden under the overlay breakpoint (styles)', () => {
        const css = (customElements.get('mateu-app') as unknown as { styles: { cssText: string } | { cssText: string }[] }).styles
        const text = (Array.isArray(css) ? css : [css]).map(s => s.cssText).join('\n')
        expect(text).toMatch(/@media \(max-width: 800px\), \(max-height: 600px\)[\s\S]*\.mateu-left-shell > \.mateu-app-left-menu \{ display: none;/)
    })
})

describe('MENU_ON_LEFT header (search, widgets and the user menu over the content)', () => {
    const left = (extra: Record<string, unknown> = {}) => app({
        variant: AppVariant.MENU_ON_LEFT,
        title: 'Lumen Ops',
        menu: [{ label: 'Orders', path: '/orders', destination: { route: '/orders' }, route: '/orders' }],
        ...extra,
    })
    const header = (el: MateuApp) => el.shadowRoot!.querySelector<HTMLElement>('.mateu-left-header')!

    it('is drawn over the content, not inside the menu, with the widgets in it', async () => {
        const el = await mount(left({ themeToggle: true, user: { name: 'Ana Ruiz', email: 'ana@example.com' } }))
        expect(header(el)).not.toBeNull()
        expect(header(el).closest('#mateu-left-menu')).toBeNull()
        expect(header(el).parentElement!.classList.contains('mateu-left-main')).toBe(true)
        expect(header(el).querySelector('.mateu-theme-toggle')).not.toBeNull()
        expect(header(el).querySelector('mateu-user-menu')).not.toBeNull()
        // nothing trails the last menu entry any more
        expect(el.shadowRoot!.querySelector('#mateu-left-menu .mateu-theme-toggle')).toBeNull()
    })

    it('its search opens the ⌘K palette', async () => {
        const el = await mount(left())
        const search = header(el).querySelector<HTMLButtonElement>('.mateu-palette-button')!
        expect(search).not.toBeNull()
        expect(search.getAttribute('aria-keyshortcuts')).toMatch(/^(Meta|Control)\+K$/)
        search.click()
        await el.updateComplete
        expect(el.commandPaletteOpen).toBe(true)
        expect(el.shadowRoot!.querySelector('.cmd-palette')).not.toBeNull()
    })

    it('has no search when the command center owns ⌘K', async () => {
        const el = await mount(left({ commandCenterEnabled: true }))
        expect(header(el).querySelector('.mateu-palette-button')).toBeNull()
    })
})

describe('every side-menu shell on a narrow viewport (NARROW_LEFT_MENU)', () => {
    let narrow = true
    let onChange: Array<() => void> = []
    const original = window.matchMedia
    beforeEach(() => {
        narrow = true
        onChange = []
        window.matchMedia = ((query: string) => ({
            media: query,
            get matches() { return query === NARROW_SHELL_QUERY && narrow },
            addEventListener: (_: string, listener: () => void) => { onChange.push(listener) },
            removeEventListener: (_: string, listener: () => void) => { onChange = onChange.filter(l => l !== listener) },
        })) as never
    })
    afterEach(() => { window.matchMedia = original })

    const leaf = { label: 'Orders', path: '/orders', destination: { route: '/orders' }, route: '/orders' }
    const shellOf = (variant: AppVariant, over = {}) => mount(app({ variant, menu: [leaf], ...over }))
    const toggle = (el: MateuApp) => el.shadowRoot!.querySelector<HTMLButtonElement>('.mateu-left-menu-toggle')!
    const menu = (el: MateuApp) => el.shadowRoot!.querySelector<HTMLElement>('#mateu-left-menu')!

    for (const [variant, entry] of [
        [AppVariant.HAMBURGER_MENU, '.side-nav-link'],
        [AppVariant.MENU_ON_LEFT, '.left-menu-item'],
        [AppVariant.RAIL, '.rail-item'],
    ] as [AppVariant, string][]) {
        it(`${variant}: starts closed, the toggle opens it, a navigation closes it`, async () => {
            const el = await shellOf(variant)
            expect(el.leftMenuOpen).toBe(false)
            expect(toggle(el).getAttribute('aria-expanded')).toBe('false')
            expect(toggle(el).getAttribute('aria-controls')).toBe(menu(el).id)
            toggle(el).click()
            await el.updateComplete
            await el.updateComplete
            expect(toggle(el).getAttribute('aria-expanded')).toBe('true')
            expect(menu(el).closest('.left-menu-open')).not.toBeNull()
            menu(el).querySelector<HTMLElement>(entry)!.click()
            await el.updateComplete
            expect(menu(el).closest('.left-menu-open')).toBeNull()
            expect(toggle(el).getAttribute('aria-expanded')).toBe('false')
        })

        it(`${variant}: the backdrop closes it, and so does the window growing wide`, async () => {
            const el = await shellOf(variant)
            await el.openLeftMenu()
            el.shadowRoot!.querySelector<HTMLElement>('.mateu-left-menu-backdrop')!.click()
            expect(el.leftMenuOpen).toBe(false)
            await el.openLeftMenu()
            narrow = false
            onChange.forEach(listener => listener())
            expect(el.leftMenuOpen).toBe(false)
        })
    }

    it('HAMBURGER_MENU: the drawer the user folded on a wide viewport is still folded after a phone-width visit', async () => {
        narrow = false
        const el = await shellOf(AppVariant.HAMBURGER_MENU)
        const layout = el.shadowRoot!.querySelector('.m-app-layout')!
        expect(layout.classList.contains('drawer-open')).toBe(true)
        toggle(el).click()
        await el.updateComplete
        expect(layout.classList.contains('drawer-open')).toBe(false)
        narrow = true
        onChange.forEach(listener => listener())
        await el.openLeftMenu()
        el.closeLeftMenu()
        narrow = false
        onChange.forEach(listener => listener())
        await el.updateComplete
        expect(layout.classList.contains('drawer-open')).toBe(false)
    })

    it('HAMBURGER_MENU: the opened menu gives the focus to an entry, not to its search box', async () => {
        const el = await shellOf(AppVariant.HAMBURGER_MENU, { totalMenuOptions: 12 })
        await el.openLeftMenu()
        expect(el.shadowRoot!.activeElement?.classList.contains('side-nav-link')).toBe(true)
    })

    it('HAMBURGER_MENU: the drawer is an overlay, hidden until opened, under the breakpoint (styles)', () => {
        const css = (customElements.get('mateu-app') as unknown as { styles: { cssText: string } | { cssText: string }[] }).styles
        const text = (Array.isArray(css) ? css : [css]).map(s => s.cssText).join('\n')
        const media = text.slice(text.indexOf(`@media ${NARROW_SHELL_QUERY}`))
        expect(media).toMatch(/\.m-app-layout > \.app-body > \.app-drawer,[\s\S]*?\{ display: none; position: fixed;/)
    })
})
