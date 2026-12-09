import { safeSessionStorage, SafeStorage } from '@infra/safeStorage.ts'
import { withRecent } from './levelSwitcher.ts'

/**
 * The recent records of each trail level (navigation in depth §7), for the level switcher: kept for
 * the tab's session (sessionStorage `mateu-level-recents`), per level key (levelSwitcher.levelKeyOf:
 * the route of the collection above the level), newest first. At most {@link MAX_LEVELS} levels.
 */
type Recent = { route: string, label: string | null }
interface Stored { levels: Record<string, { at: number, recents: Recent[] }> }

const STORAGE_KEY = 'mateu-level-recents'
const MAX_LEVELS = 30

let storage: SafeStorage = safeSessionStorage

/** Tests: another storage. */
export function useLevelRecentsStorage(s: SafeStorage): void {
    storage = s
}

const read = (): Stored => {
    const m = storage.getJson<Stored | null>(STORAGE_KEY, null)
    return m && typeof m === 'object' && m.levels && typeof m.levels === 'object' ? m : { levels: {} }
}

/** The recent records of the level kept under `key`. */
export function recentsOf(key: string): Recent[] {
    return read().levels[key]?.recents ?? []
}

/** The record at `route` (named `label`) was shown at the level kept under `key`. */
export function noteRecent(key: string, route: string, label: string | null | undefined, now = Date.now()): void {
    const m = read()
    const first = m.levels[key]?.recents?.[0]
    const next = withRecent(m.levels[key]?.recents, { route, label: label ?? null })
    // drawn again with nothing new (every render of the header asks): no write
    if (first && first.route === next[0].route && first.label === next[0].label) return
    m.levels[key] = { at: now, recents: next }
    const keys = Object.keys(m.levels)
    if (keys.length > MAX_LEVELS) {
        keys.sort((a, b) => m.levels[a].at - m.levels[b].at)
            .slice(0, keys.length - MAX_LEVELS)
            .forEach(k => delete m.levels[k])
    }
    storage.setJson(STORAGE_KEY, m)
}

/** Tests. */
export function forgetLevelRecents(): void {
    storage.remove(STORAGE_KEY)
}
