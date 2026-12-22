import { useLayoutEffect, type RefObject } from 'react'
import { applyFrozen, type FrozenSpec } from './frozenPlan'

export { frozenSpecOf, type FrozenSpec } from './frozenPlan'

/** Keeps the frozen cells of the table inside `ref` stuck after every render and resize. */
export function useFrozenColumns(ref: RefObject<HTMLElement | null>, spec: FrozenSpec, columns: number) {
  useLayoutEffect(() => {
    const table = ref.current?.querySelector('table')
    if (!table) return
    const apply = () => applyFrozen(table, spec, columns)
    apply()
    if (spec.start + spec.end === 0 || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(apply)
    observer.observe(table)
    return () => observer.disconnect()
  })
}
