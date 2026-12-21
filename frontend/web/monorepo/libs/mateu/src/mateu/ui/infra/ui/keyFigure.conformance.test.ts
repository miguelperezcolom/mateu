import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { keyFigureText, type KeyFigure } from './keyFigure.ts'

/** The key figure corpus (conformance/client/key-figures.json), the same in every renderer. */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/key-figures.json', import.meta.url)), 'utf8',
)) as { cases: { name: string, figure: KeyFigure, locale: string, expected: string }[] }

describe('key figure conformance', () => {
    it.each(corpus.cases.map(c => [c.name, c] as const))('%s', (_, c) => {
        expect(keyFigureText(c.figure, c.locale)).toBe(c.expected)
    })
})
