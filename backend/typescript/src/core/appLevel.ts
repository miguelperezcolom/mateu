// The app shell's own actions: the notification inbox (`_notifications-*`) and the command palette's entity search
// (`_globalsearch`), and the keeping of `inbox` messages (Java's NotificationsActionRunner, GlobalSearchActionRunner and
// Inbox; Python's sync_handler/app.py and core/inbox.py).
import type { AppMapper } from "./app.js";
import { LiveNotifications } from "../uidl/liveNotifications.js";
import { pushMessageOf, type PushMessage } from "../uidl/push.js";
import { randomUUID } from "node:crypto";
import { stripUndefined, type Json } from "../dtos/build.js";
import { MessageAction, MateuForbiddenException, UserFacingException } from "../uidl/messages.js";
import type { AppNotification, GlobalSearchSupplier, InboxStore, NotificationsSupplier } from "../uidl/inbox.js";
import { appOptions, isApp } from "./app.js";
import { currentRequest, type RunActionRq } from "./request.js";
import { increment, merge, type Increment, type SyncHandler } from "./sync.js";

/** The header picker of a context selector asks for its options, as the user types. */
const CONTEXT_SEARCH = "_appcontext-search-";

export const isAppLevel = (actionId: string | null | undefined): boolean => actionId === "_globalsearch" || (actionId ?? "").startsWith("_notifications-") || (actionId ?? "").startsWith(CONTEXT_SEARCH);

/** The name the caller's stored inbox is kept under; undefined when anonymous. */
function principal(): string | undefined {
  const name = currentRequest().identity?.name;
  return name && name.trim() ? name : undefined;
}

export async function appLevelAction(handler: SyncHandler, rq: RunActionRq, apps: AppMapper): Promise<Increment> {
  const cls = handler.registry.resolve(rq.serverSideType, rq.route);
  if (!cls || !isApp(cls)) return handler.error("This is not an app: it has no inbox nor global search to serve");
  handler.ensureClassAccess(cls);
  const app = new (cls as new () => Partial<NotificationsSupplier & GlobalSearchSupplier>)();
  const parameters = rq.parameters ?? {};
  const answer = (data: Json): Increment => increment({ fragments: [{ targetComponentId: handler.target(rq), data, action: "Replace" }] });
  const text = (key: string): string | undefined => (parameters[key] === undefined || parameters[key] === null ? undefined : String(parameters[key]));

  if (rq.actionId?.startsWith(CONTEXT_SEARCH)) {
    const field = rq.actionId.slice(CONTEXT_SEARCH.length);
    // the selectors the app draws for this caller, and no other
    const selectors = ((apps.mapApp(cls)["metadata"] as Json)["contextSelectors"] ?? []) as Json[];
    const selector = selectors.find((s) => s["fieldName"] === field);
    if (!selector) return handler.error(`${field.slice(0, 120)} is not a context selector of this app`);
    const wanted = (text("searchText") ?? "").trim().toLowerCase();
    const content = ((selector["options"] ?? []) as Json[])
      .filter((o) => !wanted || String(o["label"] ?? "").toLowerCase().includes(wanted))
      .map((o) => ({ value: o["value"], label: o["label"] }));
    return answer({ [`_appcontext_${field}`]: { content, totalElements: content.length, pageSize: content.length, pageNumber: 0 } });
  }

  if (rq.actionId === "_globalsearch") {
    if (typeof app.globalSearch !== "function") return handler.error("the app class does not implement globalSearch — no global search to serve");
    const hits = (await app.globalSearch(text("searchText") ?? "")) ?? [];
    return answer({ _globalsearch: hits.map((h) => ({ label: h.label, description: h.description ?? null, route: h.route ?? null, category: h.category ?? null })) });
  }

  const supplier = typeof app.notifications === "function" ? (app as NotificationsSupplier) : undefined;
  if (!supplier && !appOptions(cls).inbox) return handler.error("the app class does not implement notifications — no inbox to serve");
  const inbox = new CallerInbox(supplier, handler.inboxStore, principal());
  // every id the panel sends back comes from the browser: the supplier is only handed ids of the CALLER's own list, and
  // only the actions an entry offers
  const sent = (): string[] => {
    const ids = parameters["ids"];
    return Array.isArray(ids) ? ids.map(String) : ids === undefined || ids === null ? [] : [String(ids)];
  };
  let result: unknown;
  switch (rq.actionId) {
    case "_notifications-list":
      break;
    case "_notifications-open": {
      const id = text("id");
      const entry = id === undefined ? undefined : (await inbox.supplied()).find((n) => n.id === id);
      if (!entry?.hasDetail || !supplier?.notificationDetail) return increment();
      return handler.mapResult(await supplier.notificationDetail(entry.id), rq);
    }
    case "_notifications-read":
      await inbox.markRead(parameters["ids"] === "all" ? (await inbox.all()).filter((n) => n.unread !== false).map((n) => n.id) : await inbox.own(sent()));
      break;
    case "_notifications-dismiss":
      await inbox.dismiss(await inbox.own(sent()));
      break;
    case "_notifications-act": {
      const id = text("id");
      const actionId = text("actionId");
      if (id === undefined || actionId === undefined) throw new UserFacingException("Which notification, and which action?");
      // a stored entry offers no action to run: only the supplier's can be acted upon
      const entry = (await inbox.supplied()).find((n) => n.id === id);
      if (!entry?.actions?.some((a) => a.actionId === actionId)) throw new MateuForbiddenException("_notifications-act: the caller's inbox has no entry offering that action");
      if (!supplier?.onNotificationAction) throw new UserFacingException("This notification has no actions");
      result = await supplier.onNotificationAction(id, actionId);
      break;
    }
    default:
      throw new MateuForbiddenException(`no such action '${String(rq.actionId).slice(0, 120)}'`);
  }
  inbox.forget();
  const listed = answer({ _notifications: (await inbox.all()).map(wireEntry) });
  return result === undefined || result === null ? listed : merge(await handler.mapResult(result, rq), listed);
}

