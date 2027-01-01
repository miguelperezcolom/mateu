import { describe, expect, it } from 'vitest'
import { isSectionEmptied } from './hiddenSection'

const node = (type: string, children: unknown[] = [], id?: string) => ({ type: 'ClientSide', id, metadata: { type }, children })
const section = (...fields: unknown[]) => ({
    type: 'ClientSide', id: 'card-1', children: [],
    metadata: { type: 'Card', content: node('VerticalLayout', [node('Text', [], 't'), node('FormLayout', fields.map(f => node('FormRow', [f])))]) },
}) as never

describe('a section whose fields are all hidden', () => {
    const both = section(node('FormField', [], 'a'), node('CustomField', [], 'b'))

    it('is not drawn', () => {
        expect(isSectionEmptied(both, { 'a.hidden': true, 'b.hidden': true })).toBe(true)
    })
    it('is drawn while one of them shows', () => {
        expect(isSectionEmptied(both, { 'a.hidden': true })).toBe(false)
        expect(isSectionEmptied(both, { 'a.hidden': true, 'b.hidden': false })).toBe(false)
        expect(isSectionEmptied(both, undefined)).toBe(false)
    })
    it('is drawn when it holds something no rule hid', () => {
        expect(isSectionEmptied(section(node('FormField', [], 'a'), node('Button', [], 'go')), { 'a.hidden': true })).toBe(false)
    })
    it('a section with nothing in it is left alone', () => {
        expect(isSectionEmptied(section(), {})).toBe(false)
    })
})
