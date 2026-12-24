import { describe, expect, it } from 'vitest'
import {
    conditionProblem, insertStep, isFolded, fold, moveStep, moveStepIn, moveStepOut, patchStep, removeStep, setStepType, stepAt, stepsInside,
    takesBranches, visibleSteps, unshownKeys,
} from './stepTree'

const run = (actionId: string, more: object = {}) => ({ type: 'RunAction', actionId, ...more })
const emit = (event: string) => ({ type: 'Emit', event })
const tree = () => [run('a', { extra: 1, onSuccess: [emit('x'), run('b', { onSuccess: [emit('deep')] })], onError: [] as unknown[] }), emit('y')]

describe('stepTree', () => {
    it('edits a step at any depth and leaves everything else as it was, the original included', () => {
        const before = tree()
        const after = patchStep(before, [0, 'onSuccess', 1, 'onSuccess', 0], { event: 'z', when: 'state.a' }) as any
        expect(after[0].onSuccess[1].onSuccess[0]).toEqual({ type: 'Emit', event: 'z', when: 'state.a' })
        expect(before).toEqual(tree())
        expect(after[1]).toBe(before[1])
        expect(Object.keys(after[0])).toEqual(Object.keys(before[0]))
    })

    it('adds into a branch that is not there yet; the last step removed leaves the branch, which still waits', () => {
        const { steps, path } = insertStep([run('a')], [0, 'onError'], 0)
        expect(steps).toEqual([run('a', { onError: [{ type: 'Navigate' }] })])
        expect(removeStep(steps, path)).toEqual([run('a', { onError: [] })])
    })

    it('moves within a list, on into onError and back, into the RunAction above and out of it', () => {
        const down = moveStep(tree(), [0, 'onSuccess', 1], 1)!
        expect(down.path).toEqual([0, 'onError', 0])
        expect(stepsInside(down.steps[0])).toBe(3)
        expect(moveStep(down.steps, down.path, -1)!.steps).toEqual(tree())
        expect(moveStep(tree(), [0], -1)).toBeUndefined()
        expect(moveStep(tree(), [0, 'onSuccess', 0], -1)).toBeUndefined()
        const inside = moveStepIn(tree(), [1])!
        expect(inside.path).toEqual([0, 'onSuccess', 2])
        const out = moveStepOut(inside.steps, inside.path)!
        expect(out.path).toEqual([1])
        expect(out.steps).toEqual(tree())
        expect(moveStepIn(tree(), [0])).toBeUndefined()
        expect(moveStepIn([emit('a'), emit('b')], [1])).toBeUndefined()
        expect(moveStepIn([run('a', { onSuccess: 'odd' }), emit('b')], [1])).toBeUndefined()
    })

    it('another verb drops the old param, keeps the rest', () => {
        expect(setStepType([{ type: 'Navigate', route: 'r', when: 'a', odd: 1 }], [0], 'Emit')).toEqual([{ type: 'Emit', when: 'a', odd: 1 }])
        expect(setStepType([{ type: 'Emit', event: 'e' }], [0], 'CloseOverlay')).toEqual([{ type: 'CloseOverlay', event: 'e' }])
        expect(unshownKeys({ type: 'Navigate', route: 'r', when: 'a', odd: 1, onError: [] })).toEqual(['odd', 'onError'])
    })

    it('a folded step hides what is inside, and stays folded when it is edited or moved', () => {
        const steps = tree()
        fold(steps[0], true)
        expect(visibleSteps(steps)).toEqual([[0], [1]])
        const moved = moveStep(patchStep(steps, [0], { actionId: 'c' }), [0], 1)!
        expect(isFolded(stepAt(moved.steps, [1]))).toBe(true)
        expect(visibleSteps(tree()).map((p) => p.join('.'))).toEqual(['0', '0.onSuccess.0', '0.onSuccess.1', '0.onSuccess.1.onSuccess.0', '1'])
    })

    it('goes no deeper than the runtime runs', () => {
        let s: any = run('last')
        for (let i = 0; i < 20; i++) s = run('a', { onSuccess: [s] })
        const at = (n: number) => [0, ...Array.from({ length: n }, () => ['onSuccess', 0]).flat()] as any
        expect(takesBranches([s], at(19))).toBe(true)
        expect(takesBranches([s], at(20))).toBe(false)
        expect(moveStepIn([run('top'), s], [1])).toBeUndefined()
    })
})

describe('conditionProblem', () => {
    it('is silent for what the renderers run, whatever values are missing', () => {
        for (const ok of ['', 'state.x > 0', '!(state.a?.b.includes("x"))', 'Math.max(state.a, 1) > 2', 'state.name.trim().toLowerCase() == "a"', '(state.x ?? 0) > 0']) {
            expect(conditionProblem(ok), ok).toBeUndefined()
        }
        expect(conditionProblem(true)).toBeUndefined()
    })
    it('says what none of them runs', () => {
        expect(conditionProblem('state.lines.some(l => l.error)')).toContain('may call only includes, ')
        expect(conditionProblem('state.a.replace("a", "b") == "b"')).toContain('may call only')
        expect(conditionProblem('state.x >')).toMatch(/^This does not read as a condition \(.*\): the step is always skipped\.$/)
        expect(conditionProblem('${state.x} > 1')).toContain('does not read')
        expect(conditionProblem('a'.repeat(1001))).toContain('1000')
    })
})
