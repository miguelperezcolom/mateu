/** The web build has no OS background task: the open page syncs (periodically, while it stays open). */
import { syncInBackgroundWhileOpen, type BackgroundSyncable } from './backgroundSyncCore.ts';

export const BACKGROUND_SYNC_TASK = 'mateu-offline-sync';

export function syncOfflineSessionInBackground(session: BackgroundSyncable): () => void {
  return syncInBackgroundWhileOpen(session);
}
