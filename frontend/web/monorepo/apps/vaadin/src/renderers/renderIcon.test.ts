import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { createRequire } from 'module'
import { resolve } from 'path'
import { vaadinIconOf } from './renderIcon'

const require = createRequire(import.meta.url)

describe('icons of the wire on Vaadin', () => {
    it('every IconKey has a glyph in the Vaadin set, its slips included', () => {
        const set = new Set([...readFileSync(require.resolve('@vaadin/icons/vaadin-iconset.js'), 'utf-8').matchAll(/<g id="(vaadin:[^"]+)"/g)].map((m) => m[1]))
        const java = resolve(__dirname, '../../../../../../../backend/shared/uidl/src/main/java/io/mateu/uidl/interfaces/IconKey.java')
        const names = [...readFileSync(java, 'utf-8').matchAll(/\("(vaadin:[^"]+)"\)/g)].map((m) => m[1])
        expect(names.length).toBeGreaterThan(600)
        expect(names.filter((n) => !set.has(vaadinIconOf(n)))).toEqual([])
    })
})
