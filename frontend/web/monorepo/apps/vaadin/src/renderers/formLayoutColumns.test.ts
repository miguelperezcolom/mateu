// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { LitElement, render } from 'lit'
import { renderFormLayout } from './renderLayouts'

/** A FormLayout's maxColumns: vaadin-form-layout reads the attribute only when it is auto-responsive. */
const steps = (metadata: Record<string, unknown>) => {
    const host = document.createElement('div')
    render(renderFormLayout({} as LitElement, { type: 'ClientSide', id: 'f', children: [],
        metadata: { type: 'FormLayout', ...metadata } } as never, undefined, {}, {}, {}, {}), host)
    return (host.querySelector('vaadin-form-layout') as unknown as { responsiveSteps?: { minWidth: string | number, columns: number }[] }).responsiveSteps
}

describe('maxColumns of a FormLayout that is not auto-responsive', () => {
    it('one column stays one at any width', () => {
        expect(steps({ maxColumns: 1 })!.map(s => s.columns)).toEqual([1])
    })
    it('three columns are three where there is room', () => {
        expect(steps({ maxColumns: 3 })!.map(s => s.columns)).toEqual([1, 2, 3])
    })
    it('none declared (100 on the wire), auto-responsive or own steps: left as they are', () => {
        const untouched = steps({})!.map(s => s.columns)
        expect(steps({ maxColumns: 100 })!.map(s => s.columns)).toEqual(untouched)
        expect(steps({ maxColumns: 1, autoResponsive: true })!.map(s => s.columns)).toEqual(untouched)
        const own = [{ minWidth: 0, columns: 2 }]
        expect(steps({ maxColumns: 1, responsiveSteps: own })).toBe(own)
    })
})
