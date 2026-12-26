import React from 'react'
import { trendArrow, trendLook as sharedTrendLook } from '@infra/ui/trendLook.ts'
import { interpolate } from '@rn/core/expressions'
import { useController } from '@mr/render/ViewHost'
import { childrenOf, glyph, list, metaOf, slotOf, str, type CatalogueProps, type Dict } from '@mr/render/wire'

export type { CatalogueProps, Dict }
export { childrenOf, glyph, list, metaOf, slotOf, str }


/** `${…}` over the view's state, data and the app's state. */
export function useText(state: Dict, data?: unknown) {
  const controller = useController()
  const ctx = { state, data, appState: controller.session.appState, appData: controller.session.appData }
  return (v: unknown) => (v == null ? '' : interpolate(String(v), ctx))
}

/** A wire palette name (success, warning, error/danger, contrast, primary, info…) → a Primer Label variant. */
export function labelVariant(color?: unknown): 'default' | 'primary' | 'secondary' | 'accent' | 'success' | 'attention' | 'severe' | 'danger' | 'done' {
  switch (str(color).toLowerCase()) {
    case 'success': case 'ok': case 'green': return 'success'
    case 'warning': case 'attention': case 'yellow': case 'orange': return 'attention'
    case 'error': case 'danger': case 'red': return 'danger'
    case 'contrast': case 'primary': return 'primary'
    case 'info': case 'accent': case 'blue': return 'accent'
    case 'done': case 'purple': return 'done'
    case 'severe': return 'severe'
    default: return 'secondary'
  }
}

/**
 * A trend → the Primer foreground token, its mark and its meaning (libs/mateu trendLook: an arrow and
 * a colour only for a REAL trend — "▲ of 5" was a count drawn as growth —, `lowerIsBetter` applied).
 * `label` is the text beside it; `delta`: that text is a change by definition (Stat, ComparisonCard).
 */
export function trendLook(trend?: unknown, lowerIsBetter?: unknown, label?: unknown, delta = false): { color: string; mark: string; tone: 'good' | 'bad' | 'neutral' } {
  const look = sharedTrendLook(trend, label, lowerIsBetter, delta)
  const color = look.tone === 'good' ? 'var(--fgColor-success)' : look.tone === 'bad' ? 'var(--fgColor-danger)' : 'var(--fgColor-muted)'
  return { color, mark: trendArrow(look.direction), tone: look.tone }
}


/** An element that runs an action on click and on Enter/Space, like a button (null action: inert). */
export function pressable(onPress: (() => void) | null | undefined, label?: string, className = ''): React.HTMLAttributes<HTMLElement> {
  if (!onPress) return className ? { className } : {}
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    onClick: onPress,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPress() }
    },
    className: `${className} mateu-st-pressable`.trim(),
  }
}
