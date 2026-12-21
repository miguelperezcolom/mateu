import type React from 'react'

/** The layout properties a wire `style` may set on a design system's layout (the look stays the design system's). */
export const LAYOUT_STYLE = [
  'width', 'max-width', 'min-width', 'gap', 'padding',
  // the distance to what is above (a wizard's buttons under its fields)
  'margin-top',
  // how a box shares a row (an item overview's 22rem panel beside a growing main column)
  'flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-self', 'align-items', 'justify-content',
  // a pinned panel: only `sticky` is honoured (fixed/absolute would let data cover the page)
  'position', 'top',
]
/** A picture: how big it is and how it fits its box (a photo capped at 22rem, `object-fit: contain`). */
export const IMAGE_STYLE = [...LAYOUT_STYLE, 'height', 'min-height', 'max-height', 'aspect-ratio', 'object-fit', 'object-position', 'border-radius']
/** A box the server frames (a micro frontend, a raw element): its size, frame and spacing too. */
export const BOX_STYLE = [...LAYOUT_STYLE, 'height', 'min-height', 'max-height', 'margin', 'border', 'border-radius', 'overflow']

/**
 * A wire `style` (CSS text) → React style, keeping only the listed properties and never a value
 * that loads something (`url(…)`) or evaluates (`expression(…)`).
 */
export function styleOf(component: unknown, keep: string[] = LAYOUT_STYLE): React.CSSProperties {
  const raw = String((component as Record<string, unknown> | null)?.['style'] ?? '')
  const out: Record<string, string> = {}
  for (const decl of raw.split(';')) {
    const at = decl.indexOf(':')
    if (at < 0) continue
    const prop = decl.slice(0, at).trim().toLowerCase()
    const value = decl.slice(at + 1).trim()
    if (!keep.includes(prop) || !value || /url\(|expression\(/i.test(value)) continue
    if (prop === 'position' && value !== 'sticky') continue
    out[prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value
  }
  return out as React.CSSProperties
}

/**
 * A Markdown's own style: its text keeps a reading width (72 characters; base.css `.mateu-markdown`),
 * its code blocks and tables take the whole width. One that declares a `max-width` sets it for all of it.
 */
export function markdownStyle(style: React.CSSProperties): React.CSSProperties {
  return { '--mateu-markdown-measure': style.maxWidth ? 'none' : '72ch', minWidth: 0, ...style } as React.CSSProperties
}

/** Marks the paragraphs that are nothing but one piece of code, a file's path (sanitised HTML in and out): they keep no reading width. */
export const codeLines = (html: string): string =>
  html.replace(/<p>(<code>[^<]*<\/code>)<\/p>/g, '<p class="mateu-md-code-line">$1</p>')
