// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import './mateu-calendar'
import type { MateuCalendar } from './mateu-calendar'

/**
 * The calendar's four views as a user sees them: month grid, week, day and list; the switcher
 * changes the view in place; events with an action and (with dayActionId) day cells are clickable.
 */
describe('mateu-calendar (DOM)', () => {
    const EVENTS = [
        { id: 'e1', title: 'Conference', date: '2026-03-04', endDate: '2026-03-05', actionId: 'openEvent', color: '#f00' },
        { id: 'e2', title: 'Standup', date: '2026-03-04', startTime: '09:00', endTime: '09:15' },
        { id: 'e3', title: 'Audit', date: '2026-03-20' },
    ]
    const DAYS = [{ date: '2026-03-04', label: '90%', tone: 'danger' }]
    let events: { actionId: string, parameters: Record<string, unknown> }[]
    const listener = (e: Event) => events.push((e as CustomEvent).detail)
    const mount = async (props: Partial<MateuCalendar> = {}) => {
        const el = document.createElement('mateu-calendar') as MateuCalendar
        Object.assign(el, { month: '2026-03-04', events: EVENTS, days: DAYS }, props)
        document.body.appendChild(el)
        await el.updateComplete
        return el
    }
    const $ = (el: MateuCalendar, sel: string) => el.shadowRoot!.querySelector(sel) as HTMLElement
    const $$ = (el: MateuCalendar, sel: string) => Array.from(el.shadowRoot!.querySelectorAll(sel)) as HTMLElement[]
    const cellOf = (el: MateuCalendar, day: number) => $$(el, '.cell:not(.blank)').find(c => c.querySelector('.num')?.textContent === String(day))!

    beforeEach(() => { events = []; document.addEventListener('action-requested', listener) })
    afterEach(() => { document.removeEventListener('action-requested', listener); document.body.innerHTML = '' })

    it('the month view is a Mon–Sun grid with the events and day labels in their cells', async () => {
        const el = await mount()
        expect($$(el, '.dow').map(d => d.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
        // March 2026 starts on a Sunday: six blanks before the 1st
        expect($$(el, '.month > .cell').slice(0, 7).map(c => c.classList.contains('blank'))).toEqual([true, true, true, true, true, true, false])
        expect($$(el, '.cell:not(.blank)')).toHaveLength(31)
        const fourth = cellOf(el, 4)
        expect(fourth.classList.contains('tone-danger')).toBe(true)
        expect(fourth.querySelector('.label')!.textContent).toBe('90%')
        // all-day first, then by start time; no times in the month grid
        expect(Array.from(fourth.querySelectorAll('.chip')).map(c => c.textContent)).toEqual(['Conference', 'Standup'])
        // a multi-day event is on every day of its span
        expect(cellOf(el, 5).textContent).toContain('Conference')
        const conf = fourth.querySelectorAll('.chip')[0] as HTMLElement
        expect(conf.getAttribute('role')).toBe('button')
        expect(conf.getAttribute('style')).toContain('--mateu-cal-accent: #f00')
        // the event's colour is the background of its chip, not a bar on its edge
        expect(conf.getAttribute('style')).toContain('--mateu-cal-chip: color-mix(in srgb, #f00 18%, transparent)')
        expect((fourth.querySelectorAll('.chip')[1] as HTMLElement).hasAttribute('role')).toBe(false)
        // no dayActionId: the cells are not buttons
        expect(fourth.querySelector('.day-button')).toBeNull()
        expect($(el, '.switcher')).toBeNull()
    })

    it('an event with an action dispatches it; a click on a plain event reaches the day cell', async () => {
        const el = await mount({ dayActionId: 'openDay' })
        const fourth = cellOf(el, 4)
        const day = (n: number) => cellOf(el, n).querySelector('.day-button') as HTMLButtonElement
        expect(day(4).getAttribute('aria-label')).toContain('90%, 2 events')
        // the day's button stands beside its events: a button inside a button is one a screen reader misses
        expect(fourth.hasAttribute('role')).toBe(false)
        expect(day(4).children).toHaveLength(0)
        ;(fourth.querySelectorAll('.chip')[0] as HTMLElement).click()
        expect(events).toEqual([{ actionId: 'openEvent', parameters: { _clickedEvent: EVENTS[0] } }])
        ;(fourth.querySelectorAll('.chip')[1] as HTMLElement).click()
        expect(events.at(-1)).toEqual({ actionId: 'openDay', parameters: { _date: '2026-03-04' } })
        day(20).click()
        expect(events.at(-1)).toEqual({ actionId: 'openDay', parameters: { _date: '2026-03-20' } })
        ;(fourth.querySelectorAll('.chip')[0] as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }))
        expect(events.filter(e => e.actionId === 'openEvent')).toHaveLength(2)
        // Enter on the event runs the EVENT only — like a click, it does not also open its day
        expect(events.at(-1)!.actionId).toBe('openEvent')
        expect(events.filter(e => e.actionId === 'openDay')).toHaveLength(2)
    })

    it('the switcher changes the view in place; a new view from the server wins', async () => {
        const el = await mount({ views: ['month', 'week', 'day', 'list'] })
        const buttons = () => $$(el, '.switcher button')
        expect(buttons().map(b => b.textContent)).toEqual(['Month', 'Week', 'Day', 'List'])
        expect(buttons()[0].getAttribute('aria-pressed')).toBe('true')

        buttons()[1].click()
        await el.updateComplete
        expect(buttons()[1].getAttribute('aria-pressed')).toBe('true')
        // the week of the 4th: Mon 2 .. Sun 8, timed events show their time
        expect($$(el, '.week > .cell')).toHaveLength(7)
        const wed = $$(el, '.week > .cell')[2]
        expect(wed.querySelector('.time')!.textContent).toBe('09:00–09:15')
        expect(wed.querySelector('.num')).toBeNull()

        buttons()[2].click()
        await el.updateComplete
        expect($$(el, '.day > .cell')).toHaveLength(1)
        expect($(el, '.day > .cell').textContent).toContain('Standup')

        buttons()[3].click()
        await el.updateComplete
        expect($$(el, '.agenda .date')).toHaveLength(3) // 4th, 5th, 20th
        expect($$(el, '.agenda .date')[0].classList.contains('tone-danger')).toBe(true)
        expect($$(el, '.agenda .date')[0].querySelector('.label')!.textContent).toBe('90%')
        expect($$(el, '.agenda .entries')[0].textContent).toContain('09:00–09:15')

        el.view = 'month'
        await el.updateComplete
        expect($$(el, '.month')).toHaveLength(1)
    })

    it('an empty list says so', async () => {
        const el = await mount({ view: 'list', events: [] })
        expect($(el, '.agenda .empty').textContent).toBe('No events')
    })

    it('the title names the period of the view', async () => {
        const month = await mount()
        expect($(month, '.head .title').textContent).toContain('2026')
        const day = await mount({ view: 'day' })
        expect($(day, '.head .title').textContent).toContain('4')
        const week = await mount({ view: 'week' })
        expect($(week, '.head .title').textContent).toContain('–')
    })

    describe('the year and the rolling windows', () => {
        const BUSY = [
            ...['Min stay 2', 'Closed to arrival', 'Rate 120', 'Group block', 'Late checkout'].map((title, i) =>
                ({ id: 'r' + i, title, date: '2026-03-06' })),
            { id: 'x', title: 'Inspection', date: '2026-03-09', startTime: '10:00' },
        ]

        it('the year shows twelve mini-months; days with entries or a tone are marked', async () => {
            const el = await mount({ view: 'year', views: ['year', 'month', 'day'] })
            expect($(el, '.head .title').textContent).toBe('2026')
            expect($$(el, '.mini')).toHaveLength(12)
            expect($$(el, '.mini-title')[2].textContent).toBe('March')
            const fourth = $(el, '.mini-day[data-date="2026-03-04"]')
            expect(fourth.classList.contains('tone-danger')).toBe(true)
            expect(fourth.classList.contains('has-events')).toBe(true)
            expect(fourth.getAttribute('aria-label')).toBe('Wednesday, March 4, 90%, 2 events')
            expect($(el, '.mini-day[data-date="2026-03-03"]').classList.contains('has-events')).toBe(false)
            expect($$(el, '.mini-day')).toHaveLength(365)
        })

        it('a day drills into the day view, a month into the month view (in place)', async () => {
            const el = await mount({ view: 'year', views: ['year', 'month', 'day'], dayActionId: 'openDay' })
            $(el, '.mini-day[data-date="2026-03-20"]').click()
            await el.updateComplete
            // the year's days drill down; they do not run the day action
            expect(events).toEqual([])
            expect($(el, '.day > .cell').textContent).toContain('Audit')
            expect($$(el, '.switcher button')[2].getAttribute('aria-pressed')).toBe('true')

            $$(el, '.switcher button')[0].click()
            await el.updateComplete
            expect($(el, '.head .title').textContent).toBe('2026')
            ;($$(el, '.mini-title')[6] as HTMLElement).click()
            await el.updateComplete
            expect($(el, '.head .title').textContent).toBe('July 2026')
        })

        it('without a declared target view the year does not drill (no trap)', async () => {
            const el = await mount({ view: 'year' })
            expect($(el, 'button.mini-day')).toBeNull()
            expect($(el, 'button.mini-title')).toBeNull()
        })

        it('with viewActionId the drill-down asks the server', async () => {
            const el = await mount({ view: 'year', viewActionId: 'switchCalendarView' })
            $(el, '.mini-day[data-date="2026-05-01"]').click()
            expect(events).toEqual([{ actionId: 'switchCalendarView', parameters: { _view: 'day', _date: '2026-05-01' } }])
            ;($$(el, '.mini-title')[0] as HTMLElement).click()
            expect(events.at(-1)).toEqual({ actionId: 'switchCalendarView', parameters: { _view: 'month', _date: '2026-01-01' } })
        })

        it('rolling: N cells from the anchor, three entries each and "+N more"', async () => {
            const el = await mount({ view: 'rolling', rollingDays: 10, events: BUSY, views: ['rolling', 'past', 'day'], dayActionId: 'openDay' })
            const cells = $$(el, '.strip > .cell')
            expect(cells).toHaveLength(10)
            expect(cells[0].getAttribute('data-date')).toBe('2026-03-04')
            expect(cells[0].querySelector('.head-date')!.textContent).toBe('Wed 4 Mar')
            const sixth = $(el, '.strip > .cell[data-date="2026-03-06"]')
            expect(sixth.querySelectorAll('.chip')).toHaveLength(3)
            const more = sixth.querySelector('.more') as HTMLElement
            expect(more.textContent).toBe('+2 more')
            expect(more.getAttribute('title')).toBe('Group block, Late checkout')
            expect($(el, '.strip > .cell[data-date="2026-03-09"] .time').textContent).toBe('10:00')
            expect($$(el, '.switcher button').map((b) => b.textContent)).toEqual(['Next 10 days', 'Past 30 days', 'Day'])
            // the cell runs the day action; "+N more" drills into the day instead
            sixth.click()
            expect(events).toEqual([{ actionId: 'openDay', parameters: { _date: '2026-03-06' } }])
            more.click()
            await el.updateComplete
            expect(events).toHaveLength(1)
            expect($$(el, '.day > .cell .chip')).toHaveLength(5)
        })

        it('past: N cells ending on the anchor', async () => {
            const el = await mount({ view: 'past', pastDays: 14 })
            const cells = $$(el, '.strip > .cell')
            expect(cells).toHaveLength(14)
            expect(cells[0].getAttribute('data-date')).toBe('2026-02-19')
            expect(cells[13].getAttribute('data-date')).toBe('2026-03-04')
            expect(cells[13].classList.contains('tone-danger')).toBe(true)
            expect($(el, '.head .title').textContent).toBe('Feb 19 – Mar 4, 2026')
        })
    })

    describe('in a Spanish UI (<html lang="es">)', () => {
        beforeEach(() => { document.documentElement.lang = 'es' })
        afterEach(() => { document.documentElement.lang = '' })

        it('weekdays, title, switcher and day labels are Spanish', async () => {
            const el = await mount({ views: ['month', 'week', 'day', 'list'], dayActionId: 'openDay' })
            expect($$(el, '.dow').map(d => d.textContent)).toEqual(['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'])
            expect($(el, '.head .title').textContent).toBe('marzo de 2026')
            expect($$(el, '.switcher button').map(b => b.textContent)).toEqual(['Mes', 'Semana', 'Día', 'Lista'])
            expect($(el, '.switcher').getAttribute('aria-label')).toBe('Vista')
            expect(cellOf(el, 4).querySelector('.day-button')!.getAttribute('aria-label')).toBe('miércoles, 4 de marzo, 90%, 2 eventos')
            $$(el, '.switcher button')[1].click()
            await el.updateComplete
            expect($$(el, '.dow')[0].textContent).toBe('lun 2')
        })

        it('an empty list says so in Spanish', async () => {
            const el = await mount({ view: 'list', events: [] })
            expect($(el, '.agenda .empty').textContent).toBe('Sin eventos')
        })
    })
})
