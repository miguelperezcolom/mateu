// P5·S0 (static VCN slice) — the expander covers the read-only record page and the app shell, so a
// YAML-authored static UI runs with NO pre-rendering. Shapes taken from the server wire of the same
// definitions (demo/demo-static-vcn/yaml served live): a `type: Form` lifts its content to children
// and keeps title/subtitle/toolbar in metadata; a FormField's authored `id` is the wire `fieldId`; a
// Button whose actionable is a RouteLink carries the route (and, with no id, gets one from its label);
// a button with neither is inert.
import { describe, expect, it } from 'vitest'
import { expandComponent, expandButton, type FluentNode } from '@infra/expander/expandComponent'
import { expandAppShell, expandDefinition } from '@infra/expander/expandDefinition'

describe('client-side expander — the record page', () => {
    const form: FluentNode = {
        type: 'Form',
        title: '${state.displayName}',
        subtitle: 'Virtual cloud network',
        toolbar: [
            { type: 'Button', actionId: 'backToList', label: 'Back', actionable: { type: 'RouteLink', route: 'vcns' } },
            { type: 'Button', label: 'Subnets', actionable: { type: 'RouteLink', route: 'vcns/${state.id}/subnets' } },
            { type: 'Button', label: 'Delete', actionId: 'delete', color: 'error' },
        ] as unknown as FluentNode,
        content: [{ type: 'FormLayout', content: [{ type: 'FormField', id: 'cidrBlock', label: 'CIDR', readOnly: true }] }],
    }

    it('lifts the content and keeps the header in metadata', () => {
        const wire = expandComponent(form) as any
        expect(wire.metadata).toMatchObject({ type: 'Form', title: '${state.displayName}', subtitle: 'Virtual cloud network' })
        expect(wire.children[0].metadata.type).toBe('FormLayout')
        const field = wire.children[0].children[0]
        expect(field.id).toBe('cidrBlock')
        expect(field.metadata).toMatchObject({ type: 'FormField', fieldId: 'cidrBlock', dataType: 'string', stereotype: 'regular', readOnly: true })
        expect(field.metadata.id).toBeUndefined()
    })

    it('maps toolbar buttons the way the server ButtonMapper does', () => {
        const [back, subnets, del] = (expandComponent(form) as any).metadata.toolbar
        expect(back).toEqual({ type: 'Button', actionId: 'backToList', label: 'Back', route: 'vcns' })
        expect(subnets).toMatchObject({ actionId: 'subnets', route: 'vcns/${state.id}/subnets' })
        expect(del).toMatchObject({ actionId: 'delete', color: 'error' })
        expect(del.route).toBeUndefined()
        // a button with no actionId and no actionable is INERT: no action id (Java's
        // YamlUidlMapperFactory.InertButton); a route button takes one from its label
        expect(expandButton({ type: 'Button', label: 'Virtual cloud networks' })).not.toHaveProperty('actionId')
        expect(expandButton({ type: 'Button', label: 'Virtual cloud networks', actionable: { type: 'RouteLink', route: 'vcns' } } as unknown as FluentNode).actionId)
            .toBe('virtualCloudNetworks')
    })

    it('a screen with no behaviour is not wrapped', () => {
        const inc = expandDefinition({ type: 'Form', content: [] }, 'x')
        expect((inc.fragments![0].component as any).type).toBe('ClientSide')
    })
})

describe('client-side expander — listings keep the load-bearing defaults', () => {
    it('pages by 10 unless told otherwise, and maps filters to wire FormFields', () => {
        const wire = expandComponent({
            type: 'Listing', rowsSource: { ref: 'vcns' } as unknown as FluentNode,
            filters: [{ type: 'FormField', id: 'lifecycleState', stereotype: 'select' }] as unknown as FluentNode,
        }) as any
        expect(wire.metadata).toMatchObject({ pageSize: 10, filtersLayout: 'auto', gridLayout: 'auto', searchOnEnter: true })
        expect(wire.metadata.filters[0]).toEqual({ type: 'FormField', fieldId: 'lifecycleState', stereotype: 'select', dataType: 'string' })
        expect((expandComponent({ type: 'Listing', pageSize: 5 }) as any).metadata.pageSize).toBe(5)
    })
})

