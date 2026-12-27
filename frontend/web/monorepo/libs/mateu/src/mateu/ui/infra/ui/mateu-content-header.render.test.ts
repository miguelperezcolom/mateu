// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

const navigated: string[] = []
vi.mock('@infra/ui/safeNavigate.ts', async (importOriginal) => {
    const original = await importOriginal<Record<string, unknown>>()
    return { ...original, safeNavigate: (url: string) => { navigated.push(url); return true } }
})

import './mateu-content-header'
import type { MateuContentHeader } from './mateu-content-header'
import { buttonTheme, neutralButtonClass } from './mateu-content-header'
import { componentRenderer, ComponentRenderer } from './renderers/ComponentRenderer'
import { BasicComponentRenderer } from './renderers/BasicComponentRenderer'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'
import { publishShellMenu } from './breadcrumbTrail'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import { leaveQuestion } from './leaveQuestion.testkit'

/**
 * The page header as a user meets it: overline, title (or its placeholder), subtitle, timestamp,
 * KPI facts, badges, breadcrumbs, peer navigation and the toolbar — what shows and what a click does.
 */
class TestRenderer extends BasicComponentRenderer {}
beforeAll(() => componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer))
afterAll(() => componentRenderer.set({} as ComponentRenderer))

type Captured = { type: string, detail: any }

const mount = async (metadata: Record<string, unknown>, extra: Record<string, unknown> = {}, parent: HTMLElement = document.body) => {
    const el = document.createElement('mateu-content-header') as MateuContentHeader & Record<string, any>
    el.metadata = { type: ComponentMetadataType.Form, ...metadata } as never
    el.state = {}
    el.data = {}
    Object.assign(el, extra)
    const events: Captured[] = []
    for (const type of ['action-requested', 'route-changed', 'navigate-to-requested']) {
        el.addEventListener(type, (e) => events.push({ type, detail: (e as CustomEvent).detail }))
    }
    parent.appendChild(el)
    await el.updateComplete
    await el.updateComplete
    const actions = () => events.filter(e => e.type === 'action-requested').map(e => e.detail)
    return { el, events, actions, root: el.shadowRoot as ShadowRoot }
}

afterEach(() => {
    document.body.innerHTML = ''
    navigated.length = 0
})

describe('the window title (final review M7)', () => {
    it("follows the page's templated title, but not a form's inside a drawer or a dialog", async () => {
        document.title = 'Page'
        await mount({ title: 'Customer ${state.name}' }, { state: { name: 'Ada' } })
        expect(document.title).toBe('Customer Ada')
        for (const host of ['mateu-drawer', 'mateu-dialog']) {
            const overlay = document.createElement(host)
            document.body.appendChild(overlay)
            await mount({ title: 'Edit ${state.name}' }, { state: { name: 'Eva' } }, overlay)
            expect(document.title, host).toBe('Customer Ada')
        }
    })
})

