// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { nameControls } from './nameControls'

const named = (html: string) => {
    const root = document.createElement('div')
    root.innerHTML = html
    nameControls(root)
    return { root, names: [...root.querySelectorAll('input, ve-select, ve-combo')].map((f) => f.getAttribute('aria-label')) }
}

describe('nameControls', () => {
    it('gives a field the text of the label before it, without its hint or its asterisk', () => {
        expect(named('<label>title</label><input><label>url<span class="req"> *</span></label><input>'
            + '<label>kind <span class="muted-inline">— a hint</span></label><ve-select></ve-select>'
            + '<label>id</label><div class="inline"><ve-combo></ve-combo><button>Rename</button></div>').names).toEqual(['title', 'url', 'kind', 'id'])
    })

    it("does not read lit's markers", () => {
        expect(named('<label><!--?lit$1$-->id<!----></label><input>').names).toEqual(['id'])
    })

    it('keeps a name that is there, and names a reused field again', () => {
        expect(named('<label>a</label><input aria-label="mine">').names).toEqual(['mine'])
        const { root } = named('<label>a</label><input>')
        root.querySelector('label')!.textContent = 'b'
        nameControls(root)
        expect(root.querySelector('input')!.getAttribute('aria-label')).toBe('b')
    })

    it('leaves alone a label that holds its field, or has none next to it', () => {
        expect(named('<label><input> on</label><label>x</label><label>y</label><input>').names).toEqual([null, 'y'])
    })
})
