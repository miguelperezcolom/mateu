import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { evaluateExpression } from './interpolation.ts'
import { isBlankRow, rowErrors, rowsStacked, type RowColumn, type RowErrors, type RowValidation } from './gridRows.ts'

/** The rows of a grid edited in its cells (conformance/client/grid-rows.json); every renderer runs it. */
const corpus = JSON.parse(readFileSync(
    fileURLToPath(new URL('../../../../../../../../../../conformance/client/grid-rows.json', import.meta.url)), 'utf8',
)) as {
    blank: { name: string, row: unknown, blank: boolean }[]
    errors: { name: string, columns: RowColumn[], validations: RowValidation[], rows: Record<string, unknown>[], expected: RowErrors }[]
    stacked: { name: string, width: number, columns: RowColumn[], stacked: boolean }[]
}

// the conditions are the servers' own, read with the row as `state` (the renderer's own evaluator)
const evaluate = (condition: string, row: Record<string, unknown>) => evaluateExpression(condition, row, {})

describe('grid rows conformance — a row added and left empty', () => {
    it.each(corpus.blank.map(c => [c.name, c] as const))('%s', (_, c) => expect(isBlankRow(c.row)).toBe(c.blank))
})

describe('grid rows conformance — the errors of the cells', () => {
    it.each(corpus.errors.map(c => [c.name, c] as const))('%s', (_, c) =>
        expect(rowErrors(c.rows, c.validations, c.columns, evaluate)).toEqual(c.expected))
})

describe('grid rows conformance — cells or stacked rows', () => {
    it.each(corpus.stacked.map(c => [c.name, c] as const))('%s', (_, c) => expect(rowsStacked(c.width, c.columns)).toBe(c.stacked))
})