describe('the header text', () => {
    it('a DATA title (titleIsText: a record named by its toString) is text, never markup', async () => {
        const hostile = '<img src="//attacker.example/beacon"><a href="https://phish.example">Acme</a>'
        const { root } = await mount({ title: hostile, titleIsText: true })
        const h2 = root.querySelector('h2')!
        expect(h2.querySelector('img')).toBeNull()
        expect(h2.querySelector('a')).toBeNull()
        expect(h2.textContent).toBe(hostile)
        // a literal ${ in the record's name shows as written (the server escapes it as data)
        const { root: literal } = await mount({ title: 'Washer \\${size}', titleIsText: true })
        expect(literal.querySelector('h2')?.textContent).toBe('Washer ${size}')
    })

    it('a declared title keeps its markup', async () => {
        const { root } = await mount({ title: '<b>Declared</b>' })
        expect(root.querySelector('h2 b')?.textContent).toBe('Declared')
    })

    it('overline, title, subtitle and timestamp, interpolated against the state', async () => {
        const { root } = await mount({
            overline: 'Requisitions', title: 'Order ${state.no}', subtitle: 'for ${state.who}', timestamp: 'Last updated today',
        }, { state: { no: '42', who: 'Ana' } })
        expect(root.querySelector('.page-overline')?.textContent).toBe('Requisitions')
        expect(root.querySelector('h2')?.textContent).toBe('Order 42')
        expect(root.textContent).toContain('for Ana')
        expect(root.querySelector('.page-timestamp')?.textContent).toBe('Last updated today')
    })

    it('without a title the placeholder shows, dimmed, inside the heading', async () => {
        const { root } = await mount({ titlePlaceholder: 'New booking…' })
        expect(root.querySelector('h2 .page-title-placeholder')?.textContent).toBe('New booking…')
    })

    it('a placeholder is not shown once a title exists', async () => {
        const { root } = await mount({ title: 'Booking 7', titlePlaceholder: 'New booking…' })
        expect(root.querySelector('.page-title-placeholder')).toBeNull()
    })

    it('a nested header uses a smaller heading per level and is marked nested', async () => {
        for (const [level, tag] of [[1, 'h3'], [2, 'h4'], [3, 'h5'], [4, 'h6']] as const) {
            const { el, root } = await mount({ title: 'Inner', level })
            expect(root.querySelector(tag)?.textContent).toBe('Inner')
            expect(root.querySelector('h2')).toBeNull()
            expect(el.hasAttribute('data-nested')).toBe(true)
            document.body.innerHTML = ''
        }
    })

    it('nothing to say, nothing rendered', async () => {
        const { root } = await mount({})
        expect(root.querySelector('.form-header')).toBeNull()
    })
})

describe('facts and badges', () => {
    it('KPIs read as label/value facts beside the title; one with an action gets its button', async () => {
        const { root, actions } = await mount({
            title: 'Booking',
            kpis: [{ title: 'Nights', text: '${state.n}' }, { title: 'Balance', text: '120 €', actionId: 'pay' }],
        }, { state: { n: 3 } })
        const facts = Array.from(root.querySelectorAll('.header-fact'))
        expect(facts.map(f => f.querySelector('.header-fact-label')?.textContent)).toEqual(['Nights', 'Balance'])
        expect(facts[0].querySelector('.header-fact-value')?.textContent).toBe('3')
        ;(facts[1].querySelector('.fact-action') as HTMLButtonElement).click()
        expect(actions().at(-1)?.actionId).toBe('pay')
    })

    it('a KPI that is a date or an amount of money reads in the UI\'s locale, in both places of the header', async () => {
        document.documentElement.lang = 'es-ES'
        for (const kpisBelow of [false, true]) {
            const { root } = await mount({ title: 'T', kpisBelow, kpis: [
                { title: 'Departure', text: '${state.d}', dataType: 'date' },
                { title: 'Total', text: '${state.a.value} ${state.a.currency}', dataType: 'money', locale: '${state.a.locale}' },
                { title: 'Nights', text: '7' },
            ] }, { state: { d: '2027-05-03', a: { value: 12500.5, currency: 'EUR' } } })
            const values = [...root.querySelectorAll('.header-fact-value, .kpi-value')].map((v) => v.textContent!.replace(/\s/g, ' '))
            expect(values).toEqual(['3/5/2027', '12.500,50 €', '7'])
        }
        document.documentElement.lang = ''
    })

    it('N8: a KPI value and the timestamp are DATA: text, never markup, and a literal ${ is shown as written', async () => {
        const hostile = '<img src="//attacker.example/beacon"><a href="https://phish.example">Acme</a>'
        for (const kpisBelow of [false, true]) {
            const { root } = await mount({
                title: 'Booking', kpisBelow,
                kpis: [{ title: 'Guest', text: hostile }, { title: 'Ref', text: 'R \\${state.n}' }, { title: 'Nights', text: '${state.n}' }],
                timestamp: 'Last updated ' + hostile,
            }, { state: { n: '<b>3</b>' } })
            const values = Array.from(root.querySelectorAll(kpisBelow ? '.kpi-value' : '.header-fact-value'))
            expect(values.map(v => v.textContent)).toEqual([hostile, 'R ${state.n}', '<b>3</b>'])
            expect(root.querySelector('img, a[href^="https://phish"], b')).toBeNull()
            expect(root.querySelector('.page-timestamp')?.textContent).toBe('Last updated ' + hostile)
            document.body.innerHTML = ''
        }
    })

    it('with kpisBelow the facts sit in a row under the header and the badges beside the title', async () => {
        const { root } = await mount({
            title: 'Booking', kpisBelow: true,
            kpis: [{ title: 'Nights', text: '3' }],
            badges: [{ text: 'VIP', color: 'success' }],
        })
        expect(root.querySelector('.kpi-row .kpi-label')?.textContent).toBe('Nights')
        expect(root.querySelector('.header-fact')).toBeNull()
        expect(root.querySelector('h2')?.parentElement?.textContent).toContain('VIP')
    })

    it('badges show in their own strip under the header', async () => {
        const { root } = await mount({ title: 'Booking', badges: [{ text: 'Confirmed', color: 'SUCCESS' }, { text: '' }] })
        expect(root.textContent).toContain('Confirmed')
    })
})

