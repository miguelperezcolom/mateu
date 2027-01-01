// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

beforeAll(async () => { await import('./routes-editor') })
afterEach(() => { document.body.innerHTML = '' })

describe('<routes-editor>', () => {
    it('the box of a route is as wide as the route, to a point', async () => {
        const el = document.createElement('routes-editor') as any
        el.yaml = `routes:\n  - route: a\n  - route: new-booking\n  - route: ${'x'.repeat(80)}\n`
        document.body.appendChild(el)
        await el.updateComplete
        await el.updateComplete
        const boxes = [...el.shadowRoot.querySelectorAll('.route-cell input')] as HTMLInputElement[]
        expect(boxes.map((b) => b.getAttribute('style'))).toEqual(
            ['8ch', '11ch', '36ch'].map((w) => `min-width:calc(${w} + 1.2rem)`))
    })
})
