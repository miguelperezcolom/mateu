import { Document, isAlias, isMap, isScalar, isSeq, parseDocument, Scalar, stringify, type Node, type Pair, type YAMLSeq } from 'yaml'
import { parseSpec } from './specYaml'

/**
 * Thrown when the file being written over does not parse (invalid YAML, or a recursive alias). The
 * editor cannot know what such a file means, so it must never "save" by replacing it with its own
 * idea of the content — that turned one mis-indented line into a file holding only the last edit.
 */
export class UnparseableYamlError extends Error {
    constructor(reason: string) {
        super(reason)
        this.name = 'UnparseableYamlError'
    }
}

/** What {@link writePreservingReport} wrote, and whether it had to give up on the author's text. */
export interface PreservedWrite {
    text: string
    /**
     * True when the edit could not be merged into the original text and the file was written from
     * the data alone: comments, anchors/aliases and merge keys are not kept. The caller must SAY so.
     */
    rewritten: boolean
}

/**
 * Write `value` back over the YAML text it came from, keeping everything the author wrote that the
 * edit did not touch: comments, key order, flow `{…}` / block style, quoting, folded strings,
 * anchors/aliases (`&x` / `*x`) and merge keys (`<<: *base`).
 *
 * The editor models a file as plain data and used to re-`stringify` it on every edit — which threw
 * away every comment and every formatting choice in the file, even for a one-label change. On a
 * hand-written spec (the demos explain themselves in comments) that turned a tiny edit into a
 * whole-file rewrite nobody wants to review. Instead, the new value is MERGED into the original
 * document's node tree: unchanged subtrees keep their nodes (and the comments attached to them),
 * also when an item moves to another list,
 * changed scalars change in place, and only genuinely new content is created.
 *
 * Every result is READ BACK and compared with `value` before it is returned (a plain scalar such as
 * `Name:` or `.inf` would otherwise patch into text that does not parse, or parses as other data);
 * when neither the text patch nor the node tree reproduces the data, the file is written from the
 * data and the result says so ({@link PreservedWrite.rewritten}).
 *
 * Throws {@link UnparseableYamlError} when the original is not blank and does not parse.
 */
export function writePreserving(original: string | undefined, value: unknown): string {
    return writePreservingReport(original, value).text
}

/** {@link writePreserving}, telling the caller whether the author's text could be kept. */
export function writePreservingReport(original: string | undefined, value: unknown): PreservedWrite {
    if (!original || !original.trim()) return { text: stringify(value), rewritten: false }
    try { parseSpec(original) } catch (e) {
        throw new UnparseableYamlError(e instanceof Error ? e.message : String(e))
    }
    // merge keys applied, as everywhere the editor reads a spec (parseSpec), so the node tree's data
    // and `value` are the same kind of thing
    const doc = parseDocument(original, { merge: true })
    if (doc.errors.length) throw new UnparseableYamlError(doc.errors[0].message)
    if (doc.contents == null) return { text: stringify(value), rewritten: false }
    const track: Track = { structural: false, scalars: [], kept: new Set(), commented: new Set(), ...movable(doc, value) }
    const lifted = liftFirstComments(doc)
    try {
        doc.contents = merge(doc.contents as Node, value, doc, track, false) as typeof doc.contents
        // the first item is gone, not moved: what was said above it may be about the list
        if (track.commented.size) openAround(doc.contents, track.commented)
        for (const l of lifted) if (!track.kept.has(l.first)) l.list.commentBefore = l.comment
    } catch {
        return { text: stringify(value), rewritten: true }
    }
    // The common edit — a label, a flag, an id — changes scalars only. Then the original TEXT is
    // patched at those scalars' source ranges, so nothing else in the file can move at all (the
    // serializer would otherwise re-space trailing comments and re-fold long folded strings).
    if (!track.structural) {
        let out = original
        for (const c of [...track.scalars].sort((a, b) => b.start - a.start)) {
            out = out.slice(0, c.start) + c.text + out.slice(c.end)
        }
        if (reads(out, value)) return { text: out, rewritten: false }
    }
    let out: string | undefined
    try { out = doc.toString(styleOf(original)) } catch { out = undefined }
    if (out !== undefined) {
        const spaced = withCommentsWhereTheyWere(original, out)
        if (reads(spaced, value)) return { text: spaced, rewritten: false }
    }
    if (out !== undefined && reads(out, value)) return { text: out, rewritten: false }
    return { text: stringify(value), rewritten: true }
}

