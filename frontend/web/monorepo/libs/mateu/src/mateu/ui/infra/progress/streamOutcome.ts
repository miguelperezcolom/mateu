import type UIIncrement from '@mateu/shared/apiClients/dtos/UIIncrement.ts'
import type { Progress } from '@mateu/shared/apiClients/dtos/Progress.ts'
import { stepUpChallengeOf } from '@infra/http/stepUp.ts'
import { PROGRESS_COMMAND } from '@infra/progress/globalCommands.ts'

/** How a streamed action went: it worked, it failed, or the user cancelled its task. */
export type StreamOutcome = 'ok' | 'failed' | 'cancelled'

/**
 * Reads how a streamed action went off ALL its answers, once it ended: ANY error message or failed
 * task is a failure, whatever came after it; so is an answer held for a step-up (a stream cannot
 * ask, so the action did not run). A task the user cancelled is neither a success nor a failure.
 */
export const streamOutcomeReader = () => {
    let failed = false
    const states = new Map<string, Progress['state']>()
    return {
        note(increment: UIIncrement | undefined) {
            if (increment?.messages?.some((m) => m?.variant === 'error') || stepUpChallengeOf(increment)) failed = true
            for (const command of increment?.commands ?? []) {
                const progress = command?.type === PROGRESS_COMMAND ? command.data as Progress | undefined : undefined
                if (progress?.taskId) states.set(progress.taskId, progress.state)
            }
        },
        outcome(): StreamOutcome {
            const ends = [...states.values()]
            if (failed || ends.includes('failed')) return 'failed'
            return ends.includes('cancelled') ? 'cancelled' : 'ok'
        },
    }
}
