// The flows that WAIT, on this renderer: which declared flow needs the step runner, and the host the
// interpreter (core/flowSteps.mjs) runs on. The VB chain runMateuFlow gives it the two things only a
// chain can do — run an action, apply a step's command —; the shell's menu does the same with its own.
import { HOST_ID, forgetOverlayDismissed, wasOverlayDismissed } from './reduceContexts.mjs'
import { FLOW_COMMAND, flowOfCommands, runFlow } from './core/flowSteps.mjs'
import { pageFlowOf, shellFlowOf, resolveFlowCommands, contentActionIsClaimed } from './shellFlows.mjs'
import { conditionOutcome, withRouteScope } from './rules.mjs'
import { outboundActionOf } from './actionPlan.mjs'
import { currentView, unlessViewLeaves } from './resilience.mjs'
import { failureOutcomeOf } from './actionOutcome.mjs'
import { markPressedControlBusy, clearPressedControlBusy } from './a11y.mjs'
import { chromeText } from './i18n.mjs'

/** The id runMateuAction gets with a step's command, already an increment (nothing is sent). */
export const FLOW_STEP_ACTION = '__flowStep__'

/** Does this flow wait — itself, or in a flow one of its RunActions names? A plain one does not. */
function flowWaits(commands, commandsOf, seen = []) {
  if (!commands) return false
  if (commands.some((c) => c && c.type === FLOW_COMMAND)) return true
  return commands.some((c) => {
    const id = c && c.type === 'RunAction' && c.data && c.data.actionId
    return !!id && !seen.includes(id) && flowWaits(commandsOf(id), commandsOf, [...seen, id])
  })
}

/** The declared flow `actionId` names for the page or a surface (`contextId`), as steps, or undefined. */
export function declaredFlowOf(reg, actionId, contextId = HOST_ID) {
  return flowOfCommands(pageFlowOf(reg, actionId, undefined, contextId) || undefined)
}

/** The same, only when it needs the step runner: any other flow stays a list of commands, as before. */
export function waitingFlowOf(reg, actionId, contextId = HOST_ID) {
  const commandsOf = (id) => pageFlowOf(reg, id, undefined, contextId)
  return flowWaits(commandsOf(actionId), commandsOf) ? declaredFlowOf(reg, actionId, contextId) : undefined
}

/** A flow of the app shell (its own, then the catalogue's) that needs the step runner, or undefined. */
export function waitingShellFlowOf(reg, actionId) {
  const commandsOf = (id) => shellFlowOf(reg && reg.shell, id)
  const commands = commandsOf(actionId)
  return flowWaits(commands, commandsOf) ? flowOfCommands(commands) : undefined
}

/** What the steps of a flow of `surfaceId` (absent: the page, or its open drawer) read now. */
function flowScopeOf({ vars, page, surfaceId, seed, parameters }) {
  const reg = vars.mateuRegistry
  const ctx = reg.contexts[surfaceId || (reg.stack || [])[(reg.stack || []).length - 1] || HOST_ID] || {}
  let state
  if (surfaceId) {
    state = { ...(ctx.state || {}), ...(surfaceId === vars.mateuIslandId ? page.mateuIslandDraft : {}) }
    for (const key of Object.keys(seed || {})) if (state[key] == null) state[key] = seed[key]
  } else {
    // the state an action would send: the form with what is typed, the rows marked in the listing
    state = outboundActionOf(reg, FLOW_STEP_ACTION, {
      draft: page.mateuDraft, drawerDraft: page.mateuDrawerDraft, listing: vars.mateuListing,
      listingRows: vars.mateuListingRows, listingSelection: vars.mateuListingSelection,
    }).componentState
  }
  return {
    state: { ...(state || {}), ...(parameters || {}) }, data: ctx.data || {},
    appState: vars.mateuAppState || {}, appData: reg.appData || {},
  }
}

/** What a flow of the menu reads: the app and the route on screen; it belongs to no page, so its
 *  `state` and `data` are empty (`state.x` is a value it does not have: that step is skipped). */
export function shellFlowScopeOf(vars) {
  const reg = vars.mateuRegistry
  const { route } = withRouteScope({ data: ((reg.contexts || {})[HOST_ID] || {}).data })
  return { state: {}, data: {}, appState: vars.mateuAppState || {}, appData: reg.appData || {}, route }
}

/**
 * What fired the flow: `on(reg)` = still on screen (the page, its overlay — also one its own answer drew
 * again, which has another id — or the surface); `dismissed()` = an overlay the USER closed.
 */
