/**
 * The ink for a text on `colorOf(value)`. A tone brings the kit's own pair, but a colour the
 * application writes (#d97706) can be too light for the white ink: then the text is black.
 */
export function inkOn(value: unknown): string {
  const hex = typeof value === 'string' ? /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1] : undefined
  if (!hex) return 'var(--fgColor-onEmphasis)'
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (luminance + 0.05) >= 4.5 ? '#ffffff' : '#000000'
}
