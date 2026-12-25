/**
 * A `bar` listing cell (GridColumn dataType `bar`; the row's value is a Bar {start, length, scale,
 * tone, label}): where the block goes on the track, in which tone, and what it says to a screen
 * reader. Held to conformance/client/bar-cells.json — the reference; Redwood (`poc/core/barCell.mjs`),
 * React Native (through `src/shared/mateuLib.ts`) and IntelliJ (`BarCell.kt`) run the same file.
 *
 * Platform-neutral on purpose (no DOM, no alias imports): the React Native core imports it as it is.
 */

export type BarTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

export interface BarGeometry {
    /** Where the block starts, as a percentage of the track (0–100, 2 decimals). */
    left: number
    /** How wide the block is, as a percentage of the track (≥ 0.5, 2 decimals). */
    width: number
    /** The block's tone, or null = the design system's accent colour. */
    tone: BarTone | null
    /** The text alternative: tooltip and accessible name. */
    label: string
}

const TONES: readonly string[] = ['success', 'warning', 'danger', 'info', 'neutral']
/** The narrowest block drawn: a zero-length span stays visible as a hairline. */
const MIN_WIDTH = 0.5

function finite(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null
    if (typeof value === 'string' && value.trim() !== '') {
        const n = Number(value)
        return Number.isFinite(n) ? n : null
    }
    return null
}

const round2 = (n: number): number => Math.round(n * 100) / 100
const clamp = (n: number): number => Math.min(100, Math.max(0, n))
/** A number with at most 2 decimals, no grouping, no trailing zeros. */
const written = (n: number): string => String(round2(n))

function toneOf(tone: unknown): BarTone | null {
    if (typeof tone !== 'string') return null
    const t = tone.trim().toLowerCase()
    const normalized = t === 'error' ? 'danger' : t
    return TONES.includes(normalized) ? normalized as BarTone : null
}

/** The block a bar value draws, or null when the value is not a bar (the cell stays empty). */
export function barGeometry(value: unknown): BarGeometry | null {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
    const bar = value as Record<string, unknown>
    const length = finite(bar.length)
    if (length === null) return null
    const start = finite(bar.start) ?? 0
    const declaredScale = finite(bar.scale)
    const scale = declaredScale !== null && declaredScale > 0 ? declaredScale : 100
    let left = clamp(start / scale * 100)
    const right = clamp((start + length) / scale * 100)
    let width = right - left
    if (width < MIN_WIDTH) {
        width = MIN_WIDTH
        if (left + width > 100) left = 100 - width
    }
    const label = typeof bar.label === 'string' && bar.label.trim() !== ''
        ? bar.label
        : `${written(start)} – ${written(start + length)} / ${written(scale)}`
    return { left: round2(left), width: round2(width), tone: toneOf(bar.tone), label }
}
