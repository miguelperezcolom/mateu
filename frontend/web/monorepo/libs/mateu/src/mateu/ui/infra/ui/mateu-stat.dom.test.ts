// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import './mateu-stat'
import type { MateuStat } from './mateu-stat'

const delta = async (props: Partial<MateuStat>) => {
    const el = Object.assign(document.createElement('mateu-stat'), { delta: '5', ...props })
    document.body.append(el)
    await el.updateComplete
    const span = el.shadowRoot!.querySelector('.delta')!
    return [span.className, span.textContent!.trim()]
}

describe('mateu-stat', () => {
    it('up is good and down is bad; the other way round when lower is better, with the same arrow', async () => {
        // no trend: a bare delta is no direction (a missing trend used to read as up: a green ▲ for anything)
        expect(await delta({})).toEqual(['delta flat', '5'])
        expect(await delta({ delta: '+5' })).toEqual(['delta good', '▲ +5'])
        expect(await delta({ trend: 'up' })).toEqual(['delta good', '▲ 5'])
        expect(await delta({ trend: 'down' })).toEqual(['delta bad', '▼ 5'])
        expect(await delta({ trend: 'down', lowerIsBetter: true })).toEqual(['delta good', '▼ 5'])
        expect(await delta({ trend: 'up', lowerIsBetter: true })).toEqual(['delta bad', '▲ 5'])
        expect(await delta({ trend: 'flat', lowerIsBetter: true })).toEqual(['delta flat', '5'])
    })
})
