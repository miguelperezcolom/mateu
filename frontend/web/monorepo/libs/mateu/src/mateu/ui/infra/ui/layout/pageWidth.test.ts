import { describe, expect, it } from 'vitest'
import { appPageWidth, hasWelcomeBanner, resolvePageWidth, setAppPageWidth } from './pageWidth'
import { pageOwnsViewport, pageTemplateOf } from './templatePageTypes'
import Component from '@mateu/shared/apiClients/dtos/Component'
import ServerSideComponent from '@mateu/shared/apiClients/dtos/ServerSideComponent'
import ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

const serverSide = (overrides: Partial<ServerSideComponent> = {}, children: Component[] = []): ServerSideComponent =>
    ({ type: ComponentType.ServerSide, children, ...overrides }) as ServerSideComponent

const clientSide = (metadataType: ComponentMetadataType, metadata: object = {}, children: Component[] = []): ClientSideComponent =>
    ({
        type: ComponentType.ClientSide,
        metadata: { type: metadataType, ...metadata },
        children,
    }) as unknown as ClientSideComponent

const page = (pageWidth?: string, children: Component[] = []): ClientSideComponent =>
    clientSide(ComponentMetadataType.Page, pageWidth ? { pageWidth } : {}, children)

const crud = (metadata: object = {}): ClientSideComponent =>
    clientSide(ComponentMetadataType.Crud, metadata)

const editableColumn = () =>
    clientSide(ComponentMetadataType.GridColumn as ComponentMetadataType, { editable: true })

const plainColumn = () =>
    clientSide(ComponentMetadataType.GridColumn as ComponentMetadataType, {})

