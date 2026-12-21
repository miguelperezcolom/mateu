// How wide a listing's texts paint: measured with the font the page paints them with, or estimated
// where there is none to ask (the tests, a font still on its way).

// Redwood's table font (Oracle Sans 16px): approximate advance per character, in px
const charPx = (ch) => {
  const code = ch.codePointAt(0)
  if (code >= 0x2e80) return 16 // CJK & co.: full width
  if (ch >= '0' && ch <= '9') return 9.6
  if (' .,:;!|\'`'.indexOf(ch) >= 0) return 4.5
  if ('ijlft()[]'.indexOf(ch) >= 0) return 5
  if (ch === '-' || ch === '/') return 6.5
  if (ch === 'M' || ch === 'W' || ch === 'm' || ch === 'w' || ch === '@' || ch === '%') return 13
  if ('OQGDCH'.indexOf(ch) >= 0) return 12
  if (ch >= 'A' && ch <= 'Z') return 10.5
  return 8.2
}

/** Estimated width (px) of a text in the table font, scaled for another size/weight. */
export function estimateTextPx(text, scale = 1) {
  if (text == null) return 0
  let w = 0
  for (const ch of String(text)) w += charPx(ch)
  return w * scale
}

// kind → font of the canvas, and the estimate's scale (semibold paints wider)
const FONTS = {
  cell: { font: '400 16px', scale: 1 }, header: { font: '600 16px', scale: 1.06 },
  badge: { font: '600 13.75px', scale: 0.86 }, button: { font: '600 14px', scale: 0.875 },
}
const FAMILY = '"Oracle Sans", -apple-system, system-ui, "Segoe UI", "Helvetica Neue", Arial, sans-serif'

let canvas = null
function measuring() {
  const doc = typeof document !== 'undefined' ? document : null
  try {
    if (!doc || !doc.fonts || !doc.fonts.check('400 16px "Oracle Sans"') || !doc.fonts.check('600 16px "Oracle Sans"')) return null
    canvas = canvas || doc.createElement('canvas').getContext('2d')
    return canvas
  } catch (err) { return null }
}

/** The width of a text as a 'cell', a 'header', a 'badge' or a 'button' paints it. */
export function textPx(text, kind) {
  if (text == null) return 0
  const { font, scale } = FONTS[kind]
  const context = measuring()
  if (!context) return estimateTextPx(text, scale)
  context.font = font + ' ' + FAMILY
  return context.measureText(String(text)).width
}

/** A content's width as a column's: the estimate's error, or only the rounding and the cell's border. */
export const withSlack = (px) => (measuring() ? Math.ceil(px) + 2 : Math.ceil(px * 1.04 + 4))
