import { vi } from 'vitest'
import { dirtyGuard } from './dirtyGuard'

/**
 * Stands in for the "unsaved changes" dialog in a test: the mock is told the message and answers at
 * once — true leaves, false stays. The dialog itself is tested in dirtyGuard.test.ts.
 */
export const leaveQuestion = (guard: Pick<typeof dirtyGuard, 'ask'> = dirtyGuard) => {
    const answer = vi.fn<(message?: string) => boolean>()
    vi.spyOn(guard, 'ask').mockImplementation((texts, leave, _signal, stay) => {
        if (answer(texts.message)) leave()
        else stay?.()
    })
    return answer
}
