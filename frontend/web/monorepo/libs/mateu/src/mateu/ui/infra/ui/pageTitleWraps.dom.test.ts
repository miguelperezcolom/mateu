// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import './mateu-content-header'
import type { MateuContentHeader } from './mateu-content-header'

/** A long page title wraps: on a phone it was cut with "…" and could not be read at all. */
describe('a long page title', () => {
    for (const level of [0, 1]) {
        it(`is not cut (heading level ${level})`, async () => {
            const header = document.createElement('mateu-content-header') as MateuContentHeader & Record<string, unknown>
            header.metadata = { title: 'Four small hotels: sea, mountains and an old town square', level } as never
            header.state = {}
            header.data = {}
            document.body.appendChild(header)
            await header.updateComplete
            const heading = (header.shadowRoot ?? header).querySelector<HTMLElement>('h2, h3')!
            expect(heading.style.whiteSpace).not.toBe('nowrap')
            expect(heading.style.textOverflow).not.toBe('ellipsis')
            header.remove()
        })
    }
})
