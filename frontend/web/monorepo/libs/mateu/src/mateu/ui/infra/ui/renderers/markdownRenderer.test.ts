import { describe, expect, it } from 'vitest'
import { filledMarkdown } from './markdownRenderer'

const scopes = { state: { answer: '**yes**', none: null, guest: { name: 'Ana' } }, data: { rooms: 3 } }
const fill = (text: string) => filledMarkdown(text, scopes)

describe('the values of the page in a Markdown text', () => {
    it('are filled in, and are Markdown', () => {
        expect(fill('Says ${state.answer} to ${ state.guest.name }: ${data.rooms}${state.none}')).toBe('Says **yes** to Ana: 3')
    })
    it('stay as written when they name nothing', () => {
        expect(fill('${state.other} ${state.constructor} ${HOME} ${state.a + 1}')).toBe('${state.other} ${state.constructor} ${HOME} ${state.a + 1}')
        expect(filledMarkdown(undefined, scopes)).toBeUndefined()
    })
    it('are literal inside code', () => {
        const fence = '```js\nconst a = `${state.answer}`\n```'
        expect(fill('${data.rooms}\n' + fence + '\n${data.rooms}')).toBe('3\n' + fence + '\n3')
        expect(fill('`${data.rooms}` ``a ` ${data.rooms}`` ${data.rooms}')).toBe('`${data.rooms}` ``a ` ${data.rooms}`` 3')
        // a block still being written
        expect(fill('${data.rooms}\n~~~\n${data.rooms}')).toBe('3\n~~~\n${data.rooms}')
    })
    it('a value is not filled in again', () => {
        expect(filledMarkdown('${state.a}', { state: { a: '${state.b}', b: 'x' } })).toBe('${state.b}')
    })
})
