import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { moveMenuItem, parseApp, serializeApp } from './appModel'
import { formatParams, parseParams, parseRoutes, serializeRoutes } from './routesModel'
import { parseSourcesDoc, serializeSourcesDoc } from './sourcesModel'
import { decorateForPreview, isContainer, parsePage, serializePage } from './pageModel'
import { hasPlaces, isOffered, newNode, placeInside, withFreeIds } from './placing'
import { SCHEMA } from './schemaCatalog'
import { writePreserving } from './yamlPreserve'
import { buildPlayManifest } from './playManifest'
import { applyTidy } from './tidy'
import { DECLARED_RENDERERS, declaredRenderer } from './projectSettings'
import { createScreen } from './boardEdits'
import { TEMPLATES } from './templates'

describe('an edit does not take away what the author wrote', () => {
    it('an app shell keeps its false, its empty texts and its menu as they are', () => {
        const yaml = 'type: AppShell\ntitle: Shop\nsubtitle: ""\nthemeToggle: false\naccessKeys: false\nmenu:\n  - {type: RouteLink, label: "", route: a}\n  - {type: Menu, label: More}\n'
        const doc = parseApp(yaml)
        doc.fields.title = 'Store'
        expect(parse(serializeApp(doc))).toEqual({ ...parse(yaml), title: 'Store' })
    })

    it('sources and routes keep their empty values', () => {
        const sources = 'sources:\n  - {name: a, description: "", source: {url: ""}, sample: null}\n'
        expect(parse(serializeSourcesDoc(parseSourcesDoc(sources)))).toEqual(parse(sources))
        const routes = 'type: Routes\nroutes:\n  - {route: a, viewModel: "", fixedParams: {}, children: []}\n'
        expect(parse(serializeRoutes(parseRoutes(routes)))).toEqual(parse(routes))
    })

    it('a parameter is typed back as the value it was', () => {
        const params = { limit: 10, q: 'a, b', code: '007', n: '1', on: 'true', nested: { a: 1, b: [1, 2] }, list: [1, 'x, y'], none: null, eq: 'a=b', size: '5" pipe', open: '[draft', empty: '', padded: ' x ' }
        expect(parseParams(formatParams(params))).toEqual(params)
        expect(parseParams('a=1, b=two words, c=true')).toEqual({ a: 1, b: 'two words', c: true })
        expect(formatParams({ a: 1, b: 'two words' })).toBe('a=1, b=two words')
    })

    it('a page bound to a view model keeps its actions, triggers and page type at the root, where they are read', () => {
        const page = parsePage('type: Form\npageType: detail\nactions:\n  - id: load\ntriggers:\n  - {type: OnLoadTrigger, actionId: load}\ncontent: []\n')
        const saved = parse(serializePage({ ...page, modelView: 'com.acme.Order' }))
        expect(saved).toEqual({ viewModel: 'com.acme.Order', pageType: 'detail', actions: [{ id: 'load' }], triggers: [{ type: 'OnLoadTrigger', actionId: 'load' }],
            layout: { type: 'Form', content: [] } })
    })

    it('comments keep their column when something is added, and an empty list fills one item per line', () => {
        const yaml = 'type: Form   # the page\ntitle: "a # b"\ncontent: []\n'
        const page = parse(yaml)
        page.content = [{ type: 'Text', text: 'x' }, { type: 'Text', text: 'y' }]
        expect(writePreserving(yaml, page)).toBe('type: Form   # the page\ntitle: "a # b"\ncontent:\n  - type: Text\n    text: x\n  - type: Text\n    text: y\n')
    })

    it('labelling and then grouping the fields keeps their comments', () => {
        const yaml = 'type: VerticalLayout\ncontent:\n  - type: FormField\n    id: firstName   # one\n  - type: FormField\n    id: lastName   # two\n'
        const labelled = applyTidy(parsePage(yaml), ['labelFields'])
        const text = writePreserving(yaml, parse(serializePage(labelled)))
        const out = writePreserving(text, parse(serializePage(applyTidy(labelled, ['groupFields']))))
        expect(out).toContain('id: firstName   # one')
        expect(out).toContain('id: lastName   # two')
        expect(parse(out).content[0].type).toBe('FormLayout')
    })
})

describe('a component goes where its parent keeps them', () => {
    const inside = (type: string, child = 'Text', extra = {}) => {
        const doc = parsePage(JSON.stringify({ type, ...extra }))
        placeInside(doc, [], { type: child, text: 'x' })
        return parse(serializePage(doc))
    }

    it('tabs, panels, items, rows and sides; never `content:`', () => {
        expect(inside('TabLayout').tabs).toEqual([{ type: 'Tab', label: 'Tab 1', content: { type: 'Text', text: 'x' } }])
        expect(inside('AccordionLayout').panels[0]).toMatchObject({ type: 'AccordionPanel', content: { type: 'Text' } })
        expect(inside('DashboardLayout').items[0]).toMatchObject({ type: 'DashboardPanel', content: { type: 'Text' } })
        expect(inside('BoardLayout').rows[0]).toMatchObject({ type: 'BoardLayoutRow', content: [{ type: 'Text' }] })
        expect(inside('SplitLayout')).toEqual({ type: 'SplitLayout', master: { type: 'Text', text: 'x' } })
        expect(inside('SplitLayout', 'Text', { master: { type: 'Text', text: 'm' } }).detail).toEqual({ type: 'Text', text: 'x' })
    })

    it('every layout of the catalogue takes a child somewhere it has', () => {
        for (const spec of SCHEMA.components.values()) {
            if (!spec.name.endsWith('Layout')) continue
            const props = spec.props.map((p) => p.name)
            const node = { type: spec.name }
            expect(isContainer(node) || hasPlaces(node), spec.name).toBe(true)
            if (isContainer(node)) expect(props, spec.name).toContain('content')
            else for (const key of Object.keys(inside(spec.name))) if (key !== 'type') expect(props, spec.name).toContain(key)
        }
    })

    it('a second field takes an id of its own', () => {
        const doc = parsePage('type: Form\ncontent:\n  - {type: FormField, id: fieldId}\n')
        expect(withFreeIds(doc, { type: 'FormField', id: 'fieldId' }).id).toBe('fieldId2')
    })
})

