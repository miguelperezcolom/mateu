import { type ReactNode, useContext, useEffect, useState } from 'react';
import { ViewControllerContextForHooks } from './MateuViewHost';

/**
 * Whether `actionId` is in flight on the view this control belongs to: the pressed control shows
 * itself busy (and takes no second press) until the answer arrives — the web's pendingIndicator.
 * Outside a view host (a shell's own button) it is never pending.
 */
export function usePendingAction(actionId: string | null | undefined): boolean {
  return useBusyAction(actionId).pending;
}

export interface BusyAction {
  /** In flight: the control takes no second press. */
  pending: boolean;
  /** Pressed and in flight: the control shows the spinner inside it (core/busyButton.ts). */
  busy: boolean;
  /** The words beside the spinner for a control labelled `label` — the busy label, else `label`. */
  busyText: (label: string) => string | null;
}

/**
 * The busy button (core/busyButton.ts) of `actionId`: in flight, busy (a press: spinner inside the
 * control, with the action's busy label) and, while busy, the page-wide bar stays away — the control
 * shows the wait itself (the session activity's own-indicator hold; ServerActivityBar).
 */
export function useBusyAction(actionId: string | null | undefined): BusyAction {
  const controller = useContext(ViewControllerContextForHooks);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!controller || !actionId) return undefined;
    return controller.subscribePending(() => setTick((t) => t + 1));
  }, [controller, actionId]);
  const pending = !!controller && !!actionId && controller.isPending(actionId);
  const busy = pending && controller!.busyOf(actionId!, null)?.busy === true;
  useEffect(() => (busy && controller ? controller.session.activity.holdOwnIndicator() : undefined), [busy, controller]);
  return {
    pending,
    busy,
    busyText: (label: string) => (busy ? controller!.busyOf(actionId!, label)?.text ?? null : null),
  };
}

/** Render prop over useBusyAction, for a control drawn inside a switch (no hooks there). */
export function PendingAware({ actionId, children }: { actionId: string | null | undefined; children: (pending: boolean, busy: BusyAction) => ReactNode }): ReactNode {
  const busy = useBusyAction(actionId);
  return children(busy.pending, busy);
}
