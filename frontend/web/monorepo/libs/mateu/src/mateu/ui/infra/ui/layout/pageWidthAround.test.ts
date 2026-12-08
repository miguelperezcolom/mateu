// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { appPageWidthAround } from './pageWidth'

/** A mateu-app as the DOM holds it: its App metadata on the `component` property. */
function app(pageWidth?: string, variant = 'MENU_ON_TOP'): HTMLElement {
    const el = document.createElement('mateu-app') as HTMLElement & { component?: unknown }
    el.component = { type: 'ClientSide', metadata: { type: 'App', variant, pageWidth } }
    return el
}

describe('appPageWidthAround (@App(pageWidth), 3.0.22)', () => {
    it('reads the shell around a content view, across a shadow root', () => {
        const shell = app('fullWidth')
        const host = document.createElement('div')
        shell.appendChild(host)
        const ux = document.createElement('mateu-ux')
        host.attachShadow({ mode: 'open' }).appendChild(ux)
        expect(appPageWidthAround(ux)).toBe('fullWidth')
    })

    it('walks past a chrome-less mediator (a crud) to the real shell', () => {
        const shell = app('edgeToEdge')
        const mediator = app(undefined, 'MEDIATOR')
        shell.appendChild(mediator)
        const ux = document.createElement('mateu-ux')
        mediator.appendChild(ux)
        expect(appPageWidthAround(ux)).toBe('edgeToEdge')
    })

    it('answers nothing without a shell or with an unknown value', () => {
        expect(appPageWidthAround(document.createElement('mateu-ux'))).toBeUndefined()
        const shell = app('widest')
        const ux = document.createElement('mateu-ux')
        shell.appendChild(ux)
        expect(appPageWidthAround(ux)).toBeUndefined()
    })
})

describe('record pages: the header as wide as the listing (3.0.22)', () => {
    it('header = max(listing, body); the body keeps its own width', async () => {
        const { recordPageFrame } = await import('./pageWidth')
        expect(recordPageFrame('fixed', 'full')).toEqual({ header: 'full', body: 'fixed' })
        expect(recordPageFrame('full', 'full')).toEqual({ header: 'full', body: 'full' })
        // never a full header over an edge body
        expect(recordPageFrame('edge', 'full')).toEqual({ header: 'edge', body: 'edge' })
        expect(recordPageFrame('fixed', 'edge')).toEqual({ header: 'edge', body: 'fixed' })
    })

    it('a fixed body under a wider header keeps the reading column (900px) or the fixed page (1392px)', async () => {
        const { recordBodyCap } = await import('./pageWidth')
        const column = { type: 'ServerSide', style: 'max-width:900px;margin: auto;', children: [] } as never
        const wide = { type: 'ServerSide', style: 'width: 100%;', children: [] } as never
        expect(recordBodyCap({ header: 'full', body: 'fixed' }, column)).toBe('900px')
        expect(recordBodyCap({ header: 'full', body: 'fixed' }, wide)).toBe('1392px')
        expect(recordBodyCap({ header: 'full', body: 'full' }, column)).toBe('none')
    })

    it('a view inside a MEDIATOR app is a record; the listing width is its envelope resolved as a page', async () => {
        const { insideMediatorApp, listingWidthAround } = await import('./pageWidth')
        const outer = document.createElement('mateu-ux') as HTMLElement & { fragment?: unknown }
        outer.fragment = { component: { type: 'ServerSide', pageType: 'collection', children: [] } }
        const mediator = app(undefined, 'MEDIATOR')
        outer.appendChild(mediator)
        const inner = document.createElement('mateu-ux')
        mediator.appendChild(inner)
        expect(insideMediatorApp(inner)).toBe(true)
        expect(listingWidthAround(inner)).toBe('full')
        outer.fragment = { component: { type: 'ServerSide', pageType: 'collection', pageWidth: 'edgeToEdge', children: [] } }
        expect(listingWidthAround(inner)).toBe('edge')
        expect(insideMediatorApp(document.createElement('mateu-ux'))).toBe(false)
    })
})
