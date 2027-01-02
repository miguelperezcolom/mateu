// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { isPieceOfPage } from './pagePiece'
import { MateuTableCrud } from './mateu-table-crud'

const page = (inner: string) => {
    const ux = document.createElement('mateu-ux')
    ux.innerHTML = inner
    return ux.querySelector('#list')!
}

describe('a listing inside a page', () => {
    it('with other things above or below it, is a piece of the page', () => {
        expect(isPieceOfPage(page('<mateu-form><p>Photos</p><div id="list"></div></mateu-form>'))).toBe(true)
        expect(isPieceOfPage(page('<div class="m-vl"><div id="list"></div><p>Map</p></div>'))).toBe(true)
    })
    it('alone on its page, or a pane of a split, is not', () => {
        expect(isPieceOfPage(page('<mateu-form><div id="list"></div><button slot="buttons">New</button></mateu-form>'))).toBe(false)
        expect(isPieceOfPage(page('<mateu-split-stack><div class="m-vl"><div id="list"></div><p>x</p></div></mateu-split-stack>'))).toBe(false)
        expect(isPieceOfPage(page('<div><p>chrome</p><div id="list"></div></div>'))).toBe(false)
    })
    it('takes the height of its rows, with no window cap of its own', () => {
        const ux = document.createElement('mateu-ux')
        ux.innerHTML = '<mateu-form><p>Photos</p></mateu-form>'
        const crud = new MateuTableCrud()
        crud.data = {}
        // not connected: only the box it would be given is asked for
        ux.querySelector('mateu-form')!.appendChild(crud)
        expect(crud.growsWithRows()).toBe(true)
        expect((crud as unknown as { boxStyle(): string }).boxStyle()).not.toContain('max-height')
    })
})
