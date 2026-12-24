/**
 * What the Redwood renderer up to 3.3.2 kept as `anonymous` in an app where people sign in (its module did
 * not see the token): one copy and one list of changes for everybody on the browser. Whose they are
 * cannot be known afterwards, so once somebody is signed in
 *
 *  - the copy of the DATA goes: it may be somebody else's;
 *  - the CHANGES stay where they are, never sent and never shown: the user is told how many there are.
 */
import type { OfflineDatabases } from '../databases.ts'
import { MANIFEST_META, PACK_META } from '../offlineSession.ts'
import { lastSyncedAtKey } from '../syncEngine.ts'
import type { OfflineManifest } from '../types.ts'
import { ANONYMOUS_OWNER } from '../web/webOwner.ts'

/** Deletes the data kept as `anonymous` for `uiId`; answers how many of its changes were never sent. */
export async function setAsideAnonymous(databases: OfflineDatabases, uiId: string): Promise<number> {
    if (!(await databases.has(uiId, ANONYMOUS_OWNER))) return 0
    const store = await databases.storeFor(uiId, ANONYMOUS_OWNER)
    if (!store) return 0
    try {
        return await store.transaction(async () => {
            const log = await store.readLog()
            const manifest = (await store.getMeta(MANIFEST_META)) as OfflineManifest | undefined
            const names = new Set([...(manifest?.datasets ?? []).map((d) => d.name), ...log.map((e) => e.dataset)])
            for (const name of names) {
                if (!name) continue
                await store.clearDataset(name)
                await store.setCursor(name, null)
                await store.setMeta(lastSyncedAtKey(name), undefined)
            }
            for (const r of manifest?.routes ?? []) await store.setMeta(PACK_META(r.route), undefined)
            return log.filter((e) => e.status !== 'done').length
        })
    } finally {
        // closed again: it is nobody's session, and another tab may look at it too
        await databases.close(uiId, ANONYMOUS_OWNER)
    }
}
