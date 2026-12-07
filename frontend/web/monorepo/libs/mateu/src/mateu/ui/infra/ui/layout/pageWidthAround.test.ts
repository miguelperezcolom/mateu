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
