import { describe, expect, it } from 'vitest'
import { lazyTabPanel } from './lazyTabPanel'
import { currentTabScope, withinTab } from './tabIds'
import { enclosingTabKeys, withinTabKey } from './tabRoutes'

describe('lazyTabPanel', () => {
    it('renders an eager panel at once', () => {
        expect(lazyTabPanel(false, () => 'now')).toBe('now')
    })

    it('defers a lazy panel and renders it later inside the scopes it was declared in', () => {
        let seen: unknown
        const result = withinTab('outer-tab-1', () => withinTabKey('conditions',
            () => lazyTabPanel(true, () => { seen = [currentTabScope(), enclosingTabKeys()]; return 'later' })))
        expect(seen).toBeUndefined()
        const content = (result as { values: unknown[] }).values.find(v => typeof v === 'function') as () => unknown
        expect(currentTabScope()).toBe('')
        expect(content()).toBe('later')
        expect(seen).toEqual(['outer-tab-1', ['conditions']])
        // the scopes are put back as they were
        expect(currentTabScope()).toBe('')
        expect(enclosingTabKeys()).toEqual([])
    })
})
