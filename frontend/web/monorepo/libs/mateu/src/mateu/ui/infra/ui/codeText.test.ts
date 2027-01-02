import { describe, expect, it } from 'vitest'
import { codeItems, diffRows, foldRows, htmlLinesOf, linesOf, markOf, noteKeys, placedNotes, rangeTo } from './codeText'

describe('the lines of a code', () => {
    it('a last line break opens no empty line, and CRLF is one', () => {
        expect(linesOf('a\r\n  b\n')).toEqual(['a', '  b'])
        expect(linesOf('')).toEqual([''])
    })
    it('a colour that spans lines goes on in each of them', () => {
        expect(htmlLinesOf('<span class="c">/* a\n b */</span> x\ny')).toEqual(
            ['<span class="c">/* a</span>', '<span class="c"> b */</span> x', 'y'])
        expect(htmlLinesOf('<span class="a"><span class="b">1\n2</span>3</span>')).toEqual(
            ['<span class="a"><span class="b">1</span></span>', '<span class="a"><span class="b">2</span>3</span>'])
    })
})

const shown = (a: string, b: string) => diffRows([...a], [...b])
    .map(r => r.kind === 'same' ? a[r.before!] : r.kind === 'added' ? '+' + b[r.after!] : '-' + a[r.before!]).join(' ')

describe('a difference', () => {
    it('keeps the lines both share', () => {
        expect(shown('abcd', 'abcd')).toBe('a b c d')
        expect(shown('abcd', 'axcd')).toBe('a -b +x c d')
        expect(shown('abc', 'abxc')).toBe('a b +x c')
        expect(shown('abcabba', 'cbabac')).toMatch(/c/)
        expect(shown('', 'ab')).toBe('+a +b')
    })
    it('says each line\'s place on both sides', () => {
        expect(diffRows(['a', 'b', 'c'], ['a', 'c'])).toEqual([
            { kind: 'same', before: 0, after: 0 }, { kind: 'removed', before: 1 }, { kind: 'same', before: 2, after: 1 }])
    })
    it('rebuilds both texts, whatever they are', () => {
        for (let seed = 1; seed < 60; seed++) {
            const text = (k: number) => Array.from({ length: (seed * k) % 13 }, (_, i) => String((seed * k * (i + 3)) % 4))
            const [a, b] = [text(7), text(11)]
            const rows = diffRows(a, b)
            expect(rows.filter(r => r.kind !== 'added').map(r => a[r.before!])).toEqual(a)
            expect(rows.filter(r => r.kind !== 'removed').map(r => b[r.after!])).toEqual(b)
        }
    })
    it('two texts too long to compare are shown as replaced, not waited for', () => {
        const a = Array.from({ length: 3000 }, (_, i) => 'a' + i)
        const b = Array.from({ length: 3000 }, (_, i) => 'b' + i)
        expect(diffRows(a, b)).toHaveLength(6000)
    })
    it('folds what is far from every change', () => {
        const before = Array.from({ length: 20 }, (_, i) => String(i))
        const after = before.map(l => l === '10' ? 'x' : l)
        expect(foldRows(diffRows(before, after)).map(g => [g.folded, g.rows.length])).toEqual([[true, 7], [false, 8], [true, 6]])
        expect(foldRows(diffRows(before, before)).map(g => g.folded)).toEqual([true])
    })
})

