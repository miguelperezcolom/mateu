// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { collectHostSaveIslands, islandStateOf, withIslands } from './hostSaveIslands'

type Stateful = HTMLElement & { state?: Record<string, unknown> }

const component = (state: Record<string, unknown>): Stateful => {
    const el = document.createElement('mateu-component') as Stateful
    el.state = state
    return el
}

/** Puts `child` in `parent`'s shadow root (created on first use). */
const inShadow = (parent: Element, child: Element) => {
    (parent.shadowRoot ?? parent.attachShadow({ mode: 'open' })).appendChild(child)
    return child
}

describe('islandStateOf / withIslands', () => {
    it('keeps only the wrapper\'s markers under the inner states, never the host keys it echoes', () => {
        expect(islandStateOf('allotment',
            { name: 'Hotel 42', 'conditions-prices-x': 1, _pageId: 'p', _hostSave: 'allotment', _level: true, _embeddedMediator: true },
            [{ rooms: 5 }, undefined, { release: 7 }]))
            .toEqual({ rooms: 5, release: 7, _hostSave: 'allotment', _level: true, _embeddedMediator: true })
    })
    it('adds _islands only when there are some', () => {
        const state = { id: '42' }
        expect(withIslands(state, {})).toBe(state)
        expect(withIslands(state, { a: { x: 1 } })).toEqual({ id: '42', _islands: { a: { x: 1 } } })
    })
})

describe('collectHostSaveIslands', () => {
    it('collects the loaded islands below the host, keyed by _hostSave', () => {
        const host = component({ id: '42' })
        const panel = inShadow(host, document.createElement('div'))
        // a loaded level: wrapper › (shadow) ux › (shadow) the level's form
        // the wrapper and the shell inside it echo the host's state; only the form is the level's
        const level = panel.appendChild(component({ id: '42', name: 'Hotel 42', _pageId: 'p', _hostSave: 'allotment', _level: true }))
        const shell = inShadow(level, component({ id: '42', name: 'Hotel 42', _pageRoute: '/h' }))
        const ux = inShadow(shell, document.createElement('mateu-ux'))
        inShadow(ux, component({ rooms: 9 }))
        // a lazy level never opened: nothing loaded inside it
        panel.appendChild(component({ x: 1, _hostSave: 'conditions-allotment' }))
        // an ordinary nested component: not an island
        panel.appendChild(component({ other: true }))

        expect(collectHostSaveIslands(host)).toEqual({
            allotment: { rooms: 9, _hostSave: 'allotment', _level: true },
        })
    })

    it('does not walk into overlays and keeps a nested island out of its parent', () => {
        const host = component({})
        const outer = inShadow(host, component({ hostKey: 1, _hostSave: 'conditions' }))
        const outerForm = inShadow(outer, component({ name: 'c' }))
        const nested = inShadow(outerForm, component({ _hostSave: 'conditions-allotment' }))
        inShadow(nested, component({ rooms: 3 }))
        const dialog = inShadow(host, document.createElement('mateu-dialog'))
        const inDialog = inShadow(dialog, component({ _hostSave: 'nope' }))
        inShadow(inDialog, component({ y: 1 }))

        expect(collectHostSaveIslands(host)).toEqual({
            conditions: { name: 'c', _hostSave: 'conditions' },
            'conditions-allotment': { rooms: 3, _hostSave: 'conditions-allotment' },
        })
    })
})
