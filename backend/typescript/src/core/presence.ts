// RECORD PRESENCE (`@app({ presence: true })`; Java's io.mateu.core.application.presence.Presence,
// Python's mateu_ui.core.presence). EXPERIMENTAL.
//
// A record is its mount-relative route (no query, no surrounding slashes, a trailing `/edit` or
// `/view` dropped) plus the view class; a create page (`…/new`) is none. A scope is one app (base
// url + app class). Only signed-in callers take part. A tab reports itself every HEARTBEAT_SECONDS
// with the `_presence` app-level action; a copy not seen for TTL_SECONDS is gone. Answers and pushed
// changes list the OTHER people, one entry per person (editing if any of their tabs edits).
import type { Json } from "../dtos/build.js";
import { InMemoryPresenceStore, type PresenceStore } from "../uidl/presenceStore.js";
import { trimSlashes } from "./paths.js";

export const ACTION_ID = "_presence";
export const HEARTBEAT_SECONDS = 10;
export const TTL_SECONDS = 30;
export const MAX_TAB_LENGTH = 64;
export const MAX_ROUTE_LENGTH = 512;
export const MAX_NAME_LENGTH = 80;

/** The process-wide default store (`presenceStore` replaces it). */
export const DEFAULT_STORE = new InMemoryPresenceStore();

let clock: () => Date = () => new Date();
let lastSweep = 0;

/** For tests: the clock (undefined = the real one). */
export function setPresenceClock(c: (() => Date) | undefined): void {
  clock = c ?? (() => new Date());
}

export function resetSweep(): void {
  lastSweep = 0;
}

export function scopeOf(baseUrl: string | null | undefined, appType: string | null | undefined): string {
  return (baseUrl ?? "") + "|" + (appType ?? "");
}

export function recordOf(route: string | null | undefined, view: string | null | undefined): string | undefined {
  if (route === null || route === undefined) return undefined;
  let path = String(route).split("?", 1)[0]!.split("#", 1)[0]!;
  path = trimSlashes(path.replace(/\/{2,}/g, "/"));
  if (path.endsWith("/edit")) path = path.slice(0, -"/edit".length);
  else if (path.endsWith("/view")) path = path.slice(0, -"/view".length);
  if (!path || path === "new" || path.endsWith("/new") || path.length > MAX_ROUTE_LENGTH) return undefined;
  const viewClass = (view ?? "").trim();
  if (viewClass.length > MAX_ROUTE_LENGTH) return undefined;
  return path + "|" + viewClass;
}

function iso(moment: Date): string {
  return moment.toISOString().replace(/\.\d{3}Z$/, (ms) => (ms === ".000Z" ? "Z" : ms));
}

export function snapshot(store: PresenceStore, scope: string, record: string, principal: string | null): Json {
  const byPerson = new Map<string, Json>();
  for (const m of store.members(scope, record, new Date(clock().getTime() - TTL_SECONDS * 1000))) {
    if (!m.principal || m.principal === principal) continue;
    const known = byPerson.get(m.principal);
    if (known) known["editing"] = Boolean(known["editing"]) || m.editing;
    else byPerson.set(m.principal, { name: m.name, editing: m.editing, since: iso(m.since) });
  }
  return { key: record, entries: [...byPerson.values()] };
}

export function isOn(store: PresenceStore, scope: string, record: string, principal: string | null): boolean {
  if (!principal) return false;
  const since = new Date(clock().getTime() - TTL_SECONDS * 1000);
  return store.members(scope, record, since).some((m) => m.principal === principal);
}

const clip = (value: string | null | undefined, limit: number) => (value === null || value === undefined ? null : String(value).slice(0, limit));

export function touch(store: PresenceStore, scope: string, record: string, principal: string, tab: string | null | undefined, editing: boolean): boolean {
  const now = clock();
  return store.touch(scope, record, { principal, name: principal.slice(0, MAX_NAME_LENGTH), tab: clip(tab, MAX_TAB_LENGTH), editing, since: now, lastSeen: now });
}

export function leave(store: PresenceStore, scope: string, record: string, principal: string, tab: string | null | undefined): void {
  store.leave(scope, record, principal, clip(tab, MAX_TAB_LENGTH));
}

/** Forgets the copies whose tab went silent — at most every few seconds. */
export function sweep(store: PresenceStore): void {
  const now = clock().getTime();
  if (now - lastSweep >= 0 && now - lastSweep < 5000) return;
  lastSweep = now;
  store.expire?.(new Date(now - TTL_SECONDS * 1000));
}

export function command(presence: Json): Json {
  return { targetComponentId: null, type: "PresenceChanged", data: presence };
}
