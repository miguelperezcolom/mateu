/**
 * Leaving an overlay (a Drawer or a Dialog) WITHOUT finishing it: Escape, the ✕, the backdrop,
 * Android's Back, the previous / next arrows. Every one of them goes through here, so what is typed
 * in the overlay is never lost without asking — the same question its Cancel asks. Closing it
 * because its work is DONE (the server's CloseModal, a bound Apply) does not: that is the host's
 * plain close, with nothing left to ask about.
 *
 * Only the edits of the overlay being left count: the page and the overlays under it stay open.
 */
export interface OverlayExitHost {
  /** Whether the view (or an island in it) has unsaved changes (MateuSession.unsavedChangesIn). */
  unsavedChangesIn(view: unknown): boolean;
  /** Asks; true = discard (MateuSession.confirmDiscard). */
  confirmDiscard(): Promise<boolean>;
}

export interface OverlayExit<T> {
  /** True when the overlay was closed. A second request while the question is open is ignored. */
  leave(overlay: T): Promise<boolean>;
}

export function overlayExit<T>(options: {
  session: OverlayExitHost;
  /** The view drawn inside the overlay (none: nothing was typed in it). */
  contentOf(overlay: T): unknown;
  close(overlay: T): void;
  /** Hands over what the focused control still holds: some commit only when they lose the focus. */
  commitFocused?(): Promise<void>;
}): OverlayExit<T> {
  let asking = false;
  return {
    async leave(overlay) {
      if (asking) return false;
      asking = true;
      try {
        const view = options.contentOf(overlay);
        if (view) {
          if (!options.session.unsavedChangesIn(view)) await options.commitFocused?.();
          if (options.session.unsavedChangesIn(view) && !(await options.session.confirmDiscard())) return false;
        }
        options.close(overlay);
        return true;
      } finally {
        asking = false;
      }
    },
  };
}
