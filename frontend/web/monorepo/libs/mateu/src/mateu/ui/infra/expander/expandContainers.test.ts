// Every container and pair of slots a page can hold, against the wire the Java server sends for the SAME
// file (TemplateComponentsDefinitionSyncTest.containersSendWhatTheyHold): with no server — the visual
// editor's canvas, a bundled static UI — these came out empty, or as a component nobody can draw.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { parse } from 'yaml'
import { expandComponent, type FluentNode } from '@infra/expander/expandComponent'
import { expectSubset } from '@infra/expander/__fixtures__/structuralSubset'
import golden from '@infra/expander/__fixtures__/template-containers.golden.json'

const SPECS = resolve(__dirname, '../../../../../../../../../../backend/shared/core/src/test/resources/specs/ui')
const page: { content: FluentNode[] } = parse(readFileSync(resolve(SPECS, 'template-containers.yaml'), 'utf-8'))
const served = (golden as any).fragments[0].component.children

describe('client-side expander — containers, against the Java golden', () => {
    page.content.forEach((node, i) => {
        it(`${node.type} (${i})`, () => {
            expectSubset(expandComponent(node) as any, served[i])
        })
    })

    it('draws nothing it does not know: no authored slot is left in metadata', () => {
        const left = page.content.map((n) => (expandComponent(n) as any).metadata)
            .flatMap((m) => ['panels', 'rows', 'master', 'detail'].filter((k) => k in m).map((k) => `${m.type}.${k}`))
        expect(left).toEqual([])
    })
})

it('a field with no label has an empty one, never the word "undefined"', () => {
    const field = expandComponent({ type: 'FormField', id: 'nights' } as FluentNode) as unknown as { metadata: { label: string } }
    expect(field.metadata.label).toBe('')
})
