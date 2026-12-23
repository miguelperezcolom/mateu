// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import './mateu-comparison-card'

const delta = async (props: Record<string, unknown>) => {
    const el = Object.assign(document.createElement('mateu-comparison-card'), { leftValue: '10', rightValue: '12', delta: '+2', ...props })
    document.body.append(el)
    await (el as unknown as { updateComplete: Promise<unknown> }).updateComplete
    const span = el.shadowRoot!.querySelector('.delta')!
    return [span.className, span.textContent!.trim()]
}

describe('mateu-comparison-card', () => {
    it('colours its delta by what the trend means, lower-is-better included (3.5)', async () => {
        expect(await delta({ trend: 'up' })).toEqual(['delta good', '▲ +2'])
        expect(await delta({ trend: 'up', lowerIsBetter: true })).toEqual(['delta bad', '▲ +2'])
        expect(await delta({ trend: 'down', delta: '-2', lowerIsBetter: true })).toEqual(['delta good', '▼ -2'])
        // no trend: the sign says which way it went
        expect(await delta({})).toEqual(['delta good', '▲ +2'])
        expect(await delta({ trend: 'flat' })).toEqual(['delta flat', '+2'])
    })
})
