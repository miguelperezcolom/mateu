// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { revealHiddenAncestors } from './revealInvalid'

/** A vaadin-tabsheet-like strip: `<vaadin-tabs>` with tabs by id, panels `<div tab="id">`. */
const sheet = (tabIds: string[], selected = 0) => {
    const el = document.createElement('vaadin-tabsheet')
    const tabs = document.createElement('vaadin-tabs') as HTMLElement & { selected?: number }
    tabs.setAttribute('slot', 'tabs')
    tabs.selected = selected
    for (const id of tabIds) {
        const tab = document.createElement('vaadin-tab')
        tab.id = id
        tabs.appendChild(tab)
    }
    el.appendChild(tabs)
    const panels = tabIds.map(id => {
        const panel = document.createElement('div')
        panel.setAttribute('tab', id)
        el.appendChild(panel)
        return panel
    })
    return { el, tabs, panels }
}

describe('revealHiddenAncestors', () => {
    it('selects the tab holding the control', () => {
        const outer = sheet(['general', 'conditions'])
        const input = document.createElement('input')
        outer.panels[1].appendChild(input)
        document.body.appendChild(outer.el)
        revealHiddenAncestors(input)
        expect(outer.tabs.selected).toBe(1)
    })

    it('selects every strip on the way, across a shadow root', () => {
        const outer = sheet(['general', 'conditions'])
        const inner = sheet(['prices', 'offers'])
        // the inner strip lives in the shadow root of a component inside the outer panel
        const host = document.createElement('div')
        outer.panels[1].appendChild(host)
        host.attachShadow({ mode: 'open' }).appendChild(inner.el)
        const input = document.createElement('input')
        inner.panels[1].appendChild(input)
        document.body.appendChild(outer.el)
        revealHiddenAncestors(input)
        expect(outer.tabs.selected).toBe(1)
        expect(inner.tabs.selected).toBe(1)
    })

    it('selects the tab when its panel is slotted into the strip\'s own shadow tree (vaadin-tabsheet)', () => {
        const outer = sheet(['general', 'conditions'])
        // like vaadin-tabsheet: the panels are assigned to a slot inside a scroller of its shadow root
        const scroller = document.createElement('div')
        scroller.appendChild(document.createElement('slot'))
        outer.el.attachShadow({ mode: 'open' }).appendChild(scroller)
        const input = document.createElement('input')
        outer.panels[1].appendChild(input)
        document.body.appendChild(outer.el)
        expect(outer.panels[1].assignedSlot).not.toBeNull()
        revealHiddenAncestors(input)
        expect(outer.tabs.selected).toBe(1)
    })

    it('opens a collapsed details and an accordion panel', () => {
        const details = document.createElement('details')
        const panel = document.createElement('vaadin-accordion-panel') as HTMLElement & { opened?: boolean }
        panel.opened = false
        details.appendChild(panel)
        const input = document.createElement('input')
        panel.appendChild(input)
        document.body.appendChild(details)
        revealHiddenAncestors(input)
        expect(details.open).toBe(true)
        expect(panel.opened).toBe(true)
    })

    it('asks a container of our own through mateuReveal, naming its child on the path', () => {
        const foldout = document.createElement('div') as HTMLElement & { mateuReveal?: (c: Element) => void }
        let revealed: Element | undefined
        foldout.mateuReveal = (child) => { revealed = child }
        const panel = document.createElement('div')
        panel.setAttribute('slot', 'panel-2')
        foldout.appendChild(panel)
        const input = document.createElement('input')
        panel.appendChild(input)
        document.body.appendChild(foldout)
        revealHiddenAncestors(input)
        expect(revealed).toBe(panel)
    })

    it('selects the panel of an adaptive strip', () => {
        const host = document.createElement('mateu-adaptive-tabs')
        const tabs = document.createElement('vaadin-tabs') as HTMLElement & { selected?: number }
        tabs.setAttribute('slot', 'tabs')
        tabs.selected = 0
        host.appendChild(tabs)
        const panel = document.createElement('div')
        panel.setAttribute('slot', 'panel-2')
        host.appendChild(panel)
        const input = document.createElement('input')
        panel.appendChild(input)
        document.body.appendChild(host)
        revealHiddenAncestors(input)
        expect(tabs.selected).toBe(2)
    })

    it('changes nothing for a control in plain sight', () => {
        const input = document.createElement('input')
        document.body.appendChild(input)
        expect(revealHiddenAncestors(input)).toBe(0)
    })
})
