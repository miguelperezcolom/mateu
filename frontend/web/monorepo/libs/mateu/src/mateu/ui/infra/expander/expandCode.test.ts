import { expect, it } from 'vitest'
import { expandComponent, type FluentNode } from './expandComponent'

it('what the notes of a Code hold are components, like the server sends them', () => {
    const code = { type: 'Code', code: 'a', notes: [{ line: 1, content: { type: 'Text', text: 'why' } }, { line: 2 }] } as unknown as FluentNode
    expect((expandComponent(code) as any).metadata.notes).toEqual([
        { line: 1, content: { type: 'ClientSide', metadata: { type: 'Text', text: 'why' }, children: [] } }, { line: 2 }])
})
