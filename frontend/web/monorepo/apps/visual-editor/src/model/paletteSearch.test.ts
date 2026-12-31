import { describe, expect, it } from 'vitest'
import { SCHEMA, enumValues } from './schemaCatalog'
import { ALSO_NAMED, FIELD_KINDS, fieldOfKind, searchComponents, searchFieldKinds } from './paletteSearch'

const all = [...SCHEMA.components.values()]
const found = (q: string) => searchComponents(all, q).map((c) => c.name)
const kinds = (q: string) => searchFieldKinds(q).map((k) => k.label)

describe('the palette search', () => {
    it.each([['table', 'Listing'], ['tabs', 'TabLayout'], ['modal', 'Dialog'], ['crud', 'Listing'], ['input', 'FormField'], ['toast', 'Notification'], ['form', 'Form']])(
        'finds %s as %s', (word, name) => expect(found(word)).toContain(name))

    it.each([['date', 'Date'], ['select', 'Dropdown'], ['dropdown', 'Dropdown'], ['checkbox', 'Checkbox'], ['number', 'Number'], ['textarea', 'Long text'], ['upload', 'File upload']])(
        'finds %s as the field %s', (word, label) => expect(kinds(word)).toContain(label))

    it('still finds by name, with or without spaces, and nothing for nonsense', () => {
        expect(found('formfield')).toContain('FormField')
        expect(found('form field')).toContain('FormField')
        expect(found('zzz')).toEqual([])
        expect(kinds('zzz')).toEqual([])
        expect(found('')).toHaveLength(all.length)
        expect(kinds('')).toEqual([])
    })

    it('only names components and kinds of field that exist', () => {
        expect(ALSO_NAMED.filter((n) => !SCHEMA.components.has(n))).toEqual([])
        for (const k of FIELD_KINDS) {
            expect(enumValues('FieldDataType')).toContain(k.props.dataType)
            if (k.props.stereotype) expect(enumValues('FieldStereotype')).toContain(k.props.stereotype)
        }
    })

    it('a field of a kind is a FormField set to it', () => {
        const spec = SCHEMA.components.get('FormField')!
        expect(fieldOfKind(spec, FIELD_KINDS[0])).toEqual({ type: 'FormField', id: 'fieldId', label: 'Date', dataType: 'date' })
    })
})