describe('the toolbar', () => {
    it('back is a chevron before the title, cancel and actions are split by a divider', async () => {
        const { root, actions } = await mount({ title: 'Edit', toolbar: [
            { id: 'b', actionId: 'back', label: 'Back' },
            { id: 'c', actionId: 'cancel-edit', label: 'Cancel' },
            { id: 's', actionId: 'save', label: 'Save', buttonStyle: 'primary' },
        ] })
        const chevron = root.querySelector('.back-chevron') as HTMLButtonElement
        expect(chevron.getAttribute('aria-label')).toBe('Back')
        chevron.click()
        expect(actions().at(-1).actionId).toBe('back')
        expect(root.querySelector('.toolbar-divider')).not.toBeNull()
        ;(root.querySelector('[data-action-id="s"]') as HTMLButtonElement).click()
        expect(actions().at(-1).actionId).toBe('save')
        expect(root.querySelector('[data-action-id="s"]')!.className).toContain('primary')
    })

    it('the pressed button travels with the action, so IT shows the wait (not a page-wide veil)', async () => {
        const { root, actions } = await mount({ title: 'Edit', toolbar: [{ id: 's', actionId: 'save', label: 'Save' }] })
        const save = root.querySelector('[data-action-id="s"]') as HTMLButtonElement
        save.click()
        expect(actions().at(-1)._originElement).toBe(save)
    })

    it('a button with no id is stamped with its action id (an agent presses it by that id)', async () => {
        // a crud's Save/Cancel come with id "" and actionId create/cancel-new; stamped empty, the
        // live-session agent found no control and the press went from the wrong component
        const { root } = await mount({ title: 'New product', toolbar: [
            { id: '', actionId: 'cancel-new', label: 'Cancel' },
            { id: '', actionId: 'create', label: 'Save', buttonStyle: 'primary' },
        ] })
        expect(root.querySelector('[data-action-id="create"]')).not.toBeNull()
        expect(root.querySelector('[data-action-id="cancel-new"]')).not.toBeNull()
    })

    it('a button hidden through data is not drawn', async () => {
        const { root } = await mount({ title: 'Edit', toolbar: [{ id: 'b', actionId: 'back', label: 'Back' }, { id: 's', actionId: 'save', label: 'Save' }] },
            { data: { 'save.hidden': true, 'back.hidden': true } })
        expect(root.querySelector('[data-action-id="s"]')).toBeNull()
        expect(root.querySelector('.back-chevron')).toBeNull()
    })

    it('a button with a route asks about unsaved changes first', async () => {
        const { root, events } = await mount({ title: 'X', toolbar: [{ id: 'b', actionId: 'backToList', label: 'Back', route: 'orders' }] })
        dirtyGuard.markDirty()
        const confirm = leaveQuestion().mockReturnValue(false)
        ;(root.querySelector('[data-action-id="b"]') as HTMLButtonElement).click()
        expect(confirm).toHaveBeenCalledTimes(1)
        expect(events.find(e => e.type === 'navigate-to-requested')).toBeUndefined()
        confirm.mockReturnValue(true)
        ;(root.querySelector('[data-action-id="b"]') as HTMLButtonElement).click()
        expect(events.find(e => e.type === 'navigate-to-requested')?.detail.route).toBe('orders')
        confirm.mockRestore()
    })

    it('a button with a route navigates on the client', async () => {
        const { root, events } = await mount({ title: 'X', toolbar: [{ id: 'n', actionId: 'new', label: 'New', route: '/orders/${state.id}' }] }, { state: { id: '9' } })
        ;(root.querySelector('[data-action-id="n"]') as HTMLButtonElement).click()
        expect(events.map(e => e.type)).toEqual(['route-changed', 'navigate-to-requested'])
        expect(events[0].detail.route).toBe('/orders/9')
    })

    it('a bulk action reads the selection of the listing beside it: disabled without one, carried with one', async () => {
        const host = document.createElement('div')
        document.body.appendChild(host)
        const crud = document.createElement('mateu-table-crud') as HTMLElement & { state?: unknown }
        crud.state = { crud_selected_items: [] }
        host.appendChild(crud)
        const { el, root, actions } = await mount({ title: 'Orders', toolbar: [{ id: 'd', actionId: 'delete', label: 'Delete', rowsSelectedRequired: true }] }, {}, host)
        const button = () => root.querySelector('[data-action-id="d"]') as HTMLButtonElement
        expect(button().disabled).toBe(true)
        crud.state = { crud_selected_items: [{ id: 1 }] }
        el.requestUpdate()
        await el.updateComplete
        expect(button().disabled).toBe(false)
        button().click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'delete', parameters: { crud_selected_items: [{ id: 1 }] } })
    })

    it('noHeader: the actions still render on a row of their own, back as an ordinary button', async () => {
        const { root, actions } = await mount({ noHeader: true, toolbar: [
            { id: 'b', actionId: 'back', label: 'Back' }, { id: 's', actionId: 'save', label: 'Save' },
        ] })
        expect(root.querySelector('.no-header-row')).not.toBeNull()
        expect(root.querySelector('.back-chevron')).toBeNull()
        ;(root.querySelector('[data-action-id="b"]') as HTMLButtonElement).click()
        expect(actions().at(-1).actionId).toBe('back')
    })

    const moreMenu = async (root: ShadowRoot) => {
        const menu = root.querySelector('mateu-action-menu') as HTMLElement & { updateComplete: Promise<unknown> }
        await menu.updateComplete
        return menu
    }

    it('the "More" menu lists the buttons that did not fit (primaries keep their place) and runs them', async () => {
        const { el, root, actions } = await mount({ title: 'X', toolbar: [
            { id: 'a', actionId: 'a', label: 'Alpha' }, { id: 'b', actionId: 'b', label: 'Beta' },
            { id: 'p', actionId: 'p', label: 'Save', buttonStyle: 'primary' },
        ] })
        // two places: the primary (first, though declared last) and "More"
        ;(el as any)._fit.capacity = 2
        el.requestUpdate()
        await el.updateComplete
        expect(root.querySelector('[data-action-id="p"]')).not.toBeNull()
        expect(root.querySelector('[data-action-id="a"]')).toBeNull()
        const menu = await moreMenu(root)
        const trigger = menu.shadowRoot!.querySelector('button.trigger') as HTMLButtonElement
        expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
        expect(trigger.getAttribute('aria-expanded')).toBe('false')
        trigger.click()
        await menu.updateComplete
        const items = Array.from(menu.shadowRoot!.querySelectorAll('[role="menuitem"]')) as HTMLElement[]
        expect(items.map(i => i.textContent!.trim())).toEqual(['Alpha', 'Beta'])
        items[1].click()
        expect(actions().at(-1).actionId).toBe('b')
        await menu.updateComplete
        expect(menu.shadowRoot!.querySelector('[role="menu"]')).toBeNull()
    })

    it('a click elsewhere on the page closes the "More" menu', async () => {
        const { el, root } = await mount({ title: 'X', toolbar: [{ id: 'a', actionId: 'a', label: 'Alpha' }, { id: 'b', actionId: 'b', label: 'Beta' }] })
        ;(el as any)._fit.capacity = 1
        el.requestUpdate()
        await el.updateComplete
        const menu = await moreMenu(root)
        ;(menu.shadowRoot!.querySelector('button.trigger') as HTMLButtonElement).click()
        await menu.updateComplete
        expect(menu.shadowRoot!.querySelector('[role="menu"]')).not.toBeNull()
        document.body.click()
        await menu.updateComplete
        expect(menu.shadowRoot!.querySelector('[role="menu"]')).toBeNull()
    })

    it('enabledWhen / visibleWhen read the state; a disabled button says why; confirm asks first', async () => {
        const { el, root, actions } = await mount({ title: 'X', toolbar: [
            { id: 'i', actionId: 'invoice', label: 'Invoice', enabledWhen: "state.status == 'OPEN'", disabledReason: 'Only open orders (${state.status})' },
            { id: 'h', actionId: 'hidden', label: 'Hidden', visibleWhen: 'state.admin' },
            { id: 'd', actionId: 'drop', label: 'Drop', confirm: 'Drop ${state.name}?' },
        ] }, { state: { status: 'CLOSED', name: 'X1' } })
        const invoice = root.querySelector('[data-action-id="i"]') as HTMLButtonElement
        expect(invoice.disabled).toBe(true)
        expect(invoice.getAttribute('aria-description')).toBe('Only open orders (CLOSED)')
        expect(root.querySelector('[data-action-id="h"]')).toBeNull()
        ;(root.querySelector('[data-action-id="d"]') as HTMLButtonElement).click()
        const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement
        expect(dialog.textContent).toContain('Drop X1?')
        const before = actions().length
        ;(dialog.querySelector('.mateu-confirm-deny') as HTMLButtonElement).click()
        expect(actions().length).toBe(before)
        ;(root.querySelector('[data-action-id="d"]') as HTMLButtonElement).click()
        ;(document.querySelector('[role="alertdialog"] .mateu-confirm-accept') as HTMLButtonElement).click()
        expect(actions().at(-1)).toMatchObject({ actionId: 'drop', _confirmed: true })
        el.state = { status: 'OPEN' }
        await el.updateComplete
        expect((root.querySelector('[data-action-id="i"]') as HTMLButtonElement).disabled).toBe(false)
    })

    it('a renderer may draw the toolbar buttons with its own widgets', async () => {
        const renderer = new TestRenderer() as unknown as ComponentRenderer & Record<string, unknown>
        renderer.renderToolbarButton = ((_b: unknown, label: string) => `CUSTOM:${label}`) as never
        componentRenderer.set(renderer)
        try {
            const { root } = await mount({ title: 'X', toolbar: [{ id: 'a', actionId: 'a', label: 'Alpha' }] })
            expect(root.textContent).toContain('CUSTOM:Alpha')
        } finally {
            componentRenderer.set(new TestRenderer() as unknown as ComponentRenderer)
        }
    })
})

