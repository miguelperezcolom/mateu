import { beforeEach, describe, expect, it } from 'vitest'
import { forgetTab, noteTabPop, noteTabShows, resetInTabHistoryForTests, TAB_ENTRY } from './inTabHistory'

/** A session history of one page: entries with states, all at the same address. */
const fakeWindow = () => {
    const entries: Array<{ state: any }> = [{ state: { page: 1 } }]
    let at = 0
    const pops: any[] = []
    const history: any = {
        get state() { return entries[at].state },
        pushState(state: any) { entries.splice(at + 1); entries.push({ state }); at++ },
        back() { if (at > 0) { at--; pops.push(entries[at].state) } },
    }
    return { win: { history, location: { href: 'https://x/trips/T-1' } } as any, entries: () => entries, at: () => at, pops }
}

describe('a list in a tab and the browser history', () => {
    beforeEach(() => resetInTabHistoryForTests())

    it('opening a record writes one entry; Back to list with the page button takes it away', () => {
        const w = fakeWindow()
        noteTabShows('guests', true, w.win)
        noteTabShows('guests', false, w.win)
        expect(w.entries()).toHaveLength(2)
        expect(w.win.history.state[TAB_ENTRY]).toBe('guests')
        // the record's edit form: still the same entry
        noteTabShows('guests', false, w.win)
        expect(w.entries()).toHaveLength(2)
        noteTabShows('guests', true, w.win)
        expect(w.at()).toBe(0)
        // the popstate that back() fired is ours: nothing to load
        expect(noteTabPop(w.pops[0])).toBe('ours')
    })

    it("the browser's Back from the record is the user's: the page loads again, its list with it", () => {
        const w = fakeWindow()
        noteTabShows('guests', true, w.win)
        noteTabShows('guests', false, w.win)
        w.win.history.back()
        expect(noteTabPop(w.pops[0])).toBe('left')
        // the page drawn again shows its list: no step back of ours
        forgetTab('guests')
        noteTabShows('guests', true, w.win)
        expect(w.at()).toBe(0)
        // and opening a record again writes a new entry
        noteTabShows('guests', false, w.win)
        expect(w.entries()).toHaveLength(2)
    })

    it('nothing is a move before the tab has shown its list (its first load)', () => {
        const w = fakeWindow()
        noteTabShows('guests', false, w.win)
        expect(w.entries()).toHaveLength(1)
    })

    it("the entry keeps the page's own state but not the listing's mark nor its index", () => {
        const w = fakeWindow()
        w.entries()[0].state = { page: 1, __mateuListing: true, __mateuIdx: 3 }
        noteTabShows('guests', true, w.win)
        noteTabShows('guests', false, w.win)
        expect(w.win.history.state).toEqual({ page: 1, [TAB_ENTRY]: 'guests' })
    })
})
