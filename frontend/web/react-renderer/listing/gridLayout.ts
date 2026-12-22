// User-switchable result views (`gridLayouts` on the wire) in the React renderers: which layouts a
// listing offers, the one to draw and what a saved view does to it. The store (localStorage
// `mateu-grid-layouts`, {`${pathname}#${listingId}`: layout}) is the web renderer's, so a choice made
// here is the same choice in the Vaadin renderer. No React here: node's test runner reads it.
import {
  chosenGridLayout, gridLayoutScope, offeredGridLayouts, readGridLayout, writeGridLayout,
} from '../../monorepo/libs/mateu/src/mateu/ui/infra/gridLayoutStore.ts' // relative: node's test runner reads it too

export { gridLayoutScope, readGridLayout, writeGridLayout }

type Dict = Record<string, unknown>

/** What a listing offers: the layouts the user may switch between (none = no switcher) and its default. */
export interface GridLayoutChoices {
  /** two or more layouts, in the declared order — empty when the listing offers no choice */
  offered: string[]
  /** the layout the listing opens with when the user chose none (the wire's `gridLayout`) */
  wireDefault: string
}

const normalised = (layout: unknown): string => {
  const l = String(layout ?? '')
  return l === 'card' ? 'cards' : l
}

/** The layout the listing declares (`gridLayout`, an older server's `listingType`), `auto` = a table. */
export const declaredGridLayoutOf = (metadata: Dict): string => normalised(metadata['gridLayout'] ?? metadata['listingType'] ?? 'auto') || 'auto'

/**
 * The listing's choices. `drawable` narrows them to the layouts a renderer draws (fewer than two left:
 * no choice). The default is the declared layout when it is one of them, else the first.
 */
export function gridLayoutChoicesOf(metadata: Dict, drawable?: readonly string[]): GridLayoutChoices {
  const declared = declaredGridLayoutOf(metadata)
  const raw = Array.isArray(metadata['gridLayouts']) ? (metadata['gridLayouts'] as unknown[]).map(normalised) : []
  const offered: string[] = offeredGridLayouts(drawable ? raw.filter((l) => drawable.includes(l)) : raw)
  if (!offered.length) return { offered: [], wireDefault: declared }
  const wireDefault = offered.includes(declared) ? declared : declared === 'auto' && offered.includes('table') ? 'table' : offered[0]
  return { offered, wireDefault }
}

/** The layout to draw: the remembered choice when it is still offered, else the default. */
export const activeGridLayoutOf = (choices: GridLayoutChoices, remembered: string | undefined): string =>
  choices.offered.length ? chosenGridLayout(choices.offered, choices.wireDefault, remembered) ?? choices.wireDefault : choices.wireDefault

/**
 * What applying a saved view does to the layout: the view's `_gridLayout` when the listing offers it,
 * the default when the view carries none (it was saved on the default), null = leave it as it is (the
 * listing offers no choice, or the view's layout is not one of them any more: dropped).
 */
export function gridLayoutOfView(choices: GridLayoutChoices, viewLayout: string | undefined): string | null {
  if (!choices.offered.length) return null
  if (!viewLayout) return choices.wireDefault
  return choices.offered.includes(viewLayout) ? viewLayout : null
}

/** The layout a saved view keeps (savedViewsStore.layoutValuesOf writes it only when it is not the default). */
export const gridLayoutForView = (choices: GridLayoutChoices, active: string): string | undefined =>
  choices.offered.length ? active : undefined
