import { describe, expect, it } from 'vitest'
import { lookupCellValue } from './lookupLabel'

describe('lookupCellValue (a @Lookup column, 3.4)', () => {
    const col = { labelPath: 'teamId-label' }
    it('is the row\'s label when it has one', () => {
        expect(lookupCellValue({ teamId: 't-2', 'teamId-label': 'Billing' }, col, 't-2')).toBe('Billing')
    })
    it('is the value otherwise', () => {
        expect(lookupCellValue({ teamId: 't-9' }, col, 't-9')).toBe('t-9')
        expect(lookupCellValue({ teamId: 't-9', 'teamId-label': '' }, col, 't-9')).toBe('t-9')
        expect(lookupCellValue({ teamId: 't-2', 'teamId-label': 'Billing' }, {}, 't-2')).toBe('t-2')
        expect(lookupCellValue(null, col, 'x')).toBe('x')
    })
})
