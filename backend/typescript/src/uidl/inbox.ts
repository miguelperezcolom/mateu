// The app shell's notification inbox (the header bell) and the command palette's entity search (Java's
// NotificationsSupplier, InboxStore and GlobalSearchSupplier; EXPERIMENTAL).
import type { MessageAction } from "./messages.js";

/** One entry of the inbox. `id` deduplicates and is what the panel sends back. */
export interface AppNotification {
  id: string;
  title: string;
  text?: string | null;
  /** Where clicking it navigates (unless `hasDetail`). */
  route?: string | null;
  /** True by default. */
  unread?: boolean;
  /** When, already formatted: the server owns the locale. */
  when?: string | null;
  /** What the inbox groups by. */
  category?: string | null;
  variant?: "success" | "info" | "warning" | "error" | "contrast" | null;
  resolved?: boolean;
  /** What can be run from the entry (`onNotificationAction`) or opened (`route`). */
  actions?: MessageAction[];
  /** Clicking it asks for its detail (`notificationDetail`) instead of navigating. */
  hasDetail?: boolean;
}

/**
 * Implemented by the `@app` class: its `notifications()` puts a bell on the header. It is asked per request, so scope it
 * to the caller (`currentRequest().identity`): it is the caller's authority. Mateu hands the other methods only ids that
 * `notifications()` answers for the same request, and `onNotificationAction` only an action that entry offers.
 */
export interface NotificationsSupplier {
  notifications(): AppNotification[] | Promise<AppNotification[]>;
  markNotificationsRead(ids: string[]): void | Promise<void>;
  /** Runs one of an entry's actions; answered like any action's result. Without it the action is refused. */
  onNotificationAction?(id: string, actionId: string): unknown;
  /** The per-entry dismiss. Without it: nothing. */
  dismissNotifications?(ids: string[]): void | Promise<void>;
  /** The detail of an entry with `hasDetail` (a Drawer, a Dialog…). */
  notificationDetail?(id: string): unknown;
}

/** One hit of the app-wide search: a label, an optional second line, where it goes and what it is grouped under. */
export interface GlobalSearchResult {
  label: string;
  description?: string | null;
  route?: string | null;
  category?: string | null;
}

/** Implemented by the `@app` class: the command palette searches data too. Scope the hits to the caller. */
export interface GlobalSearchSupplier {
  globalSearch(searchText: string): GlobalSearchResult[] | Promise<GlobalSearchResult[]>;
}

/**
 * Where the `inbox` messages a signed-in caller receives are kept (the `inboxStore` option). `principal` is the name of
 * the identity the host authenticated, never a value from the browser.
 */
export interface InboxStore {
  /** Adds an entry; one with the same id is replaced. */
  add(principal: string, entry: AppNotification): void | Promise<void>;
  /** The principal's entries, newest first. */
  list(principal: string): AppNotification[] | Promise<AppNotification[]>;
  markRead(principal: string, ids: string[]): void | Promise<void>;
  dismiss(principal: string, ids: string[]): void | Promise<void>;
}

/** The default store: in memory, per process (lost on restart), 100 entries per principal and 10 000 principals. */
export class InMemoryInboxStore implements InboxStore {
  private readonly inboxes = new Map<string, Map<string, AppNotification>>();

  constructor(
    private readonly maxPerPrincipal = 100,
    private readonly maxPrincipals = 10_000,
  ) {}

  /** The principal's inbox, moved to the most recently used. */
  private inbox(principal: string): Map<string, AppNotification> | undefined {
    const inbox = this.inboxes.get(principal);
    if (inbox) {
      this.inboxes.delete(principal);
      this.inboxes.set(principal, inbox);
    }
    return inbox;
  }

  add(principal: string, entry: AppNotification): void {
    if (!principal) return;
    let inbox = this.inbox(principal);
    if (!inbox) {
      inbox = new Map();
      this.inboxes.set(principal, inbox);
      while (this.inboxes.size > this.maxPrincipals) this.inboxes.delete(this.inboxes.keys().next().value!);
    }
    inbox.delete(entry.id);
    inbox.set(entry.id, entry);
    while (inbox.size > this.maxPerPrincipal) inbox.delete(inbox.keys().next().value!);
  }

  list(principal: string): AppNotification[] {
    return [...(this.inbox(principal)?.values() ?? [])].reverse();
  }

  markRead(principal: string, ids: string[]): void {
    const inbox = this.inbox(principal);
    for (const id of ids) {
      const entry = inbox?.get(id);
      if (entry) inbox!.set(id, { ...entry, unread: false });
    }
  }

  dismiss(principal: string, ids: string[]): void {
    const inbox = this.inbox(principal);
    for (const id of ids) inbox?.delete(id);
  }
}
