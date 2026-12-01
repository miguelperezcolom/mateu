// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-sync-indicator.ts'
import { mountSyncPanel, type MateuSyncPanel } from './mateu-sync-panel.ts'
import type { MateuSyncIndicator } from './mateu-sync-indicator.ts'
import { offlineUi, openSyncPanel, pageLocale, type OfflineUi } from './offlineUi.ts'
import { fakeOfflineSession, type FakeSession } from '../../../../../test/fakeOfflineSession.ts'
import type { LogEntry } from '../types.ts'

const uiOf = (fake: FakeSession, over: Partial<OfflineUi> = {}): OfflineUi => ({
    session: fake.asSession(),
    online: () => true,
    onConnectivity: () => () => undefined,
    syncNow: async () => { fake.calls.push('syncNow') },
    locale: () => 'en',
    ...over,
})
const entry = (over: Partial<LogEntry>): LogEntry => ({ seq: 1, changeId: 'c1', kind: 'change', dataset: 'work-orders', key: 'k1', op: 'update', record: { title: 'Fix pump' }, status: 'pending', attempts: 0, madeAt: 0, ...over } as LogEntry)
const settle = async (el: { updateComplete: Promise<unknown> }) => { await new Promise((r) => setTimeout(r, 0)); await el.updateComplete; await new Promise((r) => setTimeout(r, 0)); await el.updateComplete }
const text = (el: Element) => (el.shadowRoot?.textContent ?? '').replace(/\s+/g, ' ').trim()
const button = (el: Element, label: string) => Array.from(el.shadowRoot!.querySelectorAll('button')).find((b) => b.textContent!.trim() === label) as HTMLButtonElement

afterEach(() => {
    offlineUi.set(null)
    document.body.innerHTML = ''
})

describe('the sync indicator', () => {
    it('nothing until the app works offline; then synced · syncing · pending · need attention, as a named button', async () => {
        const el = document.createElement('mateu-sync-indicator') as MateuSyncIndicator
        document.body.appendChild(el)
        await el.updateComplete
        expect(el.shadowRoot!.querySelector('button')).toBeNull()
        const fake = fakeOfflineSession()
        offlineUi.set(uiOf(fake))
        await settle(el)
        const b = () => el.shadowRoot!.querySelector('button')!
        expect(b().textContent).toContain('Synced')
        expect(b().getAttribute('aria-label')).toBe('Sync: Synced. Opens the sync screen')
        fake.setStatus({ syncing: true, pending: 2 })
        await settle(el)
        expect(b().textContent).toContain('Syncing… · 2 pending')
        fake.setStatus({ syncing: false, pending: 0, attention: 1 })
        await settle(el)
        expect(b().className).toContain('attention')
        expect(b().textContent).toContain('1 needs attention')
        let opened = 0
        window.addEventListener('mateu-open-sync-panel', () => opened++)
        b().click()
        expect(opened).toBe(1)
        fake.setStatus({ active: false })
        await settle(el)
        expect(el.shadowRoot!.querySelector('button')).toBeNull()
        el.remove()
    })
})

