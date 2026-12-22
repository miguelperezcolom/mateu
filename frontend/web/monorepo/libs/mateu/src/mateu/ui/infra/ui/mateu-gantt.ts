import { ifDefined } from 'lit/directives/if-defined.js'
import { css, html, LitElement, nothing } from "lit";
import { customElement, property } from 'lit/decorators.js';
import GanttTask from "@mateu/shared/apiClients/dtos/componentmetadata/GanttTask";
import { onActivate, tabStop } from '@infra/a11y/activate.ts';
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts';
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { ganttGeometry, ganttTicks, tickLabelFits } from '@infra/ui/ganttGeometry.ts'


/**
 * Dependency-free Gantt/timeline: one row per task, bars positioned on a shared time axis by
 * percentage, per-task progress fill, axis headers scaled to the span (months up to decades, see
 * ganttScale) and a today marker.
 */
@customElement('mateu-gantt')
export class MateuGantt extends LitElement {

    @property({ type: Array })
    tasks: GanttTask[] = []

    // When set, clicking a bar dispatches this action carrying the clicked task id (the
    // interactive Gantt-page selection); empty = read-only.
    @property()
    onTaskSelectionActionId = ''

    private selectTask(task: GanttTask) {
        if (!this.onTaskSelectionActionId) return
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.onTaskSelectionActionId, parameters: { _clickedTaskId: task.id } },
            bubbles: true,
            composed: true,
        }))
    }

    static styles = css`
        :host {
            display: block;
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .frame {
            display: grid;
            grid-template-columns: minmax(9rem, 14rem) 1fr;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08));
            border-radius: var(--lumo-border-radius-l, 12px);
            overflow: hidden;
        }
        .label, .lane, .head {
            padding: .45rem .75rem;
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            box-sizing: border-box;
        }
        .head {
            font-weight: 600;
            color: var(--lumo-secondary-text-color, #666);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.03));
        }
        .months {
            display: flex;
            padding: 0;
        }
        .month {
            min-width: 0;
            border-left: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.06));
            padding: .45rem 0 .45rem .5rem;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            box-sizing: border-box;
        }
        .label {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .lane {
            position: relative;
            padding: .45rem 0;
        }
        .bar {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            height: 1.15rem;
            border-radius: .6rem;
            background: var(--mateu-gantt-bar, var(--lumo-contrast-20pct, #cbd5e1));
            overflow: hidden;
            min-width: 4px;
        }
        .bar.clickable {
            cursor: pointer;
        }
        .bar.clickable:hover {
            filter: brightness(0.94);
            box-shadow: 0 0 0 2px var(--lumo-primary-color-50pct, rgba(26,115,232,.5));
        }
        .fill {
            height: 100%;
            background: var(--mateu-gantt-fill, var(--lumo-primary-color, #1a73e8));
            border-radius: .6rem 0 0 .6rem;
        }
        .today {
            position: absolute;
            top: 0;
            bottom: 0;
            width: 2px;
            background: var(--lumo-error-color, #e11d48);
            opacity: .55;
        }
    
        ${activatableFocusStyles}
    `

    render() {
        const range = ganttGeometry(this.tasks)
        if (!range) {
            return html``
        }
        const span = range.span
        const pct = (t: number) => (t - range.min) / span * 100
        const now = Date.now()
        return html`
            <div class="frame">
                <div class="head">${chromeText('task')}</div>
                <div class="head months">
                    ${ganttTicks(range.min, range.max).map(month => html`
                        <div class="month" title="${month.label}" style="width: ${(month.to - month.from) / span * 100}%;">${tickLabelFits(month, range.min, range.max) ? month.label : nothing}</div>
                    `)}
                </div>
                ${range.bars.map(({ task, leftPct, widthPct }) => {
                    return html`
                        <div class="label" title="${task.title}">${task.title}</div>
                        <div class="lane">
                            ${now >= range.min && now <= range.max ? html`<div class="today" style="left: ${pct(now)}%;"></div>` : nothing}
                            <div role="${this.onTaskSelectionActionId ? 'button' : 'img'}" tabindex=${ifDefined(tabStop(!!this.onTaskSelectionActionId))}
                                 aria-label="${task.title}, ${task.start} to ${task.end}${task.progress ? `, ${task.progress}% complete` : ''}"
                                 class="bar ${this.onTaskSelectionActionId ? 'clickable' : ''}"
                                 title="${task.title} · ${task.start} → ${task.end}${task.progress ? ` · ${task.progress}%` : ''}"
                                 @click="${() => this.selectTask(task)}" @keydown="${onActivate(() => this.selectTask(task))}"
                                 style="left: ${leftPct}%; width: ${widthPct}%; ${task.color ? `--mateu-gantt-fill: ${task.color}; --mateu-gantt-bar: color-mix(in srgb, ${task.color} 28%, var(--lumo-base-color, #fff));` : ''}">
                                <div class="fill" style="width: ${task.progress ?? 0}%;"></div>
                            </div>
                        </div>
                    `
                })}
            </div>
        `
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-gantt": MateuGantt
    }
}
