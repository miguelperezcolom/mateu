/**
 * The pure half of <mateu-code>: coloured HTML cut into lines, the lines two versions of a text share,
 * which of them are worth showing, and where each note goes.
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

/** Groups the rows: changes and `noted` rows with their surroundings, and the long unchanged runs between them, to be folded. */
export const foldRows = (rows: DiffRow[], noted?: Set<number>): { folded: boolean, rows: DiffRow[] }[] => {
    const near = new Array<boolean>(rows.length).fill(false)
    rows.forEach((row, at) => {
        if (row.kind === 'same' && !noted?.has(at)) return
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

export type CodeSide = 'before' | 'after'

/** A note as it is asked for: the lines it talks about, as the code numbers them. */
export interface CodeNoteLines {
    line: number
    /** The last line; none: `line`. */
    endLine?: number
    /** The text it numbers; none: the new one. */
    side?: CodeSide
}

export interface KeyedNote extends CodeNoteLines {
    key: string
    /** It has something to draw under its last line; otherwise its lines are only marked. */
    drawn?: boolean
}

interface Drawn { metadata?: { type?: string }, children?: Drawn[] }

/** What tells a note from the rest when the page is drawn again: where it starts and what it holds, not where it ends. */
export const noteKeys = <T extends CodeNoteLines & { content?: unknown }>(notes: T[]): (T & { key: string, drawn: boolean })[] => {
    const seen = new Map<string, number>()
    return notes.map(note => {
        const content = note.content as Drawn | undefined
        // a form and what it becomes once sent are two notes, though both are a layout on the same line
        const types = [content, ...content?.children ?? []].flatMap(it => it?.metadata?.type ?? [])
        const name = [note.side ?? 'after', note.line, ...types].join('-')
        const times = seen.get(name) ?? 0
        seen.set(name, times + 1)
        return { ...note, key: times ? `${name}.${times}` : name, drawn: note.content != null }
    })
}

export interface PlacedNote {
    key: string
    drawn: boolean
    from: number
    to: number
    side: CodeSide
    /** Its column when both texts are side by side; none: it takes the two. */
    column?: CodeSide
    /** The rows it talks about, in order, and the one it goes under (the last one of all when its line is not there). */
    rows: number[]
    under: number
}

export const placedNotes = (rows: DiffRow[], notes: KeyedNote[], firstLine: number): PlacedNote[] => {
    if (!notes.length) return []
    const places = { before: new Map<number, number>(), after: new Map<number, number>() }
    rows.forEach((row, at) => {
        if (row.before !== undefined) places.before.set(row.before + firstLine, at)
        if (row.after !== undefined) places.after.set(row.after + firstLine, at)
    })
    return notes.map(note => {
        const column = note.side === 'before' || note.side === 'after' ? note.side : undefined
        // only a difference has a text before
        const side = column === 'before' && places.before.size ? 'before' : 'after'
        const end = note.endLine || note.line
        const [from, to] = [Math.min(note.line, end), Math.max(note.line, end)]
        const marked: number[] = []
        for (const [line, at] of places[side]) if (line >= from && line <= to) marked.push(at)
        return { key: note.key, drawn: !!note.drawn, from, to, side, column, rows: marked, under: places[side].get(to) ?? rows.length - 1 }
    })
}

export type NoteMark = 'one' | 'start' | 'middle' | 'end'

/** Which part of a note's lines this row is, on one side or on either. */
export const markOf = (notes: PlacedNote[], row: DiffRow, side?: CodeSide, firstLine = 1): NoteMark | undefined => {
    for (const note of notes) {
        const index = row[note.side]
        if (index === undefined || (side && side !== note.side)) continue
        const line = index + firstLine
        if (line < note.from || line > note.to) continue
        return note.from === note.to ? 'one' : line === note.from ? 'start' : line === note.to ? 'end' : 'middle'
    }
    return undefined
}

/** What is drawn, from top to bottom. `key` is the same while the code is. */
export type CodeItem =
    | { kind: 'fold', key: string, rows: number[] }
    | { kind: 'row', key: string, row: DiffRow }
    | { kind: 'pair', key: string, left?: DiffRow, right?: DiffRow }
    | { kind: 'notes', key: string, notes: PlacedNote[] }

export const codeItems = ({ rows, notes, folding, unfolded, sideBySide }: {
    rows: DiffRow[]
    notes: PlacedNote[]
    /** Long unchanged runs are folded, but for the rows in `unfolded`. */
    folding: boolean
    unfolded: Set<number>
    sideBySide: boolean
}): CodeItem[] => {
    const items: CodeItem[] = []
    const under = new Map<number, PlacedNote[]>()
    for (const note of notes) if (note.drawn) under.set(note.under, [...under.get(note.under) ?? [], note])
    const addNotes = (...at: (number | undefined)[]) => {
        const here = at.flatMap(row => row === undefined ? [] : under.get(row) ?? [])
        if (here.length) items.push({ kind: 'notes', key: `n${at.find(row => row !== undefined)}`, notes: here })
    }
    // removed and added lines wait here to be faced
    let removed: number[] = []
    let added: number[] = []
    const pairUp = () => {
        for (let i = 0; i < Math.max(removed.length, added.length); i++) {
            const [left, right] = [removed[i], added[i]] as (number | undefined)[]
            items.push({ kind: 'pair', key: `p${left ?? right}`, left: left === undefined ? undefined : rows[left], right: right === undefined ? undefined : rows[right] })
            addNotes(left, right)
        }
        removed = []
        added = []
    }
    let at = 0
    for (const group of folding ? foldRows(rows, new Set(notes.flatMap(n => n.drawn ? [...n.rows, n.under] : n.rows))) : [{ folded: false, rows }]) {
        const indexes = group.rows.map(() => at++)
        if (group.folded && !indexes.some(index => unfolded.has(index))) {
            pairUp()
            items.push({ kind: 'fold', key: `f${indexes[0]}`, rows: indexes })
            continue
        }
        for (const index of indexes) {
            const row = rows[index]
            if (!sideBySide) items.push({ kind: 'row', key: `r${index}`, row })
            else if (row.kind === 'removed') { removed.push(index); continue }
            else if (row.kind === 'added') { added.push(index); continue }
            else {
                pairUp()
                items.push({ kind: 'pair', key: `p${index}`, left: row, right: row })
            }
            addNotes(index)
        }
    }
    pairUp()
    return items
}

export interface PickedLine { line: number, side: CodeSide }

/** The lines from the last one picked to this one; this one alone when there is none on its side. */
export const rangeTo = (from: PickedLine | undefined, to: PickedLine): [number, number] =>
    from?.side === to.side ? [Math.min(from.line, to.line), Math.max(from.line, to.line)] : [to.line, to.line]
