import { describe, expect, it } from 'vitest'
import { expandComponent, type FluentNode } from '@infra/expander/expandComponent'
import { expandAppShell } from '@infra/expander/expandDefinition'

/**
 * Wave 1 §1–§3 in a specsOnly bundle: the expander gives a YAML AppShell its `density`/`densityToggle`
 * and a YAML Listing/GridColumn their tone rules, icons, span grouping and summary position exactly
 * as the server's AppMapper / CrudlMapper / GridColumnMapper (goldens density-app, cell-icons-tones,
 * group-span, summary-band).
 */
const appOf = (shell: Record<string, unknown>) =>
    (expandAppShell({ type: 'AppShell', title: 'Back office', menu: [], ...shell } as FluentNode).fragments![0].component as any).metadata

describe('AppShell density', () => {
    it('COMPACT + the switch', () => {
        const app = appOf({ density: 'COMPACT', densityToggle: true })
        expect(app.density).toBe('compact')
        expect(app.densityToggle).toBe(true)
    })
    it('nothing declared: no density, no switch', () => {
        const app = appOf({})
        expect(app.density).toBeUndefined()
        expect(app.densityToggle).toBeUndefined()
        expect(appOf({ density: 'DEFAULT' }).density).toBeUndefined()
    })
})

describe('Listing cells, span grouping and summary position', () => {
    const wire = expandComponent({
        type: 'Listing',
        groupBy: 'orderRef',
        groupDisplay: 'SPAN',
        summaryPosition: 'BOTTOM',
        rowToneWhen: [{ expression: 'row.amount < 0', tone: 'danger' }, { expression: ' ', tone: 'info' }],
        columns: [
            { type: 'GridColumn', id: 'mode', label: 'Mode', icons: { AIR: { icon: 'vaadin:airplane', label: 'Air', tone: ' ' }, SEA: { icon: 'vaadin:boat', tone: 'info' } } },
            { type: 'GridColumn', id: 'amount', label: 'Amount', toneWhen: [{ expression: 'row.amount < 0', tone: 'danger' }] },
            { type: 'GridColumn', id: 'plain', label: 'Plain', icons: {}, toneWhen: [] },
        ],
    } as unknown as FluentNode) as any

    it('carries the listing members like CrudlMapper', () => {
        expect(wire.metadata.groupDisplay).toBe('span')
        expect(wire.metadata.groupColumns).toEqual(['orderRef'])
        expect(wire.metadata.summaryPosition).toBe('bottom')
        expect(wire.metadata.rowToneWhen).toEqual([{ expression: 'row.amount < 0', tone: 'danger' }])
    })

    it('carries the column members like GridColumnMapper', () => {
        const [mode, amount, plain] = wire.metadata.columns.map((c: any) => c.metadata)
        expect(mode.icons).toEqual({ AIR: { icon: 'vaadin:airplane', label: 'Air' }, SEA: { icon: 'vaadin:boat', tone: 'info' } })
        expect(amount.toneWhen).toEqual([{ expression: 'row.amount < 0', tone: 'danger' }])
        expect(plain.icons).toBeUndefined()
        expect(plain.toneWhen).toBeUndefined()
    })

    it('declared group columns win; header grouping and a top band send nothing', () => {
        const declared = expandComponent({ type: 'Listing', groupBy: 'ref', groupDisplay: 'span', groupColumns: ['ref', 'customer'], columns: [] } as unknown as FluentNode) as any
        expect(declared.metadata.groupColumns).toEqual(['ref', 'customer'])
        const header = expandComponent({ type: 'Listing', groupBy: 'ref', groupDisplay: 'HEADER', summaryPosition: 'TOP', columns: [] } as unknown as FluentNode) as any
        expect(header.metadata.groupDisplay).toBeUndefined()
        expect(header.metadata.groupColumns).toBeUndefined()
        expect(header.metadata.summaryPosition).toBeUndefined()
        expect(header.metadata.rowToneWhen).toBeUndefined()
    })
})
