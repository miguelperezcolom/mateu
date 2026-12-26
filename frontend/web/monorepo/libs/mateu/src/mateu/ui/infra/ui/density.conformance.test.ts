import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { afterDensityToggle, applyDensity, effectiveDensity } from './density'

/**
 * The app-wide density corpus (conformance/client/density.json) on the web — the reference.
 * Redwood, React Native and IntelliJ run the same file.
 */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/density.json', import.meta.url)), 'utf8',
)) as { cases: { name: string, appDensity: string | null, densityToggle: boolean, stored: string | null, expected: string, expectedWithoutDense?: string }[] }

describe('density corpus', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            // no dense level on these renderers yet: a dense app is drawn compact
            expect(effectiveDensity(c.appDensity, c.densityToggle, c.stored)).toBe(c.expectedWithoutDense ?? c.expected)
        })
    }
})

describe('density switch', () => {
    it('flips what is applied', () => {
        expect(afterDensityToggle('compact', null)).toBe('default')
        expect(afterDensityToggle(null, null)).toBe('compact')
        expect(afterDensityToggle(null, 'compact')).toBe('default')
    })

    it('writes and removes the root attribute', () => {
        const attrs = new Map<string, string>()
        const root = {
            getAttribute: (n: string) => attrs.get(n) ?? null,
            setAttribute: (n: string, v: string) => { attrs.set(n, v) },
            hasAttribute: (n: string) => attrs.has(n),
            removeAttribute: (n: string) => { attrs.delete(n) },
        } as unknown as Element
        applyDensity('compact', root)
        expect(attrs.get('data-mateu-density')).toBe('compact')
        applyDensity('compact', root)
        applyDensity('default', root)
        expect(attrs.has('data-mateu-density')).toBe(false)
        applyDensity('default', root)
        applyDensity('compact', undefined)
    })
})
