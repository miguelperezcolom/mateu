// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import './mateu-timeline'

const times = async (timestamps: string[]) => {
    const el = Object.assign(document.createElement('mateu-timeline'), {
        items: timestamps.map((timestamp, i) => ({ title: 'Step ' + i, timestamp })),
    })
    document.body.append(el)
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete
    return [...el.shadowRoot!.querySelectorAll('.time')].map(t => t.textContent!.trim().replace(/\s/g, ' '))
}

describe('mateu-timeline: one locale for its times (3.4)', () => {
    afterEach(() => { document.documentElement.lang = '' })

    it('writes an ISO timestamp in the UI locale and leaves any other text as it came', async () => {
        document.documentElement.lang = 'es-ES'
        expect(await times(['2026-12-22T21:50', '2026-01-05', '21:50:07', 'ayer'])).toEqual(['22/12/2026 21:50', '5/1/2026', '21:50:07', 'ayer'])
        document.documentElement.lang = 'en-US'
        expect(await times(['2026-12-22T21:50'])).toEqual(['12/22/2026 09:50 PM'])
    })
})
