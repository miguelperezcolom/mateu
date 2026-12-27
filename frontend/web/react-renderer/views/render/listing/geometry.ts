import { NUMERIC, type Dict } from '@mr/listing/rows'
import { declaresSizing, editorColumnWidth, isCompactColumn, isLinkColumn, textColumnStartWidth } from '@infra/ui/columnSizing'
import { editorWidthRem } from '@infra/ui/gridRows'

const EDITOR_BY_TYPE: Dict = { bool: 'boolean', boolean: 'boolean', integer: 'integer', long: 'integer', number: 'number', double: 'number', decimal: 'number', money: 'number', date: 'date', dateTime: 'datetime', time: 'time' }
/** The control a cell is edited with, when the wire does not name it. */
const editorOf = (dataType: string): string => (EDITOR_BY_TYPE[dataType] as string | undefined) ?? 'text'

/**
 * A column's geometry on Primer's DataTable, from what the wire says (GridColumnDto):
 * - `@ColumnWidth("9rem")` (width + flexGrow 0) → exactly that width; with a flexGrow it is the
 *   column's minimum and it still grows;
 * - `@ColumnWidth("auto")` (autoWidth) → as wide as its widest cell;
 * - nothing → the web renderer's DEFAULT rule (libs columnSizing.ts): a compact column (identifier,
 *   number, date, status…) fits its content ('auto'); a text column starts from what its HEADER
 *   needs and shares the room left ('growCollapse' + minWidth) — its values do not widen it: a long
 *   one is cut with an ellipsis and its tooltip has it all (the wire marks every width-less column
 *   `autoWidth`, which is not a declaration).
 * `align` (start | center | end) wins over the numeric-right default; DataTable aligns start or end
 * only, so a centred column is centred by its cell (`centered`).
 */
export function columnGeometry(meta: Dict, dataType: string): { width?: string; minWidth?: string; align?: 'start' | 'end'; centered: boolean } {
  const width = typeof meta['width'] === 'string' && meta['width'].trim() ? meta['width'].trim() : undefined
  const flexGrow = meta['flexGrow'] === undefined || meta['flexGrow'] === null || meta['flexGrow'] === '' ? undefined : Number(meta['flexGrow'])
  const declared = typeof meta['align'] === 'string' ? meta['align'].toLowerCase() : ''
  const align = declared === 'end' || declared === 'right' ? 'end'
    : declared === 'start' || declared === 'left' || declared === 'center' ? 'start'
      : NUMERIC.has(dataType) ? 'end' : undefined
  const centered = declared === 'center'
  if (!declaresSizing(meta as never)) {
    // edited in the listing: never narrower than its editor, or a year is all one can read of a date
    if (meta['editable'] === true) {
      return { width: 'growCollapse', minWidth: editorColumnWidth(editorWidthRem(meta['editorType'] as string | undefined ?? editorOf(dataType)), meta['label'] as string | undefined), align, centered }
    }
    return isCompactColumn({ ...meta, dataType: meta['dataType'] ?? dataType } as never)
      ? { width: 'auto', align, centered }
      : { width: 'growCollapse', minWidth: textColumnStartWidth(meta['label'] as string | undefined, isLinkColumn(meta as never)), align, centered }
  }
  if (meta['autoWidth'] === true) return { width: 'auto', align, centered }
  if (width && width !== 'auto') return flexGrow && flexGrow > 0 ? { width: 'grow', minWidth: width, align, centered } : { width, align, centered }
  if (width === 'auto') return { width: 'auto', align, centered }
  return { width: 'grow', align, centered }
}

/** The listing's table looks the wire declares (Vaadin's grid themes), as class names. */
export function tableLookClasses(metadata: Dict): string {
  return [
    ['rowStripes', 'mateu-row-stripes'],
    ['columnBorders', 'mateu-column-borders'],
    ['noRowBorder', 'mateu-no-row-border'],
    ['noBorder', 'mateu-no-border'],
    ['wrapCellContent', 'mateu-wrap-cells'],
  ].filter(([k]) => metadata[k] === true).map(([, c]) => c).join(' ')
}