/** The serializer leaves one space before a comment at the end of a line: a column of them comes back as it was. */
function withCommentsWhereTheyWere(original: string, written: string): string {
    const was = new Map<string, string>()
    for (const line of original.split('\n')) {
        const m = /^\s*(\S.*?)\s{2,}(#.*)$/.exec(line)
        if (m) was.set(`${m[1]} ${m[2].trimEnd()}`, line.trim())
    }
    return was.size ? written.split('\n').map((line) => {
        const before = was.get(line.trim())
        return before ? line.slice(0, line.length - line.trimStart().length) + before : line
    }).join('\n') : written
}

/** Whether `text` parses (as the editor reads a spec) to exactly `value`. */
function reads(text: string, value: unknown): boolean {
    try { return deepEqual(parseSpec(text), value) } catch { return false }
}

type Track = {
    structural: boolean
    scalars: { start: number; end: number; text: string }[]
    /** The original list items the new tree still holds, in place or moved. */
    kept: Set<Node>
    /** The list items an edit may have moved to another list, by their data ({@link movable}). */
    moved: Map<string, Node[]>
    /** Those whose data the new tree still has somewhere: what stands in their place is not them, edited. */
    elsewhere: Set<Node>
    /** Moved items with comments that went into a one-line `[…]`, which has to open up for them. */
    commented: Set<Node>
}

/** Every list of a node tree, outermost first. */
function listsIn(node: unknown, out: YAMLSeq[] = []): YAMLSeq[] {
    if (isSeq(node)) { out.push(node as YAMLSeq); for (const i of node.items) listsIn(i, out) }
    else if (isMap(node)) for (const p of node.items) listsIn(p.value, out)
    return out
}

/**
 * The parser hangs the comment above a list's FIRST item on the list, so it stayed at the top when
 * that item moved, over a step it does not describe. Its last paragraph is the item's: hung there,
 * it goes where the item goes. What comes before a blank line stays with the list.
 */
function liftFirstComments(doc: Document): { list: YAMLSeq; first: Node; comment: string }[] {
    const out: { list: YAMLSeq; first: Node; comment: string }[] = []
    for (const list of listsIn(doc.contents)) {
        const first = list.items[0] as Node | undefined
        const comment = list.commentBefore
        if (!comment || list.flow || !(isMap(first) || isSeq(first) || isScalar(first)) || first.commentBefore) continue
        const cut = comment.lastIndexOf('\n\n')
        first.commentBefore = cut < 0 ? comment : comment.slice(cut + 2)
        list.commentBefore = cut < 0 ? undefined : comment.slice(0, cut)
        out.push({ list, first, comment })
    }
    return out
}

/** A value's data as a key: the same whatever the order of its keys. */
function dataKey(v: unknown): string {
    return JSON.stringify(v, (_, x) => (isPlainObject(x)
        ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? 'undefined'
}

/**
 * The mappings of the original's lists that the new data holds no more often than the original did:
 * one that turns up in a list it was not in has MOVED there and takes its text along. A copy (it
 * turns up more often) is new content and does not repeat the comments. An item with an alias inside
 * is left out: elsewhere in the file its anchor may come later.
 */
function movable(doc: Document, value: unknown): Pick<Track, 'moved' | 'elsewhere'> {
    const wanted = new Map<string, number>()
    const count = (v: unknown) => {
        if (Array.isArray(v)) for (const i of v) {
            if (isPlainObject(i)) { const k = dataKey(i); wanted.set(k, (wanted.get(k) ?? 0) + 1) }
            count(i)
        } else if (isPlainObject(v)) Object.values(v).forEach(count)
    }
    count(value)
    const moved = new Map<string, Node[]>()
    for (const list of listsIn(doc.contents)) for (const n of list.items as Node[]) {
        if (!isMap(n)) continue
        const k = dataKey(toJs(n, doc))
        if (wanted.has(k)) moved.set(k, [...(moved.get(k) ?? []), n])
    }
    const elsewhere = new Set<Node>()
    for (const [k, nodes] of moved) {
        if (wanted.get(k)! > nodes.length || nodes.some(holdsAlias)) moved.delete(k)
        else if (wanted.get(k) === nodes.length) for (const n of nodes) {
            // (an anchor's data also lives on at its uses, which says nothing about the item itself)
            if (!(n as { anchor?: string }).anchor) elsewhere.add(n)
        }
    }
    return { moved, elsewhere }
}

function holdsAlias(node: unknown): boolean {
    return isAlias(node) || (isSeq(node) && node.items.some(holdsAlias))
        || (isMap(node) && node.items.some((p) => holdsAlias(p.value)))
}

/** Whether a node's text has a comment anywhere. */
function holdsComment(node: unknown): boolean {
    if (!node || typeof node !== 'object') return false
    const n = node as { comment?: string | null; commentBefore?: string | null }
    return !!n.comment || !!n.commentBefore || (isSeq(node) && node.items.some(holdsComment))
        || (isMap(node) && node.items.some((p) => holdsComment(p.key) || holdsComment(p.value)))
}

/** Writes the one-line collections around those nodes as blocks: a comment ends its line. */
function openAround(node: unknown, targets: Set<Node>): boolean {
    if (targets.has(node as Node)) return true
    const inside = isSeq(node) ? node.items.map((i) => openAround(i, targets))
        : isMap(node) ? node.items.map((p) => openAround(p.value, targets)) : []
    if (!inside.includes(true)) return false
    ;(node as YAMLSeq).flow = false
    return true
}

/** The original node of an item that moved here from another list, or undefined. */
function movedNode(value: unknown, track: Track, inFlow: boolean): Node | undefined {
    if (!isPlainObject(value)) return undefined
    const node = track.moved.get(dataKey(value))?.find((n) => !track.kept.has(n))
    if (!node) return undefined
    if (inFlow && holdsComment(node)) track.commented.add(node)
    track.kept.add(node)
    return node
}

/** New content, except the items in it that moved there: those keep their text. */
function create(value: unknown, doc: Document, track: Track, inFlow: boolean): Node {
    const node = doc.createNode(value) as Node
    const adopt = (n: unknown, v: unknown) => {
        if (isSeq(n) && Array.isArray(v)) v.forEach((x, i) => {
            const moved = movedNode(x, track, inFlow)
            if (moved) n.items[i] = moved
            else adopt(n.items[i], x)
        })
        else if (isMap(n) && isPlainObject(v)) for (const p of n.items) adopt(p.value, v[keyOf(p)])
    }
    adopt(node, value)
    return node
}

/**
 * The author's layout conventions, read off the original text so new/re-emitted nodes follow them:
 * whether a list under a key is indented (`key:\n  - x`) or flush (`key:\n- x`), and whether a flow map
 * is padded (`{ a: 1 }`) or tight (`{a: 1}`). Long strings are never re-folded (`lineWidth: 0`).
 */
function styleOf(text: string) {
    const flush = /^( *)[^\s#-][^\n]*:[ \t]*\n\1- /m.test(text)
    const indented = /^( *)[^\s#-][^\n]*:[ \t]*\n\1 +- /m.test(text)
    const tight = /\{[^ }\n]/.test(text)
    const padded = /\{ [^}\n]/.test(text)
    return {
        lineWidth: 0,
        indentSeq: !(flush && !indented),
        flowCollectionPadding: !(tight && !padded),
    }
}

type Plain = Record<string, unknown>

function isPlainObject(v: unknown): v is Plain {
    return !!v && typeof v === 'object' && !Array.isArray(v)
}

function merge(node: Node | null | undefined, value: unknown, doc: Document, track: Track, inFlow: boolean): Node {
    if (isAlias(node)) {
        // `*x` where the data is still what `&x` holds: keep the reference. A use that was edited no
        // longer means the anchor (the editor unshares aliases, so editing one use edits that use
        // only): it becomes its own copy, and the anchor and its other uses stay as they were.
        if (deepEqual(toJs(node, doc), value)) return node
        track.structural = true
        return create(value, doc, track, inFlow)
    }
    if (isPlainObject(value) && isMap(node)) {
        const wanted = Object.entries(value).filter(([, v]) => v !== undefined)
        const keys = new Set(wanted.map(([k]) => k))
        // `<<: *base` — the data has the merge applied, so the inherited keys show up as the item's
        // own. They are left to the merge while they still hold what it gives them; an inherited key
        // the data overrides is written on the item (its own key wins, as YAML 1.1 says); one the
        // data REMOVED cannot be said next to the merge, which then goes (flattened, this item only).
        const mergePairs = node.items.filter(isMergePair)
        const own = new Set(node.items.filter((p) => !isMergePair(p)).map(keyOf))
        const inherited = inheritedKeys(mergePairs, doc)
        const keepMerges = mergePairs.length > 0
            && Object.keys(inherited).every((k) => own.has(k) || (value as Plain)[k] !== undefined)
        const fromMerge = (k: string, v: unknown) =>
            keepMerges && !own.has(k) && k in inherited && deepEqual(inherited[k], v)
        const kept = node.items.filter((p) => (isMergePair(p) ? keepMerges : keys.has(keyOf(p))))
        if (kept.length !== node.items.length) track.structural = true
        node.items = kept
        for (const [k, v] of wanted) {
            if (fromMerge(k, v)) continue
            const pair = node.items.find((p) => !isMergePair(p) && keyOf(p) === k)
            if (pair) pair.value = merge(pair.value as Node, v, doc, track, inFlow || !!node.flow)
            else {
                const added = doc.createPair(k, v) as Pair
                added.value = create(v, doc, track, inFlow || !!node.flow)
                node.items.push(added)
                track.structural = true
            }
        }
        return node
    }
    if (Array.isArray(value) && isSeq(node)) {
        const old = node.items as Node[]
        // `content: []` was only empty: what goes in it is written one per line, not in one long line
        if (!old.length && node.flow && !inFlow && value.some(isPlainObject)) node.flow = false
        const oldJson = old.map((n) => toJs(n, doc))
        const used = new Set<number>()
        const newIds = new Set<string | undefined>(value.map(identity).filter((id) => id !== undefined))
        const flowItems = old.length > 0 && old.every((n) => isMap(n) && n.flow)
        if (value.length !== old.length) track.structural = true
        // what each new item was: settled for the whole list before anything is merged, the surest
        // match first, so an inserted item cannot take the node of one that only shifted
        const from = value.map(() => -1)
        const claim = (match: (v: unknown, i: number) => number) => value.forEach((v, i) => {
            if (from[i] >= 0) return
            const j = match(v, i)
            if (j >= 0) { from[i] = j; used.add(j); track.kept.add(old[j]) }
        })
        // 1. the same value, preferably at the same position — reuse the node untouched
        claim((v, i) => sameIndexIf(i, old.length, used, (k) => deepEqual(oldJson[k], v)))
        claim((v) => oldJson.findIndex((o, k) => !used.has(k) && deepEqual(o, v)))
        // 2. the same item (same type + identity), edited — merge into it
        const sameItem = (v: unknown, k: number) => identity(v) !== undefined && identity(oldJson[k]) === identity(v)
        claim((v, i) => sameIndexIf(i, old.length, used, (k) => sameItem(v, k)))
        claim((v) => oldJson.findIndex((_, k) => !used.has(k) && sameItem(v, k)))
        node.items = value.map((v, i) => {
            let j = from[i]
            // … or an item of another list, moved here
            const moved = j < 0 ? movedNode(v, track, inFlow || !!node.flow) : undefined
            if (moved) { track.structural = true; return moved }
            // 3. the same kind of thing at the same position, edited: an anonymous container, or an item
            //    whose name itself changed (a relabelled button) — when the old item's name is nowhere
            //    in the new list, it did not move elsewhere
            if (j < 0 && isPlainObject(v) && i < old.length && !used.has(i) && !track.kept.has(old[i]) && !track.elsewhere.has(old[i]) && (isMap(old[i]) || isAlias(old[i]))
                && (oldJson[i] as Plain)?.type === v.type
                && (identity(oldJson[i]) === identity(v) || !newIds.has(identity(oldJson[i]))
                    || onlyItsAliasesKeepTheName(old, value, i, oldJson))) j = i
            // 4. a scalar list edited in place
            if (j < 0 && i < old.length && !used.has(i) && isScalar(old[i]) && !isPlainObject(v) && !Array.isArray(v)) j = i
            if (j >= 0) {
                used.add(j)
                track.kept.add(old[j])
                if (j !== i) track.structural = true
                return merge(old[j], v, doc, track, inFlow || !!node.flow)
            }
            track.structural = true
            const created = create(v, doc, track, inFlow || !!node.flow)
            if (flowItems && isMap(created)) created.flow = true
            return created
        })
        return node
    }
    if (isScalar(node) && !isPlainObject(value) && !Array.isArray(value)) {
        if (!sameScalar(node.value, value)) {
            const text = node.range ? scalarText(value, node, inFlow) : undefined
            if (text === undefined) track.structural = true
            else track.scalars.push({ start: node.range![0], end: node.range![1], text })
            node.value = value
        }
        return node
    }
    if (node && deepEqual(toJs(node, doc), value)) return node
    track.structural = true
    return create(value, doc, track, inFlow)
}

/**
 * Whether the old name of item `i` lives on in the new list only at uses of `i`'s OWN anchor
 * (`&save` edited at `i`, `*save` unchanged elsewhere): then it was edited in place, not moved —
 * the anchor keeps its node, and an alias use that no longer means it becomes its own copy (the
 * alias branch of merge). Read as a move, the anchored node was replaced, the alias stopped
 * resolving and the whole file was written from its data (GA review 2, N-12).
 */
function onlyItsAliasesKeepTheName(old: Node[], value: unknown[], i: number, oldJson: unknown[]): boolean {
    const anchor = (old[i] as { anchor?: string }).anchor
    if (!anchor) return false
    const name = identity(oldJson[i])
    return value.every((v, k) => k === i || identity(v) !== name
        || (k < old.length && isAlias(old[k]) && (old[k] as { source?: string }).source === anchor))
}

/** A `<<` key (the merge key — a Symbol once merges are enabled — or its plain spelling). */
function isMergePair(p: Pair): boolean {
    const k = p.key as unknown
    if (!isScalar(k)) return false
    return k.value === '<<' || (typeof k.value === 'symbol' && k.source === '<<')
}

/**
 * The keys the `<<` pairs of a mapping give it, with YAML 1.1's precedence among several bases (the
 * EARLIER one wins) — the mapping's own keys are applied by the caller.
 */
function inheritedKeys(pairs: Pair[], doc: Document): Plain {
    const out: Plain = {}
    for (const p of pairs) {
        const v = toJs(p.value as Node, doc)
        for (const base of Array.isArray(v) ? v : [v]) {
            if (!isPlainObject(base)) continue
            for (const [k, x] of Object.entries(base)) if (!(k in out)) out[k] = x
        }
    }
    return out
}

function sameScalar(a: unknown, b: unknown): boolean {
    return a === b || (Number.isNaN(a) && Number.isNaN(b))
}

/**
 * The source text for a changed scalar, in the original's quoting style — or undefined when it
 * cannot be written inline safely (a block scalar, a multi-line value), which falls back to the
 * serializer.
 */
function scalarText(value: unknown, node: Scalar, inFlow: boolean): string | undefined {
    if (node.type === Scalar.BLOCK_FOLDED || node.type === Scalar.BLOCK_LITERAL) return undefined
    if (value === null || value === undefined) return 'null'
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
    if (typeof value !== 'string' || /[\n\r]/.test(value)) return undefined
    if (node.type === Scalar.QUOTE_SINGLE) return `'${value.replace(/'/g, "''")}'`
    if (node.type === Scalar.QUOTE_DOUBLE) return JSON.stringify(value)
    const unsafe = value === '' || /^[\s'"&*!|>%@`#?:,\[\]{}-]|[\s]$|: | #|:$/.test(value)
        || /^(true|false|yes|no|on|off|null|~|[-+]?(\d|\.\d))/i.test(value)
        || /^[-+]?\.(inf|nan)$/i.test(value)
        || (inFlow && /[,:\[\]{}]/.test(value))
    return unsafe ? JSON.stringify(value) : value
}

function sameIndexIf(i: number, len: number, used: Set<number>, ok: (k: number) => boolean): number {
    return i < len && !used.has(i) && ok(i) ? i : -1
}

function keyOf(p: Pair): string {
    if (isMergePair(p)) return '<<'
    const k = p.key as unknown
    return isScalar(k) ? String(k.value) : String(k)
}

/** A node's data as the editor reads it: aliases resolved, merge keys applied. */
function toJs(n: Node, doc: Document): unknown {
    return n && typeof (n as any).toJS === 'function' ? (n as any).toJS(doc) : n
}

/** What makes two list items "the same item": its type plus whichever name it carries. */
function identity(v: unknown): string | undefined {
    if (!isPlainObject(v)) return undefined
    const name = v.id ?? v.name ?? v.route ?? v.actionId ?? v.label ?? v.ref
    if (name == null) return undefined
    return `${String(v.type ?? '')}|${String(name)}`
}

function deepEqual(a: unknown, b: unknown): boolean {
    if (sameScalar(a, b)) return true
    if (typeof a !== typeof b || a == null || b == null) return false
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]))
    if (typeof a === 'object') {
        if (Array.isArray(b)) return false
        const ka = Object.keys(a as Plain).filter((k) => (a as Plain)[k] !== undefined)
        const kb = Object.keys(b as Plain).filter((k) => (b as Plain)[k] !== undefined)
        return ka.length === kb.length && ka.every((k) => deepEqual((a as Plain)[k], (b as Plain)[k]))
    }
    return false
}
