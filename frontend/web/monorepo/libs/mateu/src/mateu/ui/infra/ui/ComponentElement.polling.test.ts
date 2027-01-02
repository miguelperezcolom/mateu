// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MateuComponent } from './mateu-component'

/**
 * A timed OnLoad trigger (`timeoutMillis > 0`: the polling idiom) fires after its delay whatever
 * the element's DOM id is. An element filled by a fragment keeps the id the fragment TARGETED
 * while its component carries the server's fresh uuid — the two differ by design, and the
 * schedule used to be dropped silently when they did.
 */
const poll = { type: 'OnLoad', actionId: 'refresh', timeoutMillis: 50, times: 0 }

const element = (elementId: string, componentId: string) => {
    const el = new MateuComponent() as any
    el.id = elementId
    el.component = { id: componentId, type: 'ServerSide', serverSideType: 'x.Poll', children: [], triggers: [{ ...poll }] }
    el.state = {}
    el.data = {}
    const fired: string[] = []
    el.manageActionRequestedEvent = (e: CustomEvent) => fired.push(e.detail.actionId)
    document.body.appendChild(el)
    return { el, fired }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

describe('timed OnLoad triggers', () => {
    it('fire after their delay when the element id is not the component id', () => {
        const { el, fired } = element('target-of-the-fragment', 'fresh-uuid')
        el.triggerOnLoad()
        expect(fired).toEqual([])
        vi.advanceTimersByTime(60)
        expect(fired).toEqual(['refresh'])
    })

    it('fire when the ids match too', () => {
        const { el, fired } = element('same', 'same')
        el.triggerOnLoad()
        vi.advanceTimersByTime(60)
        expect(fired).toEqual(['refresh'])
    })

    it('do not fire once the element left the page', () => {
        const { el, fired } = element('a', 'b')
        el.triggerOnLoad()
        el.remove()
        vi.advanceTimersByTime(60)
        expect(fired).toEqual([])
    })

    it('do not fire for a component that was replaced by a different one meanwhile', () => {
        const { el, fired } = element('a', 'b')
        el.triggerOnLoad()
        el.component = { ...el.component, serverSideType: 'x.Other', triggers: [] }
        vi.advanceTimersByTime(60)
        expect(fired).toEqual([])
    })

    it('keeps one round waiting however many times the view is drawn again', () => {
        const { el, fired } = element('a', 'b')
        for (let i = 0; i < 4; i++) {
            el.component = { ...el.component, triggers: [{ ...poll },
                { type: 'OnSuccess', actionId: 'refresh', calledActionId: 'refresh', timeoutMillis: 50 }] }
            el.triggerOnLoad()
        }
        vi.advanceTimersByTime(60)
        expect(fired).toEqual(['refresh'])
        const answered = () => el.handleBackendSucceeded(new CustomEvent('backend-call-succeeded', { detail: { actionId: 'refresh' } }))
        answered()
        el.component.triggers[0].triggered = false
        el.triggerOnLoad()
        vi.advanceTimersByTime(60)
        expect(fired).toEqual(['refresh', 'refresh'])
    })

    it('a one-letter shortcut leaves the letter to the field it is written in', () => {
        const { el, fired } = element('a', 'b')
        el.component = { ...el.component, triggers: [], actions: [{ id: 'archive', shortcut: 'e' }] }
        const input = document.body.appendChild(document.createElement('input'))
        input.focus()
        const press = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }))
        press()
        expect(fired).toEqual([])
        input.blur()
        press()
        expect(fired).toEqual(['archive'])
    })
})
