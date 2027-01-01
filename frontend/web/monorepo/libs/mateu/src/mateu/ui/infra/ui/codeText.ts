/**
 * The pure half of <mateu-code>: coloured HTML cut into lines, the lines two versions of a text share,
 * and which of them are worth showing.
 */

export interface DiffRow {
    kind: 'same' | 'added' | 'removed'
    /** Its line in the old text and in the new one, from 0. */
    before?: number
    after?: number
}

export const linesOf = (text: string): string[] => text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')

/** Cuts highlighted HTML by line: a colour that spans several (a comment, a text block) is closed at the end of each and opened again in the next. */
export const htmlLinesOf = (html: string): string[] => {
    const open: string[] = []
    return html.replace(/\n$/, '').split('\n').map(line => {
        const start = open.join('')
        for (const tag of line.match(/<span[^>]*>|<\/span>/g) ?? []) {
            if (tag === '</span>') open.pop()
            else open.push(tag)
        }
        return start + line + '</span>'.repeat(open.length)
    })
}

/** Past this many comparisons the middle is shown as replaced: a page must not freeze over a diff. */
const MOST_COMPARISONS = 4_000_000

/** The rows of a diff: the longest run of lines both texts share stays, the rest is removed or added. */
export const diffRows = (before: string[], after: string[]): DiffRow[] => {
    let start = 0
    while (start < before.length && start < after.length && before[start] === after[start]) start++
    let end = 0
    while (end < before.length - start && end < after.length - start
        && before[before.length - 1 - end] === after[after.length - 1 - end]) end++

    const n = before.length - start - end
    const m = after.length - start - end
    const rows: DiffRow[] = []
    for (let i = 0; i < start; i++) rows.push({ kind: 'same', before: i, after: i })

    let i = 0
    let j = 0
    if (n > 0 && m > 0 && n * m <= MOST_COMPARISONS) {
        // shared[i][j]: how many lines the rest of both still shares
        const shared = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
        for (let a = n - 1; a >= 0; a--) {
            for (let b = m - 1; b >= 0; b--) {
                shared[a][b] = before[start + a] === after[start + b]
                    ? shared[a + 1][b + 1] + 1
                    : Math.max(shared[a + 1][b], shared[a][b + 1])
            }
        }
        while (i < n && j < m) {
            if (before[start + i] === after[start + j]) rows.push({ kind: 'same', before: start + i++, after: start + j++ })
            else if (shared[i + 1][j] >= shared[i][j + 1]) rows.push({ kind: 'removed', before: start + i++ })
            else rows.push({ kind: 'added', after: start + j++ })
        }
    }
    while (i < n) rows.push({ kind: 'removed', before: start + i++ })
    while (j < m) rows.push({ kind: 'added', after: start + j++ })

    for (let k = end; k > 0; k--) rows.push({ kind: 'same', before: before.length - k, after: after.length - k })
    return rows
}

/** Lines kept around each change. */
const CONTEXT = 3

/** Groups the rows: changes with their surroundings, and the long unchanged runs between them, to be folded. */
export const foldRows = (rows: DiffRow[]): { folded: boolean, rows: DiffRow[] }[] => {
    const near = new Array<boolean>(rows.length).fill(false)
    rows.forEach((row, at) => {
        if (row.kind === 'same') return
        for (let k = Math.max(0, at - CONTEXT); k <= Math.min(rows.length - 1, at + CONTEXT); k++) near[k] = true
    })
    const groups: { folded: boolean, rows: DiffRow[] }[] = []
    rows.forEach((row, at) => {
        const last = groups[groups.length - 1]
        if (last && last.folded === !near[at]) last.rows.push(row)
        else groups.push({ folded: !near[at], rows: [row] })
    })
    // one or two lines take as much room as the button that hides them
    return groups.map(g => g.folded && g.rows.length < 3 ? { ...g, folded: false } : g)
}
