/**
 * The phone's sync in the BACKGROUND (offline-sync.md §5.3: "best-effort background fetch; iOS decides
 * when"), without the platform: which offline sessions the OS wake-up syncs and how long it may take.
 * backgroundSync.ts registers the task with expo-background-task and calls [syncInBackground].
 *
 * The sessions are the ones the app holds in memory — a UI opened since the app started, still bound
 * (its screen may be closed: a session stays until its UI is switched away or signed out of). An app
 * the OS had killed starts the task with none: nothing is synced until the user opens it again.
 */

/** What the background sync needs of an offline session (OfflineSession). */
export interface BackgroundSyncable {
  readonly status: { active: boolean };
  sync(): Promise<{ outcome?: string } | null>;
}

/** iOS gives a background task about 30 s; the sync stops waiting before that. */
export const BACKGROUND_BUDGET_MS = 25_000;

const live = new Set<BackgroundSyncable>();

/** Keeps `session` in the set the background task syncs; returns the remover (its UI closed / switched). */
export function syncInBackgroundWhileOpen(session: BackgroundSyncable): () => void {
  live.add(session);
  return () => { live.delete(session); };
}

/** The sessions the next wake-up syncs (for the task and the test). */
export const liveSessions = (): BackgroundSyncable[] => [...live];

/**
 * Syncs every ACTIVE session one after another, within `budgetMs`: `nothing` (none to sync), `synced`
 * (every one ended), `failed` (one threw, or the budget ran out — the OS is told, so it may try sooner).
 */
export async function syncInBackground(sessions: BackgroundSyncable[], budgetMs = BACKGROUND_BUDGET_MS): Promise<'nothing' | 'synced' | 'failed'> {
  const active = sessions.filter((s) => s.status.active);
  if (active.length === 0) return 'nothing';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outOfTime = new Promise<'failed'>((resolve) => { timer = setTimeout(() => resolve('failed'), budgetMs); });
  const all = (async () => {
    let failed = false;
    for (const s of active) {
      try {
        const r = await s.sync();
        if (r?.outcome === 'failed') failed = true;
      } catch {
        failed = true;
      }
    }
    return failed ? 'failed' as const : 'synced' as const;
  })();
  try {
    return await Promise.race([all, outOfTime]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
