// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render } from 'lit'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import type MetricCard from '@mateu/shared/apiClients/dtos/componentmetadata/MetricCard'
import { metricCardAccessibleText, renderMetricCard } from './dashboardRenderer'

/** A KPI tile states the period its number covers, under the value, and reads it out with it. */
describe('the metric card timeframe', () => {
    const draw = (metadata: Partial<MetricCard>) => {
        const host = document.createElement('div')
        const component = { type: 'ClientSide', id: 'kpi', metadata: { type: 'MetricCard', ...metadata }, children: [] } as unknown as ClientSideComponent
        render(renderMetricCard(component), host)
        return host.querySelector('.mateu-metric-card') as HTMLElement
    }

    it('shows the timeframe under the value, small and muted', () => {
        const card = draw({ title: 'Revenue', value: '12.4k', unit: '€', timeframe: 'Last 7 days', trend: 'up', trendLabel: '+8%' })
        const timeframe = card.querySelector('.mateu-metric-timeframe') as HTMLElement
        expect(timeframe.textContent).toBe('Last 7 days')
        expect(timeframe.getAttribute('style')).toContain('--lumo-secondary-text-color')
        expect(timeframe.getAttribute('style')).toContain('--lumo-font-size-xs')
        // it comes right after the value row, before the trend
        expect(timeframe.previousElementSibling!.textContent).toContain('12.4k')
    })

    it('swaps the trend colour, not its arrow, when lower is better', () => {
        const trendOf = (extra: object) => {
            const span = [...draw({ title: 'Overdue', value: '3', trendLabel: '-2', ...extra }).querySelectorAll('span')]
                .find(s => s.textContent!.includes('-2')) as HTMLElement
            return [span.textContent!.trim()[0], span.getAttribute('style')!.includes('success') ? 'good' : 'bad']
        }
        expect(trendOf({ trend: 'down' })).toEqual(['▼', 'bad'])
        expect(trendOf({ trend: 'down', lowerIsBetter: true })).toEqual(['▼', 'good'])
        expect(trendOf({ trend: 'up', lowerIsBetter: true })).toEqual(['▲', 'bad'])
    })

    it('draws an arrow and a colour only for a real trend: a count next to `up` is context (3.4)', () => {
        const look = (trendLabel: string, extra: Record<string, unknown> = {}) => {
            const span = draw({ title: 'Healthy resources', value: '3', trend: 'up', trendLabel, ...extra })
                .querySelector('.mateu-metric-trend') as HTMLElement
            return [span.textContent!.trim(), span.dataset.tone]
        }
        expect(look('of 5')).toEqual(['of 5', 'neutral'])
        expect(look('+2 this week')).toEqual(['▲ +2 this week', 'good'])
        expect(look('+2 this week', { lowerIsBetter: true })).toEqual(['▲ +2 this week', 'bad'])
    })

    it('draws nothing for a missing or blank timeframe', () => {
        expect(draw({ title: 'Revenue', value: '12.4k' }).querySelector('.mateu-metric-timeframe')).toBeNull()
        expect(draw({ title: 'Revenue', value: '12.4k', timeframe: '  ' }).querySelector('.mateu-metric-timeframe')).toBeNull()
    })

    it('is part of the accessible text, after the value', () => {
        const card = draw({ title: 'Revenue', value: '12.4k', unit: '€', timeframe: 'Last 7 days', trendLabel: '+8%', description: 'Gross' })
        expect(card.getAttribute('aria-label')).toBe('Revenue, 12.4k €, Last 7 days, +8%, Gross')
        expect(card.getAttribute('role')).toBe('group')
        expect(draw({ title: 'Revenue', value: '1', actionId: 'open' }).getAttribute('role')).toBe('button')
    })

    it('skips blank parts of the accessible text', () => {
        expect(metricCardAccessibleText({ title: 'Occupancy', value: '82', unit: '%', timeframe: ' ' } as MetricCard))
            .toBe('Occupancy, 82 %')
    })
})

/** A long figure used to overflow its tile and run under the next one. */
describe('the metric card value', () => {
    const value = (text: string) => {
        const host = document.createElement('div')
        render(renderMetricCard({ type: 'ClientSide', id: 'kpi', metadata: { type: 'MetricCard', title: 'Revenue', value: text }, children: [] } as unknown as ClientSideComponent), host)
        return { card: host.querySelector('.mateu-metric-card') as HTMLElement, value: host.querySelector('.mateu-metric-value') as HTMLElement }
    }

    it('steps down in size as it grows', () => {
        expect(value('87').value.getAttribute('style')).toContain('--lumo-font-size-xxxl')
        expect(value('1,284,930.75').value.getAttribute('style')).toContain('--lumo-font-size-xxl,')
        expect(value('EUR 1,284,930,000.75').value.getAttribute('style')).toContain('--lumo-font-size-xl,')
    })

    it('widens its tile before it overflows, and never past the band', () => {
        const { card, value: figure } = value('1,284,930.75')
        expect(card.getAttribute('style')).toContain('flex: 1 0 11rem')
        expect(card.getAttribute('style')).toContain('max-width: 100%')
        expect(card.getAttribute('style')).not.toContain('min-width')
        expect(figure.getAttribute('style')).toContain('overflow-wrap: break-word')
    })
})
