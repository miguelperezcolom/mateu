import { ifDefined } from 'lit/directives/if-defined.js'
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from 'lit/decorators.js';
import CalendarEvent from "@mateu/shared/apiClients/dtos/componentmetadata/CalendarEvent";
import type { CalendarDay, CalendarViewName } from "@mateu/shared/apiClients/dtos/componentmetadata/Calendar";
import { onActivate, buttonRole, tabStop } from '@infra/a11y/activate.ts';
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts';
import {
    agendaOf, calendarTitleOf, calendarViewLabelOf, datesBetween, dayOf, drillTargetOf, eventCountOf, eventsOn, longDateOf,
    monthNameOf, monthWeeks, moreCountOf, overflowOf, periodOf, shortMonthOf, timeRangeOf, todayIso, toneClassOf,
    weekdayInitialsOf, weekdayNamesOf, weekHeadOf, yearMonths,
} from '@infra/ui/calendarModel.ts';
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { uiLocale } from '@infra/ui/uiLocale.ts'
import { cssColorOf } from './cssColor'

/**
 * Dependency-free calendar with seven views — the month grid (Mon–Sun), the week (seven columns,
 * timed events), a single day, the list (the month's agenda by date), the year (twelve mini-months
 * whose days and months drill down), and the rolling windows `rolling` / `past` (the next or the
 * past N days as a strip of cells listing up to three entries each, "+N more" beyond). `views` with more than
 * one entry shows a switcher that changes the view in place; `days` put a label and a tone in each
 * date's cell, and `dayActionId` makes the cells clickable (the action gets `_date`). An event with
 * an actionId is clickable and dispatches the standard action-requested event. DS-neutral,
 * dark-mode aware. Its words follow the UI's language: weekday and month names from Intl in the
 * UI's locale (the one the date pickers use), the switcher and the empty list from the chrome
 * catalogue.
 */
@customElement('mateu-calendar')
export class MateuCalendar extends LitElement {

    /** the anchor date */
    @property() month: string | undefined
    @property({ type: Array }) events: CalendarEvent[] = []
    @property() view: CalendarViewName | undefined
    @property({ type: Array }) views: CalendarViewName[] = []
    @property({ type: Array }) days: CalendarDay[] = []
    @property() dayActionId: string | undefined
    @property({ type: Number }) rollingDays: number | undefined
    @property({ type: Number }) pastDays: number | undefined
    /** when set, a drill-down asks the server (this action with _view and _date) instead of switching here */
    @property() viewActionId: string | undefined
    @state() shown: CalendarViewName | undefined
    /** where a local drill-down moved the calendar; the server's `month` wins when it changes */
    @state() localAnchor: string | undefined

    willUpdate(changed: Map<string, unknown>) {
        // a new view from the server wins over the one picked locally
        if (changed.has('view') || !this.shown) this.shown = this.view || 'month'
        if (changed.has('month') || changed.has('view')) this.localAnchor = undefined
    }

    private get windows() {
        return { rollingDays: this.rollingDays, pastDays: this.pastDays }
    }

    /** Whether a drill-down to `target` goes anywhere (the server decides when viewActionId is set). */
    private canDrill(target: 'day' | 'month') {
        return !!this.viewActionId || !!drillTargetOf(target, this.views)
    }

    private drill(target: 'day' | 'month', date: string, e?: Event) {
        e?.stopPropagation()
        if (this.viewActionId) {
            this.dispatchEvent(new CustomEvent('action-requested', {
                detail: { actionId: this.viewActionId, parameters: { _view: target, _date: date } },
                bubbles: true,
                composed: true
            }))
            return
        }
        const view = drillTargetOf(target, this.views)
        if (!view) return
        this.shown = view
        this.localAnchor = date
    }

