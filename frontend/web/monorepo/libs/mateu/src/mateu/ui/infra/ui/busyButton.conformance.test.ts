import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { busyPresentation, type BusyAsked, type BusyShown } from './busyButton.ts'

/**
 * The busy-button corpus (conformance/client/busy-button.json): what a pressed control shows while
 * its action runs. Redwood, React Native (also Primer, UI5, SLDS) and IntelliJ run the same file.
 */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/busy-button.json', import.meta.url)), 'utf8',
)) as { cases: { name: string, asked: BusyAsked, expected: BusyShown }[] }

describe('busy button conformance', () => {
    it('has cases', () => expect(corpus.cases.length).toBeGreaterThan(5))
    it.each(corpus.cases.map(c => [c.name, c] as const))('%s', (_, c) => {
        expect(busyPresentation(c.asked)).toEqual(c.expected)
    })
})
