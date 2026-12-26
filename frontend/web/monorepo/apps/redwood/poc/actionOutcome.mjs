// How a run of an action ended, for whoever waits on it (a flow's next step): 'ok', 'error' (it
// failed, or was refused before it was sent) or 'cancelled' (nothing ran and nobody has to hear
// about it: the user said no, a double press, the screen is gone). The chains return it; the
// IntelliJ plugin tells the same three apart (state/ActionOutcome.kt).
import { isErrorAnswer } from './polling.mjs'
import { isDuplicateAnswer, isStaleResponse } from './resilience.mjs'
import { stepUpChallengeOf, unconfirmedStepUpOf } from './stepUp.mjs'

/**
 * The outcome an answer tells — an increment, or all of a stream's. ANY error message means it
 * failed, and so does an answer still HELD for a step-up nobody asked about (a stream asks for
 * none): the action did not run. A task of a stream that ended failed is a failure too; one the
 * user cancelled is a cancel (the web's streamOutcome.ts).
 */
export function answerOutcomeOf(answer) {
  if (isDuplicateAnswer(answer)) return 'cancelled'
  const increments = Array.isArray(answer) ? answer : [answer]
  if (increments.some((inc) => unconfirmedStepUpOf(inc) === 'cancelled')) return 'cancelled'
  const failed = increments.some((inc) => isErrorAnswer(inc) || !!unconfirmedStepUpOf(inc) || !!stepUpChallengeOf(inc))
  const tasks = new Map()
  for (const inc of increments) {
    for (const c of (inc && inc.commands) || []) {
      if (c && c.type === 'Progress' && c.data && c.data.taskId) tasks.set(c.data.taskId, c.data.state)
    }
  }
  const ends = [...tasks.values()]
  if (failed || ends.includes('failed')) return 'error'
  return ends.includes('cancelled') ? 'cancelled' : 'ok'
}

/** The outcome of a run that threw: a screen that is gone cancels it, anything else is a failure. */
export function failureOutcomeOf(error) {
  return isStaleResponse(error) ? 'cancelled' : 'error'
}
