/**
 * The busy button — what the control the user pressed shows while its action runs, what a screen
 * reader is told and whether the page-wide wait indicator (the "veil": the busy bar on top) comes.
 * Held to conformance/client/busy-button.json, the corpus every renderer runs (libs/mateu
 * busyButton.ts, Redwood poc/busy.mjs, IntelliJ BusyButton.kt); this module also serves the React
 * web renderers (Primer, UI5, SLDS — react-renderer/resilience/pressedControl.ts draws it).
 *
 * - A pressed control is marked busy (aria-busy, a spinner INSIDE it, its width kept) and shows the
 *   action's `busyLabel` ("Saving…") beside the spinner — else its own label; an icon-only control
 *   shows the spinner alone. The rest of the screen stays usable: no veil.
 * - The busy label is announced ONCE when the run starts (politely); nothing when it ends — the
 *   result's own message speaks for it.
 * - A run with no pressed control (a keyboard shortcut, a trigger) shows the veil as before.
 * - A background action (`background`, an autosave) shows nothing and says nothing.
 *
 * Pure.
 */

/** The action as it is on the wire (a component's `actions[]` entry); only what the busy state reads. */
export interface BusyAction {
  id?: string | null;
  /** What the pressed control says while the action runs; absent/null/blank: its own label. */
  busyLabel?: string | null;
  /** A background action: never busy, never announced, never veiled. */
  background?: boolean | null;
}

export interface BusyAsked {
  /** null: no action on the wire (a framework action, a route button). */
  action: BusyAction | null;
  /** The label the control shows now; null/blank for an icon-only control. */
  label: string | null;
  /** Whether the run started from a pressed control. */
  pressed: boolean;
}

export interface BusyPresentation {
  /** The control is marked busy: aria-busy, a spinner inside it, its width kept. */
  busy: boolean;
  /** The words next to the spinner; null: the spinner alone (icon-only) or not busy. */
  text: string | null;
  /** Said once, politely, when the run starts; null: nothing. */
  announce: string | null;
  /** Whether the page-wide wait indicator comes for this run. */
  veil: 'hidden' | 'shown';
}

const trimmed = (s: unknown): string | null => {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  return t ? t : null;
};

/** The action's busy label, trimmed; null when it has none (absent, null or blank). */
export function busyLabelOf(action: BusyAction | null | undefined): string | null {
  return trimmed(action?.busyLabel);
}

/** What a control shows, what is said and whether the veil comes while `asked.action` runs. */
export function busyPresentation(asked: BusyAsked): BusyPresentation {
  if (asked.action?.background === true) return { busy: false, text: null, announce: null, veil: 'hidden' };
  const busyLabel = busyLabelOf(asked.action);
  if (!asked.pressed) return { busy: false, text: null, announce: busyLabel, veil: 'shown' };
  const label = trimmed(asked.label);
  return { busy: true, text: label === null ? null : busyLabel ?? label, announce: busyLabel, veil: 'hidden' };
}

/** What is announced when `action` starts running (pressed or not: the words are the same). */
export function busyAnnouncement(action: BusyAction | null | undefined): string | null {
  return busyPresentation({ action: action ?? null, label: null, pressed: false }).announce;
}
