// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { BOUND_APPLY, BOUND_CANCEL, boundValuesOf, contentComponentOf, handleBoundOverlayAction, hostComponentOf } from './boundOverlay'

type Stateful = HTMLElement & { state?: Record<string, unknown> }

/** host mateu-component › (shadow) overlay › (shadow) .body › interceptor › mateu-component (the form) */
const scene = (overlayTag = 'mateu-dialog') => {
    const host = document.createElement('mateu-component') as Stateful & { applyBoundValues?: (v: Record<string, unknown>) => void }
    host.state = { id: '42', 'prices-roomRates-doubleRoom': 120 }
    host.applyBoundValues = vi.fn((values) => { host.state = { ...host.state, ...values } })
    const overlay = document.createElement(overlayTag) as Stateful & { close: () => void }
    overlay.close = vi.fn()
    overlay.state = { doubleRoom: 120 }
    host.attachShadow({ mode: 'open' }).appendChild(overlay)
    const body = document.createElement('div')
    body.className = 'dialog-body'
    const footer = document.createElement('div')
    const footerComponent = document.createElement('mateu-component') as Stateful
    footerComponent.state = { notTheForm: true }
    footer.appendChild(footerComponent)
    const shadow = overlay.attachShadow({ mode: 'open' })
    shadow.appendChild(body)
    shadow.appendChild(footer)
    const interceptor = document.createElement('mateu-event-interceptor')
    body.appendChild(interceptor)
    const form = document.createElement('mateu-component') as Stateful
    form.state = { doubleRoom: 135, singleRoom: 90, _route: '/x', _hostSave: 'k' }
    interceptor.appendChild(form)
    return { host, overlay, body, form }
}

describe('boundValuesOf', () => {
    it('writes every non-underscore key under the bound path', () => {
        expect(boundValuesOf({ doubleRoom: 135, rows: [{ a: 1 }], _route: '/' }, 'prices-roomRates'))
            .toEqual({ 'prices-roomRates-doubleRoom': 135, 'prices-roomRates-rows': [{ a: 1 }] })
    })
    it('nothing to write from no state', () => {
        expect(boundValuesOf(undefined, 'p')).toEqual({})
    })
})

describe('bound overlay elements', () => {
    it('finds the form in the content and the host that owns the overlay', () => {
        const { host, overlay, body, form } = scene()
        expect(contentComponentOf(overlay, body)).toBe(form)
        expect(hostComponentOf(overlay)).toBe(host)
    })
})

describe('handleBoundOverlayAction', () => {
    it('Apply writes the form state into the host under the path and closes', () => {
        const { host, overlay, body } = scene()
        expect(handleBoundOverlayAction(overlay, 'prices-roomRates', BOUND_APPLY, body)).toBe(true)
        expect(host.applyBoundValues).toHaveBeenCalledWith({
            'prices-roomRates-doubleRoom': 135, 'prices-roomRates-singleRoom': 90,
        })
        expect(overlay.close).toHaveBeenCalled()
    })

    it('Apply from a client-side content uses the overlay\'s own state', () => {
        const { host, overlay } = scene('mateu-drawer')
        const empty = document.createElement('div')
        expect(handleBoundOverlayAction(overlay, 'p', BOUND_APPLY, empty)).toBe(true)
        expect(host.applyBoundValues).toHaveBeenCalledWith({ 'p-doubleRoom': 120 })
    })

    it('Cancel closes and changes nothing', () => {
        const { host, overlay, body } = scene()
        expect(handleBoundOverlayAction(overlay, 'prices-roomRates', BOUND_CANCEL, body)).toBe(true)
        expect(host.applyBoundValues).not.toHaveBeenCalled()
        expect(overlay.close).toHaveBeenCalled()
    })

    it('leaves alone an unbound overlay and any other action', () => {
        const { overlay, body } = scene()
        expect(handleBoundOverlayAction(overlay, undefined, BOUND_APPLY, body)).toBe(false)
        expect(handleBoundOverlayAction(overlay, 'p', 'save', body)).toBe(false)
        expect(overlay.close).not.toHaveBeenCalled()
    })
})
