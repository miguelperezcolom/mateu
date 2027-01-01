import { describe, expect, it } from 'vitest'
import { diffRows, foldRows, htmlLinesOf, linesOf } from './codeText'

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
