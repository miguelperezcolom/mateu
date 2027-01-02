import { DRAG_THRESHOLD } from '../../../../../../app/react-native/src/renderer/planningDrag.ts'

/** A gesture on the planning board: a block moved or resized, or a range of empty days. */
export interface Drag { mode: 'move' | 'resize' | 'range'; blockId?: string; resourceId: string; x0: number; y0: number; startIdx: number; endIdx: number; dx: number; target?: string }

export interface Drop { action: 'moveActionId' | 'resizeActionId' | 'rangeSelectActionId'; params: Record<string, unknown> }

/**
 * Whether the pointer went far enough to be a drag and not a click. A block is moved in BOTH
 * directions — straight down is another resource on the same days —; a resize and a range only have
 * days, so only the horizontal distance counts for them.
 */
export const isDrag = (mode: Drag['mode'], dx: number, dy: number): boolean =>
  Math.abs(dx) > DRAG_THRESHOLD || (mode === 'move' && Math.abs(dy) > DRAG_THRESHOLD)

/** What releasing the pointer runs, or null when the block is where it was. */
export function dropOf(d: Drag, board: { count: number; dayWidth: number; startAt: (position: number) => string; endAt: (position: number) => string }): Drop | null {
  // positions are columns of the board (planningAxis.ts): days, or slots of the hours of a day
  const { count, dayWidth, startAt, endAt } = board
  const shift = Math.round(d.dx / dayWidth)
  if (d.mode === 'move') {
    const len = d.endIdx - d.startIdx
    const s = shift === 0 ? d.startIdx : Math.max(0, Math.min(count - 1 - len, d.startIdx + shift))
    const target = d.target ?? d.resourceId
    if (s === d.startIdx && target === d.resourceId) return null
    return { action: 'moveActionId', params: { _blockId: d.blockId, _resourceId: target, _start: startAt(s), _end: endAt(s + len) } }
  }
  if (d.mode === 'resize') {
    const e = Math.max(d.startIdx, Math.min(count - 1, d.endIdx + shift))
    if (e === d.endIdx) return null
    return { action: 'resizeActionId', params: { _blockId: d.blockId, _resourceId: d.resourceId, _start: startAt(d.startIdx), _end: endAt(e) } }
  }
  const b = Math.max(0, Math.min(count - 1, d.startIdx + shift))
  return { action: 'rangeSelectActionId', params: { _resourceId: d.resourceId, _start: startAt(Math.min(d.startIdx, b)), _end: endAt(Math.max(d.startIdx, b)) } }
}
