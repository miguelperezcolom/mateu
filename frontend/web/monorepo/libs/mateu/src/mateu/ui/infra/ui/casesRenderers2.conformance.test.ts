import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { nextRowsPage } from './infiniteRows.ts'
import { isSectionEmptied } from './hiddenSection.ts'
import { appContextDefaultsOf } from './appContextDefaults.ts'
import { withUnit } from './unitFormat.ts'

const corpus = (name: string): any => JSON.parse(readFileSync(
    fileURLToPath(new URL(`../../../../../../../../../../conformance/client/${name}.json`, import.meta.url)), 'utf8'))

describe('client conformance: infinite scrolling, hidden sections, context defaults, meter units', () => {
    it('next page', () => {
        for (const c of corpus('infinite-scrolling').cases) expect(nextRowsPage(c), c.name).toBe(c.expected)
    })
    it('hidden sections', () => {
        for (const c of corpus('hidden-sections').cases) expect(isSectionEmptied(c.component, c.data), c.name).toBe(c.expected)
    })
    it('context defaults', () => {
        for (const c of corpus('app-context-default').cases) expect(appContextDefaultsOf(c.selectors, c.picked), c.name).toEqual(c.expected)
    })
    it('meter units', () => {
        for (const c of corpus('meter-unit').cases) expect(withUnit(c.number, c.unit)).toBe(c.expected)
    })
})
