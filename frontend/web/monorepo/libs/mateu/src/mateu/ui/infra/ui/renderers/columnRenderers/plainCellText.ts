import type GridColumn from '@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts'
import { barGeometry } from '@infra/ui/barCell.ts'
import { formatNumberCell } from '@infra/ui/columnAlign.ts'
import { formatTemporalCell } from '@infra/ui/dateFormat.ts'
import { lookupCellValue } from '@infra/ui/lookupLabel.ts'
import { formatMoneyValue, uiLocale } from '@infra/ui/moneyFormat.ts'
import { isFreeMap, mapCellText } from '@infra/ui/renderers/columnRenderers/mapCellText.ts'
import { valueLabel } from '@infra/ui/renderers/columnRenderers/valueLabel.ts'

/**
 * The text of a plain cell, whatever draws it: a span, the link or the button that opens the row, a
 * card's title. An enum reads as its label, a number, an amount and a date in the UI's locale, a
 * free-form map as its entries. The cell that opens the row used to skip this, so the first column of
 * a crud showed "2027-01-03" beside a column that read "1/3/2027".
 */
export const plainCellText = (
    value: unknown, column: Pick<GridColumn, 'dataType' | 'stereotype' | 'valueLabels'> | undefined | null,
): unknown => {
    if (value === null || value === undefined) return value
    // a Bar reads as its text alternative (a card, an export), never as its numbers' object
    if (column?.dataType === 'bar') return barGeometry(value)?.label ?? ''
    if ((column?.dataType === 'money' || column?.stereotype === 'money') && value !== '') return formatMoneyValue(value)
    if (isFreeMap(value)) return mapCellText(value)
    return formatTemporalCell(
        formatNumberCell(valueLabel(value, column?.valueLabels), column?.dataType,
            typeof document === 'undefined' ? '' : document.documentElement.lang),
        column?.dataType, uiLocale())
}

/** The text of a row's cell: a @Lookup column reads as its label, never as the id (a card, a list). */
export const rowCellText = (
    row: Record<string, unknown> | undefined | null,
    column: Pick<GridColumn, 'id' | 'labelPath' | 'dataType' | 'stereotype' | 'valueLabels'>,
): unknown => plainCellText(lookupCellValue(row, column, row?.[column.id]), column)
