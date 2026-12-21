import { describe, expect, it } from 'vitest'
import corpus from '../../../../../../../../../../conformance/client/tab-badge.json'
import { tabBadgeOf } from './headerTones'

describe('the badge of a tab (conformance/client/tab-badge.json)', () => {
    it.each(corpus.tabBadge)('badge $badge in tone $tone', ({ badge, tone, text, shownTone }) => {
        expect(tabBadgeOf({ badge, tone })).toEqual({ text, tone: shownTone ?? undefined })
    })
})
