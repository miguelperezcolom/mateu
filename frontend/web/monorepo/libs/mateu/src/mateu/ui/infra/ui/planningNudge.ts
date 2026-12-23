/**
 * A move or resize prepared WITHOUT dragging (WCAG 2.1.1 Keyboard, 2.5.7 Dragging Movements): the
 * focused block's arrow keys, or the buttons of its tool row, nudge it a day or a row at a time;
 * Enter / Apply sends the same action the drag would.
 */
export interface PendingChange {
    blockId: string
    mode: 'move' | 'resize'
    resourceId: string
    startIdx: number
    endIdx: number
    originResourceId: string
    originStartIdx: number
    originEndIdx: number
}

/** The pending change after one nudge (pure; tested). A move keeps the length inside the window
 *  and walks the resource rows; a resize moves the END edge, never before the start. */
export const nudged = (p: PendingChange, nudge: { days?: number, rows?: number, length?: number },
                       resourceIds: string[], windowDays: number): PendingChange => {
    if (nudge.length) {
        const endIdx = Math.max(p.startIdx, Math.min(windowDays - 1, p.endIdx + nudge.length))
        return { ...p, mode: 'resize', resourceId: p.originResourceId, endIdx }
    }
    const length = p.endIdx - p.startIdx
    const startIdx = Math.max(0, Math.min(windowDays - 1 - length, p.startIdx + (nudge.days ?? 0)))
    const row = resourceIds.indexOf(p.resourceId)
    const nextRow = Math.max(0, Math.min(resourceIds.length - 1, row + (nudge.rows ?? 0)))
    return { ...p, mode: 'move', startIdx, endIdx: startIdx + length, resourceId: resourceIds[nextRow] ?? p.resourceId }
}

/** Whether a pending change changes anything. */
export const pendingChanged = (p: PendingChange | null) => !!p
    && (p.resourceId !== p.originResourceId || p.startIdx !== p.originStartIdx || p.endIdx !== p.originEndIdx)
