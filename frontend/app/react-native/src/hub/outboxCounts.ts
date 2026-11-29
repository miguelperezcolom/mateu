import { useEffect, useState } from 'react';
import { OfflineQueue } from '../core/offlineQueue.ts';
import { storedOwnerOf } from '../core/outboxOwner.ts';
import type { KeyValueStore } from '../core/sessionId.ts';
import { manifestProviders, type UiManifest } from './manifest.ts';
import { uiSecretKeys } from './uiStore.ts';
import { OfflineSession, countsKeyOf } from '../offline/offlineSession.ts';

/** What a UI's offline change log of `owner` holds (numbers only, kept in plain metadata). */
export async function offlineCountsOf(meta: KeyValueStore, uiId: string, owner: string | null): Promise<{ pending: number; attention: number }> {
  if (!owner) return { pending: 0, attention: 0 };
  try {
    const raw = await meta.get(countsKeyOf(uiId, owner));
    const c = raw ? (JSON.parse(raw) as { pending?: number; attention?: number }) : {};
    return { pending: Number(c.pending) || 0, attention: Number(c.attention) || 0 };
  } catch {
    return { pending: 0, attention: 0 };
  }
}

/** What the badge needs of a hub entry: its id and whether it signs in. */
export interface CountedUi {
  id: string;
  manifest?: Pick<UiManifest, 'auth' | 'providers'>;
}

/** Whose queue a UI's badge counts now: the identity its stored tokens sign in as, nobody when it
 *  signs in and nobody is signed in, the anonymous owner when it does not sign in. */
export function badgeOwnerOf(store: KeyValueStore, ui: CountedUi): Promise<string | null> {
  return storedOwnerOf(store, uiSecretKeys(ui.id).tokens, manifestProviders(ui.manifest).length > 0);
}

/** How many changes each UI of the hub list has waiting in its offline send queue (the list's
 *  "pending" badge) — the queue of whoever is signed in to it now, never another user's (a
 *  suspended queue is not counted) — kept current as any queue changes or someone signs in/out. */
export function usePendingCounts(store: KeyValueStore, uis: CountedUi[], meta?: KeyValueStore): { pending: Record<string, number>; attention: Record<string, number> } {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [attention, setAttention] = useState<Record<string, number>>({});
  const key = uis.map((u) => `${u.id}:${manifestProviders(u.manifest).length > 0}`).join('|');
  useEffect(() => {
    let alive = true;
    const count = async (ui: CountedUi) => {
      const owner = await badgeOwnerOf(store, ui);
      // the keychain queue + the offline change log of the same owner (src/offline)
      const offline = meta ? await offlineCountsOf(meta, ui.id, owner) : { pending: 0, attention: 0 };
      const n = (await OfflineQueue.countOf(store, ui.id, owner)) + offline.pending;
      if (alive) setCounts((c) => (c[ui.id] === n ? c : { ...c, [ui.id]: n }));
      if (alive) setAttention((c) => (c[ui.id] === offline.attention ? c : { ...c, [ui.id]: offline.attention }));
    };
    for (const ui of uis) void count(ui);
    const recount = (id: string) => {
      const ui = uis.find((u) => u.id === id);
      if (ui) void count(ui);
    };
    const off = OfflineQueue.onAnyChange(recount);
    const offOffline = OfflineSession.onAnyChange(recount);
    return () => {
      alive = false;
      off();
      offOffline();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, key]);
  return { pending: counts, attention };
}
