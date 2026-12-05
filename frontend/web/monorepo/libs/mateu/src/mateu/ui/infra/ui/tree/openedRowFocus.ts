/**
 * Keeps the keyboard where the user left it when opening a row re-renders the page. Opening a row of
 * a collection-detail page is a server round trip that paints the page again — the listing included
 * — and the focus, on an element that no longer exists, fell back to the body: a keyboard user had
 * to tab back into the tree after every pick. The row opened is remembered for a few seconds, and the
 * listing drawn again focuses it once.
 */

const TTL_MS = 10_000

let remembered: { scope: string, id: string, at: number } | undefined

/** The row `id` of the listing `scope` was just opened from the keyboard or a click inside it. */
export function rememberOpenedRow(scope: string, id: string | undefined, now = Date.now()): void {
    remembered = id === undefined ? undefined : { scope, id, at: now }
}

/** The row to focus in the listing `scope` drawn again, once: undefined when there is none. */
export function takeOpenedRow(scope: string, now = Date.now()): string | undefined {
    if (!remembered || remembered.scope !== scope || now - remembered.at > TTL_MS) return undefined
    const id = remembered.id
    remembered = undefined
    return id
}

/** Peek without taking it (a listing still waiting for its rows). */
export function hasOpenedRow(scope: string, now = Date.now()): boolean {
    return !!remembered && remembered.scope === scope && now - remembered.at <= TTL_MS
}
