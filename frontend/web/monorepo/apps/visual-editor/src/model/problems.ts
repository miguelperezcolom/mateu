import rawSchema from 'virtual:uidl-schema'
import { PageDoc, PageNode, NodePath, nodeAt, listOf, slotSeg } from './pageModel'

/**
 * Names the page uses that Mateu does not know: a component type or a property written wrong. The
 * renderers skip what they do not know, so a misspelt `lable:` left no trace on the canvas. Each one
 * is said, with the closest real name when there is one.
 */
export interface NameProblem {
    path: NodePath
    kind: 'type' | 'property'
    /** The component the name is on (the type written, for a wrong type). */
    component: string
    name: string
    suggestion?: string
}

type Def = { properties?: Record<string, { const?: unknown; items?: { $ref?: string } }> }
const PROPS: Map<string, Set<string>> = new Map()
/** Per type, its lists that hold components: another list may have a `type` of its own (a file's media type). */
const PARTS: Map<string, string[]> = new Map()
for (const def of Object.values((rawSchema as unknown as { $defs?: Record<string, Def> }).$defs ?? {})) {
    const type = def.properties?.type?.const
    if (typeof type === 'string') {
        PROPS.set(type, new Set(Object.keys(def.properties!)))
        PARTS.set(type, Object.entries(def.properties!)
            .filter(([name, p]) => name !== 'content' && /\/(Component|UserTrigger)$/.test(p.items?.$ref ?? '')).map(([name]) => name))
    }
}

/** Keys any component may carry whatever its type, and the page's own keys on a bare root. */
const ANYWHERE = new Set(['type', 'id', 'content', 'slot', 'style', 'cssClasses', 'note', 'load', 'eyesOnly', 'readOnlyUnless', 'disabledUnless'])
const ON_ROOT = new Set(['viewModel', 'modelView', 'layout', 'layoutDelta', 'actions', 'triggers', 'pageType', 'state', 'data', 'rules', 'validations'])

const known = (key: string) => key.startsWith('$') || key.startsWith('_') || key.startsWith('x-') || key === '<<'

export function nameProblems(doc: PageDoc | undefined): NameProblem[] {
    if (!doc || doc.parseError) return []
    const out: NameProblem[] = []
    const visit = (node: PageNode, path: NodePath) => {
        if (!node || typeof node !== 'object') return
        const props = PROPS.get(node.type)
        if (typeof node.type === 'string' && node.type && !props) {
            out.push({ path, kind: 'type', component: node.type, name: node.type, suggestion: closest(node.type, PROPS.keys()) })
        } else if (props) {
            for (const key of Object.keys(node)) {
                if (props.has(key) || ANYWHERE.has(key) || known(key) || (!path.length && ON_ROOT.has(key))) continue
                // only a name nobody has set yet is a sensible correction
                const free = [...props].filter((p) => node[p] === undefined)
                out.push({ path, kind: 'property', component: node.type, name: key, suggestion: closest(key, free) })
            }
        }
        listOf(node, 'content')?.forEach((c, i) => visit(c, [...path, i]))
        for (const slot of PARTS.get(node.type) ?? []) listOf(node, slot)?.forEach((c, i) => visit(c, [...path, slotSeg(slot, i)]))
    }
    visit(doc.layout, [])
    return out
}

/** Put the suggested name in place of the wrong one, keeping the property's place in the file. */
export function fixName(doc: PageDoc, problem: NameProblem): boolean {
    const node = nodeAt(doc, problem.path)
    if (!node || !problem.suggestion) return false
    if (problem.kind === 'type') { node.type = problem.suggestion; return true }
    if (!(problem.name in node) || node[problem.suggestion] !== undefined) return false
    const entries = Object.entries(node).map(([k, v]) => [k === problem.name ? problem.suggestion! : k, v] as const)
    for (const k of Object.keys(node)) delete node[k]
    for (const [k, v] of entries) node[k] = v
    return true
}

/**
 * The same correction made on the file's text, when the wrong name is in it once: nothing else moves,
 * comments included. Undefined when it is not that simple.
 */
export function fixNameInText(text: string, problem: NameProblem): string | undefined {
    if (!problem.suggestion || !/^\w+$/.test(problem.name)) return undefined
    const spots = [...text.matchAll(new RegExp(`(?<![\\w-])${problem.name}(?![\\w-])`, 'g'))]
    if (spots.length !== 1) return undefined
    const at = spots[0].index
    const before = text.slice(0, at)
    const after = text.slice(at + problem.name.length)
    const placed = problem.kind === 'type' ? /\btype["']?:\s*["']?$/.test(before) : /^["']?\s*:/.test(after)
    return placed ? before + problem.suggestion + after : undefined
}

/** The nearest name within a couple of slips, or none: a far-fetched suggestion is worse than none. */
function closest(name: string, candidates: Iterable<string>): string | undefined {
    const limit = name.length <= 4 ? 1 : 2
    let best: string | undefined
    let at = limit + 1
    for (const c of candidates) {
        if (Math.abs(c.length - name.length) > limit) continue
        const d = slips(name.toLowerCase(), c.toLowerCase())
        if (d < at) { best = c; at = d }
    }
    return best
}

/** Edit distance where swapping two neighbouring letters is one slip. */
function slips(a: string, b: string): number {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
    for (let j = 1; j <= b.length; j++) d[0][j] = j
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
    return d[a.length][b.length]
}
