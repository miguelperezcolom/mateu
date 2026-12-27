// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

// Chart.js refusing the options ("Cannot determine type of 'z' axis", found by the wire fuzzing)
// threw out of an async method: an unhandled rejection and an empty chart. It is a readable error now.
vi.mock('chart.js/auto', () => ({
    default: class { static defaults = {}; constructor() { throw new Error("Cannot determine type of 'z' axis. Please provide 'axis' or 'position' option.") } },
}))
vi.mock('chartjs-adapter-date-fns', () => ({}))

import './mateu-chart'
import type { MateuChart } from './mateu-chart'

describe('mateu-chart with options Chart.js refuses', () => {
    it('shows "Cannot display Chart" and throws nothing', async () => {
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
        const el = document.createElement('mateu-chart') as MateuChart
        el.type = 'bar'
        el.options = { scales: { z: {} } } as never
        el.data = { labels: ['a'], datasets: [{ data: [1] }] } as never
        document.body.appendChild(el)
        await vi.waitFor(() => expect(el.shadowRoot!.textContent).toContain('Cannot display Chart'))
        expect(errors).toHaveBeenCalled()
        el.remove()
    })
})