    static styles = css`
        :host {
            display: block;
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; margin-bottom: .5rem; }
        .title {
            font-weight: 700;
            font-size: 1.05rem;
            color: var(--lumo-body-text-color, #222);
        }
        .switcher { display: inline-flex; border: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.2)); border-radius: var(--lumo-border-radius-m, 6px); overflow: hidden; }
        .switcher button {
            font: inherit; font-size: var(--lumo-font-size-s, .85rem); border: 0; padding: .3rem .7rem; cursor: pointer;
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #222);
        }
        .switcher button + button { border-left: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.2)); }
        .switcher button[aria-pressed="true"] { background: var(--lumo-primary-color, #1a73e8); color: var(--lumo-primary-contrast-color, #fff); }
        .grid {
            display: grid;
            grid-template-columns: repeat(7, minmax(0, 1fr));
            gap: 1px;
            background: var(--lumo-contrast-10pct, rgba(0,0,0,.08));
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));
            border-radius: var(--lumo-border-radius-m, 8px);
            overflow: hidden;
        }
        .grid.day { grid-template-columns: 1fr; }
        .dow {
            background: linear-gradient(var(--lumo-contrast-5pct, transparent) 0 0) var(--lumo-base-color, #fff);
            padding: .35rem .5rem;
            font-weight: 600;
            font-size: var(--lumo-font-size-xs, .72rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            text-align: center;
            text-transform: uppercase;
        }
        /* tints are translucent: laid over the page's colour, never over the grid's lines */
        .cell {
            position: relative;
            background-color: var(--lumo-base-color, #fff);
            min-width: 0;
            min-height: 4.4rem;
            padding: .25rem;
            display: flex;
            flex-direction: column;
            gap: .15rem;
        }
        .grid.week .cell { min-height: 12rem; }
        .grid.day .cell { min-height: 10rem; }
        .cell.blank {
            background-image: linear-gradient(var(--lumo-contrast-5pct, #fafafa) 0 0);
        }
        .cell.clickable { cursor: pointer; }
        /* the day's own button covers its cell; what can be opened inside it stands above, beside it
           in the tree and not inside: a button holds no other button */
        .day-button { position: absolute; inset: 0; border: 0; padding: 0; background: none; cursor: pointer; }
        .cell.clickable > :not(.day-button) { position: relative; }
        .cell.clickable:hover { box-shadow: inset 0 0 0 2px var(--lumo-primary-color-50pct, rgba(26,115,232,.5)); }
        .top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: .25rem; min-width: 0; }
        /* a day's label stays inside its cell: a long one ("Inspection day") goes under the
           date and wraps, instead of running into the next day at phone width */
        .label { font-size: var(--lumo-font-size-xs, .72rem); font-weight: 600; color: var(--lumo-secondary-text-color, #555); min-width: 0; overflow-wrap: anywhere; }
        .num {
            font-size: var(--lumo-font-size-xs, .72rem);
            color: var(--lumo-secondary-text-color, #888);
            margin-left: auto;
        }
        .cell.today .num {
            background: var(--lumo-primary-color, #1a73e8);
            color: #fff;
            border-radius: 50%;
            width: 1.25rem;
            height: 1.25rem;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .chip {
            font-size: var(--lumo-font-size-xs, .7rem);
            padding: .05rem .3rem;
            border-radius: 4px;
            background: linear-gradient(var(--mateu-cal-chip, var(--lumo-primary-color-10pct, rgba(26,115,232,.12))) 0 0) var(--lumo-base-color, #fff);
            color: var(--mateu-cal-chip-text, var(--lumo-primary-text-color, #1a73e8));
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .grid.week .chip, .grid.day .chip, .agenda .chip { white-space: normal; }
        /* a month's cell is narrow: an event takes a second line before it is cut */
        .grid.month .chip {
            white-space: normal; overflow-wrap: break-word; hyphens: auto;
            display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-height: 1.35;
        }
        @media (max-width: 640px) {
            .grid.month .cell { padding: 2px 1px; }
            .grid.month .chip { padding-inline: 2px; font-size: .6875rem; } /* design-token-ok: seven columns on a phone, under the smallest token */
            .grid.month .label { hyphens: auto; font-size: .6875rem; } /* design-token-ok: seven columns on a phone, under the smallest token */
        }
        .time { font-variant-numeric: tabular-nums; opacity: .8; margin-right: .25rem; }
        /* WCAG 2.5.8: a clickable chip is a 24px target (axe target-size, Explorer F5) */
        .chip.clickable { cursor: pointer; min-height: 24px; box-sizing: border-box; line-height: 22px; }
        .chip.clickable:hover { filter: brightness(.95); }
        .agenda { border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)); border-radius: var(--lumo-border-radius-m, 8px); }
        .agenda .date { padding: .5rem .75rem; font-weight: 600; background: var(--lumo-contrast-5pct, #f7f7f8); display: flex; justify-content: space-between; }
        .agenda .entries { padding: .4rem .75rem; display: flex; flex-direction: column; gap: .3rem; }
        .empty { padding: 1rem; color: var(--lumo-secondary-text-color, #888); }
        /* the year view: twelve mini-months */
        .year { display: grid; grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr)); gap: .75rem; }
        .mini { border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)); border-radius: var(--lumo-border-radius-m, 8px); padding: .4rem; }
        .mini-title {
            font: inherit; font-weight: 600; border: 0; background: none; padding: .1rem .25rem; margin-bottom: .2rem;
            color: var(--lumo-body-text-color, #222); text-transform: capitalize;
        }
        button.mini-title { cursor: pointer; min-height: 24px; }
        button.mini-title:hover { color: var(--lumo-primary-text-color, #1a73e8); }
        .mini-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 1px; text-align: center; }
        .mini-dow { font-size: var(--lumo-font-size-xxs, .65rem); color: var(--lumo-secondary-text-color, #666); }
        .mini-day {
            font: inherit; font-size: var(--lumo-font-size-xs, .72rem); border: 0; background: none; padding: 0;
            min-height: 24px; line-height: 24px; border-radius: 4px; position: relative; color: var(--lumo-body-text-color, #222);
        }
        button.mini-day { cursor: pointer; }
        button.mini-day:hover { box-shadow: inset 0 0 0 2px var(--lumo-primary-color-50pct, rgba(26,115,232,.5)); }
        .mini-day.has-events { font-weight: 700; }
        .mini-day.has-events::after {
            content: ''; position: absolute; left: 50%; bottom: 2px; width: 4px; height: 4px; margin-left: -2px;
            border-radius: 50%; background: var(--lumo-primary-color, #1a73e8);
        }
        .mini-day.today { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: -2px; }
        /* the rolling windows: a strip of day cells from the first date */
        .grid.strip .cell { min-height: 6rem; }
        .strip .head-date { font-size: var(--lumo-font-size-xs, .72rem); color: var(--lumo-secondary-text-color, #555); font-weight: 600; }
        .cell.today .head-date { color: var(--lumo-primary-text-color, #1a73e8); }
        .more {
            font: inherit; font-size: var(--lumo-font-size-xs, .7rem); border: 0; background: none; padding: 0 .3rem;
            text-align: left; color: var(--lumo-secondary-text-color, #555);
        }
        button.more { cursor: pointer; min-height: 24px; color: var(--lumo-primary-text-color, #1a73e8); }
        .tone-info { background-image: linear-gradient(rgba(0, 110, 200, .08) 0 0); }
        .tone-success { background-image: linear-gradient(rgba(30, 140, 60, .10) 0 0); }
        .tone-warning { background-image: linear-gradient(rgba(220, 140, 0, .16) 0 0); }
        .tone-danger { background-image: linear-gradient(rgba(200, 40, 30, .10) 0 0); }
        .tone-danger .label { color: var(--lumo-error-text-color, #b3261e); }
        .tone-neutral { background-color: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }

        ${activatableFocusStyles}
    `

