/**
 * `@kit/icons` = the Octicons. A re-export keeps the bundle to the icons the views name: they import
 * them by name (never a namespace), so the rest are tree-shaken away.
 */
export * from '@primer/octicons-react'

import React from 'react'
import type { Icon as Octicon } from '@primer/octicons-react'

/**
 * Four icons the Octicons do not have, drawn here for Mateu on their 16-pixel grid with their
 * 1.5-pixel line: the wire names them (IconKey Bed, Car, Coffee, Cutlery).
 */
const own = (name: string, d: string): Octicon => {
  const C = ({ size = 16, className, fill, style, ...aria }: { size?: number | string; className?: string; fill?: string; style?: React.CSSProperties; 'aria-label'?: string }) => {
    const px = typeof size === 'number' ? size : ({ small: 16, medium: 32, large: 64 } as Record<string, number>)[size] ?? 16
    const label = aria['aria-label']
    return React.createElement('svg', {
      className: ['octicon', `octicon-${name}`, className].filter(Boolean).join(' '), viewBox: '0 0 16 16', width: px, height: px,
      'aria-hidden': label ? undefined : true, 'aria-label': label, role: label ? 'img' : undefined, focusable: false,
      style: { display: 'inline-block', overflow: 'visible', verticalAlign: 'text-bottom', ...style },
    }, React.createElement('path', { d, fill: 'none', stroke: fill ?? 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))
  }
  return C as unknown as Octicon
}

export const BedIcon = own('bed', 'M1.75 3v10M1.75 11h12.5M14.25 13V8.75a2 2 0 0 0-2-2H7V11M4.4 8.6a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2')
export const CarIcon = own('car', 'M1.75 11.25v-3l1.5-1 1.4-3.2a1 1 0 0 1 .9-.55h4.9a1 1 0 0 1 .9.55l1.4 3.2 1.5 1v3ZM3.25 7.25h9.5M3.4 11.25v1.5M12.5 11.25v1.5M4.5 9.25h.01M11.5 9.25h.01')
export const CoffeeIcon = own('coffee', 'M2.75 6.25h8.5v4.5a2.5 2.5 0 0 1-2.5 2.5h-3.4a2.5 2.5 0 0 1-2.5-2.5ZM11.25 7.25h1a1.75 1.75 0 0 1 0 3.4h-1M5.25 1.75v2M8.75 1.75v2')
export const CutleryIcon = own('cutlery', 'M4.25 1.75v12.5M2 1.75v3a2.25 2.25 0 0 0 4.5 0v-3M11.5 14.25V1.75c-1.6.8-2.4 2.6-2.4 4.6 0 1.5.8 2.4 2.4 2.6')
