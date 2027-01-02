// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render } from 'lit'
import { renderDetails, WRAPPING_SUMMARY } from './renderDetails'

describe('a Details with a long summary', () => {
    it('wraps it: on one line it widened its whole pane', () => {
        const host = document.createElement('div')
        render(renderDetails({} as never, { metadata: { summary: undefined, content: undefined }, children: [] } as never,
            undefined, {}, {}, {}, {}), host)
        const summary = host.querySelector('vaadin-details-summary')!
        expect(summary.getAttribute('style')).toBe(WRAPPING_SUMMARY)
        expect(WRAPPING_SUMMARY).toContain('white-space: normal')
    })
})