    private clickEvent(event: CalendarEvent, e?: Event) {
        // an event without its own action is part of its day: let the click reach the day cell
        // (dayActionId) instead of swallowing it
        if (!event.actionId) {
            return
        }
        e?.stopPropagation()
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: event.actionId, parameters: { _clickedEvent: event } },
            bubbles: true,
            composed: true
        }))
    }

    private clickDay(date: string) {
        if (!this.dayActionId) return
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.dayActionId, parameters: { _date: date } },
            bubbles: true,
            composed: true
        }))
    }

    private chip(ev: CalendarEvent, withTime: boolean) {
        const time = withTime ? timeRangeOf(ev) : ''
        return html`
            <span role=${ifDefined(buttonRole(!!ev.actionId))} tabindex=${ifDefined(tabStop(!!ev.actionId))} class="chip ${ev.actionId ? 'clickable' : ''}"
                  style="${cssColorOf(ev.color) ? `--mateu-cal-accent: ${cssColorOf(ev.color)}; --mateu-cal-chip: color-mix(in srgb, ${cssColorOf(ev.color)} 18%, transparent); --mateu-cal-chip-text: var(--lumo-body-text-color, #1a1a1a);` : ''}"
                  title="${(time ? time + ' ' : '') + (ev.title ?? '')}"
                  @click="${(e: Event) => this.clickEvent(ev, e)}"
                  @keydown="${onActivate((e) => this.clickEvent(ev, e))}">${time ? html`<span class="time">${time}</span>` : nothing}${ev.title}</span>`
    }

    private dayCell(date: string, withTime: boolean, showNum = true) {
        const info = dayOf(this.days, date)
        const clickable = !!this.dayActionId
        const evs = eventsOn(this.events, date)
        const label = longDateOf(date, uiLocale())
            + (info?.label ? ', ' + info.label : '') + (evs.length ? ', ' + eventCountOf(evs.length) : '')
        return html`
            <div class="cell ${date === todayIso() ? 'today' : ''} ${toneClassOf(info?.tone)} ${clickable ? 'clickable' : ''}"
                 @click="${clickable ? () => this.clickDay(date) : nothing}">
                ${clickable ? html`<button type="button" class="day-button" aria-label="${label}"></button>` : nothing}
                <div class="top">
                    ${info?.label ? html`<span class="label">${info.label}</span>` : nothing}
                    ${showNum ? html`<span class="num">${Number(date.slice(8))}</span>` : nothing}
                </div>
                ${evs.map((ev) => this.chip(ev, withTime))}
            </div>`
    }

    private renderMonth(anchor: string) {
        const dows = weekdayNamesOf(uiLocale())
        return html`
            <div class="grid month">
                ${dows.map(d => html`<div class="dow">${d}</div>`)}
                ${monthWeeks(anchor).flat().map((date) => date ? this.dayCell(date, false) : html`<div class="cell blank"></div>`)}
            </div>`
    }

    private renderWeek(anchor: string) {
        const { from, to } = periodOf('week', anchor)
        const dates = datesBetween(from, to)
        return html`
            <div class="grid week">
                ${dates.map((d) => html`<div class="dow">${weekHeadOf(d, uiLocale())}</div>`)}
                ${dates.map((d) => this.dayCell(d, true, false))}
            </div>`
    }

    private renderDay(anchor: string) {
        return html`
            <div class="grid day">
                <div class="dow">${longDateOf(anchor, uiLocale())}</div>
                ${this.dayCell(anchor, true, false)}
            </div>`
    }

    private renderYear(anchor: string) {
        const locale = uiLocale()
        const initials = weekdayInitialsOf(locale)
        const today = todayIso()
        const monthDrill = this.canDrill('month')
        const dayDrill = this.canDrill('day')
        return html`
            <div class="year">
                ${yearMonths(anchor).map((first) => {
                    const name = monthNameOf(first, locale)
                    return html`
                        <div class="mini">
                            ${monthDrill
                                ? html`<button type="button" class="mini-title" @click="${(e: Event) => this.drill('month', first, e)}">${name}</button>`
                                : html`<div class="mini-title">${name}</div>`}
                            <div class="mini-grid">
                                ${initials.map((d) => html`<span class="mini-dow" aria-hidden="true">${d}</span>`)}
                                ${monthWeeks(first).flat().map((date) => {
                                    if (!date) return html`<span></span>`
                                    const info = dayOf(this.days, date)
                                    const count = eventsOn(this.events, date).length
                                    const label = longDateOf(date, locale) + (info?.label ? ', ' + info.label : '')
                                        + (count ? ', ' + eventCountOf(count) : '')
                                    const cls = `mini-day ${toneClassOf(info?.tone)} ${count ? 'has-events' : ''} ${date === today ? 'today' : ''}`
                                    return dayDrill
                                        ? html`<button type="button" class="${cls}" data-date="${date}" title="${label}" aria-label="${label}"
                                                @click="${(e: Event) => this.drill('day', date, e)}">${Number(date.slice(8))}</button>`
                                        : html`<span class="${cls}" data-date="${date}" title="${label}">${Number(date.slice(8))}</span>`
                                })}
                            </div>
                        </div>`
                })}
            </div>`
    }

    /** `rolling` and `past`: seven columns from the window's first date, up to three entries a day. */
    private renderStrip(view: CalendarViewName, anchor: string) {
        const locale = uiLocale()
        const { from, to } = periodOf(view, anchor, this.windows)
        const today = todayIso()
        const clickable = !!this.dayActionId
        const canDrill = this.canDrill('day')
        return html`
            <div class="grid strip ${view}">
                ${datesBetween(from, to).map((date, i) => {
                    const info = dayOf(this.days, date)
                    const evs = eventsOn(this.events, date)
                    const { shown, hidden } = overflowOf(evs)
                    const head = weekHeadOf(date, locale) + (i === 0 || date.endsWith('-01') ? ' ' + shortMonthOf(date, locale) : '')
                    const label = longDateOf(date, locale) + (info?.label ? ', ' + info.label : '') + (evs.length ? ', ' + eventCountOf(evs.length) : '')
                    const more = moreCountOf(hidden.length)
                    const rest = hidden.map((e) => e.title ?? '').join(', ')
                    return html`
                        <div class="cell ${date === today ? 'today' : ''} ${toneClassOf(info?.tone)} ${clickable ? 'clickable' : ''}"
                             data-date="${date}"
                             @click="${clickable ? () => this.clickDay(date) : nothing}">
                            ${clickable ? html`<button type="button" class="day-button" aria-label="${label}"></button>` : nothing}
                            <div class="top">
                                <span class="head-date">${head}</span>
                                ${info?.label ? html`<span class="label">${info.label}</span>` : nothing}
                            </div>
                            ${shown.map((ev) => this.chip(ev, true))}
                            ${hidden.length ? (canDrill
                                ? html`<button type="button" class="more" title="${rest}"
                                        @click="${(e: Event) => this.drill('day', date, e)}"
                                        @keydown="${(e: Event) => e.stopPropagation()}">${more}</button>`
                                : html`<span class="more" title="${rest}">${more}</span>`) : nothing}
                        </div>`
                })}
            </div>`
    }

    private renderList(anchor: string) {
        const { from, to } = periodOf('list', anchor)
        const agenda = agendaOf(this.events, from, to)
        if (!agenda.length) return html`<div class="agenda"><div class="empty">${chromeText('noEvents')}</div></div>`
        return html`
            <div class="agenda">
                ${agenda.map(({ date, events }) => {
                    const info = dayOf(this.days, date)
                    return html`
                        <div class="date ${toneClassOf(info?.tone)}">
                            <span>${longDateOf(date, uiLocale())}</span>
                            ${info?.label ? html`<span class="label">${info.label}</span>` : nothing}
                        </div>
                        <div class="entries">${events.map((ev) => this.chip(ev, true))}</div>`
                })}
            </div>`
    }

    render() {
        const anchor = this.localAnchor || this.month || todayIso()
        const view = this.shown || 'month'
        return html`
            <div class="head">
                <div class="title">${calendarTitleOf(view, anchor, uiLocale(), this.windows)}</div>
                ${this.views && this.views.length > 1 ? html`
                    <div class="switcher" role="group" aria-label="${chromeText('calendarView')}">
                        ${this.views.map((v) => html`<button type="button" aria-pressed="${v === view ? 'true' : 'false'}"
                            @click="${() => { this.shown = v }}">${calendarViewLabelOf(v, undefined, this.windows)}</button>`)}
                    </div>` : nothing}
            </div>
            ${view === 'week' ? this.renderWeek(anchor)
                : view === 'day' ? this.renderDay(anchor)
                : view === 'list' ? this.renderList(anchor)
                : view === 'year' ? this.renderYear(anchor)
                : view === 'rolling' || view === 'past' ? this.renderStrip(view, anchor)
                : this.renderMonth(anchor)}
        `
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-calendar": MateuCalendar
    }
}
