import { describe, expect, it } from 'vitest'
import { parsePage, serializePage } from './pageModel'
import { fixName, fixNameInText, nameProblems } from './problems'

const page = (body: string) => parsePage(`type: Form\ntitle: Customer\n${body}`)

describe('names Mateu does not know', () => {
    it('a property written wrong is said, with the real one', () => {
        const doc = page('content:\n  - type: FormField\n    id: name\n    lable: Name\n')
        const [p, ...more] = nameProblems(doc)
        expect(more).toEqual([])
        expect(p).toMatchObject({ path: [0], kind: 'property', component: 'FormField', name: 'lable', suggestion: 'label' })
        expect(fixName(doc, p)).toBe(true)
        expect(serializePage(doc)).toContain('label: Name')
        expect(nameProblems(doc)).toEqual([])
    })

    it('a type written wrong is said, and fixed where it is', () => {
        const doc = page('content:\n  - type: FormFeild\n    id: name\n')
        const [p] = nameProblems(doc)
        expect(p).toMatchObject({ kind: 'type', name: 'FormFeild', suggestion: 'FormField' })
        fixName(doc, p)
        expect(doc.layout.content![0]).toEqual({ type: 'FormField', id: 'name' })
    })

    it('is fixed in the text itself when the name is there once: comments stay', () => {
        const text = 'type: Form\ncontent:\n  - type: FormFeild # one\n    id: name\n  - {type: FormField, id: b, lable: B} # two\n'
        const [type, prop] = nameProblems(parsePage(text))
        const once = fixNameInText(text, type)!
        expect(once).toBe(text.replace('FormFeild', 'FormField'))
        expect(fixNameInText(once, prop)).toBe(once.replace('lable', 'label'))
        expect(fixNameInText(text + '# FormFeild\n', type)).toBeUndefined()
        expect(fixNameInText('type: Form\ntitle: my lable\n', prop)).toBeUndefined()
    })

    it('a text cut by a comma leaves a name behind', () => {
        const doc = page('content:\n  - {type: Text, text: Spacewalks (hours, approx.)}\n')
        expect(nameProblems(doc).map((p) => [p.name, p.suggestion])).toEqual([['approx.)', undefined]])
    })

    it('does not suggest a property the component already has', () => {
        const doc = page('content:\n  - {type: FormField, id: a, label: A, lable: B}\n')
        const [p] = nameProblems(doc)
        expect(p.suggestion).toBeUndefined()
        expect(fixName(doc, p)).toBe(false)
    })

    it('says nothing of page keys, notes, access, parts or lists with types of their own', () => {
        const doc = page('viewModel: x.Y\nactions: []\ntriggers: []\ncontent:\n'
            + '  - {type: FormField, id: a, note: must be unique, eyesOnly: {roles: [admin]}}\n'
            + '  - {type: Listing, columns: [{type: GridColumn, id: a, label: A}], filters: [{type: FormField, id: b}]}\n'
            + '  - {type: FileList, files: [{name: a.pdf, type: application/pdf}]}\n')
        expect(nameProblems(doc)).toEqual([])
    })
})
