/**
 * An accordion keeps ONE panel open, or none (the documented AccordionLayout, as Vaadin's): opening a
 * panel closes the open one. The panel the wire marks active starts open; with none marked, all start
 * closed. Plain TypeScript: tested without a DOM.
 */
type Meta = Record<string, unknown>

/** The panel the wire opens: the first one marked `active` (or `open`); null when none is. */
export const wireOpen = (panels: Meta[]): number | null => {
  const i = panels.findIndex((m) => m['active'] === true || m['open'] === true)
  return i < 0 ? null : i
}

/**
 * The open panel once panel `i` says it is open or closed. A design system reports every change,
 * the ones it was told to make too: the panel closed because another opened must not close that one.
 */
export const afterToggle = (current: number | null, i: number, open: boolean): number | null =>
  open ? i : current === i ? null : current
