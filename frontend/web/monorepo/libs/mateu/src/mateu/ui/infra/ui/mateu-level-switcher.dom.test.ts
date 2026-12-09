// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SafeStorage } from '@infra/safeStorage.ts'
import './mateu-level-switcher'
import type { MateuLevelSwitcher } from './mateu-level-switcher'
import { forgetCollections, registerPageLoader, rememberOpening, collectionOfRecord, useCollectionStorage } from './collectionMemory'
import { forgetLevelRecents, noteRecent, recentsOf, useLevelRecentsStorage } from './levelRecents'

const memoryStorage = (): SafeStorage => {
    const map = new Map<string, string>()
    return {
        get: (k) => map.get(k) ?? null,
        set: (k, v) => { map.set(k, v); return true },
        remove: (k) => { map.delete(k) },
        getJson: <T,>(k: string, fallback: T): T => { const raw = map.get(k); return raw == null ? fallback : JSON.parse(raw) as T },
        setJson: (k, v) => { map.set(k, JSON.stringify(v)); return true },
    }
}

const TRAIL = [
    { route: '/customers', kind: 'collection', label: 'Customers' },
    { route: '/customers/acme', kind: 'record', label: 'ACME Corp' },
    { route: '/customers/acme/orders', kind: 'collection', label: 'Orders' },
]
const CUSTOMERS = {
    ids: ['acme', 'globex', 'initech'], routes: ['/customers/acme', '/customers/globex', '/customers/initech'],
    labels: ['ACME Corp', 'Globex Inc', 'Initech'], page: 0, size: 3, total: 9,
}

/**
 * The level switcher (navigation in depth §7): a ▾ after a record crumb listing that level's other
 * records — the collection it was opened from, the recent ones —, a search box asking the
 * collection's own search, and a pick that swaps the level keeping the deeper collections.
 */
describe('mateu-level-switcher (DOM)', () => {
    let went: string[]
    const mount = async () => {
        const el = document.createElement('mateu-level-switcher') as MateuLevelSwitcher
        el.trail = TRAIL
        el.level = 1
        el.label = 'ACME Corp'
        el.navigate = (route) => { went.push(route); return true }
        document.body.appendChild(el)
        await el.updateComplete
        return el
    }
    const trigger = (el: MateuLevelSwitcher) => el.shadowRoot!.querySelector('button.trigger') as HTMLButtonElement | null
    const options = (el: MateuLevelSwitcher) => [...el.shadowRoot!.querySelectorAll('[role="option"]')] as HTMLElement[]

    beforeEach(() => {
        went = []
        useCollectionStorage(memoryStorage())
        useLevelRecentsStorage(memoryStorage())
        forgetCollections()
        forgetLevelRecents()
    })
    afterEach(() => document.body.replaceChildren())

    it('a cold deep link (nothing remembered) draws no button', async () => {
        const el = await mount()
        expect(trigger(el)).toBeNull()
    })

    it('lists the collection the record was opened from and switches keeping the deeper collection', async () => {
        rememberOpening('k', CUSTOMERS, 'acme', 0, '/customers/acme')
        const el = await mount()
        const button = trigger(el)!
        expect(button.getAttribute('aria-label')).toBe('Switch ACME Corp')
        expect(button.getAttribute('aria-expanded')).toBe('false')
        button.click()
        await el.updateComplete
        expect(button.getAttribute('aria-expanded')).toBe('true')
        expect(options(el).map(o => o.textContent?.trim())).toEqual(['✓ACME Corp', 'Globex Inc', 'Initech'])
        expect(options(el)[0].getAttribute('aria-selected')).toBe('true')
        options(el)[1].click()
        await el.updateComplete
        expect(went).toEqual(['/customers/globex/orders'])
        // the picked record now belongs to the collection: its previous / next keep working
        expect(collectionOfRecord('/customers/globex')?.key).toBe('k')
    })

    it('the box filters at once, Escape closes and gives the focus back', async () => {
        rememberOpening('k', CUSTOMERS, 'acme', 0, '/customers/acme')
        noteRecent('/customers', '/customers/umbrella', 'Umbrella')
        const el = await mount()
        trigger(el)!.click()
        await el.updateComplete
        expect(el.shadowRoot!.querySelector('li.group')?.textContent).toBe('Recent')
        const input = el.shadowRoot!.querySelector('input')!
        input.value = 'umb'
        input.dispatchEvent(new Event('input'))
        await el.updateComplete
        expect(options(el).map(o => o.textContent?.trim())).toEqual(['Umbrella'])
        input.value = 'zzz'
        input.dispatchEvent(new Event('input'))
        await el.updateComplete
        expect(el.shadowRoot!.querySelector('li.empty')?.textContent).toBe('No matches')
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        await el.updateComplete
        expect(el.shadowRoot!.querySelector('.panel')).toBeNull()
        expect(el.shadowRoot!.activeElement).toBe(trigger(el))
    })

    it('arrows and Enter pick; the collection\'s own search answers the text typed', async () => {
        rememberOpening('k', CUSTOMERS, 'acme', 0, '/customers/acme')
        const asked: [number, string | undefined][] = []
        registerPageLoader('k', async (page, text) => {
            asked.push([page, text])
            return { ids: ['wayne'], routes: ['/customers/wayne'], labels: ['Wayne Enterprises'], total: 1 }
        })
        const el = await mount()
        trigger(el)!.click()
        await el.updateComplete
        const input = el.shadowRoot!.querySelector('input')!
        input.value = 'way'
        input.dispatchEvent(new Event('input'))
        await new Promise(r => setTimeout(r, 350))
        await el.updateComplete
        expect(asked).toEqual([[0, 'way']])
        expect(options(el).map(o => o.textContent?.trim())).toEqual(['Wayne Enterprises'])
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
        await el.updateComplete
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
        expect(went).toEqual(['/customers/wayne/orders'])
    })

    it('recents keep the newest first and write nothing when shown again unchanged', () => {
        noteRecent('/customers', '/customers/acme', 'ACME')
        noteRecent('/customers', '/customers/globex', 'Globex')
        noteRecent('/customers', '/customers/globex', 'Globex')
        expect(recentsOf('/customers')).toEqual([
            { route: '/customers/globex', label: 'Globex' }, { route: '/customers/acme', label: 'ACME' },
        ])
    })
})