describe('resolvePageWidth', () => {
    it('defaults to fixed when there is no component', () => {
        expect(resolvePageWidth(undefined)).toBe('fixed')
    })

    it('uses the pageWidth declared on the server-side component', () => {
        expect(resolvePageWidth(serverSide({ pageWidth: 'fixed' }))).toBe('fixed')
        expect(resolvePageWidth(serverSide({ pageWidth: 'fullWidth' }))).toBe('full')
        expect(resolvePageWidth(serverSide({ pageWidth: 'edgeToEdge' }))).toBe('edge')
    })

    it('uses the pageWidth declared on the Page metadata when the wrapper says nothing', () => {
        expect(resolvePageWidth(serverSide({}, [page('edgeToEdge')]))).toBe('edge')
        expect(resolvePageWidth(serverSide({}, [page('fullWidth')]))).toBe('full')
    })

    it('keeps the gutter of a form page declared edge to edge (a crud editor sharing the detail page class)', () => {
        expect(resolvePageWidth(serverSide({ pageWidth: 'edgeToEdge', pageType: 'form' }))).toBe('full')
        expect(resolvePageWidth(serverSide({ pageWidth: 'edgeToEdge', pageType: 'detail' }))).toBe('edge')
        expect(resolvePageWidth(serverSide({ pageWidth: 'fixed', pageType: 'form' }))).toBe('fixed')
    })

    it('gives the wrapper declaration precedence over the Page metadata', () => {
        expect(resolvePageWidth(serverSide({ pageWidth: 'fixed' }, [page('edgeToEdge')]))).toBe('fixed')
    })

    it('finds the Page metadata declaration deep in the tree', () => {
        const layout = clientSide(ComponentMetadataType.VerticalLayout, {}, [page('fullWidth')])
        expect(resolvePageWidth(serverSide({}, [layout]))).toBe('full')
    })

    it('infers edge from full-bleed content, wherever it sits in the tree', () => {
        for (const type of [
            ComponentMetadataType.Gantt,
            ComponentMetadataType.PlanningBoard,
            ComponentMetadataType.Kanban,
            ComponentMetadataType.Bpmn,
            ComponentMetadataType.Workflow,
            ComponentMetadataType.Map,
            ComponentMetadataType.FoldoutLayout,
        ]) {
            const layout = clientSide(ComponentMetadataType.VerticalLayout, {}, [clientSide(type)])
            expect(resolvePageWidth(serverSide({}, [page(undefined, [layout])])), type).toBe('edge')
        }
    })

    it('infers full from a crud with inline editing', () => {
        expect(resolvePageWidth(serverSide({}, [page(undefined, [crud({ columns: [editableColumn(), plainColumn()] })])]))).toBe('full')
    })

    it('infers full from a compact crud', () => {
        expect(resolvePageWidth(serverSide({}, [page(undefined, [crud({ compact: true })])]))).toBe('full')
    })

    it('keeps a plain crud at fixed', () => {
        expect(resolvePageWidth(serverSide({}, [page(undefined, [crud({ columns: [plainColumn()] })])]))).toBe('fixed')
    })

    it('prefers edge over full when both kinds of content are present', () => {
        const content = page(undefined, [crud({ compact: true }), clientSide(ComponentMetadataType.Kanban)])
        expect(resolvePageWidth(serverSide({}, [content]))).toBe('edge')
    })

    it('lets a declaration win over the inference', () => {
        expect(resolvePageWidth(serverSide({ pageWidth: 'fixed' }, [clientSide(ComponentMetadataType.Gantt)]))).toBe('fixed')
    })

    it('falls through to inference when the wire value is unknown', () => {
        expect(resolvePageWidth(serverSide({ pageWidth: 'huge' }, [clientSide(ComponentMetadataType.Map)]))).toBe('edge')
        expect(resolvePageWidth(serverSide({ pageWidth: 'huge' }))).toBe('fixed')
    })

    it('defaults plain content to fixed', () => {
        const form = clientSide(ComponentMetadataType.Form)
        expect(resolvePageWidth(serverSide({}, [page(undefined, [form])]))).toBe('fixed')
    })

    it('paints a TOP-LEVEL App shell edge (its pages apply their own width inside)', () => {
        const app = clientSide(ComponentMetadataType.App)
        expect(resolvePageWidth(serverSide({}, [app]), { top: true })).toBe('edge')
    })

    it('does NOT paint a mediator page edge just for carrying an App child', () => {
        const app = clientSide(ComponentMetadataType.App)
        expect(resolvePageWidth(serverSide({}, [app]))).toBe('fixed')
        expect(resolvePageWidth(serverSide({}, [app]), { top: false })).toBe('fixed')
    })

    it('lets a declaration on the wrapper win over the app-shell rule', () => {
        const app = clientSide(ComponentMetadataType.App)
        expect(resolvePageWidth(serverSide({ pageWidth: 'fixed' }, [app]), { top: true })).toBe('fixed')
    })

    it('anchors form, process and landing pages at fixed via the page type', () => {
        for (const pageType of ['form', 'process', 'landing']) {
            const dense = page(undefined, [crud({ compact: true })])
            expect(resolvePageWidth(serverSide({ pageType }, [dense])), pageType).toBe('fixed')
        }
    })

    it('lets collection, detail and dashboard pages defer to the content inference', () => {
        const dense = page(undefined, [crud({ compact: true })])
        expect(resolvePageWidth(serverSide({ pageType: 'collection' }, [dense]))).toBe('full')
        const kanban = page(undefined, [clientSide(ComponentMetadataType.Kanban)])
        expect(resolvePageWidth(serverSide({ pageType: 'detail' }, [kanban]))).toBe('edge')
        expect(resolvePageWidth(serverSide({ pageType: 'dashboard' }, [kanban]))).toBe('edge')
    })

    it('gives collection and dashboard pages the full width, dense or not', () => {
        const plain = page(undefined, [crud({ columns: [plainColumn()] })])
        expect(resolvePageWidth(serverSide({ pageType: 'collection' }, [plain]))).toBe('full')
        expect(resolvePageWidth(serverSide({ pageType: 'dashboard' }, [clientSide(ComponentMetadataType.Card)]))).toBe('full')
    })

    it('reads a bare listing route (a Crud with no page type) as a collection', () => {
        expect(resolvePageWidth(crud({ columns: [plainColumn()] }))).toBe('full')
        expect(resolvePageWidth(serverSide({}, [crud({ columns: [plainColumn()] })]))).toBe('full')
    })

    it('keeps a form page that embeds a small listing at fixed', () => {
        const form = clientSide(ComponentMetadataType.Form, {}, [crud({ columns: [plainColumn()] })])
        expect(resolvePageWidth(serverSide({ pageType: 'form' }, [form]))).toBe('fixed')
    })

    it('gives a board or a foldout on a FORM page the full width, never the edges', () => {
        for (const type of [ComponentMetadataType.Kanban, ComponentMetadataType.FoldoutLayout]) {
            const form = clientSide(ComponentMetadataType.Form, {}, [clientSide(type)])
            expect(resolvePageWidth(serverSide({ pageType: 'form' }, [form])), type).toBe('full')
        }
    })

    it('reads a bare YAML Form route as a form page — or as its template\'s kind of page', () => {
        const map = clientSide(ComponentMetadataType.Form, {}, [clientSide(ComponentMetadataType.Map)])
        expect(resolvePageWidth(map)).toBe('full')
        const collection = clientSide(ComponentMetadataType.Form, { template: { type: 'CollectionDetailPage' } }, [crud({ columns: [plainColumn()] })])
        expect(resolvePageWidth(collection)).toBe('full')
        expect(resolvePageWidth(clientSide(ComponentMetadataType.Form, {}, [clientSide(ComponentMetadataType.Text)]))).toBe('fixed')
    })

    it('paints a message page edge to edge, bare or in its envelope (it owns the viewport)', () => {
        const message = clientSide(ComponentMetadataType.Form, { template: { type: 'MessagePage' } }, [clientSide(ComponentMetadataType.VerticalLayout)])
        expect(resolvePageWidth(message)).toBe('edge')
        expect(resolvePageWidth(serverSide({ pageType: 'landing' }, [message]))).toBe('edge')
        expect(pageOwnsViewport(serverSide({}, [message]))).toBe(true)
        expect(pageTemplateOf(message)).toBe('MessagePage')
        expect(pageOwnsViewport(clientSide(ComponentMetadataType.Form, { template: { type: 'WelcomePage' } }))).toBe(false)
        expect(pageOwnsViewport(clientSide(ComponentMetadataType.Text))).toBe(false)
    })

    it('paints a foldout detail page edge to edge', () => {
        const foldout = clientSide(ComponentMetadataType.FoldoutLayout)
        expect(resolvePageWidth(serverSide({ pageType: 'detail' }, [foldout]))).toBe('edge')
    })

    it('reads the page type from the Page metadata when the wrapper says nothing', () => {
        const dense = clientSide(ComponentMetadataType.Form)
        const pageWithType = clientSide(ComponentMetadataType.Page, { pageType: 'form' }, [dense])
        expect(resolvePageWidth(serverSide({}, [pageWithType]))).toBe('fixed')
    })
})

