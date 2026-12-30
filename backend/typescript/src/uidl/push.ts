// Remote push to the phone app (Java's io.mateu.uidl.push / PushTokenStore / PushSender / PushNotifications;
// EXPERIMENTAL). The phone registers its token with `_push-register`; every `inbox` message kept for a signed-in caller,
// and every PushNotifications.send, then reaches the app's PushSender with that caller's tokens. Mateu ships UI only:
// storage and delivery are the app's (`pushTokenStore` / `pushSender`), or Mateu's opt-in Expo sender.
import type { AppNotification } from "./inbox.js";

/** One phone's push address. `ui` is the base url the phone knows this UI by. */
export interface PushToken {
  token: string;
  platform?: "ios" | "android" | "web" | null;
  deviceId?: string | null;
  ui?: string | null;
}

/** What a push says; `id` collapses repeats. */
export interface PushMessage {
  title: string | null;
  text?: string | null;
  route?: string | null;
  id?: string | null;
  data?: Record<string, unknown>;
}

/** How many the service accepted, and the tokens it no longer knows (Mateu unregisters those). */
export interface PushResult {
  accepted: number;
  unregisteredTokens?: string[];
}

/** Where the phones' tokens are kept. An anonymous caller's are kept under `session:<X-Session-Id>`. */
export interface PushTokenStore {
  /** The same token, or another of the same device, replaces the previous entry, whoever it belonged to. */
  register(principal: string, token: PushToken): void | Promise<void>;
  unregister(token: string): void | Promise<void>;
  tokensFor(principal: string): PushToken[] | Promise<PushToken[]>;
}

/** Sends a push to phones; each push carries, as data, the token's `ui` and the message's `route`. */
export interface PushSender {
  send(message: PushMessage, tokens: PushToken[]): PushResult | Promise<PushResult>;
}

/** The default store: in memory, per process (lost on restart), 10 tokens per principal and 10 000 principals. */
export class InMemoryPushTokenStore implements PushTokenStore {
  private readonly byPrincipal = new Map<string, PushToken[]>();

  constructor(
    private readonly maxPerPrincipal = 10,
    private readonly maxPrincipals = 10_000,
  ) {}

  private removeWhere(match: (t: PushToken) => boolean): void {
    for (const [principal, tokens] of this.byPrincipal) {
      const kept = tokens.filter((t) => !match(t));
      if (!kept.length) this.byPrincipal.delete(principal);
      else if (kept.length !== tokens.length) this.byPrincipal.set(principal, kept);
    }
  }

  register(principal: string, token: PushToken): void {
    if (!principal || !token?.token) return;
    this.removeWhere((t) => t.token === token.token || (!!t.deviceId && t.deviceId === token.deviceId && t.ui === token.ui));
    const tokens = [...(this.byPrincipal.get(principal) ?? []), token].slice(-this.maxPerPrincipal);
    this.byPrincipal.delete(principal);
    this.byPrincipal.set(principal, tokens);
    while (this.byPrincipal.size > this.maxPrincipals) this.byPrincipal.delete(this.byPrincipal.keys().next().value!);
  }

  unregister(token: string): void {
    this.removeWhere((t) => t.token === token);
  }

  tokensFor(principal: string): PushToken[] {
    return [...(this.byPrincipal.get(principal) ?? [])];
  }
}

type Listener = (principal: string, message: PushMessage) => void;
const listeners = new Set<Listener>();

/** The push an inbox entry becomes: its title, text and route (or its first action's). */
export function pushMessageOf(entry: AppNotification): PushMessage {
  return { title: entry.title, text: entry.text ?? null, route: entry.route || entry.actions?.find((a) => a.route)?.route || null, id: entry.id };
}

/** For what your own code puts in the inbox: nothing is sent unless the app has a sender and the phone registered. */
export const PushNotifications = {
  send(principal: string, message: PushMessage | AppNotification): void {
    if (!principal?.trim() || !message) return;
    const push = "unread" in message || "actions" in message ? pushMessageOf(message as AppNotification) : (message as PushMessage);
    for (const l of [...listeners]) {
      try {
        l(principal, push);
      } catch {
        /* a broken delivery must not fail the caller */
      }
    }
  },
  /** To the phone of an ANONYMOUS session (its `X-Session-Id`). */
  sendToSession(sessionId: string, message: PushMessage | AppNotification): void {
    if (sessionId?.trim()) PushNotifications.send(PushNotifications.sessionKey(sessionId), message);
  },
  sessionKey: (sessionId: string): string => "session:" + sessionId,
  /** The framework's delivery listens here; an app does not need it. */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
