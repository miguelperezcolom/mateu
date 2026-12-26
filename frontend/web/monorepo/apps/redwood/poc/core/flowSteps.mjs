// A declared flow that WAITS (Mateu 3.5): the steps of a `Flow` command, run one after another, where
// a `RunAction` waits for its action to end and goes on with `onSuccess` or `onError`, and any step
// may carry a `when:` condition. No loops, no parallel steps, nothing persistent. A flow without any
// of the three keys still travels as plain commands.
//
// Pure, 1:1 with libs/mateu flowSteps.ts (the reference: the host's contract is documented there),
// pinned by conformance/client/flow-steps.json. The host here is flowHost.mjs.

/** The `Flow` command's type on the wire. */
export const FLOW_COMMAND = 'Flow'
/** The only version of the `Flow` data this interpreter runs. A new step type raises it, so that
 *  an older renderer runs none of such a flow rather than part of it. */
export const FLOW_VERSION = 1
/** How many flows a run may enter (through RunAction steps or flows it starts), one inside the other. */
export const MAX_NESTED_FLOWS = 5
/** How many steps one run may execute, counting the flows it starts (a skipped step does not count). */
export const MAX_FLOW_STEPS = 100
/** The most steps one flow may declare, branches included. */
export const MAX_DECLARED_STEPS = 500
/** How deep onSuccess / onError may nest inside one flow. */
export const MAX_BRANCH_DEPTH = 20
/** The longest `when:` a step may carry. */
export const MAX_CONDITION_LENGTH = 1000

const FLOW_STEP_TYPES = new Set(['Navigate', 'Emit', 'CloseOverlay', 'RunAction', 'MarkClean', 'MarkDirty'])
/** What may still run once the overlay holding the firing component is closed. */
const FLOW_AFTER_CLOSE = new Set(['Emit', 'Navigate'])

/** The run whose command or action the host is handling right now (synchronously). */
let activeFlowRun = null

/** Runs `call` as part of `run`: a flow started inside it (synchronously) joins the run. */
function withinFlowRun(run, call) {
  const outer = activeFlowRun
  activeFlowRun = run
  try {
    return call()
  } finally {
    activeFlowRun = outer
  }
}

/** A plain step's command: the same lowering as the server's Step.toCommand (and lowerStep). */
export function stepCommand(step) {
  const command = (type, data) => ({ targetComponentId: null, type, data })
  const event = (name, detail) => ({ eventName: name, detail: detail ?? null })
  switch (step?.type) {
    case 'Navigate': return command('NavigateTo', step.route ?? null)
    case 'Emit': return command('DispatchEvent', event(step.event, step.payload))
    case 'CloseOverlay': return command('CloseModal', step.event ? event(step.event, null) : null)
    case 'MarkClean': return command('MarkAsClean', null)
    case 'MarkDirty': return command('MarkAsDirty', null)
    default: return undefined
  }
}

/**
 * The steps of a flow that travels as plain commands (a flow with no `when`, `onSuccess` or
 * `onError`), so that a waiting flow naming it runs it INSIDE its own run: same chain against
 * self-calls, same depth, same step budget, and an outcome only once its RunActions ended. Run on
 * its own it stays as before (flowRunner.ts). A `Flow` command is read as it is. Undefined when a
 * command has no step (a command for another component, a download…): the host then runs the
 * action as before, inside the run (see the host's duties).
 */
export function flowOfCommands(commands) {
  if (!Array.isArray(commands) || !commands.length) return undefined
  if (commands.length === 1 && commands[0]?.type === FLOW_COMMAND) return commands[0].data
  const steps = []
  const named = (d) => (d && typeof d === 'object' && !Array.isArray(d) ? d : undefined)
  for (const command of commands) {
    if (!command || command.targetComponentId) return undefined
    const data = command.data
    switch (command.type) {
      case 'NavigateTo':
        if (typeof data !== 'string') return undefined
        steps.push({ type: 'Navigate', route: data })
        break
      case 'DispatchEvent': {
        const event = named(data)
        if (!event || typeof event.eventName !== 'string') return undefined
        steps.push(event.detail === null || event.detail === undefined
          ? { type: 'Emit', event: event.eventName }
          : { type: 'Emit', event: event.eventName, payload: event.detail })
        break
      }
      case 'CloseModal': {
        const event = named(data)
        steps.push(event && typeof event.eventName === 'string'
          ? { type: 'CloseOverlay', event: event.eventName } : { type: 'CloseOverlay' })
        break
      }
      case 'MarkAsClean': steps.push({ type: 'MarkClean' }); break
      case 'MarkAsDirty': steps.push({ type: 'MarkDirty' }); break
      case 'RunAction': {
        const run = named(data)
        if (!run || typeof run.actionId !== 'string' || run.targetComponentId) return undefined
        const parameters = named(run.parameters)
        steps.push(parameters ? { type: 'RunAction', actionId: run.actionId, parameters } : { type: 'RunAction', actionId: run.actionId })
        break
      }
      default: return undefined
    }
  }
  return { v: FLOW_VERSION, steps }
}