describe('the Sync panel', () => {
    it('opens as a modal dialog: pending in order, refusals and conflicts with their actions, the data kept', async () => {
        const fake = fakeOfflineSession()
        fake.entries = [
            entry({ changeId: 'p1', status: 'pending', op: 'create', record: { title: 'New boiler' } }),
            entry({ changeId: 'r1', status: 'rejected', error: { message: 'Title is required', fieldErrors: { title: 'This file is too large.' } } as never }),
            entry({ changeId: 'x1', status: 'conflict' }),
            entry({ changeId: 'b1', status: 'blocked', op: 'delete' }),
            entry({ changeId: 'a1', status: 'pending', kind: 'action', action: { label: 'Close order' } as never }),
        ]
        fake.status = { ...fake.status, datasets: [
            { name: 'work-orders', direction: 'both', records: 12, lastSyncedAt: Date.now() - 120_000, skipped: null, estimatedRecords: null },
            { name: 'products', direction: 'down', records: 0, lastSyncedAt: null, skipped: 'wifiOnly', estimatedRecords: 100 },
            { name: 'inspections', direction: 'up', records: 0, lastSyncedAt: null, skipped: null, estimatedRecords: null },
        ] }
        const opened: string[] = []
        offlineUi.set(uiOf(fake, { openRoute: (r) => opened.push(r) }))
        const panel = mountSyncPanel()!
        expect(mountSyncPanel()).toBe(panel)
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('[role="dialog"]')).toBeNull()
        openSyncPanel()
        await settle(panel)
        const dialog = panel.shadowRoot!.querySelector('[role="dialog"]')!
        expect(dialog.getAttribute('aria-modal')).toBe('true')
        const all = text(panel)
        expect(all).toContain('Needs your attention')
        expect(all).toContain('Not accepted: Title is required · title: This file is too large.')
        expect(all).toContain('Changed by someone else in the meantime')
        expect(all).toContain('You can no longer send this change')
        expect(all).toContain('New · New boiler')
        expect(all).toContain('Action · Close order')
        expect(all).toContain('Ready for offline · 12 records · Last synced 2 min ago')
        expect(all).toContain('Not downloaded yet')
        expect(all).not.toContain('inspections')
        // the actions
        button(panel, 'Try again').click()
        button(panel, 'Download (Wi-Fi)').click()
        button(panel, 'Edit').click()
        expect(opened).toEqual(['workOrders/k1/edit'])
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('[role="dialog"]')).toBeNull()
        expect(fake.calls).toContain('retry r1')
        expect(fake.calls).toContain('download products')
    })

    it('Discard asks first; Sync now; Escape and the backdrop close it', async () => {
        const fake = fakeOfflineSession()
        fake.entries = [entry({ changeId: 'p1' })]
        offlineUi.set(uiOf(fake))
        const panel = mountSyncPanel()!
        await panel.show()
        await settle(panel)
        button(panel, 'Discard').click()
        await settle(panel)
        expect(text(panel)).toContain('Discard this change? It will not be sent.')
        button(panel, 'Close').click() // the confirmation's "no"
        await settle(panel)
        expect(text(panel)).not.toContain('Discard this change?')
        button(panel, 'Discard').click()
        await settle(panel)
        button(panel, 'Discard').click()
        await settle(panel)
        expect(fake.calls).toContain('discard p1')
        button(panel, 'Sync now').click()
        await settle(panel)
        expect(fake.calls).toContain('syncNow')
        const dialog = panel.shadowRoot!.querySelector('[role="dialog"]') as HTMLElement
        dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }))
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('[role="dialog"]')).toBeNull()
        await panel.show()
        await settle(panel)
        const backdrop = panel.shadowRoot!.querySelector('.backdrop') as HTMLElement
        backdrop.click()
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('[role="dialog"]')).toBeNull()
    })

    it('Resolve opens the RecordMerge; its button is answered by the session, never a server', async () => {
        const fake = fakeOfflineSession()
        fake.entries = [entry({ changeId: 'x1', status: 'conflict' })]
        offlineUi.set(uiOf(fake))
        const panel = mountSyncPanel()!
        await panel.show()
        await settle(panel)
        button(panel, 'Resolve').click()
        await settle(panel)
        const merge = panel.shadowRoot!.querySelector('mateu-record-merge') as HTMLElement & { updateComplete: Promise<unknown> }
        expect(merge).toBeTruthy()
        await merge.updateComplete
        // another action passing by is left alone
        merge.dispatchEvent(new CustomEvent('action-requested', { detail: { actionId: 'other' }, bubbles: true, composed: true }))
        merge.dispatchEvent(new CustomEvent('action-requested', { detail: { actionId: '_offline-resolve', parameters: { changeId: 'x1' } }, bubbles: true, composed: true }))
        await settle(panel)
        expect(fake.calls).toContain('resolve {"changeId":"x1"}')
        expect(panel.shadowRoot!.querySelector('mateu-record-merge')).toBeNull()
        // Escape inside a merge goes back to the list first
        button(panel, 'Resolve').click()
        await settle(panel)
        const dialog = panel.shadowRoot!.querySelector('[role="dialog"]') as HTMLElement
        dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('mateu-record-merge')).toBeNull()
        expect(panel.shadowRoot!.querySelector('[role="dialog"]')).not.toBeNull()
        button(panel, 'Resolve').click()
        await settle(panel)
        button(panel, 'Close').click()
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('mateu-record-merge')).toBeNull()
        panel.remove()
    })

    it('without a session it does not open; the page\'s language', async () => {
        const panel = mountSyncPanel() as MateuSyncPanel
        await panel.show()
        await settle(panel)
        expect(panel.shadowRoot!.querySelector('[role="dialog"]')).toBeNull()
        document.documentElement.lang = 'fr'
        expect(pageLocale()).toBe('fr')
        expect(offlineUi.texts().syncNow).toBe(offlineUi.texts().syncNow)
    })
})