describe('hasWelcomeBanner', () => {
    it('detects a HeroSection anywhere in the tree', () => {
        const hero = clientSide(ComponentMetadataType.HeroSection)
        const layout = clientSide(ComponentMetadataType.VerticalLayout, {}, [hero])
        expect(hasWelcomeBanner(serverSide({}, [layout]))).toBe(true)
    })

    it('returns false when there is no HeroSection and for no component', () => {
        expect(hasWelcomeBanner(serverSide({}, [clientSide(ComponentMetadataType.Form)]))).toBe(false)
        expect(hasWelcomeBanner(undefined)).toBe(false)
    })
})

describe('resolvePageWidth stops at islands (review M16)', () => {
    it('a detail host whose embedded island declares edge-to-edge keeps its own width', () => {
        const host = serverSide({ pageType: 'detail' }, [page(undefined, [serverSide({ pageWidth: 'edgeToEdge' })])])
        expect(resolvePageWidth(host)).toBe('fixed')
    })

    it('a board inside an island does not make the host bleed', () => {
        const host = serverSide({}, [page(undefined, [serverSide({}, [clientSide(ComponentMetadataType.Kanban)])])])
        expect(resolvePageWidth(host)).toBe('fixed')
        // the same board on the host's own page still does
        expect(resolvePageWidth(serverSide({}, [page(undefined, [clientSide(ComponentMetadataType.Kanban)])]))).toBe('edge')
    })

    it("the page's own envelope (server-side directly under server-side) is still walked", () => {
        expect(resolvePageWidth(serverSide({}, [serverSide({}, [page('fullWidth')])]))).toBe('full')
    })
})

describe("the app's default page width (@App(pageWidth), 3.0.22)", () => {
    it('a page that declares nothing takes it, before the inference', () => {
        // a record page infers fixed; a back office asking for full-width pages gets full
        const record = serverSide({ pageType: 'detail' }, [page(undefined, [clientSide(ComponentMetadataType.Form)])])
        expect(resolvePageWidth(record)).toBe('fixed')
        expect(resolvePageWidth(record, { appDefault: 'fullWidth' })).toBe('full')
        // a listing infers full; an app asking for fixed pages caps it
        expect(resolvePageWidth(serverSide({ pageType: 'collection' }), { appDefault: 'fixed' })).toBe('fixed')
    })

    it("a page's own declaration wins over the app default", () => {
        expect(resolvePageWidth(serverSide({ pageWidth: 'fixed' }), { appDefault: 'fullWidth' })).toBe('fixed')
        expect(resolvePageWidth(serverSide({}, [page('edgeToEdge')]), { appDefault: 'fullWidth' })).toBe('edge')
    })

    it('an edge default gives a form page full, like a declared edge width', () => {
        expect(resolvePageWidth(serverSide({ pageType: 'form' }), { appDefault: 'edgeToEdge' })).toBe('full')
        expect(resolvePageWidth(serverSide({ pageType: 'detail' }), { appDefault: 'edgeToEdge' })).toBe('edge')
    })

    it('the top app shell stays edge, a message page keeps the viewport, an unknown value is ignored', () => {
        const app = clientSide(ComponentMetadataType.App)
        expect(resolvePageWidth(serverSide({}, [app]), { top: true, appDefault: 'fixed' })).toBe('edge')
        expect(resolvePageWidth(serverSide({ pageType: 'collection' }), { appDefault: 'huge' })).toBe('full')
        expect(resolvePageWidth(serverSide({ pageType: 'collection' }), { appDefault: null })).toBe('full')
    })

    it('a renderer without app elements keeps the default the shell set (known values only)', () => {
        setAppPageWidth('fullWidth')
        expect(appPageWidth()).toBe('fullWidth')
        setAppPageWidth('huge')
        expect(appPageWidth()).toBeUndefined()
        setAppPageWidth(undefined)
        expect(appPageWidth()).toBeUndefined()
    })
})
