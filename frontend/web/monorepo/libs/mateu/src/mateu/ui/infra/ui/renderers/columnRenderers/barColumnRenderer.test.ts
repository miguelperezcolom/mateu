// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render } from 'lit'
import { renderBarCell } from './barColumnRenderer'
import { plainCellText } from './plainCellText'

describe('bar cell', () => {
    it('draws the block at its offset, in its tone, named by its label', () => {
        const host = document.createElement('div')
        render(renderBarCell({ start: 2593, length: 3717, scale: 6300, tone: 'danger', label: '+2593 ms · 3.7 s' }), host)
        const track = host.querySelector('.mateu-bar-cell') as HTMLElement
        expect(track.getAttribute('role')).toBe('img')
        expect(track.getAttribute('aria-label')).toBe('+2593 ms · 3.7 s')
        expect(track.dataset.tone).toBe('danger')
        const block = host.querySelector('.mateu-bar-block') as HTMLElement
        expect(block.style.left).toBe('41.16%')
        expect(block.style.width).toBe('58.84%')
    })

    it('draws nothing for a value that is not a bar', () => {
        const host = document.createElement('div')
        render(renderBarCell('oops'), host)
        expect(host.querySelector('.mateu-bar-cell')).toBeNull()
    })

    it('reads as its label where text is needed', () => {
        expect(plainCellText({ length: 40 }, { dataType: 'bar' } as any)).toBe('0 – 40 / 100')
    })
})
