import { describe, expect, it } from 'vitest'
import { adoptIntoShadowRoots, takesThePageTheme } from './auraShadowRoots'

const sheet = (name: string) => ({ name }) as unknown as CSSStyleSheet

describe('adoptIntoShadowRoots', () => {
    it('puts the theme sheets first in every non-Vaadin shadow root', () => {
        const own = sheet('own')
        const roots: Record<string, { adoptedStyleSheets: CSSStyleSheet[] }> = {}
        const proto = {
            createRenderRoot(this: HTMLElement) {
                roots[this.localName] = { adoptedStyleSheets: [own] }
                return roots[this.localName] as unknown as DocumentFragment
            },
        }
        const aura = sheet('aura'), adjustments = sheet('adjustments')
        adoptIntoShadowRoots([aura, adjustments], proto)

        proto.createRenderRoot.call({ localName: 'mateu-filter-bar' } as HTMLElement)
        proto.createRenderRoot.call({ localName: 'vaadin-button' } as HTMLElement)

        expect(roots['mateu-filter-bar'].adoptedStyleSheets).toEqual([aura, adjustments, own])
        expect(roots['vaadin-button'].adoptedStyleSheets).toEqual([own])
    })

    it('leaves an element that renders into itself (no shadow root) alone', () => {
        const element = { localName: 'mateu-light' } as HTMLElement
        const proto = { createRenderRoot(this: HTMLElement) { return this } }
        adoptIntoShadowRoots([sheet('aura')], proto)
        expect(proto.createRenderRoot.call(element)).toBe(element)
        expect('adoptedStyleSheets' in element).toBe(false)
    })

    it('themes everything but Vaadin\'s own components', () => {
        expect(takesThePageTheme('mateu-component')).toBe(true)
        expect(takesThePageTheme('vcf-date-range-picker')).toBe(true)
        expect(takesThePageTheme('vaadin-grid')).toBe(false)
    })
})
