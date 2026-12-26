import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MateuSession, OverlayOpenerContext } from '@rn/core/MateuSession'
import type { MateuViewController } from '@rn/core/MateuViewController'
import { upsertOverlay, withOverlayState } from '@rn/renderer/patternGaps'
import { runBoundOverlayAction } from '@rn/core/recordEditing'
import { overlayExit } from '@rn/core/overlayExit'
import { commitFocused } from '@rn/core/commitFocused'

type Dict = Record<string, unknown>

export interface OverlayEntry {
  component: unknown
  title: string
  opener?: OverlayOpenerContext
  revision: number
  state: Dict
}

export interface OverlaysState {
  entries: OverlayEntry[]
  session: MateuSession
  open: (component: unknown, state: unknown, data: unknown, opener?: OverlayOpenerContext) => void
  /** Closes the top one, its work done (`CloseModal`): nothing is asked. */
  closeTop: () => void
  /** The user leaves one (Escape, ✕, backdrop…): asks first when it holds unsaved changes. True = closed. */
  leave: (component: unknown) => Promise<boolean>
  /** The view drawn inside an overlay (its content): what a bound overlay's Apply reads. */
  onContent: (component: unknown, controller: MateuViewController) => void
}

/**
 * The session's overlay hooks: a Dialog / Drawer fragment (Add) opens a layer, `CloseModal` closes
 * the top one. The stacking rules (an overlay re-sent by id replaces itself, a state update aimed
 * at an open one) are the React Native renderer's, reused as they are (patternGaps.ts).
 */
export function useOverlays(session: MateuSession): OverlaysState {
  const [entries, setEntries] = useState<OverlayEntry[]>([])
  const open = useCallback((component: unknown, _state: unknown, _data: unknown, opener?: OverlayOpenerContext) => {
    const meta = ((component as Dict)?.['metadata'] as Dict) ?? {}
    const title = String(meta['headerTitle'] ?? meta['title'] ?? '')
    const state = { ...((meta['initialData'] as Dict) ?? {}) }
    setEntries((o) => upsertOverlay(o, { component, title, opener, revision: 0, state }))
  }, [])
  const closeTop = useCallback(() => setEntries((o) => o.slice(0, -1)), [])
  // the latest stack and each open overlay's content view, for a bound overlay's Apply / Cancel
  const entriesRef = useRef(entries)
  entriesRef.current = entries
  const contents = useRef(new Map<unknown, MateuViewController>())
  const onContent = useCallback((component: unknown, controller: MateuViewController) => {
    contents.current.set(component, controller)
  }, [])
  useEffect(() => {
    const open = new Set(entries.map((e) => e.component))
    for (const key of [...contents.current.keys()]) if (!open.has(key)) contents.current.delete(key)
  }, [entries])
  const exit = useMemo(() => overlayExit<unknown>({
    session,
    contentOf: (component) => contents.current.get(component),
    close: (component) => setEntries((o) => o.filter((e) => e.component !== component)),
    commitFocused,
  }), [session])
  useEffect(() => {
    // a bound overlay's footer (core/recordEditing.ts): Apply writes into the opener, never sent
    session.boundOverlayAction = (actionId) => {
      const top = entriesRef.current[entriesRef.current.length - 1]
      return runBoundOverlayAction(actionId, top, top ? contents.current.get(top.component) : null, () => setEntries((o) => o.slice(0, -1)))
    }
    session.updateOverlayState = (id, state) => {
      let took = false
      setEntries((o) => {
        const next = withOverlayState(o, id, state)
        took = !!next
        return next ?? o
      })
      return took
    }
  }, [session])
  return { entries, session, open, closeTop, leave: exit.leave, onContent }
}

