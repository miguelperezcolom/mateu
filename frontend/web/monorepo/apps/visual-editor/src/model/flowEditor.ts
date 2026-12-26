import { PageDoc } from './pageModel'
import { pageActions, withPageActions, PageAction } from './pageActions'

/**
 * The declared-flow editor model (visual-editor Phase 3 — the VB "action chain" analog). A page-level
 * action can carry a `steps:` FLOW that runs client-side with no round-trip: the bounded v0 verbs
 * Navigate / Emit / CloseOverlay / RunAction / MarkClean / MarkDirty (each lowers 1:1 to a wire command).
 * Authorable classless in YAML now that the runtime registers the verbs (see YamlDeclaredFlowSyncTest).
 *
 * Pure read/write over `PageDoc.rest.actions` (the preserved envelope). Steps are the file's own data,
 * never a model of it, so a round trip loses nothing; what is inside one (its verb's param, `when:`, a
 * RunAction's branches) is edited by stepTree. Deep logic still lives in a `@Action`; a step delegates
 * via RunAction.
 */
export const STEP_TYPES = ['Navigate', 'Emit', 'CloseOverlay', 'RunAction', 'MarkClean', 'MarkDirty'] as const
export type StepType = (typeof STEP_TYPES)[number]

/** One entry of a `steps:` list, exactly as the file has it (normally a mapping with a `type`). */
export type RawStep = unknown

/** The param field a verb takes (or null for the no-arg MarkClean/MarkDirty). */
export function stepParam(type: string): { key: 'route' | 'event' | 'actionId'; label: string } | null {
    switch (type) {
        case 'Navigate': return { key: 'route', label: 'route' }
        case 'Emit': return { key: 'event', label: 'event name' }
        case 'CloseOverlay': return { key: 'event', label: 'result event (optional)' }
        case 'RunAction': return { key: 'actionId', label: 'action id (a @Action)' }
        default: return null
    }
}

export interface RawAction {
    id?: string
    steps?: unknown
    [k: string]: unknown
}

/** The page's declared action ids (from the preserved `actions:` envelope). */
export function pageActionIds(doc: PageDoc): string[] {
    return actionIdsIn(rawActions(doc))
}

export function actionSteps(doc: PageDoc, actionId: string): RawStep[] {
    return stepsIn(rawActions(doc), actionId)
}

/** Set (replacing) the steps of an action, creating the action if it isn't declared yet. Switches to a flow. */
export function setActionSteps(doc: PageDoc, actionId: string, steps: RawStep[]): PageDoc {
    return withActions(doc, withStepsIn(rawActions(doc), actionId, steps))
}

/** Ensure an action with the given id exists (empty flow); no-op if already present. */
export function addFlowAction(doc: PageDoc, actionId: string): PageDoc {
    const actions = rawActions(doc)
    const next = withFlowActionIn(actions, actionId)
    return next === actions ? doc : withActions(doc, next)
}

export function removeAction(doc: PageDoc, actionId: string): PageDoc {
    return withActions(doc, withoutActionIn(rawActions(doc), actionId))
}

// --- the same flow edits over any raw `actions:` list: a page's envelope, or an app shell's own
// `actions:` (appModel) - one model, so a shell flow is authored exactly like a page flow ---

/** The declared action ids of a raw `actions:` list. */
export function actionIdsIn(actions: RawAction[]): string[] {
    return actions.map((a) => a.id).filter((id): id is string => !!id)
}

/** The steps of one action of a raw list (none when it is not a flow). */
export function stepsIn(actions: RawAction[], actionId: string): RawStep[] {
    const a = actions.find((x) => x.id === actionId)
    return Array.isArray(a?.steps) ? (a!.steps as RawStep[]) : []
}

/** The list with that action's steps replaced (the action is appended when it is not declared). */
export function withStepsIn(actions: RawAction[], actionId: string, steps: RawStep[]): RawAction[] {
    return actions.some((a) => a.id === actionId)
        ? actions.map((a) => (a.id === actionId ? withSteps(a, steps) : a))
        : [...actions, { id: actionId, steps }]
}

/** The list with an (empty) flow action of that id - the SAME list when it is already declared. */
export function withFlowActionIn(actions: RawAction[], actionId: string): RawAction[] {
    if (actions.some((a) => a.id === actionId)) return actions
    return [...actions, { id: actionId, steps: [] }]
}

/** The list without that action. */
export function withoutActionIn(actions: RawAction[], actionId: string): RawAction[] {
    return actions.filter((a) => a.id !== actionId)
}

// --- helpers ---

// Where a page keeps its actions (envelope vs bare definition root) is pageActions' concern.
function rawActions(doc: PageDoc): RawAction[] {
    return pageActions(doc) as RawAction[]
}

function withActions(doc: PageDoc, actions: RawAction[]): PageDoc {
    return withPageActions(doc, actions as PageAction[])
}

/** Replace an action's steps. An emptied flow is still a flow; only a REST action drops the key. */
function withSteps(a: RawAction, steps: RawStep[]): RawAction {
    const next = { ...a }
    if (steps.length || !a.restAction) next.steps = steps
    else delete next.steps
    return next
}
