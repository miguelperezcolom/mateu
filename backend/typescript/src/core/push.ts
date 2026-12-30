// Remote push: the `_push-register` / `_push-unregister` actions, one push's delivery and Mateu's opt-in Expo sender
// (Java's PushActionRunner / Push / ExpoPushSender).
import type { Json } from "../dtos/build.js";
import { increment, type Increment } from "./sync.js";
import { PushNotifications, type PushMessage, type PushResult, type PushSender, type PushToken, type PushTokenStore } from "../uidl/push.js";
import { UserFacingException } from "../uidl/messages.js";
import type { Logger } from "./errors.js";

export const PUSH_ACTIONS = ["_push-register", "_push-unregister"];

const TOKEN = /^[\x21-\x7E]{1,4096}$/;
const DEVICE = /^[A-Za-z0-9._:-]{1,128}$/;

function webUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname ? value : null;
  } catch {
    return null;
  }
}

/** The principal, else the anonymous session, else nobody. */
export function pushOwner(principal: string | null | undefined, sessionId: string | null | undefined): string | undefined {
  if (principal?.trim()) return principal;
  return sessionId?.trim() && sessionId.length <= 128 ? PushNotifications.sessionKey(sessionId) : undefined;
}

export async function pushAction(
  actionId: string,
  parameters: Json,
  target: string,
  enabled: boolean,
  store: PushTokenStore,
  owner: string | undefined,
): Promise<Increment> {
  const text = (key: string) => (typeof parameters[key] === "string" ? (parameters[key] as string).trim() : "");
  const token = text("token");
  if (!TOKEN.test(token)) throw new UserFacingException("A push token is needed.");
  let registered = false;
  if (actionId === "_push-unregister") await store.unregister(token);
  // an app that sends no pushes would only be holding on to a phone's address
  else if (enabled && owner !== undefined) {
    const platform = text("platform");
    await store.register(owner, {
      token,
      platform: platform === "ios" || platform === "android" || platform === "web" ? platform : null,
      deviceId: DEVICE.test(text("deviceId")) ? text("deviceId") : null,
      ui: webUrl(text("ui")),
    });
    registered = true;
  }
  return increment({ fragments: [{ targetComponentId: target, data: { _push: { registered } }, action: "Replace" }] });
}

/** Sends to the principal's phones, after the answer; a failure never reaches the request. */
export async function deliverPush(principal: string, message: PushMessage, sender: PushSender, store: PushTokenStore, logger?: Logger): Promise<void> {
  try {
    const tokens = await store.tokensFor(principal);
    if (!tokens.length) return;
    const result = await sender.send(message, tokens);
    for (const gone of result?.unregisteredTokens ?? []) await store.unregister(gone);
  } catch (e) {
    (logger ?? console).warn(`A push could not be sent: ${(e as Error).message}`);
  }
}

const BATCH = 100;

/** Mateu's optional sender over Expo's push service. Expo's receipts are not polled. */
export class ExpoPushSender implements PushSender {
  constructor(private readonly options: { url?: string; accessToken?: string; logger?: Logger; timeoutMillis?: number } = {}) {}

  static messageFor(message: PushMessage, token: PushToken): Json {
    const data: Json = { ...message.data };
    if (token.ui) data["ui"] = token.ui;
    if (message.route) data["route"] = message.route;
    if (message.id) data["id"] = message.id;
    return { to: token.token, title: message.title || "Notification", ...(message.text ? { body: message.text } : {}), data, sound: "default", channelId: "mateu" };
  }

  async send(message: PushMessage, tokens: PushToken[]): Promise<PushResult> {
    const logger = this.options.logger ?? console;
    let accepted = 0;
    const gone: string[] = [];
    for (let start = 0; start < tokens.length; start += BATCH) {
      const batch = tokens.slice(start, start + BATCH);
      try {
        const response = await fetch(this.options.url || "https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json", ...(this.options.accessToken ? { Authorization: "Bearer " + this.options.accessToken } : {}) },
          body: JSON.stringify(batch.map((t) => ExpoPushSender.messageFor(message, t))),
          signal: AbortSignal.timeout(this.options.timeoutMillis ?? 30_000),
        });
        if (!response.ok) throw new Error(`Expo answered ${response.status}`);
        const tickets = (((await response.json()) as Json)["data"] ?? []) as Json[];
        tickets.slice(0, batch.length).forEach((ticket, i) => {
          if (ticket["status"] === "ok") accepted++;
          else if ((ticket["details"] as Json | undefined)?.["error"] === "DeviceNotRegistered") gone.push(batch[i]!.token);
          else logger.warn(`Expo push refused a message: ${String(ticket["message"] ?? "").slice(0, 300)}`);
        });
      } catch (e) {
        logger.warn(`Expo push: a batch of ${batch.length} could not be sent: ${(e as Error).message}`);
      }
    }
    return { accepted, unregisteredTokens: gone };
  }
}