describe('the notes of a code', () => {
    const equal = Array.from({ length: 40 }, (_, i) => 'l' + i)
    const rows = (before: string[], after: string[]) => diffRows(before, after)
    const draw = (before: string[], after: string[], notes: object[], more: object = {}) => {
        const all = rows(before, after)
        const placed = placedNotes(all, noteKeys(notes.map(n => ({ content: {}, ...n })) as never), 1)
        return codeItems({ rows: all, notes: placed, folding: true, unfolded: new Set(), sideBySide: false, ...more }).map(item =>
            item.kind === 'fold' ? `fold ${item.rows.length}`
                : item.kind === 'notes' ? 'note ' + item.notes.map(n => `${n.key}${n.column ? '@' + n.column : ''}`).join(',')
                : item.kind === 'pair' ? `${item.left ? before[item.left.before!] : ''}|${item.right ? after[item.right.after!] : ''}`
                : item.row.kind === 'removed' ? '-' + before[item.row.before!] : (item.row.kind === 'added' ? '+' : '') + after[item.row.after!])
    }

    it('a note goes under the last line it talks about', () => {
        expect(draw(['a', 'b', 'c'], ['a', 'x', 'c'], [{ line: 2 }, { line: 1, endLine: 2, side: 'before' }]))
            .toEqual(['a', '-b', 'note before-1@before', '+x', 'note after-2', 'c'])
        expect(draw(['a', 'b', 'c'], ['a', 'x', 'c'], [{ line: 3, endLine: 1 }])).toEqual(['a', '-b', '+x', 'c', 'note after-3'])
    })
    it('a note on a line there is not goes at the end', () => {
        expect(draw(['a'], ['a', 'b'], [{ line: 9 }, { line: 0 }, { line: 1, endLine: 9 }])).toEqual(['a', '+b', 'note after-9,after-0,after-1'])
    })
    it('unfolds what is around it, and only that', () => {
        expect(draw([...equal, 'z'], [...equal, 'y'], [{ line: 11 }])).toEqual(
            ['fold 7', 'l7', 'l8', 'l9', 'l10', 'note after-11', 'l11', 'l12', 'l13', 'fold 23', 'l37', 'l38', 'l39', '-z', '+y'])
    })
    it('what the person unfolded stays so when a note cuts it in two, and when the note goes', () => {
        const unfolded = new Set(Array.from({ length: 37 }, (_, i) => i))
        for (const notes of [[], [{ line: 11 }]])
            expect(draw([...equal, 'z'], [...equal, 'y'], notes, { unfolded }).some(i => i.startsWith('fold'))).toBe(false)
    })
    it('side by side: the changed lines face each other, and each note is in its column', () => {
        expect(draw(['a', 'b', 'c', 'd'], ['a', 'x', 'd', 'e'], [{ line: 3, side: 'before' }, { line: 2, side: 'after' }, { line: 4 }], { sideBySide: true }))
            .toEqual(['a|a', 'b|x', 'note after-2@after', 'c|', 'note before-3@before', 'd|d', '|e', 'note after-4'])
    })
    it('two notes on one line have a key each, which does not depend on where they end', () => {
        expect(noteKeys([{ line: 3 }, { line: 3, endLine: 5 }, { line: 3, side: 'before' }] as never).map(n => n.key)).toEqual(['after-3', 'after-3.1', 'before-3'])
        expect(noteKeys([{ line: 3, content: { type: 'ClientSide', metadata: { type: 'VerticalLayout' }, children: [{ metadata: { type: 'FormField' } }] } }] as never)[0].key).toBe('after-3-VerticalLayout-FormField')
    })
    it('marks the lines they talk about', () => {
        const all = rows(['a', 'b', 'c'], ['a', 'b', 'c'])
        const placed = placedNotes(all, noteKeys([{ line: 1, endLine: 3 }, { line: 2, side: 'before' }] as never), 1)
        expect(all.map(row => markOf(placed, row))).toEqual(['start', 'middle', 'end'])
        expect(all.map(row => markOf(placed, row, 'before'))).toEqual([undefined, 'one', undefined])
    })
    it('a fragment counts from its own first line', () => {
        const all = rows([], ['a', 'b'])
        expect(codeItems({ rows: all, notes: placedNotes(all, noteKeys([{ line: 41, content: {} }] as never), 41), folding: false, unfolded: new Set(), sideBySide: false }).map(i => i.kind)).toEqual(['row', 'notes', 'row'])
    })
})

describe('a range of lines', () => {
    it('goes from the last line picked, either way, on the same side', () => {
        expect(rangeTo({ line: 3, side: 'after' }, { line: 6, side: 'after' })).toEqual([3, 6])
        expect(rangeTo({ line: 6, side: 'after' }, { line: 3, side: 'after' })).toEqual([3, 6])
        expect(rangeTo({ line: 3, side: 'before' }, { line: 6, side: 'after' })).toEqual([6, 6])
        expect(rangeTo(undefined, { line: 6, side: 'after' })).toEqual([6, 6])
    })
})
