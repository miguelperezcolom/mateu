// In-process bus pushing notification-inbox changes to the open sessions (Java's LiveNotifications; EXPERIMENTAL). With
// `@app({ liveUpdates: true })` each browser keeps one event stream and its bell updates without polling. Only sessions
// whose caller's identity NAME is `principal` receive a change addressed to it. Store the entry first, then publish.
import type { AppNotification } from "./inbox.js";

/** An entry added or changed (`notification`), one removed (`removedId`), or neither: fetch the list again. */
export interface NotificationChange {
  /** null = every session. */
  principal: string | null;
  notification: AppNotification | null;
  removedId: string | null;
}

type Listener = (change: NotificationChange) => void;
const listeners = new Set<Listener>();

function deliver(change: NotificationChange): void {
  for (const l of [...listeners]) {
    try {
      l(change);
    } catch {
      /* one broken stream must not stop the others */
    }
  }
}

function named(principal: string): string {
  if (!principal?.trim()) throw new Error("a notification needs the principal it is for (publishToAll reaches everyone)");
  return principal;
}

export const LiveNotifications = {
  publish(principal: string, notification: AppNotification): void {
    deliver({ principal: named(principal), notification, removedId: null });
  },
  publishToAll(notification: AppNotification): void {
    deliver({ principal: null, notification, removedId: null });
  },
  remove(principal: string | null, id: string): void {
    deliver({ principal, notification: null, removedId: id });
  },
  refresh(principal: string | null): void {
    deliver({ principal, notification: null, removedId: null });
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  isFor(change: NotificationChange, caller: string | null | undefined): boolean {
    return change.principal === null || (!!caller && caller === change.principal);
  },
};
