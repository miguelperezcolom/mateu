// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-page'
import type { MateuPage } from './mateu-page'
import { ComponentMetadataType } from '@mateu/shared/apiClients/dtos/ComponentMetadataType'

/** A record's header (a page with key figures) is pinned as one line once it has scrolled away. */
const frames = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => requestAnimationFrame(() => r(undefined)))
}

const mount = async (metadata: Record<string, unknown>) => {
    const el = document.createElement('mateu-page') as MateuPage
    el.component = { id: 'p1', type: 'ClientSide', children: [], metadata: { type: ComponentMetadataType.Page, title: 'Order 7', ...metadata } } as never
    el.state = {}
    el.data = {}
    document.body.appendChild(el)
    await el.updateComplete
    await frames()
    await el.updateComplete
    return el
}

const wrapOf = (el: MateuPage) => el.shadowRoot!.querySelector('.page-header-wrap') as HTMLElement
/** jsdom has no layout: the header is 120 px high, pinned at -72, and its top is where we say. */
const scrollTo = async (el: MateuPage, top: number) => {
    const wrap = wrapOf(el)
    Object.defineProperty(wrap, 'offsetHeight', { value: 120, configurable: true })
    wrap.style.top = '-72px'
    wrap.getBoundingClientRect = () => ({ top, bottom: top + 120, left: 0, right: 100, width: 100, height: 120 } as DOMRect)
    window.dispatchEvent(new Event('scroll'))
    await el.updateComplete
}
const kpis = [{ title: 'Total', text: '10' }]

afterEach(() => { document.body.innerHTML = ''; vi.unstubAllGlobals() })

describe("a record's header", () => {
    it('becomes one line when it has scrolled away, keeping its height, and comes back', async () => {
        const el = await mount({ kpis })
        expect(wrapOf(el).classList).toContain('record-header')
        await scrollTo(el, 0)
        expect(wrapOf(el).classList).not.toContain('record-header--compact')
        await scrollTo(el, -72)
        expect(wrapOf(el).classList).toContain('record-header--compact')
        expect(wrapOf(el).style.getPropertyValue('--mateu-record-header-h')).toBe('120px')
        expect(el.shadowRoot!.querySelector('mateu-content-header')!.hasAttribute('compact')).toBe(true)
        await scrollTo(el, -30)
        expect(wrapOf(el).classList).not.toContain('record-header--compact')
    })

    it('is not pinned without key figures, in a nested page, or on a phone', async () => {
        expect(wrapOf(await mount({})).classList).not.toContain('record-header')
        expect(wrapOf(await mount({ kpis, level: 1 })).classList).not.toContain('record-header')
        vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
        expect(wrapOf(await mount({ kpis })).classList).not.toContain('record-header')
    })
})
