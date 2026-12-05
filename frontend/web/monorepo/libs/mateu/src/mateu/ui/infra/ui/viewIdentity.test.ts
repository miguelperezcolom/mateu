import { describe, expect, it } from 'vitest'
import { viewKeyOf } from './viewIdentity'

const page = (serverSideType: string | undefined, structureHash?: string) =>
    ({ serverSideType, structureHash } as any)

describe('viewKeyOf', () => {
    it('is the type of a view with a class', () => {
        expect(viewKeyOf(page('com.acme.Products', 'abc'))).toBe('com.acme.Products')
        expect(viewKeyOf(page('com.acme.Products', 'def'))).toBe('com.acme.Products')
    })
    it('tells two YAML pages apart by their structure', () => {
        const people = viewKeyOf(page('io.mateu.core.application.runaction.SeededYamlPage', 'p1'))
        const films = viewKeyOf(page('io.mateu.core.application.runaction.SeededYamlPage', 'f1'))
        expect(people).not.toBe(films)
        expect(viewKeyOf(page('io.mateu.core.application.runaction.SeededYamlPage', 'p1'))).toBe(people)
    })
    it('cannot tell a YAML page answered without its hash, nor a component with no type', () => {
        expect(viewKeyOf(page('io.mateu.core.application.runaction.SeededYamlPage'))).toBeUndefined()
        expect(viewKeyOf(page(undefined, 'x'))).toBeUndefined()
        expect(viewKeyOf(undefined)).toBeUndefined()
    })
})
