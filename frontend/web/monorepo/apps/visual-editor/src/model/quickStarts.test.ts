import { pageActions } from './pageActions'
import { describe, it, expect } from 'vitest'
import { bindDataSource, modelViewOptions, scaffoldFieldsFromContract, turnIntoListing, wireAction } from './quickStarts'
import { parsePage, serializePage } from './pageModel'
import { parse } from 'yaml'

const page = (yaml: string) => parsePage(yaml)

describe('quickStarts', () => {
    it('bindDataSource sets the model view (trimmed; blank clears it)', () => {
        const doc = page('type: VerticalLayout\ncontent: []\n')
        expect(bindDataSource(doc, '  com.acme.PersonView ').modelView).toBe('com.acme.PersonView')
        expect(bindDataSource(doc, '   ').modelView).toBeUndefined()
    })

    it('modelViewOptions merges known models with the current binding, sorted + de-duplicated', () => {
        expect(modelViewOptions(['com.b.B', 'com.a.A'], undefined)).toEqual(['com.a.A', 'com.b.B'])
        // the current binding is included even when no route references it yet
        expect(modelViewOptions(['com.a.A'], 'com.z.Z')).toEqual(['com.a.A', 'com.z.Z'])
        // no dupes, trims, drops blanks; a current already present stays once
        expect(modelViewOptions(['com.a.A', '  com.a.A ', ''], 'com.a.A')).toEqual(['com.a.A'])
        // no known models and no binding → empty (the shell falls back to free text)
        expect(modelViewOptions(undefined, undefined)).toEqual([])
    })

    it('scaffoldFieldsFromContract appends a FormField per field, skipping ones already present', () => {
        const doc = page('type: VerticalLayout\ncontent:\n  - type: FormField\n    id: name\n')
        const out = scaffoldFieldsFromContract(doc, [
            { id: 'name', label: 'Name' }, // already there → skipped
            { id: 'email', label: 'Email', dataType: 'string' },
            { id: 'age', dataType: 'number' },
        ])
        const ids = (out.layout.content ?? []).map((n: any) => n.id)
        expect(ids).toEqual(['name', 'email', 'age'])
        const email = (out.layout.content ?? [])[1] as any
        expect(email).toMatchObject({ type: 'FormField', id: 'email', label: 'Email', dataType: 'string' })
    })

    it('scaffoldFieldsFromContract puts a field after the last one, or before the closing buttons', () => {
        const types = (yaml: string) => scaffoldFieldsFromContract(page(yaml), [{ id: 'age' }]).layout.content!.map((n) => n.id ?? n.type)
        expect(types('type: Form\ncontent:\n  - {type: FormField, id: name}\n  - {type: Text, text: x}\n  - {type: Button, label: Save}\n')).toEqual(['name', 'age', 'Text', 'Button'])
        expect(types('type: Form\ncontent:\n  - {type: Text, text: x}\n  - {type: Button, label: Save}\n')).toEqual(['Text', 'age', 'Button'])
        expect(types('type: Form\ncontent: []\n')).toEqual(['age'])
    })

    it('scaffoldFieldsFromContract wraps a non-container root in a VerticalLayout', () => {
        const doc = page('type: Text\ntext: hi\n')
        const out = scaffoldFieldsFromContract(doc, [{ id: 'name' }])
        expect(out.layout.type).toBe('VerticalLayout')
        const ids = (out.layout.content ?? []).map((n: any) => n.type)
        expect(ids).toContain('Text') // original root preserved as a child
        expect(ids).toContain('FormField')
    })

    it('turnIntoListing builds columns from the page fields', () => {
        const doc = page('type: VerticalLayout\ncontent:\n  - type: FormField\n    id: name\n    label: Name\n  - type: FormField\n    id: status\n')
        const out = turnIntoListing(doc)
        expect(out.layout.type).toBe('Listing')
        expect((out.layout as any).columns).toEqual([
            { type: 'GridColumn', id: 'name', label: 'Name', sortable: true },
            { type: 'GridColumn', id: 'status', label: 'status', sortable: true },
        ])
    })

    it('turnIntoListing falls back to a default column and is idempotent', () => {
        const empty = turnIntoListing(page('type: VerticalLayout\ncontent: []\n'))
        expect((empty.layout as any).columns).toEqual([{ type: 'GridColumn', id: 'name', label: 'Name', sortable: true }])
        expect(turnIntoListing(empty)).toBe(empty) // already a listing → unchanged
    })

    it('wireAction on a classless page adds a Button and a REST action stub', () => {
        const doc = wireAction(page('type: VerticalLayout\ncontent: []\n'), 'Save', 'save')
        const button = (doc.layout.content ?? [])[0] as any
        expect(button).toMatchObject({ type: 'Button', label: 'Save', actionId: 'save' })
        // classless → a page-level action is declared so the button does something
        const out = parse(serializePage(doc))
        expect(out.actions[0]).toMatchObject({ id: 'save' })
        expect(out.actions[0].restAction.source.method).toBe('POST')
    })

    it('wireAction on a bound page adds only the Button (the @Action lives in the ViewModel)', () => {
        const doc = wireAction(page('viewModel: com.acme.V\nlayout:\n  type: VerticalLayout\n  content: []\n'), 'Save', 'save')
        expect((doc.layout.content ?? [])[0]).toMatchObject({ type: 'Button', actionId: 'save' })
        expect(doc.rest?.actions).toBeUndefined() // no page-level action scaffolded when bound
    })

    it('wireAction does not duplicate an already-declared classless action', () => {
        const first = wireAction(page('type: VerticalLayout\ncontent: []\n'), 'Save', 'save')
        const second = wireAction(first, 'Save again', 'save')
        expect(pageActions(second).length).toBe(1)
    })
})
