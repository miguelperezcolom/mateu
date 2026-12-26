import { moneyValueText } from '../core/money.ts';
import { temporalText } from '../core/temporalText.ts';
import { humanizeConstant } from '../core/readOnlyDisplay.ts';
import { isFreeMap, mapCellText } from '../core/mapCellText.ts';
import { barGeometry, lookupCellValue } from '../shared/mateuLib.ts';

/**
 * What a listing cell shows for a row value. A column that declares `valueLabels` (an enum column:
 * `IN_HOUSE` → "In house", the labels its form options use) shows the label; the row keeps the raw
 * value, which is what sorting, filtering, selection and editing work on. A structured value shows
 * its message.
 */
export function cellText(
  value: unknown,
  valueLabels?: Record<string, string> | null,
  column?: { dataType?: string; stereotype?: string },
): string {
  if (value === null || value === undefined) return '';
  // a Bar reads as its text alternative ("+2593 ms · 3.7 s", or "0 – 40 / 100"), never its numbers
  if (column?.dataType === 'bar') return barGeometry(value)?.label ?? '';
  // an amount of money: "89.50" in the UI's locale, an Amount in its own ("€89.50")
  if (column && (column.dataType === 'money' || column.stereotype === 'money')) return moneyValueText(value);
  // a free-form map (a row record's Map<String, String>) reads as its entries
  if (isFreeMap(value)) return mapCellText(value);
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    return String(v['message'] ?? v['value'] ?? JSON.stringify(value));
  }
  const label = valueLabels ? valueLabels[String(value)] : undefined;
  if (label !== undefined && label !== null) return label;
  // a status word with no label reads as words ("OUT_OF_STOCK" → "Out of stock"), like the web
  if (column?.dataType === 'status' && typeof value === 'string') return humanizeConstant(value);
  // a date / dateTime / time column: in the UI's locale ("5/11/2026"), not the ISO text
  return String(temporalText(value, column?.dataType));
}

/** The text of a row's cell: a @Lookup column reads as its label, never as the id (a card, a list). */
export function rowCellText(
  row: Record<string, unknown>,
  col?: { fieldId: string; labelPath?: string; valueLabels?: Record<string, string> | null; dataType?: string; stereotype?: string },
): string {
  return col ? cellText(lookupCellValue(row, col, row[col.fieldId]), col.valueLabels, col) : '';
}
