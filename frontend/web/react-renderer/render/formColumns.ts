/**
 * The column tracks of a form that declares at most `columns`: as many as fit at 16rem each, never
 * more than declared (a plain auto-fit drew four fields of a two-column form in one row).
 */
export function formColumnsOf(columns: number): string {
  if (!(columns > 1)) return '1fr'
  const share = `calc((100% - ${columns - 1} * var(--stack-gap-normal, 1rem)) / ${columns})`
  return `repeat(auto-fit, minmax(max(min(16rem, 100%), ${share}), 1fr))`
}
