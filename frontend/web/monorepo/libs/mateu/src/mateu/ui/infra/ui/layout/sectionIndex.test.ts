// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { indexableSections, showsSectionIndex, sitsBesideAnother } from './sectionIndex'

function card(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'mateu-section'
    return el
}

/** A @Zones row as responsiveGridRenderer draws it (stackBelow → the container wrapper). */
function zoneRow(columns: number, areas = false): { root: HTMLElement, cards: HTMLElement[] } {
    const root = document.createElement('div')
    root.className = 'mateu-responsive-grid-container'
    const grid = document.createElement('div')
    grid.className = 'mateu-responsive-grid'
    grid.setAttribute('style', areas ? 'display: grid; grid-template-areas: "main aside";' : 'display: grid; grid-template-columns: 1fr 1fr;')
    root.appendChild(grid)
    const cards: HTMLElement[] = []
    for (let i = 0; i < columns; i++) {
        const column = document.createElement('div')
        const c = card()
        column.appendChild(c)
        grid.appendChild(column)
        cards.push(c)
    }
    return { root, cards }
}

describe('the section index', () => {
    it('never lists a zone column', () => {
        const { cards } = zoneRow(4)
        const band = card()
        expect(cards.every(sitsBesideAnother)).toBe(true)
        expect(indexableSections([band, ...cards])).toEqual([band])
    })

    it('treats a page with zones as horizontal when nothing is declared', () => {
        const { cards } = zoneRow(4)
        const bands = [card(), card(), card(), card(), card()]
        // five stacked titled bands, but zone columns on the page: no auto index
        expect(showsSectionIndex(undefined, [...bands, ...cards], 5)).toBe(false)
        // the same bands alone do get one
        expect(showsSectionIndex(undefined, bands, 5)).toBe(true)
    })

    it('honours a declared @Toc either way', () => {
        const { cards } = zoneRow(4)
        expect(showsSectionIndex(false, [card(), card(), card(), card(), card()], 5)).toBe(false)
        expect(showsSectionIndex(true, [card(), ...cards], 1)).toBe(true)
        expect(showsSectionIndex(true, cards, 0)).toBe(false)
    })

    it('reads a named-areas page frame (an @Aside page) and a one-column row as stacked', () => {
        expect(zoneRow(2, true).cards.some(sitsBesideAnother)).toBe(false)
        expect(zoneRow(1).cards.some(sitsBesideAnother)).toBe(false)
    })

    it('still reads a horizontal layout (@FoldedLayout) as side by side', () => {
        const row = document.createElement('vaadin-horizontal-layout')
        const c = card()
        row.appendChild(c)
        expect(sitsBesideAnother(c)).toBe(true)
    })
})
