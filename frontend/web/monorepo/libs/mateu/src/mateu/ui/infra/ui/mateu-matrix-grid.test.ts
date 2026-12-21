import { describe, expect, it } from 'vitest'
import { cellName, columnGroupsOf, iconGlyph, initiallyCollapsed, initiallyCollapsedRows, matrixLinesOf, toneOf } from './mateu-matrix-grid'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

const grid = {
    type: ComponentMetadataType.MatrixGrid,
    columns: [
        { id: 'a', label: 'Sat 17', group: 'Oct', tone: 'neutral' },
        { id: 'b', label: 'Sat 31', group: 'Oct' },
        { id: 'c', label: 'Sun 1', group: 'Nov' },
    ],
    sections: [
        { id: 'house', title: 'House', rows: [{ id: 'available', label: 'Available' }] },
        { id: 'controls', title: 'Controls', collapsed: true, rows: [{ id: 'ob', label: 'Overbooking', editable: true }] },
        { id: 'loose', title: null, rows: [{ id: 'note', label: 'Note' }] },
    ],
}

describe('matrix grid', () => {
    it('flattens sections into header lines and their rows, honouring collapsed sections', () => {
        const collapsed = initiallyCollapsed(grid)
        expect([...collapsed]).toEqual(['controls'])
        const lines = matrixLinesOf(grid, collapsed)
        expect(lines.map((l) => (l.kind === 'section' ? '§' + l.id : l.row.id))).toEqual(['§house', 'available', '§controls', 'note'])
        expect(lines.find((l) => l.kind === 'row' && l.row.id === 'note')).toMatchObject({ indented: false })
        expect(matrixLinesOf(grid, new Set()).map((l) => (l.kind === 'row' ? l.row.id : '§'))).toContain('ob')
    })

    it('spans column groups over consecutive columns, and has none without groups', () => {
        expect(columnGroupsOf(grid)).toEqual([{ label: 'Oct', span: 2 }, { label: 'Nov', span: 1 }])
        expect(columnGroupsOf({ type: ComponentMetadataType.MatrixGrid, columns: [{ id: 'x' }] })).toEqual([])
    })

    it('a cell tone wins over its column tone; unknown tones are ignored', () => {
        expect(toneOf('danger', 'neutral')).toBe('danger')
        expect(toneOf(null, 'neutral')).toBe('neutral')
        expect(toneOf('purple', null)).toBe('')
    })

    it('nests sub-rows with their depth, folds them, and a filter keeps only the rows it names, unfolded', () => {
        const nested = {
            type: ComponentMetadataType.MatrixGrid,
            sections: [{ id: 's', title: 'S', rows: [
                { id: 'p', label: 'Parent', collapsed: true, children: [{ id: 'c', label: 'Child', children: [{ id: 'g', label: 'Grand' }] }] },
                { id: 'q', label: 'Other' },
            ] }],
        }
        const folded = initiallyCollapsedRows(nested)
        expect([...folded]).toEqual(['p'])
        const rows = (opts = {}) => matrixLinesOf(nested, new Set(), opts).flatMap((l) => (l.kind === 'row' ? [`${l.row.id}@${l.depth}${l.hasChildren ? (l.expanded ? '-' : '+') : ''}`] : []))
        expect(rows({ collapsedRows: folded })).toEqual(['p@0+', 'q@0'])
        expect(rows()).toEqual(['p@0-', 'c@1-', 'g@2', 'q@0'])
        expect(rows({ collapsedRows: folded, keep: new Set(['p', 'c', 'g']) })).toEqual(['p@0-', 'c@1-', 'g@2'])
        expect(matrixLinesOf(nested, new Set(), { keep: new Set() })).toEqual([])
    })

    it('names a cell as the drawing contract says, and draws icon tokens from the shared set', () => {
        expect(cellName('Double', 'Tue 2', '5')).toBe('Double, Tue 2: 5')
        expect(cellName('Double', 'Tue 2', '5', 'Promo', true)).toBe('Double, Tue 2: 5, Promo, changed')
        expect(iconGlyph('star')).toBe('★')
        expect(iconGlyph('unlock')).toBe('🔓')
        expect(iconGlyph('vaadin:lock')).toBe('🔒')
        expect(iconGlyph('custom')).toBe('custom')
        expect(iconGlyph(null)).toBe('')
    })
})