describe('the palette', () => {
    it('leaves out what is not placed on a page, and adds the rest with something to see', () => {
        for (const type of ['Tab', 'GridColumn', 'OnLoadTrigger', 'WelcomePage', 'AppShell', 'RouteLink']) expect(isOffered(type), type).toBe(false)
        for (const type of ['TabLayout', 'Listing', 'Dialog', 'FormField', 'Partial', 'ComponentRef']) expect(isOffered(type), type).toBe(true)
        expect(newNode(SCHEMA.components.get('MetricCard')!)).toMatchObject({ type: 'MetricCard', title: 'Revenue' })
        // it is added in the shape the editor works with: a Card's one child is a list of one
        expect(newNode(SCHEMA.components.get('Card')!).content).toHaveLength(1)
        expect(newNode(SCHEMA.components.get('VerticalLayout')!)).toEqual({ type: 'VerticalLayout', content: [] })
        expect(newNode(SCHEMA.components.get('FormSection')!)).toEqual({ type: 'FormSection', title: 'Section', content: [] })
    })

    it('an overlay is drawn on the page, not over the editor, and its parts can still be selected', () => {
        const preview = decorateForPreview(parsePage('type: VerticalLayout\ncontent:\n  - {type: Dialog, headerTitle: Sure?, content: {type: Text, text: Gone}}\n  - {type: ConfirmDialog, header: Leave?, confirmText: Yes, canCancel: true}\n'))
        expect(preview).not.toMatch(/type: (Confirm)?Dialog/)
        const [dialog, confirm] = parse(preview).content
        expect(dialog).toMatchObject({ type: 'Card', id: 've-0', content: { type: 'Text', id: 've-0-0' } })
        expect(confirm).toMatchObject({ type: 'Card', id: 've-1', title: { text: 'Leave?' } })
        const drawer = parse(decorateForPreview(parsePage('type: Drawer\nheaderTitle: Order\nsubtitle: SO-1\n')))
        expect(drawer).toMatchObject({ type: 'Card', subtitle: { text: 'SO-1' } })
    })
})

describe('the menu', () => {
    it('an entry moves among its siblings, into the group beside it and out of its own', () => {
        const { menu } = parseApp('type: AppShell\nmenu:\n  - {type: RouteLink, label: A, route: a}\n  - {type: RouteLink, label: B, route: b}\n  - {type: Menu, label: G, submenu: [{type: RouteLink, label: C, route: c}]}\n')
        const names = (list: any[]): unknown[] => list.map((i) => (i.submenu ? names(i.submenu) : i.label))
        expect(moveMenuItem(menu, [0], -1)).toBe(false)
        moveMenuItem(menu, [0], 1); expect(names(menu)).toEqual(['B', 'A', ['C']])
        moveMenuItem(menu, [1], 1); expect(names(menu)).toEqual(['B', ['A', 'C']])
        moveMenuItem(menu, [1, 1], 1); expect(names(menu)).toEqual(['B', ['A'], 'C'])
        moveMenuItem(menu, [1, 0], -1); expect(names(menu)).toEqual(['B', 'A', [], 'C'])
    })
})

describe('Play, the project and the board', () => {
    const files = [{ path: 'routes.yaml', content: 'type: Routes\nroutes: [{route: a, layout: a.yaml}]' }, { path: 'a.yaml', content: 'type: Form\ncontent: [{type: Button, label: x, eyesOnly: {roles: [admin]}}]' }]

    it('Play shows a page with access rules; what is exported keeps them', () => {
        expect(JSON.stringify(buildPlayManifest(files, '', true).definitions)).not.toContain('eyesOnly')
        expect(JSON.stringify(buildPlayManifest(files).definitions)).toContain('eyesOnly')
    })

    it('the project form knows every renderer', () => {
        expect(declaredRenderer('type: Project\nrenderer: aura\n').artifact).toBe('io.mateu:mateu-vaadin-aura')
        expect(declaredRenderer('type: Project\n').id).toBe('vaadin')
        expect(DECLARED_RENDERERS).toHaveLength(6)
    })

    it('a new screen on an address that has one is refused: its page would answer nowhere', () => {
        expect(() => createScreen(files, 'a', TEMPLATES[0], 'a-2.yaml')).toThrow('already shows a.yaml')
    })
})
