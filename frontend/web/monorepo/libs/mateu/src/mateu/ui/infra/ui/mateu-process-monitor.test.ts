// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-process-monitor'

/** A process row's counters say their number in the page's language (they read "1 warnings", in English). */
describe('mateu-process-monitor', () => {
    const mount = async (items: unknown[]) => {
        const el = document.createElement('mateu-process-monitor') as HTMLElement & { items: unknown[], updateComplete: Promise<unknown> }
        el.items = items
        document.body.appendChild(el)
        await el.updateComplete
        return Array.from(el.shadowRoot!.querySelectorAll('.counter')).map(c => c.textContent!.trim())
    }
    afterEach(() => { document.body.innerHTML = ''; document.documentElement.lang = '' })

    it('one warning is a warning, two are warnings', async () => {
        document.documentElement.lang = 'en'
        expect(await mount([{ name: 'Night audit', ok: 12, warnings: 1, errors: 2 }])).toEqual(['12 OK', '1 warning', '2 errors'])
    })

    it('in the page language', async () => {
        document.documentElement.lang = 'es'
        expect(await mount([{ name: 'Auditoría', ok: 3, warnings: 2, errors: 1 }])).toEqual(['3 OK', '2 avisos', '1 error'])
    })
})
