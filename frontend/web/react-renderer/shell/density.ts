import { useCallback, useEffect, useState } from 'react'
import { DENSITY_KEY, effectiveDensity, type Density } from '@rn/core/density'

/**
 * App-wide density on the web (`@App(density)` / `@App(densityToggle)`, wave 1 §1): the rule is the
 * phone's and every web renderer's (core/density.ts, conformance/client/density.json) — the user's
 * stored choice (`localStorage['mateu-density']`, shared by every web renderer) applies only when the
 * app offers the "Compact view" switch. `compact` puts `data-mateu-density="compact"` on <html>; each
 * design system maps it to its own density in its stylesheet (Primer small controls, UI5
 * `ui5-content-density-compact`, SLDS compact tables and spacing) — font sizes stay.
 */
export const DENSITY_ATTRIBUTE = 'data-mateu-density'
/** Dispatched on window when the density changes (views that size things by code listen). */
export const DENSITY_EVENT = 'mateu-density-changed'

function storedDensity(): string | null {
  try { return window.localStorage.getItem(DENSITY_KEY) } catch { return null }
}

/** Whether the page is compact now. */
export const pageIsCompact = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.getAttribute(DENSITY_ATTRIBUTE) === 'compact'

/** Puts the density on <html> (absent = the ordinary one) and tells whoever listens. */
export function applyPageDensity(density: Density): void {
  const html = document.documentElement
  if (density === 'compact') html.setAttribute(DENSITY_ATTRIBUTE, 'compact')
  else html.removeAttribute(DENSITY_ATTRIBUTE)
  window.dispatchEvent(new CustomEvent(DENSITY_EVENT, { detail: density }))
}

export interface DensityControl {
  compact: boolean
  /** The app offers the "Compact view" switch (`AppDto.densityToggle`). */
  offered: boolean
  toggle: () => void
}

/** The app shell's density: applied to the page, and the switch's state. */
export function useDensity(app: Record<string, unknown>): DensityControl {
  const offered = app['densityToggle'] === true
  const [stored, setStored] = useState<string | null>(storedDensity)
  const density = effectiveDensity(app['density'], offered, stored)
  useEffect(() => { applyPageDensity(density) }, [density])
  // another tab of the origin switched it
  useEffect(() => {
    const on = (e: StorageEvent) => { if (e.key === DENSITY_KEY) setStored(e.newValue) }
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [])
  const toggle = useCallback(() => {
    const next: Density = density === 'compact' ? 'default' : 'compact'
    try { window.localStorage.setItem(DENSITY_KEY, next) } catch { /* this page only */ }
    setStored(next)
  }, [density])
  return { compact: density === 'compact', offered, toggle }
}

/** Whether the page is compact, re-rendering when it changes (a table's condensed cell padding). */
export function useCompactPage(): boolean {
  const [compact, setCompact] = useState(pageIsCompact)
  useEffect(() => {
    const on = () => setCompact(pageIsCompact())
    window.addEventListener(DENSITY_EVENT, on)
    return () => window.removeEventListener(DENSITY_EVENT, on)
  }, [])
  return compact
}
