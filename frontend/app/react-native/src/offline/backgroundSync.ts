/**
 * Registers the phone's background sync with the OS (expo-background-task; iOS BGTaskScheduler,
 * Android WorkManager — the OS decides when, at most every 15 minutes, usually less often). The task is
 * DEFINED when this module is first imported (App.tsx, at startup: expo-task-manager needs it in the
 * global scope) and REGISTERED the first time an offline session starts (bindOffline).
 */
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import { liveSessions, syncInBackground, syncInBackgroundWhileOpen, type BackgroundSyncable } from './backgroundSyncCore.ts';

export const BACKGROUND_SYNC_TASK = 'mateu-offline-sync';

/** The least time between two wake-ups the app asks for (minutes; the OS may wait longer). */
const MINIMUM_INTERVAL_MINUTES = 15;

TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  const outcome = await syncInBackground(liveSessions());
  return outcome === 'failed' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
});

let registered: Promise<void> | null = null;

/** Keeps `session` synced in the background while the app is in memory; returns the remover. */
export function syncOfflineSessionInBackground(session: BackgroundSyncable): () => void {
  if (!registered) {
    registered = (async () => {
      const status = await BackgroundTask.getStatusAsync();
      if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
      if (await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK)) return;
      await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: MINIMUM_INTERVAL_MINUTES });
    })().catch((e: unknown) => {
      console.warn('[Mateu] offline: background sync not available', (e as Error)?.message ?? '');
    });
  }
  return syncInBackgroundWhileOpen(session);
}