/**
 * Why a flow's definition can not run, or undefined when it can: checked BEFORE anything runs, so
 * a broken flow runs none of its steps. Every step is an object with a known `type`; `steps`,
 * `onSuccess` and `onError` are lists; a RunAction names an action; a condition and the sizes are
 * bounded. (A `when` that is neither text nor a boolean is not refused here: that step is skipped
 * with a warning when its turn comes, and the validators report it.)
 */
function flowProblemOf(steps) {
  let declared = 0
  const check = (list, depth) => {
    if (!Array.isArray(list)) return { code: 'invalid', message: 'A flow whose steps are not a list: nothing runs.' }
    if (depth > MAX_BRANCH_DEPTH) return { code: 'invalid', message: `A flow nested more than ${MAX_BRANCH_DEPTH} branches deep: nothing runs.` }
    for (const step of list) {
      if (++declared > MAX_DECLARED_STEPS) return { code: 'invalid', message: `A flow of more than ${MAX_DECLARED_STEPS} steps: nothing runs.` }
      if (!step || typeof step !== 'object' || Array.isArray(step)) return { code: 'invalid', message: 'A step that is not an object: nothing runs.' }
      const s = step
      if (typeof s.type !== 'string' || !FLOW_STEP_TYPES.has(s.type)) {
        return { code: 'unknown-step', message: `A step of an unknown type (${String(s.type)}): nothing runs.` }
      }
      if (typeof s.when === 'string' && s.when.length > MAX_CONDITION_LENGTH) {
        return { code: 'invalid', message: `A condition longer than ${MAX_CONDITION_LENGTH} characters: nothing runs.` }
      }
      if (s.type === 'RunAction') {
        if (typeof s.actionId !== 'string' || !s.actionId) return { code: 'invalid', message: 'A RunAction step without an action: nothing runs.' }
        for (const branch of [s.onSuccess, s.onError]) {
          if (branch === undefined || branch === null) continue
          const problem = check(branch, depth + 1)
          if (problem) return problem
        }
      } else if ((s.onSuccess !== undefined && s.onSuccess !== null) || (s.onError !== undefined && s.onError !== null)) {
        return { code: 'invalid', message: `A ${s.type} step with onSuccess or onError: nothing runs.` }
      }
    }
    return undefined
  }
  return check(steps, 0)
}

class FlowStepsRun {
  constructor(host, state) {
    this.host = host
    this.state = state
    // an action of this run failed: a Navigate in its onError still ends the run as an error
    this.failed = false
  }

  get didFail() {
    return this.failed
  }

  stop(code, message) {
    this.host.fail(code, message)
    return 'stopped'
  }

  async steps(steps) {
    for (const step of steps ?? []) {
      const ended = await this.step(step)
      if (ended !== 'ok') return ended
    }
    return 'ok'
  }

  /** Whether the condition lets the step run: text is evaluated, a boolean means what it says. */
  allows(step) {
    const when = step.when
    if (when === undefined || when === null) return true
    if (typeof when === 'boolean') return when
    if (typeof when !== 'string') {
      this.host.warn('A condition that is not text: the step is skipped.')
      return false
    }
    if (when.trim() === '') return true
    let decided
    try {
      decided = this.host.condition(when)
    } catch {
      decided = { ok: false }
    }
    if (!decided.ok) {
      this.host.warn(`The condition "${when}" could not be decided: the step is skipped.`)
      return false
    }
    return !!decided.value
  }