function flowOwnerOf(reg, surfaceId) {
  const index = surfaceId ? -1 : (reg.stack || []).length - 1
  if (index < 0) return { name: surfaceId ? 'surface:' + surfaceId : 'page', on: (now) => !surfaceId || !!(now.contexts || {})[surfaceId], dismissed: () => false }
  const id = reg.stack[index]
  const kindOf = (ctx) => (ctx && ((ctx.surface && ctx.surface.serverSideType) || (ctx.tree && ctx.tree.serverSideType))) || null
  const kind = kindOf(reg.contexts[id])
  forgetOverlayDismissed(id)
  return {
    name: 'overlay:' + id,
    dismissed: () => wasOverlayDismissed(id),
    on: (now) => {
      const stack = now.stack || []
      return stack.includes(id) || (!!stack[index] && !!kind && kindOf(now.contexts[stack[index]]) === kind)
    },
  }
}

/**
 * The flows running now. Keyed by the screen too: one left waiting on a screen that is gone (a question
 * nobody answered) does not hold the button of the next one.
 */
const runningFlows = new Set()

/** The runs whose step a chain is handling now, by a text: what a VB chain can be given and hands back. */
const openFlowRuns = new Map()
let lastFlowRun = 0
async function handingOver(run, call) {
  const key = 'flow-' + (++lastFlowRun)
  openFlowRuns.set(key, run)
  try { return await call(key) } finally { openFlowRuns.delete(key) }
}

/**
 * Runs a waiting flow and says how it ended. One run at a time per owner and flow: a second click is
 * ignored ('cancelled'). The control that started it stays busy for the whole run.
 * @param {object} o { flow, id, surfaceId, seed, parameters, vars, page, scope (instead of the page's),
 *   flowOf, applyIncrement(increment, run), runAction(actionId, parameters, run) → outcome, notify(toast),
 *   within: the `run` text one of these two was given, when what it set off starts this flow }
 */
export async function runWaitingFlow(o) {
  const { flow, id, surfaceId, vars } = o
  const view = currentView()
  const slot = [view, surfaceId || '', id].join('::')
  // part of another run: that one holds the button, and its chain stops a flow that calls itself
  const outer = openFlowRuns.get(o.within)
  if (!outer && runningFlows.has(slot)) return 'cancelled'
  if (!outer) runningFlows.add(slot)
  if (!outer) markPressedControlBusy({ actionId: id, registry: vars.mateuRegistry, flow: true })
  const owner = flowOwnerOf(vars.mateuRegistry, surfaceId)
  const alive = () => currentView() === view && !owner.dismissed() && owner.on(vars.mateuRegistry)
  /** An answer or a step closed the overlay the flow was fired from (not the user, nor a page left). */
  const closedIt = () => currentView() === view && !owner.dismissed() && !owner.on(vars.mateuRegistry)
  let left = null // what the steps after its own overlay closed read: the state it closed with
  const scope = () => left || (o.scope ? o.scope() : flowScopeOf(o))
  const host = {
    owner: o.shell ? 'shell' : owner.name,
    async apply(command, run) {
      const read = scope()
      const increment = { commands: resolveFlowCommands([command], read), fragments: [], messages: [], flowStep: { initiator: surfaceId } }
      await handingOver(run, (key) => o.applyIncrement(increment, key))
      if (left || command.type !== 'CloseModal' || !closedIt()) return 'stay'
      left = read
      return 'closed'
    },
    async run(actionId, params, run) {
      if (!o.shell && !contentActionIsClaimed(vars.mateuRegistry, actionId)) {
        // (still sent: a list's own `search` is declared by nobody; the server refuses an unknown one)
        console.warn(`Mateu: nothing on this page declares the action "${actionId}" a step runs.`)
      }
      // the action says what went wrong itself (its message, the error band): here only how it ended
      const read = scope()
      let outcome
      try {
        outcome = await handingOver(run, (key) => unlessViewLeaves(o.runAction(actionId, params, key), 'cancelled'))
      } catch (e) { return failureOutcomeOf(e) }
      if (outcome !== 'ok' || surfaceId || left || !closedIt()) return outcome
      left = read // a drawer's Save that closes it: what follows reads the state it closed with
      return { outcome, closed: true }
    },
    flowOf: o.flowOf || ((actionId) => declaredFlowOf(vars.mateuRegistry, actionId, surfaceId || HOST_ID)),
    condition: (expr) => conditionOutcome(expr, scope()),
    alive,
    warn: (message) => console.warn('Mateu: ' + message),
    fail(code, message) {
      console.error('Mateu: ' + message)
      failure = { text: chromeText('flowStopped'), variant: 'error' }
    },
  }
  let failure = null
  try {
    const outcome = await runFlow(flow, host, { id, within: outer })
    if (failure && currentView() === view) await o.notify(failure)
    return outcome
  } finally {
    if (!outer) {
      runningFlows.delete(slot)
      clearPressedControlBusy({ actionId: id })
    }
  }
}
