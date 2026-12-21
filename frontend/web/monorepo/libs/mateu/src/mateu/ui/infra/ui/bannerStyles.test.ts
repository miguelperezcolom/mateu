// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { CSSResult } from 'lit'
import { bannerStyles } from './bannerStyles.ts'
import { MateuPage } from './mateu-page.ts'
import { MateuFormBanners } from './mateu-form-banners.ts'
import { MateuConnectivityBanner } from './mateu-connectivity-banner.ts'

/**
 * A banner takes its colours from the theme, so it follows dark mode. They were fixed light pastels
 * with dark ink, and glared on a dark page. (How it looks is in e2e/tests/journeys/record-polish.spec.ts.)
 */
const cssOf = (styles: unknown): string => [styles].flat(9).map((s) => (s as CSSResult).cssText).join('\n')
/** The colours a rule falls on with no theme token: outside every var(…). */
const bare = (css: string): string[] => {
    let rest = css.replace(/\/\*[\s\S]*?\*\//g, '')
    for (let before = ''; before !== rest;) { before = rest; rest = rest.replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '') }
    return rest.match(/#[0-9a-f]{3,8}\b/gi) ?? []
}

describe('page banners', () => {
    it('both places that draw them share one style', () => {
        expect(cssOf(MateuPage.styles)).toContain(bannerStyles.cssText)
        expect(cssOf(MateuFormBanners.styles)).toContain(bannerStyles.cssText)
    })
    it('no colour of theirs, nor of the offline strip, ignores the theme', () => {
        expect(bare(bannerStyles.cssText)).toEqual([])
        expect(bare(cssOf(MateuConnectivityBanner.styles))).toEqual([])
    })
    it('each theme is the matching tint of the theme', () => {
        for (const [theme, tint] of [['info', 'primary'], ['success', 'success'], ['warning', 'warning'], ['danger', 'error']]) {
            expect(bannerStyles.cssText).toMatch(new RegExp(`page-banner--${theme} \\{ background: [^;]*--lumo-${tint}-color-10pct`))
        }
    })
})