  async step(step) {
    const type = step.type
    // once the overlay holding the firing component is closed, the component is gone by
    // design: only steps that do not need it may follow, and they need no live view
    if (this.state.overlay.closed) {
      if (!FLOW_AFTER_CLOSE.has(type)) {
        this.host.warn(`A ${type} step after its overlay was closed: the steps end here.`)
        return 'left'
      }
    } else if (!this.host.alive()) {
      return 'cancelled'
    }
    if (!this.allows(step)) return 'ok'
    if (++this.state.counter.executed > MAX_FLOW_STEPS) {
      return this.stop('budget', `These steps ran more than ${MAX_FLOW_STEPS} steps: stopped.`)
    }
    if (type !== 'RunAction') {
      let answer
      try {
        answer = await withinFlowRun(this.state, () => this.host.apply(stepCommand(step), this.state))
      } catch {
        this.host.warn(`A ${type} step could not be applied: the steps end here.`)
        this.failed = true
        return 'error'
      }
      if (type === 'Navigate') return 'left'
      if (type === 'CloseOverlay' && answer === 'closed') this.state.overlay.closed = true
      return 'ok'
    }
    const actionId = String(step.actionId)
    let outcome
    const inner = this.host.flowOf?.(actionId)
    if (inner) {
      const entered = enterFlow(this.host, this.state, actionId, inner)
      if (typeof entered === 'string') return entered
      const run = new FlowStepsRun(this.host, entered)
      outcome = await run.steps(inner.steps)
      if (run.didFail) this.failed = true
      if (outcome === 'left' || outcome === 'stopped') return outcome
    } else {
      const parameters = step.parameters && typeof step.parameters === 'object' && !Array.isArray(step.parameters)
        ? step.parameters : undefined
      try {
        const answered = await withinFlowRun(this.state, () => this.host.run(actionId, parameters, this.state))
        const said = answered && typeof answered === 'object' ? answered.outcome : answered
        outcome = said === 'ok' || said === 'cancelled' ? said : 'error'
        if (outcome === 'ok' && answered && typeof answered === 'object' && answered.closed === true) {
          this.state.overlay.closed = true
        }
      } catch {
        outcome = 'error'
      }
    }
    if (!this.state.overlay.closed && !this.host.alive()) return 'cancelled'
    if (outcome === 'cancelled') return 'cancelled'
    if (outcome !== 'ok') {
      this.failed = true
      const after = await this.steps(step.onError)
      return after === 'left' || after === 'stopped' || after === 'cancelled' ? after : 'error'
    }
    return this.steps(step.onSuccess)
  }
}

/**
 * The state of a flow `id` entered from `outer` (or a new run), or why it may not be entered: a
 * self-call, too deep, an unknown version, a broken definition. The failure is reported here.
 */
function enterFlow(host, outer, id, flow) {
  const chain = outer ? outer.chain : []
  const key = id ? host.owner + '\u0000' + id : ''
  if (key && chain.includes(key)) {
    const shown = [...chain, key].filter(c => c !== '').map(c => c.slice(c.indexOf('\u0000') + 1))
    host.fail('cycle', `These steps call themselves (${shown.join(' → ')}): stopped.`)
    return 'stopped'
  }
  // chain[0] is the flow the run started from; the rest, the flows entered since
  if (outer && chain.length - 1 >= MAX_NESTED_FLOWS) {
    host.fail('depth', `These steps go more than ${MAX_NESTED_FLOWS} flows deep: stopped.`)
    return 'stopped'
  }
  if (!flow || flow.v !== FLOW_VERSION) {
    host.fail('unknown-version', `A flow of an unknown version (${String(flow?.v)}): nothing runs.`)
    return 'stopped'
  }
  const problem = flowProblemOf(flow.steps)
  if (problem) {
    host.fail(problem.code, problem.message)
    return 'stopped'
  }
  // the chain and the budget are the run's; whether the firing overlay closed is the host's
  return {
    chain: [...chain, key],
    counter: outer ? outer.counter : { executed: 0 },
    overlay: outer && outer.host === host ? outer.overlay : { closed: false },
    host,
  }
}

/**
 * Runs a `Flow` command's steps on `host` and says how the run ended. `options.id` is the id of the
 * action the flow belongs to: a RunAction naming it again is a cycle. `options.within` is the run
 * this one is part of (a flow the host started while handling a step); a flow started
 * synchronously while the host handles a step joins that run by itself.
 */
export async function runFlow(flow, host, options = {}) {
  const outer = options.within ?? activeFlowRun
  const state = enterFlow(host, outer, options.id ?? '', flow)
  if (state === 'stopped') return 'error'
  const run = new FlowStepsRun(host, state)
  let ended
  try {
    ended = await run.steps(flow.steps)
  } catch {
    ended = 'error'
  }
  switch (ended) {
    case 'left': return run.didFail ? 'error' : 'ok'
    case 'stopped': return 'error'
    default: return ended
  }
}
