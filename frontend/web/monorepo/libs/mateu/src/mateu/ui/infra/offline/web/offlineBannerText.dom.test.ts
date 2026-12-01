// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import '@infra/ui/mateu-connectivity-banner.ts'
import { connectivity } from '@infra/http/connectivity.ts'
import { offlineBannerText, onOfflineBannerText, setOfflineBannerText } from './offlineBannerText.ts'

afterEach(() => {
    setOfflineBannerText(null)
    connectivity.noteReachable()
    document.body.innerHTML = ''
})

describe('the connectivity banner of an app that works offline', () => {
    it('says what the offline copy has instead of "changes will not be saved"', async () => {
        const banner = document.createElement('mateu-connectivity-banner') as HTMLElement & { updateComplete: Promise<unknown> }
        document.body.appendChild(banner)
        connectivity.noteUnreachable()
        await banner.updateComplete
        expect(banner.shadowRoot!.textContent).toContain('No connection')
        setOfflineBannerText('Offline — data from 5 min ago')
        await banner.updateComplete
        expect(banner.shadowRoot!.textContent).toContain('Offline — data from 5 min ago')
        expect(banner.shadowRoot!.querySelector('[data-testid="connectivity-banner"]')).not.toBeNull()
    })

    it('tells its listeners only of real changes', () => {
        let n = 0
        const stop = onOfflineBannerText(() => n++)
        setOfflineBannerText('a')
        setOfflineBannerText('a')
        setOfflineBannerText(null)
        stop()
        setOfflineBannerText('b')
        expect(n).toBe(2)
        expect(offlineBannerText()).toBe('b')
    })
})