describe('client-side expander — the app shell', () => {
    const shell = (extra: Record<string, unknown>, menu: unknown[]) =>
        (expandAppShell({ type: 'AppShell', title: 'App', ...extra, menu } as unknown as FluentNode).fragments![0].component as any).metadata
    const leaf = (route: string) => ({ type: 'RouteLink', label: route, route })

    it('resolves AUTO (or no variant) like the server, instead of shipping AUTO the renderers cannot draw', () => {
        const groups = [leaf('home'), { type: 'Menu', label: 'Sales', submenu: [leaf('orders'), leaf('customers')] }]
        expect(shell({ variant: 'AUTO' }, groups).variant).toBe('MENU_ON_TOP')
        expect(shell({}, groups).variant).toBe('MENU_ON_TOP')
        expect(shell({ variant: 'AUTO' }, [leaf('a'), leaf('b')]).variant).toBe('TABS')
        expect(shell({ variant: 'AUTO' }, [{ type: 'Menu', label: 'G', submenu: [{ type: 'Menu', label: 'N', submenu: [leaf('x')] }] }]).variant).toBe('TILES')
        const many = [...Array.from({ length: 7 }, (_, i) => leaf('r' + i)), { type: 'Menu', label: 'G', submenu: [leaf('x')] }]
        expect(shell({ variant: 'AUTO' }, many).variant).toBe('HAMBURGER_MENU')
        expect(shell({ variant: 'AUTO' }, [leaf('a'), { type: 'RemoteMenu', label: 'R' }]).variant).toBe('MENU_ON_TOP')
        expect(shell({ variant: 'HAMBURGER_MENU' }, [leaf('a')]).variant).toBe('HAMBURGER_MENU')
    })

    it("opens on the shell's own homeRoute, not merely the first menu entry", () => {
        expect(shell({ homeRoute: 'welcome' }, [leaf('home'), leaf('welcome')]).homeRoute).toBe('welcome')
        expect(shell({ homeRoute: '/welcome' }, [leaf('home')]).homeRoute).toBe('welcome')
        expect(shell({}, [leaf('home'), leaf('welcome')]).homeRoute).toBe('home')
    })

    it('turns an AppShell into the wire App with its menu and home', () => {
        const inc = expandAppShell({
            type: 'AppShell', title: 'Networking', subtitle: 'static', variant: 'MENU_ON_TOP',
            menu: [
                { type: 'RouteLink', label: 'Virtual cloud networks', route: 'vcns', icon: 'vaadin:cluster' },
                { type: 'Menu', label: 'More', submenu: [{ type: 'RouteLink', label: 'Subnets', route: 'subnets' }] },
            ] as unknown as FluentNode,
        } as FluentNode)
        const app = (inc.fragments![0].component as any).metadata
        expect(app).toMatchObject({ type: 'App', title: 'Networking', variant: 'MENU_ON_TOP', homeRoute: 'vcns', route: '' })
        expect(app.menu[0]).toMatchObject({ label: 'Virtual cloud networks', path: '/vcns', route: '/vcns', consumedRoute: '', visible: true })
        expect(app.menu[1].submenus[0]).toMatchObject({ label: 'Subnets', route: '/subnets' })
        expect(app.accentColor).toBeUndefined()
    })

    it('carries the app\'s default page width (`pageWidth:`), as the server does (3.0.22)', () => {
        const meta = (raw: string | undefined) => (expandAppShell({ type: 'AppShell', title: 'X', pageWidth: raw } as FluentNode)
            .fragments![0].component as any).metadata.pageWidth
        expect(meta('FULL_WIDTH')).toBe('fullWidth')
        expect(meta('edgeToEdge')).toBe('edgeToEdge')
        expect(meta('AUTO')).toBeUndefined()
        expect(meta(undefined)).toBeUndefined()
    })

    it('carries the brand accent (`accentColor:`), as the server does', () => {
        const app = (expandAppShell({ type: 'AppShell', title: 'X', accentColor: ' #D2232A ' } as FluentNode)
            .fragments![0].component as any).metadata
        expect(app.accentColor).toBe('#D2232A')
    })
})
