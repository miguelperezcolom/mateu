// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import './mateu-code'
import type { MateuCode } from './mateu-code'

const mount = async (props: Partial<MateuCode>) => {
    const el = Object.assign(document.createElement('mateu-code') as MateuCode, props)
    document.body.appendChild(el)
    await el.updateComplete
    await new Promise(r => setTimeout(r, 50))
    await el.updateComplete
    return el
}
const lines = (el: MateuCode) => [...el.shadowRoot!.querySelectorAll('.t')].map(t => t.textContent!.replace(/\n$/, ''))

afterEach(() => { document.body.innerHTML = '' })

describe('mateu-code', () => {
    it('shows the code as written: its spaces, its tags and its placeholders', async () => {
        const el = await mount({ code: 'if (a) {\n    b = "${state.x}" + "<img src=x onerror=1>"\n}', fileName: 'a.js' })
        expect(lines(el)).toEqual(['if (a) {', '    b = "${state.x}" + "<img src=x onerror=1>"', '}'])
        expect(el.shadowRoot!.querySelector('img')).toBeNull()
        // the colours are loaded apart: wait for them, not for a time
        await vi.waitFor(() => expect(el.shadowRoot!.querySelector('.hljs-keyword')?.textContent).toBe('if'), 10_000)
        expect(lines(el)).toEqual(['if (a) {', '    b = "${state.x}" + "<img src=x onerror=1>"', '}'])
        expect(el.shadowRoot!.querySelector('img')).toBeNull()
    })

    it('a language nobody knows is shown without colours', async () => {
        const el = await mount({ code: '<b>x</b>', language: 'mirador' })
        expect(lines(el)).toEqual(['<b>x</b>'])
        expect(el.shadowRoot!.querySelector('.t span, .t b')).toBeNull()
    })

    it('a fragment keeps its place in the file, and its numbers are not in the text', async () => {
        const el = await mount({ code: 'a\nb', lineNumbers: true, firstLine: 41 })
        expect([...el.shadowRoot!.querySelectorAll('.n')].map(n => [n.getAttribute('data-n'), n.textContent])).toEqual([['41', ''], ['42', '']])
    })

    it('a line number runs the action, saying which side of a difference it is on', async () => {
        const el = await mount({ code: 'a\nc', previous: 'a\nb', lineActionId: 'comment' })
        const sent: unknown[] = []
        el.addEventListener('action-requested', e => sent.push((e as CustomEvent).detail))
        const row = (kind: string) => el.shadowRoot!.querySelector<HTMLElement>(`.${kind} button.n`)!
        row('removed').click()
        row('added').click()
        expect(sent).toEqual([
            { actionId: 'comment', parameters: { _line: 2, _side: 'before' } },
            { actionId: 'comment', parameters: { _line: 2, _side: 'after' } }])
    })

    it('a long run of equal lines is folded until asked for', async () => {
        const text = Array.from({ length: 30 }, (_, i) => 'line ' + i)
        const el = await mount({ previous: text.join('\n'), code: [...text, 'new'].join('\n') })
        expect(lines(el)).toEqual(['line 27', 'line 28', 'line 29', 'new'])
        const fold = el.shadowRoot!.querySelector<HTMLElement>('.fold')!
        expect(fold.textContent).toBe('Show 27 unchanged lines')
        fold.click()
        await el.updateComplete
        expect(lines(el)).toHaveLength(31)
    })
})