describe('peer navigation', () => {
    it('previous/next arrows go to the neighbour record; a side without a route is disabled', async () => {
        const { root, events } = await mount({ title: 'Employee', peerNav: { nextLabel: 'Bob', nextRoute: 'employees/${state.next}' } }, { state: { next: '3' } })
        const prev = root.querySelector('.peer-nav-prev') as HTMLButtonElement
        const next = root.querySelector('.peer-nav-next') as HTMLButtonElement
        expect(prev.disabled).toBe(true)
        expect(next.getAttribute('aria-label')).toBe('Bob')
        next.click()
        // an app route: a browser load would read a relative one against the current page's path
        expect(events.find(e => e.type === 'navigate-to-requested')?.detail.route).toBe('employees/3')
        expect(navigated).toEqual([])
    })

    it('a path of the site may be another mount: the browser loads it, the app does not try', async () => {
        const { root, events } = await mount({ title: 'Requisition', peerNav: { nextLabel: 'Welcome', nextRoute: '/arch/welcome' } })
        ;(root.querySelector('.peer-nav-next') as HTMLButtonElement).click()
        expect(navigated).toEqual(['/arch/welcome'])
        expect(events.find(e => e.type === 'navigate-to-requested')).toBeUndefined()
    })

    it('with no route on either side there are no arrows', async () => {
        const { root } = await mount({ title: 'Employee', peerNav: { prevLabel: 'A' } })
        expect(root.querySelector('.peer-nav')).toBeNull()
    })
})

