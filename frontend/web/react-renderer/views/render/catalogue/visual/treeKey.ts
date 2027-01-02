/**
 * The keys of a tree table, on a cell of its tree column (the web renderers' treeKeys.ts): Right opens a
 * closed row and Left closes an open one (mirrored right to left); Enter does what the cell offers (its
 * button, its link) or, when it offers nothing, opens or closes the row; Up and Down go to the next row.
 */
export type TreeKeyDoes = 'open' | 'close' | 'run' | 'up' | 'down'

export function treeKey(key: string, row: { hasChildren: boolean; open: boolean; offers: boolean; rtl?: boolean }): TreeKeyDoes | undefined {
  if (key === 'ArrowUp') return 'up'
  if (key === 'ArrowDown') return 'down'
  if (key === 'Enter' && row.offers) return 'run'
  if (!row.hasChildren) return undefined
  if (key === 'Enter') return row.open ? 'close' : 'open'
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return undefined
  const forward = key === (row.rtl ? 'ArrowLeft' : 'ArrowRight') // i18n-ok
  return forward === row.open ? undefined : forward ? 'open' : 'close'
}
