// The web MatrixGrid's keyboard, as pure rules (the drawing contract of design/backoffice-components.md
// "Wave 2 — as built"): arrows move the focused cell, Shift+arrows extend the selection, Space selects the
// focused cell, Ctrl/⌘+Space toggles it, Escape clears, Enter / F2 edit, and a printable character on an
// editable cell starts the edit with it. The selection and editing rules themselves are the React
// Native core's (`@rn/renderer/matrixModel`, held to the client corpora).

export interface KeyLike { key: string; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }

export type GridKeyIntent =
  | { kind: 'move'; dr: number; dc: number; extend: boolean }
  | { kind: 'select' }
  | { kind: 'toggle' }
  | { kind: 'clear' }
  | { kind: 'edit' }
  | { kind: 'type'; char: string }
  | { kind: 'none' }

const MOVES: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }

/** What a key pressed on a focused cell (not editing) means. */
export function gridKeyIntent(e: KeyLike): GridKeyIntent {
  const mod = !!(e.ctrlKey || e.metaKey)
  const move = MOVES[e.key]
  if (move) return { kind: 'move', dr: move[0], dc: move[1], extend: !!e.shiftKey }
  if (e.key === ' ' || e.key === 'Spacebar') return mod ? { kind: 'toggle' } : { kind: 'select' }
  if (e.key === 'Escape') return { kind: 'clear' }
  if (e.key === 'Enter' || e.key === 'F2') return { kind: 'edit' }
  if (e.key.length === 1 && !mod && !e.altKey) return { kind: 'type', char: e.key }
  return { kind: 'none' }
}

/** The focused cell after a move, kept inside the grid. */
export function movedFocus(focus: { r: number; c: number }, dr: number, dc: number, rows: number, columns: number): { r: number; c: number } {
  const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, v))
  return { r: clamp(focus.r + dr, rows), c: clamp(focus.c + dc, columns) }
}

/** Where focus goes after a commit: Enter moves down, Tab right (Shift+Tab left), anything else stays. */
export function afterCommit(focus: { r: number; c: number }, how: 'enter' | 'tab' | 'shiftTab' | 'blur', rows: number, columns: number): { r: number; c: number } {
  if (how === 'enter') return movedFocus(focus, 1, 0, rows, columns)
  if (how === 'tab') return movedFocus(focus, 0, 1, rows, columns)
  if (how === 'shiftTab') return movedFocus(focus, 0, -1, rows, columns)
  return focus
}
