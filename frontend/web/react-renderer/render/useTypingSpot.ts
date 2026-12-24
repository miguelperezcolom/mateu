import { useLayoutEffect, useRef } from 'react'
import { backTo, typingSpot, type Spot } from './typingSpot'

/** Keeps the focus and the caret when `version` (what the view is drawn anew by) changes on the same screen. `asked`: a
 *  rejected save wants the focus elsewhere. → the ref for the
 *  element drawn anew: the old one while rendering, the new one afterwards. */
export function useTypingSpot(version: number, screen: string, asked: () => boolean) {
  const root = useRef<HTMLDivElement | null>(null)
  const drawn = useRef({ version, screen })
  const spot = useRef<Spot | null>(null)
  // read while the old inputs are still there: React takes them away before any effect runs
  if (drawn.current.version !== version) {
    spot.current = drawn.current.screen === screen && !asked() ? typingSpot(root.current) : null
    drawn.current = { version, screen }
  }
  useLayoutEffect(() => {
    if (spot.current) backTo(root.current, spot.current)
    spot.current = null
  }, [version])
  return root
}