/** The caller's inbox for one request: the supplier's entries (they win), then the stored ones. */
class CallerInbox {
  private suppliedEntries?: AppNotification[];
  private storedEntries?: AppNotification[];
  private readonly store: InboxStore | undefined;

  constructor(
    private readonly supplier: NotificationsSupplier | undefined,
    store: InboxStore,
    private readonly principal: string | undefined,
  ) {
    this.store = principal ? store : undefined;
  }

  async supplied(): Promise<AppNotification[]> {
    return (this.suppliedEntries ??= ((await this.supplier?.notifications()) ?? []).filter((n) => !!n));
  }

  private async stored(): Promise<AppNotification[]> {
    if (!this.storedEntries) {
      const taken = new Set((await this.supplied()).map((n) => n.id));
      this.storedEntries = this.store ? ((await this.store.list(this.principal!)) ?? []).filter((n) => !taken.has(n.id)) : [];
    }
    return this.storedEntries;
  }

  forget(): void {
    this.suppliedEntries = this.storedEntries = undefined;
  }

  async all(): Promise<AppNotification[]> {
    return [...(await this.supplied()), ...(await this.stored())];
  }

  /** `ids` kept only when they are of the caller's own entries. */
  async own(ids: string[]): Promise<string[]> {
    if (!ids.length) return ids;
    const mine = new Set((await this.all()).map((n) => n.id));
    return ids.filter((id) => mine.has(id));
  }

  private async split(ids: string[]): Promise<[string[], string[]]> {
    const stored = new Set((await this.stored()).map((n) => n.id));
    return [ids.filter((id) => stored.has(id)), ids.filter((id) => !stored.has(id))];
  }

  async markRead(ids: string[]): Promise<void> {
    const [stored, supplied] = await this.split(ids);
    if (stored.length) await this.store!.markRead(this.principal!, stored);
    if (supplied.length || !stored.length) await this.supplier?.markNotificationsRead?.(supplied);
  }

  async dismiss(ids: string[]): Promise<void> {
    const [stored, supplied] = await this.split(ids);
    if (stored.length) await this.store!.dismiss(this.principal!, stored);
    if (supplied.length || !stored.length) await this.supplier?.dismissNotifications?.(supplied);
  }
}

/** An entry as Java writes it: every member, absent ones null. */
export function wireEntry(n: AppNotification): Json {
  return {
    id: n.id,
    title: n.title,
    text: n.text ?? null,
    route: n.route ?? null,
    unread: n.unread ?? true,
    when: n.when ?? null,
    category: n.category ?? null,
    variant: n.variant ?? null,
    resolved: n.resolved ?? false,
    actions: (n.actions ?? []).map((a) => stripUndefined(a.toWire())),
    hasDetail: n.hasDetail ?? false,
  };
}

const two = (n: number) => String(n).padStart(2, "0");

/** The server's local time, as the other servers write a stored entry's `when`. */
function now(): string {
  const d = new Date();
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The `inbox` messages of an answer kept for the signed-in caller, each with its entry's id as `key`. */
export async function keepInboxMessages(store: InboxStore, answer: Increment, push?: (principal: string, message: PushMessage) => void): Promise<Increment> {
  const messages = answer["messages"] as Json[] | undefined;
  const who = principal();
  if (!who || !messages?.some((m) => m["persistence"] === "inbox")) return answer;
  const kept: Json[] = [];
  for (const m of messages) {
    if (m["persistence"] !== "inbox") {
      kept.push(m);
      continue;
    }
    const id = (m["key"] as string) || `inbox-${randomUUID()}`;
    const title = (m["title"] as string) || "";
    const actions = ((m["actions"] as Json[] | undefined) ?? []).filter((a) => a["route"]).map((a) => new MessageAction(a["label"] as string, undefined, undefined, a["route"] as string, a["style"] as string | undefined));
    const entry: AppNotification = {
      id,
      // a toast with no title is its text: the entry's title must say something
      title: title || ((m["text"] as string) ?? ""),
      text: title ? ((m["text"] as string) ?? null) : null,
      unread: true,
      when: now(),
      variant: (m["variant"] as AppNotification["variant"]) ?? null,
      actions,
    };
    await store.add(who, entry);
    // to the other sessions of the caller (`liveUpdates`) and, when the app sends pushes, to their phones
    LiveNotifications.publish(who, entry);
    push?.(who, pushMessageOf(entry));
    kept.push({ ...m, key: id });
  }
  return { ...answer, messages: kept };
}
