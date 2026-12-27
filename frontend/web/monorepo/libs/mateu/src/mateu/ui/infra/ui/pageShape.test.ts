// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { rememberShape, shapeOf, shapeSeenAt } from './pageShape'

const node = (type: string, ...children: unknown[]) => ({ metadata: { type }, children })

describe('page shape', () => {
    beforeEach(() => localStorage.clear())

    it('is the first listing or field of the tree', () => {
        expect(shapeOf(node('Page', node('Text'), node('Crud')))).toBe('listing')
        // a record with a list inside is still a form
        expect(shapeOf(node('Page', node('FormLayout', node('FormField')), node('Crud')))).toBe('form')
        // a card carries its content in a slot, not among its children
        expect(shapeOf(node('Page', { metadata: { type: 'Card', content: node('FormField') }, children: [] }))).toBe('form')
        expect(shapeOf(node('Page', node('MetricCard')))).toBeUndefined()
        expect(shapeOf(undefined)).toBeUndefined()
    })

    it('is remembered by route, and follows a page that changes', () => {
        rememberShape('/orders', node('Crud'))
        rememberShape('/orders/new', node('FormField'))
        expect(shapeSeenAt('/orders')).toBe('listing')
        expect(shapeSeenAt('/orders/new')).toBe('form')
        expect(shapeSeenAt('/other')).toBeUndefined()
        rememberShape('/orders', node('MetricCard'))
        expect(shapeSeenAt('/orders')).toBeUndefined()
    })

    it('keeps neither the route nor anything of the page, and a bounded number of them', () => {
        rememberShape('/customers/ada-lovelace', { ...node('Crud'), title: 'Private' })
        expect(localStorage.getItem('mateu-page-shapes')).not.toMatch(/ada|customers|Private/)
        for (let i = 0; i < 150; i++) rememberShape('/r' + i, node('Crud'))
        expect(JSON.parse(localStorage.getItem('mateu-page-shapes')!).length).toBe(100)
        expect(shapeSeenAt('/r149')).toBe('listing')
    })

    it('a broken entry is no shape', () => {
        localStorage.setItem('mateu-page-shapes', '{"a":1}')
        expect(shapeSeenAt('/orders')).toBeUndefined()
        localStorage.setItem('mateu-page-shapes', 'not json')
        expect(shapeSeenAt('/orders')).toBeUndefined()
    })
})
