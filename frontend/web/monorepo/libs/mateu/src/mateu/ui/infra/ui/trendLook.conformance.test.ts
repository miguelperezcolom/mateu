import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { trendArrow, trendLook } from './trendLook'

/**
 * The KPI trend corpus (conformance/client/kpi-trend.json) on the web — the reference. Redwood,
 * React Native and IntelliJ run the same file.
 */
interface Corpus { cases: { name: string, trend: unknown, label: unknown, lowerIsBetter: boolean, delta: boolean, expected: unknown }[] }
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/kpi-trend.json', import.meta.url)), 'utf8')) as Corpus

describe('KPI trend corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            expect(trendLook(c.trend, c.label, c.lowerIsBetter, c.delta)).toEqual(c.expected)
        })
    }
    it('draws the arrows', () => {
        expect([trendArrow('up'), trendArrow('down'), trendArrow('none')]).toEqual(['▲', '▼', ''])
    })
})
