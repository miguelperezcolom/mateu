import { evaluateCondition, CONDITION_MATH, CONDITION_METHODS } from '@infra/ui/expression.ts'
import { MAX_BRANCH_DEPTH, MAX_CONDITION_LENGTH } from '@infra/ui/flowSteps.ts'
import { STEP_TYPES, stepParam, type RawStep } from './flowEditor'

/**
 * A flow's steps as a TREE: a RunAction's `onSuccess` / `onError` are lists of steps too, at any
 * depth. Every edit works on the raw data of the file and returns a new list, changing only what it
 * is about: a key the editor does not know, a step of an unknown type, an entry that is not a
 * mapping travel along untouched.
 */
export const BRANCHES = ['onSuccess', 'onError'] as const
export type Branch = (typeof BRANCHES)[number]
export const BRANCH_LABEL: Record<Branch, string> = { onSuccess: 'on success', onError: 'on error' }

/** Where a LIST of steps is: [] is the flow itself, [0, 'onSuccess'] a branch of its first step. */
export type ListPath = (number | Branch)[]
/** Where a step is: its list, then its index. */
export type StepPath = ListPath

export interface StepEdit { steps: RawStep[]; path: StepPath }

type Plain = Record<string, unknown>
export const isMapping = (s: unknown): s is Plain => !!s && typeof s === 'object' && !Array.isArray(s)
export const typeOf = (s: RawStep): string => (isMapping(s) && typeof s.type === 'string' ? s.type : '')
export const isKnown = (s: RawStep): boolean => (STEP_TYPES as readonly string[]).includes(typeOf(s))

/** The steps that are folded in the tree: a mark on the data, so it follows a step that moves. */
const folded = new WeakSet<object>()
export const isFolded = (s: RawStep): boolean => isMapping(s) && folded.has(s)
export function fold(s: RawStep, on: boolean): void { if (isMapping(s)) on ? folded.add(s) : folded.delete(s) }

/** A step with some keys changed (undefined drops one), every other key and its place kept. */
function patched(s: Plain, change: Plain): Plain {
    const out: Plain = {}
    for (const k of Object.keys(s)) if (!(k in change)) out[k] = s[k]
        else if (change[k] !== undefined) out[k] = change[k]
    for (const k of Object.keys(change)) if (!(k in s) && change[k] !== undefined) out[k] = change[k]
    if (folded.has(s)) folded.add(out)
    return out
}

/** The list at a path; undefined when there is none (or it is not a list). */
export function listAt(steps: RawStep[], path: ListPath): RawStep[] | undefined {
    let at: unknown = steps
    for (const seg of path) at = typeof seg === 'number' ? (Array.isArray(at) ? at[seg] : undefined) : isMapping(at) ? at[seg] : undefined
    return Array.isArray(at) ? at : undefined
}

export const listOfStep = (path: StepPath): ListPath => path.slice(0, -1)
export const indexOfStep = (path: StepPath): number => path[path.length - 1] as number
export const stepAt = (steps: RawStep[], path: StepPath): RawStep => listAt(steps, listOfStep(path))?.[indexOfStep(path)]
/** The RunAction whose branch a step is in, or undefined at the top. */
export const parentOf = (path: StepPath): StepPath | undefined => (path.length > 2 ? path.slice(0, -2) : undefined)

/** The list at `path` replaced (a branch that is not there yet is added). */
function withList(steps: RawStep[], path: ListPath, list: RawStep[]): RawStep[] {
    if (!path.length) return list
    const [i, branch, ...rest] = path as [number, Branch, ...ListPath]
    return steps.map((s, j) => {
        if (j !== i || !isMapping(s)) return s
        return patched(s, { [branch]: rest.length ? withList((s[branch] as RawStep[]) ?? [], rest, list) : list })
    })
}

export function insertStep(steps: RawStep[], list: ListPath, index: number, step: RawStep = { type: 'Navigate' }): StepEdit {
    const old = listAt(steps, list) ?? []
    return { steps: withList(steps, list, [...old.slice(0, index), step, ...old.slice(index)]), path: [...list, index] }
}

/** Without the step (and all inside it). Its branch stays, empty: `onSuccess: []` still waits. */
export function removeStep(steps: RawStep[], path: StepPath): RawStep[] {
    const list = listOfStep(path)
    return withList(steps, list, (listAt(steps, list) ?? []).filter((_, i) => i !== indexOfStep(path)))
}

export function patchStep(steps: RawStep[], path: StepPath, change: Plain): RawStep[] {
    const list = listOfStep(path)
    return withList(steps, list, (listAt(steps, list) ?? []).map((s, i) => (i === indexOfStep(path) && isMapping(s) ? patched(s, change) : s)))
}

/** Another verb: the param of the old one goes with it (unless the new verb takes the same). */
export function setStepType(steps: RawStep[], path: StepPath, type: string): RawStep[] {
    const old = stepParam(typeOf(stepAt(steps, path)))?.key
    return patchStep(steps, path, { ...(old && old !== stepParam(type)?.key ? { [old]: undefined } : {}), type })
}

