// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { declaredPageSizeOf, isInsideEmbeddedIsland } from './embeddedIsland'

/** An element inside the shadow root of a component drawn for `component`. */
const inside = (component: unknown) => {
    const host = document.createElement('div') as HTMLElement & { component?: unknown }
    host.component = component
    const list = document.createElement('span')
    host.attachShadow({ mode: 'open' }).appendChild(list)
    document.body.appendChild(host)
    return list
}

afterEach(() => { document.body.innerHTML = '' })

describe('isInsideEmbeddedIsland', () => {
    it('knows a list embedded in a record by the mark on its wrapper', () => {
        expect(isInsideEmbeddedIsland(inside({ route: '/_subresource/Order/lines?_embeddedMediator=1' }))).toBe(true)
        expect(isInsideEmbeddedIsland(inside({ route: '/x', initialData: { _embeddedMediator: true } }))).toBe(true)
    })

    it('leaves a page of its own alone', () => {
        expect(isInsideEmbeddedIsland(inside({ route: '/orders' }))).toBe(false)
        expect(isInsideEmbeddedIsland(undefined)).toBe(false)
    })
})

describe('declaredPageSizeOf', () => {
    const page = (pageSize?: number) => ({ type: 'ServerSide', children: [
        { metadata: { type: 'Page' }, children: [{ metadata: { type: 'Crud', pageSize } }] }] })

    it('finds the size the listing of a page declares', () => {
        expect(declaredPageSizeOf(page(100))).toBe(100)
    })

    it('has none when the listing declares none, or there is no listing', () => {
        expect(declaredPageSizeOf(page())).toBeUndefined()
        expect(declaredPageSizeOf(page(0))).toBeUndefined()
        expect(declaredPageSizeOf({ children: [{ metadata: { type: 'Form' } }] })).toBeUndefined()
        expect(declaredPageSizeOf(undefined)).toBeUndefined()
    })
})
