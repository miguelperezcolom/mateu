import { describe, expect, it } from 'vitest'
import { NO_SUMMARY_VALUE, summaryRows, summaryRowText, summaryValueText } from './summaryBand'

describe('summary band', () => {
    it('formats each data type', () => {
        expect(summaryValueText({ value: 12.5, dataType: 'money' }, 'en-US')).toBe('12.50')
        expect(summaryValueText({ value: 2.4, dataType: 'integer' }, 'en-US')).toBe('2')
        expect(summaryValueText({ value: 1234.567, dataType: 'number' }, 'en-US')).toBe('1,234.57')
        expect(summaryValueText({ value: null, dataType: 'money' }, 'en-US')).toBe(NO_SUMMARY_VALUE)
        expect(summaryValueText({ dataType: 'number' }, 'en-US')).toBe(NO_SUMMARY_VALUE)
    })

    it('builds one row per line', () => {
        const rows = summaryRows({ lines: [
            { label: 'EUR', values: [{ label: 'Amount', value: 12.5, dataType: 'money' }, { label: 'Invoice', value: 2, dataType: 'integer', tone: 'ERROR' }] },
            { values: [{ label: 'Total', value: 3, dataType: 'integer' }] },
            { label: 'USD', values: [] },
        ] }, 'en-US')
        expect(rows).toEqual([
            { label: 'EUR', values: [{ label: 'Amount', text: '12.50', tone: null }, { label: 'Invoice', text: '2', tone: 'danger' }] },
            { values: [{ label: 'Total', text: '3', tone: null }] },
        ])
        expect(summaryRowText(rows[0])).toBe('EUR Amount 12.50 · Invoice 2')
        expect(summaryRowText(rows[1])).toBe('Total 3')
    })

    it('draws nothing without a summary', () => {
        expect(summaryRows(null)).toEqual([])
        expect(summaryRows({ lines: [] })).toEqual([])
    })
})