/** The branches a step has: absent ones left out, one that is not a list with `list` undefined. */
export function branchesOf(s: RawStep): { branch: Branch; list?: RawStep[] }[] {
    if (!isMapping(s)) return []
    return BRANCHES.filter((b) => s[b] !== undefined && s[b] !== null).map((branch) => ({ branch, list: Array.isArray(s[branch]) ? s[branch] : undefined }))
}

/** A step with branches keeps its verb: only a RunAction may have them. */
export const isTypeLocked = (s: RawStep): boolean => branchesOf(s).length > 0

/** How many steps are inside a step, at any depth. */
export function stepsInside(s: RawStep): number {
    return branchesOf(s).reduce((n, { list }) => n + (list ?? []).reduce<number>((m, x) => m + 1 + stepsInside(x), 0), 0)
}

/** The keys of a known step that nothing in its row shows. */
export function unshownKeys(s: RawStep): string[] {
    if (!isMapping(s)) return []
    const p = stepParam(typeOf(s))
    return Object.keys(s).filter((k) => !['type', 'when', p?.key].includes(k) && !(typeOf(s) === 'RunAction' && (BRANCHES as readonly string[]).includes(k)))
}

/** Whether steps may be put in the branches of the step at `path` (a deeper flow would not run). */
export function takesBranches(steps: RawStep[], path: StepPath): boolean {
    return typeOf(stepAt(steps, path)) === 'RunAction' && (path.length + 1) / 2 <= MAX_BRANCH_DEPTH
}

function depthOf(s: RawStep): number {
    return Math.max(0, ...branchesOf(s).map(({ list }) => 1 + Math.max(0, ...(list ?? []).map(depthOf))))
}

function relocate(steps: RawStep[], from: StepPath, list: ListPath, index: number): StepEdit {
    // taken out first: the target must not run through a later sibling of `from` (callers see to it)
    return insertStep(removeStep(steps, from), list, index, stepAt(steps, from))
}

/** One up or down; past the end of `onSuccess` into `onError` when there is one, and back. */
export function moveStep(steps: RawStep[], path: StepPath, delta: 1 | -1): StepEdit | undefined {
    const list = listOfStep(path), i = indexOfStep(path), to = i + delta
    if (to >= 0 && to < (listAt(steps, list)?.length ?? 0)) return relocate(steps, path, list, to)
    const parent = parentOf(path)
    if (!parent) return undefined
    const other: ListPath = [...parent, delta > 0 ? 'onError' : 'onSuccess']
    const target = listAt(steps, other)
    if (!target || list[list.length - 1] === other[other.length - 1]) return undefined
    return relocate(steps, path, other, delta > 0 ? 0 : target.length)
}

/** Into the RunAction right above: the end of its `onSuccess`, which is added if it has none. */
export function moveStepIn(steps: RawStep[], path: StepPath): StepEdit | undefined {
    const i = indexOfStep(path)
    if (i === 0) return undefined
    const above: StepPath = [...listOfStep(path), i - 1]
    const s = stepAt(steps, above)
    if (typeOf(s) !== 'RunAction' || (above.length + 1) / 2 + depthOf(stepAt(steps, path)) > MAX_BRANCH_DEPTH) return undefined
    const branch = branchesOf(s).find((b) => b.branch === 'onSuccess')
    if (branch && !branch.list) return undefined // not a list: kept as written
    return relocate(steps, path, [...above, 'onSuccess'], branch?.list?.length ?? 0)
}

/** Out of its branch: right after the RunAction it was in. */
export function moveStepOut(steps: RawStep[], path: StepPath): StepEdit | undefined {
    const parent = parentOf(path)
    return parent && relocate(steps, path, listOfStep(parent), indexOfStep(parent) + 1)
}

/** Every step the tree shows, in reading order (what is inside a folded one is left out). */
export function visibleSteps(steps: RawStep[], at: ListPath = []): StepPath[] {
    return steps.flatMap((s, i) => {
        const path = [...at, i]
        const inside = typeOf(s) === 'RunAction' && !isFolded(s) ? branchesOf(s) : []
        return [path, ...inside.flatMap(({ branch, list }) => (list ? visibleSteps(list, [...path, branch]) : []))]
    })
}

/**
 * Why no renderer would run a step with this `when:`, or undefined. The runtime's own evaluator says
 * it ({@link evaluateCondition}), over an empty scope: a value that is not there yet is not a problem.
 */
export function conditionProblem(when: unknown): string | undefined {
    if (typeof when !== 'string' || !when.trim()) return undefined
    if (when.length > MAX_CONDITION_LENGTH) return `Longer than ${MAX_CONDITION_LENGTH} characters: nothing of this flow runs.`
    const r = evaluateCondition(when, {})
    if (r.ok) return undefined
    if (r.reason === 'unsupported') {
        return `A condition may call only ${[...CONDITION_METHODS].join(', ')} and Math.${[...CONDITION_MATH].join('/')}. With anything else the step is always skipped.`
    }
    if (r.reason === 'error' && r.error instanceof SyntaxError) {
        return `This does not read as a condition (${r.error.message.replace(/ in: [\s\S]*$/, '')}): the step is always skipped.`
    }
    return undefined
}
