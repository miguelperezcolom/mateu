import { Button } from '@kit'
import { tx } from '@mr/i18n/texts'

/**
 * Previous / next under a guided process (the GuidedProcessPage template): on a phone the strip
 * above was the only way on, above a step already read to its end. The first step has no previous
 * and the last no next (that one ends with its own action).
 */
export function StepNav({ index, count, go }: { index: number; count: number; go: (i: number) => void }) {
  if (count < 2) return null
  return (
    <div className="mateu-step-nav">
      {index > 0 && <Button onClick={() => go(index - 1)}>{tx('previous')}</Button>}
      {index < count - 1 && <Button variant="primary" className="mateu-step-nav__next" onClick={() => go(index + 1)}>{tx('next')}</Button>}
    </div>
  )
}
