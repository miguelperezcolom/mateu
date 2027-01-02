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
            { actionId: 'comment', parameters: { _line: 2, _endLine: 2, _side: 'before' } },
            { actionId: 'comment', parameters: { _line: 2, _endLine: 2, _side: 'after' } }])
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

    const numbers = (el: MateuCode) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.n')]
    const sentBy = (el: MateuCode) => {
        const sent: unknown[] = []
        el.addEventListener('action-requested', e => sent.push((e as CustomEvent).detail.parameters))
        return sent
    }

    it('with Shift, the action gets the lines from the last one picked to this one', async () => {
        const el = await mount({ code: 'a\nb\nc\nd', lineActionId: 'comment' })
        const sent = sentBy(el)
        const press = (at: number, shiftKey: boolean) => numbers(el)[at].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey }))
        press(2, true)
        press(2, false)
        press(0, true)
        press(3, true)
        expect(sent).toEqual([{ _line: 3, _endLine: 3 }, { _line: 3, _endLine: 3 }, { _line: 1, _endLine: 3 }, { _line: 3, _endLine: 4 }])
    })

    it('the numbers are one stop of the keyboard, and the arrows go from line to line', async () => {
        const el = await mount({ code: 'a\nc\nd', previous: 'a\nb\nd', lineActionId: 'comment' })
        const stops = () => numbers(el).filter(n => n.tabIndex === 0).map(n => n.getAttribute('aria-label'))
        expect(stops()).toEqual(['Line 1, previous version'])
        numbers(el)[0].focus()
        const key = async (name: string) => {
            el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
            await el.updateComplete
            expect(stops()).toEqual([el.shadowRoot!.activeElement!.getAttribute('aria-label')])
            return stops()[0]
        }
        expect(await key('ArrowDown')).toBe('Line 2, previous version')
        expect(await key('End')).toBe('Line 3, previous version')
        expect(await key('ArrowRight')).toBe('Line 3')
        expect(await key('ArrowUp')).toBe('Line 2')
        expect(await key('Home')).toBe('Line 1')
        expect(await key('ArrowUp')).toBe('Line 1')
    })

    it('a note has a place under its line, a name, and its lines are marked', async () => {
        const el = await mount({ code: 'a\nb\nc', lineNumbers: true, notes: [{ key: 'k', line: 1, endLine: 2, drawn: true }, { key: 'm', line: 3 }] })
        const note = el.shadowRoot!.querySelector<HTMLElement>('.note')!
        expect(el.shadowRoot!.querySelectorAll('.note')).toHaveLength(1)
        expect([note.getAttribute('aria-label'), note.getAttribute('role'), note.tabIndex]).toEqual(['Note on lines 1 to 2', 'group', 0])
        expect(note.querySelector('slot')!.name).toBe('k')
        expect(note.closest('.notes')!.previousElementSibling!.textContent).toContain('b')
        expect([...el.shadowRoot!.querySelectorAll('.m')].map(m => [m.getAttribute('data-m'), m.getAttribute('aria-label')])).toEqual([['start', 'Marked'], ['end', null], ['one', 'Marked']])
    })

    it('a note that goes away with the focus in it leaves it at its line', async () => {
        const el = await mount({ code: 'a\nb\nc', lineActionId: 'comment', notes: [{ key: 'k', line: 2, drawn: true }] })
        const field = el.appendChild(Object.assign(document.createElement('input'), { slot: 'k' }))
        el.shadowRoot!.querySelector<HTMLElement>('.note')!.focus()
        field.focus()
        field.remove()
        el.notes = []
        await el.updateComplete
        expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).toBe('Line 2')
    })

    it('what was unfolded stays so when the notes change, and not when the code does', async () => {
        const text = Array.from({ length: 30 }, (_, i) => 'line ' + i)
        const el = await mount({ previous: text.join('\n'), code: [...text, 'new'].join('\n') })
        el.shadowRoot!.querySelector<HTMLElement>('.fold')!.click()
        el.notes = [{ key: 'k', line: 9, drawn: true }]
        await el.updateComplete
        expect(lines(el)).toHaveLength(31)
        el.notes = []
        await el.updateComplete
        expect(lines(el)).toHaveLength(31)
        el.code += '\nmore'
        await el.updateComplete
        expect(lines(el)).toHaveLength(5)
    })

    it('side by side only when it is wide enough, and only for a difference', async () => {
        const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
        try {
            const el = await mount({ code: 'a\nc', previous: 'a\nb', sideBySide: true })
            expect([...el.shadowRoot!.querySelectorAll('.pair')].map(p => [...p.querySelectorAll('.half')].map(h => h.textContent!.trim().replace(/\s+/g, ' ')))).toEqual([['a', 'a'], ['−b', '+c']])
            width.mockReturnValue(500)
            expect((await mount({ code: 'a\nc', previous: 'a\nb', sideBySide: true })).shadowRoot!.querySelector('.pair')).toBeNull()
            width.mockReturnValue(1000)
            expect((await mount({ code: 'a\nc', sideBySide: true })).shadowRoot!.querySelector('.pair')).toBeNull()
        } finally {
            width.mockRestore()
        }
    })

    it('drawn anew by a page, it takes where the last one was: the start of a range and what was unfolded', async () => {
        const text = Array.from({ length: 20 }, (_, i) => 'line ' + i)
        const props = { previous: text.join('\n'), code: [...text, 'new'].join('\n'), lineActionId: 'comment' }
        const old = await mount(props)
        old.shadowRoot!.querySelector<HTMLElement>('.fold')!.click()
        await old.updateComplete
        const first = [...old.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.n[data-side=after]')][1]
        first.click()
        const el = document.createElement('mateu-code') as MateuCode
        Object.assign(el, props)
        document.body.appendChild(el)
        const taking = el.resume(old.place())
        // drawn anew again before it had taken it: the next one still gets it
        expect(el.place()).toEqual(old.place())
        await taking
        expect(lines(el)).toHaveLength(21)
        const sent = sentBy(el)
        el.shadowRoot!.querySelector<HTMLButtonElement>('button.n[data-side=after][data-n="4"]')!.dispatchEvent(new MouseEvent('click', { shiftKey: true }))
        expect(sent).toEqual([{ _line: 2, _endLine: 4, _side: 'after' }])
    })
})
