import { stepUpChallengeOf } from './stepUp.ts';
import { isErrorAnswer } from './viewWire.ts';

/** How a streamed action went: it worked, it failed, or the user cancelled its task. */
export type StreamOutcome = 'ok' | 'failed' | 'cancelled';

/**
 * Reads how a streamed action went off ALL its answers, once it ended (the web's streamOutcome.ts):
 * ANY error message or failed task is a failure, whatever came after it; so is an answer held for a
 * step-up (a stream cannot ask, so the action did not run). A task the user cancelled is neither.
 */
export function streamOutcomeReader() {
  let failed = false;
  const states = new Map<string, unknown>();
  return {
    note(increment: unknown): void {
      if (isErrorAnswer(increment) || stepUpChallengeOf(increment)) failed = true;
      const commands = (increment as { commands?: { type?: string; data?: { taskId?: string; state?: string } }[] } | null)?.commands ?? [];
      for (const c of commands) if (c?.type === 'Progress' && c.data?.taskId) states.set(c.data.taskId, c.data.state);
    },
    outcome(): StreamOutcome {
      const ends = [...states.values()];
      if (failed || ends.includes('failed')) return 'failed';
      return ends.includes('cancelled') ? 'cancelled' : 'ok';
    },
  };
}
