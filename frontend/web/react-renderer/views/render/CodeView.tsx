import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CodePlace, MateuCode } from '@infra/ui/mateu-code.ts'
import { noteKeys, type CodeNoteLines } from '@infra/ui/codeText.ts'
import { useRun } from '@mr/render/wire'

type Dict = Record<string, unknown>

/** The element is the web renderer's own <mateu-code> (Lit), fetched with the first code on a screen. */
let loading: Promise<unknown> | undefined
const loadElement = () => (loading ??= import('@infra/ui/mateu-code.ts').catch((e) => { loading = undefined; throw e }))

function useElement() {
  const [ready, setReady] = useState(() => !!customElements.get('mateu-code'))
  useEffect(() => {
    let gone = false
    if (!ready) void loadElement().then(() => { if (!gone) setReady(true) }, () => { /* the plain text stays */ })
    return () => { gone = true }
  }, [ready])
  return ready
}

/** What a person did with each code, across the redraws: every answer draws the view anew (ViewBody's key). */
const places = new Map<string, CodePlace>()

/** What the element takes from the design system around it. */
const THEME = {
  '--lumo-border-radius-m': 'var(--borderRadius-medium, 6px)',
  '--lumo-font-family': 'inherit',
  '--lumo-base-color': 'var(--mateu-code-background)',
  '--lumo-body-text-color': 'var(--mateu-code-text)',
} as React.CSSProperties

/**
 * A piece of code, or what changed from one version to another: the very element the Vaadin renderer
 * draws (monospace, Copy, numbers, difference, two columns, lines picked with Shift, notes under their
 * line). What a note holds is drawn here, in the slot its key names, so a field being written in it is
 * not drawn again with the code. The text is never a template nor HTML.
 */
export function CodeView({ metadata: m, style, content }: {
  metadata: Dict; style?: React.CSSProperties; content: (component: unknown) => React.ReactNode
}) {
  const ready = useElement()
  const run = useRun()
  const latest = useRef(run)
  latest.current = run
  const element = useRef<MateuCode>(null)
  const notes = noteKeys((m['notes'] as (CodeNoteLines & { content?: unknown })[] | undefined) ?? [])

  // properties, not attributes: the same ones the Vaadin renderer sets (renderers/codeRenderer.ts)
  useLayoutEffect(() => {
    const el = element.current
    if (!el) return
    el.code = String(m['code'] ?? '')
    el.language = m['language'] ? String(m['language']) : undefined
    el.fileName = m['fileName'] ? String(m['fileName']) : undefined
    el.previous = m['before'] == null ? undefined : String(m['before'])
    el.lineNumbers = m['lineNumbers'] === true
    el.firstLine = Number(m['firstLine'] ?? 1) || 1
    el.wrapLines = m['wrapLines'] === true
    el.toggleAttribute('wrapLines', m['wrapLines'] === true)
    el.lineActionId = m['lineActionId'] ? String(m['lineActionId']) : undefined
    el.sideBySide = m['sideBySide'] === true
    el.notes = notes.map(({ key, line, endLine, side, drawn }) => ({ key, line, endLine, side, drawn }))
  })
  const key = `${String(m['fileName'] ?? '')}\u0000${String(m['code'] ?? '')}\u0000${String(m['before'] ?? '')}`
  useLayoutEffect(() => {
    const el = element.current
    if (!el) return
    const place = places.get(key)
    if (place) void el.resume(place)
    // before the node leaves the page: its focus is still in it
    return () => { places.set(key, el.place()) }
  }, [ready, key])
  useEffect(() => {
    const el = element.current
    if (!el) return
    const onAction = (e: Event) => {
      if (e.target !== el) return
      e.stopPropagation()
      const { actionId, parameters } = (e as CustomEvent<{ actionId: string; parameters: Dict }>).detail
      latest.current(actionId, parameters)
    }
    el.addEventListener('action-requested', onAction)
    return () => el.removeEventListener('action-requested', onAction)
  }, [ready])

  if (!ready) return <pre style={{ overflow: 'auto', ...style }} tabIndex={0}>{String(m['code'] ?? '')}</pre>
  return React.createElement('mateu-code', { ref: element, style: { ...THEME, ...style } },
    notes.filter((note) => note.drawn).map((note) => <div slot={note.key} key={note.key}>{content(note.content)}</div>))
}
