import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { afterToggle, appliedScheme, followsDevice } from './colorScheme'

/**
 * The colour scheme corpus (conformance/client/color-scheme.json). The React web shell, React
 * Native and IntelliJ run the same file.
 */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/color-scheme.json', import.meta.url)), 'utf8',
)) as {
    cases: { name: string, stored?: string, appDefault?: string, deviceDark: boolean, applied: string, followsDevice: boolean, afterToggle: string }[]
}

describe('color scheme conformance', () => {
    for (const c of corpus.cases) {
        it(c.name, () => {
            const inputs = { stored: c.stored, appDefault: c.appDefault, deviceDark: c.deviceDark }
            expect(appliedScheme(inputs)).toBe(c.applied)
            expect(followsDevice(inputs)).toBe(c.followsDevice)
            expect(afterToggle(inputs)).toBe(c.afterToggle)
        })
    }
})