describe('breadcrumbs', () => {
    it('declared crumbs: a link goes inside the app, an absolute url leaves it, the last one is the current page', async () => {
        const { root, events } = await mount({ title: 'Order', breadcrumbs: [
            { text: 'Home', link: '/home' }, { text: 'Docs', link: 'https://example.com/docs' }, { text: 'Order' },
        ] })
        const links = Array.from(root.querySelectorAll('.breadcrumb-link')) as HTMLButtonElement[]
        expect(links.map(l => l.textContent)).toEqual(['Home', 'Docs'])
        expect(root.querySelector('.breadcrumb-current')?.getAttribute('aria-current')).toBe('page')
        links[0].click()
        expect(events.find(e => e.type === 'navigate-to-requested')?.detail.route).toBe('/home')
        links[1].click()
        expect(navigated).toEqual(['https://example.com/docs'])
    })

    it('a page without declared crumbs gets the trail of the shell menu, and its links navigate like the menu', async () => {
        history.replaceState(null, '', '/sales/orders/7')
        const shell = { isConnected: true }
        const viaMenu: string[] = []
        publishShellMenu(shell, [
            { label: 'Sales', submenus: [{ label: 'Orders', route: '/sales/orders' }, { label: 'Quotes', route: '/sales/quotes' }] },
        ] as never, false, (_option, route) => viaMenu.push(route))
        try {
            const { root } = await mount({ type: ComponentMetadataType.Page, title: 'Order 7' })
            const nav = root.querySelector('.breadcrumbs-bar')
            expect(nav?.textContent).toContain('Sales')
            const link = root.querySelector('.breadcrumb-link') as HTMLButtonElement | null
            expect(link).not.toBeNull()
            link!.click()
            expect(viaMenu).toHaveLength(1)
        } finally {
            shell.isConnected = false
            history.replaceState(null, '', '/')
        }
    })
})

describe('button themes', () => {
    it('combine color, style and size; the neutral classes follow them', () => {
        expect(buttonTheme({ color: 'error', buttonStyle: 'tertiaryInline', size: 'small' } as never)).toBe('error tertiary-inline small')
        expect(buttonTheme({ color: 'normal', size: 'normal' } as never)).toBeUndefined()
        expect(neutralButtonClass({ color: 'error', buttonStyle: 'primary' } as never)).toBe('primary danger')
        expect(neutralButtonClass({ buttonStyle: 'tertiary' } as never)).toBe('tertiary')
    })
})

describe('the tone of a key figure', () => {
    it('is put on its value, and an unknown one is ignored', async () => {
        const { root } = await mount({ title: 'Booking', kpis: [
            { title: 'Sale', text: '1,992.80' }, { title: 'Pending', text: '992.80', tone: 'danger' }, { title: 'Margin', text: '22 %', tone: 'purple' },
        ] })
        const tones = [...root.querySelectorAll('.header-fact-value, .kpi-value')].map(e => e.getAttribute('data-tone'))
        expect(tones).toEqual([null, 'danger', null])
    })
})
