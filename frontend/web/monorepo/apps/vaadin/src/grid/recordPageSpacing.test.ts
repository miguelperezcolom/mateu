// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { HEADER_TEXT_STYLE } from './renderColumn'
import { PROPERTY_VALUE_STYLE } from '../fields/readOnly'

/**
 * A back-office record page (the "record page spacing" report, 2026-12): grid headers wrap between
 * words, never inside one ("Descrip / tion"), and a property row's value reads as one block —
 * flush right while it fits, a left-aligned paragraph once it wraps (right-aligned, every wrapped
 * line of an audit trail started somewhere else).
 */
describe('record page spacing', () => {
    it('a header wraps between words only', () => {
        expect(HEADER_TEXT_STYLE).toContain('word-break:normal')
        expect(HEADER_TEXT_STYLE).toContain('overflow-wrap:normal')
        expect(HEADER_TEXT_STYLE).not.toContain('break-word')
    })

    it('a property value is pushed right but aligned as a block', () => {
        expect(PROPERTY_VALUE_STYLE).toContain('text-align: start')
        expect(PROPERTY_VALUE_STYLE).toContain('margin-left: auto')
        expect(PROPERTY_VALUE_STYLE).not.toContain('text-align: right')
    })
})
