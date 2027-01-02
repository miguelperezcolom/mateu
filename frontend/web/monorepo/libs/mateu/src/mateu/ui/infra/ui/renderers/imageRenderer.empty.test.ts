// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render } from 'lit'
import { renderImage } from './imageRenderer'

const drawn = (src: string, state: Record<string, unknown> = {}) => {
    const host = document.createElement('div')
    render(renderImage({ metadata: { type: 'Image', src } } as never, state, {}), host)
    return host.querySelector('img')
}

describe('an image with no source', () => {
    it('shows nothing, not a broken image', () => {
        expect(drawn('')!.hidden).toBe(true)
        expect(drawn('${state.photo}', { photo: '' })!.hidden).toBe(true)
    })
    it('draws the one it has', () => expect(drawn('${state.photo}', { photo: '/a.png' })!.getAttribute('src')).toBe('/a.png'))
})
