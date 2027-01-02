import { css, html, LitElement, nothing, PropertyValues, unsafeCSS } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { repeat } from 'lit/directives/repeat.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { announce } from '@infra/a11y/announcer.ts'
import { deepActiveElement } from '@infra/a11y/focusTrap.ts'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { CODE_COLORS, CODE_COLORS_DARK, followTheme, highlighted, isOnDark, languageOfFile, tokenStyles } from '@infra/ui/codeHighlight.ts'
import {
    codeItems, CodeItem, CodeSide, diffRows, DiffRow, htmlLinesOf, KeyedNote, linesOf, markOf, PickedLine, PlacedNote, placedNotes, rangeTo,
} from '@infra/ui/codeText.ts'

/** What a person did with a code: the line a range starts at, where the keyboard was and what they unfolded. */
export interface CodePlace {
    picked?: PickedLine
    at?: PickedLine
    unfolded: Set<number>
    /** The keyboard was on a number. */
    focused: boolean
}

const SIGNS = { same: ' ', added: '+', removed: '−' }

/** Narrower than this (itself, not the window), two columns leave too little of each line. */
const TWO_COLUMNS = 700

const sameNotes = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * A piece of code: monospaced, with its spaces as written, in colour, with a Copy button and, when asked,
 * line numbers. With `previous` it shows what changed from that text to this one. With a `lineActionId`
 * each line's number is a button that runs the action with `_line` and `_endLine` (and `_side`, in a diff):
 * with Shift, from the last line picked. All the numbers are one stop of the keyboard; the arrows go from one to another.
 *
 * What a note holds comes in the slot its `key` names, drawn by the page, so it outlives any redraw of the code.
 */
@customElement('mateu-code')
export class MateuCode extends LitElement {

    @property() code = ''
    @property() language: string | undefined
    @property() fileName: string | undefined
    /** The text this one replaces: what is shown is the difference. */
    @property() previous: string | undefined
    @property({ type: Boolean }) lineNumbers = false
    /** The number of the first line: a fragment keeps its place in the file. */
    @property({ type: Number }) firstLine = 1
    @property({ type: Boolean }) wrapLines = false
    @property() lineActionId: string | undefined

    /** A difference in two columns whose lines face each other, when there is room. */
    @property({ type: Boolean }) sideBySide = false
    @property({ attribute: false, hasChanged: (now, old) => !sameNotes(now, old) }) notes: KeyedNote[] = []

    @state() private codeHtml: string[] | undefined
    @state() private beforeHtml: string[] | undefined
    @state() private copied = false
    @state() private unfolded = new Set<number>()

    @state() private wide = false
    /** The number the keyboard is at. */
    @state() private at: PickedLine | undefined

    /** The last line picked without Shift: where a range starts. */
    private picked: PickedLine | undefined
    /** The note the focus is or was in. */
    private inNote: string | undefined
    private resuming: CodePlace | undefined
    private now: string[] = []
    private old: string[] = []
    private rows: DiffRow[] = []
    private placed: PlacedNote[] = []
    private sizes: ResizeObserver | undefined

    private stopFollowing: (() => void) | undefined
    private copiedTimer: ReturnType<typeof setTimeout> | undefined

    /** For a page that draws the code anew after each answer (the React renderers): taken from the old element, given to the new one. */
    place(): CodePlace {
        // drawn anew again before it had taken the last one: that one goes on
        return this.resuming ?? { picked: this.picked, at: this.at, unfolded: this.unfolded, focused: !!this.shadowRoot?.activeElement?.matches('button.n') }
    }

    async resume(place: CodePlace) {
        this.resuming = place
        await this.updateComplete
        this.picked = place.picked
        this.at = place.at
        this.unfolded = place.unfolded
        await this.updateComplete
        const active = deepActiveElement()
        if (place.focused && (!active || active === document.body)) this.shadowRoot!.querySelector<HTMLElement>('button.n[tabindex="0"]')?.focus({ preventScroll: true })
        this.resuming = undefined
    }

    connectedCallback() {
        super.connectedCallback()
        this.stopFollowing = followTheme(() => this.toggleAttribute('dark', isOnDark(
            this.parentElement ?? (this.getRootNode() as ShadowRoot).host ?? document.body)))
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.stopFollowing?.()
        this.sizes?.disconnect()
        this.sizes = undefined
        if (this.copiedTimer) clearTimeout(this.copiedTimer)
    }

    protected willUpdate(changed: PropertyValues) {
        const texts = changed.has('code') || changed.has('previous')
        if (texts) {
            this.now = linesOf(this.code ?? '')
            this.old = this.previous == null ? [] : linesOf(this.previous)
            this.rows = this.previous == null ? this.now.map((_, after) => ({ kind: 'same', after })) : diffRows(this.old, this.now)
            this.unfolded = new Set()
            this.picked = undefined
        }
        if (texts || changed.has('notes') || changed.has('firstLine')) this.placed = placedNotes(this.rows, this.notes ?? [], this.firstLine || 1)
        if (!texts && !changed.has('language') && !changed.has('fileName')) return
        this.codeHtml = undefined
        this.beforeHtml = undefined
        void this.paint()
    }

    protected updated(changed: PropertyValues) {
        // a form that is sent goes away with the focus in it: back to its line, not to the top of the page
        if (changed.has('notes') && this.inNote && !this.placed.some(note => note.key === this.inNote)) {
            this.inNote = undefined
            const active = deepActiveElement()
            if (!active || active === document.body) this.shadowRoot!.querySelector<HTMLElement>('button.n[tabindex="0"]')?.focus()
        }
        if (!this.sideBySide && !this.placed.length) return
        this.measure()
        if (this.sizes || typeof ResizeObserver === 'undefined') return
        this.sizes = new ResizeObserver(() => this.measure())
        this.sizes.observe(this.scroller)
    }

    private get scroller() { return this.shadowRoot!.querySelector('pre')! }

    /** A note is as wide as what is seen of the code, not as its longest line. */
    private measure() {
        this.wide = this.clientWidth >= TWO_COLUMNS
        const width = `${this.scroller.clientWidth}px`
        if (this.scroller.style.getPropertyValue('--mateu-code-width') !== width) this.scroller.style.setProperty('--mateu-code-width', width)
    }

    private async paint() {
        const { code, previous: before } = this
        const language = this.language || languageOfFile(this.fileName)
        const [now, old] = await Promise.all([highlighted(code ?? '', language), before == null ? undefined : highlighted(before, language)])
        if (code !== this.code || before !== this.previous) return
        this.codeHtml = now === undefined ? undefined : htmlLinesOf(now.replace(/\r\n?/g, '\n'))
        this.beforeHtml = old === undefined ? undefined : htmlLinesOf(old.replace(/\r\n?/g, '\n'))
    }

    private async copy() {
        const done = await navigator.clipboard?.writeText(this.code ?? '').then(() => true, () => false)
        if (!done) return
        this.copied = true
        announce(chromeText('agentCodeCopied'))
        if (this.copiedTimer) clearTimeout(this.copiedTimer)
        this.copiedTimer = setTimeout(() => { this.copied = false }, 2000)
    }

    private pick(to: PickedLine, upTo: boolean) {
        const [line, endLine] = upTo ? rangeTo(this.picked, to) : [to.line, to.line]
        if (!upTo || this.picked?.side !== to.side) this.picked = to
        this.at = to
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.lineActionId, parameters: { _line: line, _endLine: endLine, ...(this.previous != null ? { _side: to.side } : {}) } },
            bubbles: true, composed: true,
        }))
    }

    /** From number to number: up and down on the same side, and across to the other one. */
    private onNumberKey(e: KeyboardEvent, { side }: PickedLine) {
        const button = e.currentTarget as HTMLElement
        const others = (of: CodeSide) => [...this.shadowRoot!.querySelectorAll<HTMLElement>(`button.n[data-side=${of}]`)]
        const across = (of: CodeSide) => button.closest('.l')!.querySelector<HTMLElement>(`button.n[data-side=${of}]`)
        const to = e.key === 'ArrowDown' ? others(side)[others(side).indexOf(button) + 1]
            : e.key === 'ArrowUp' ? others(side)[others(side).indexOf(button) - 1]
            : e.key === 'Home' ? others(side)[0]
            : e.key === 'End' ? others(side).pop()
            : e.key === 'ArrowLeft' ? across('before')
            : e.key === 'ArrowRight' ? across('after') : undefined
        if (to === undefined && !['ArrowDown', 'ArrowUp'].includes(e.key)) return
        e.preventDefault()
        if (!to) return
        this.at = { line: Number(to.dataset.n), side: to.dataset.side as CodeSide }
        to.focus()
    }

    private number(row: DiffRow, side: CodeSide, stop: PickedLine | undefined) {
        if (!this.lineNumbers && !this.lineActionId) return nothing
        const index = row[side]
        if (index === undefined) return html`<span class="n"></span>`
        const line = index + (this.firstLine || 1)
        // drawn by the style sheet: selecting the code does not take the numbers along
        if (!this.lineActionId) return html`<span class="n" data-n="${line}" aria-hidden="true"></span>`
        const here = { line, side }
        const label = [
            chromeTextf('codeLine', { line: String(line) }),
            ...(side === 'before' ? [chromeText('codePrevious')] : []),
            ...(markOf(this.placed, row, side, this.firstLine || 1) ? [chromeText('codeMarked').toLowerCase()] : [])].join(', ')
        return html`<button class="n" type="button" data-n="${line}" data-side="${side}" aria-label="${label}"
                            tabindex="${stop?.line === line && stop.side === side ? 0 : -1}"
                            @mousedown="${(e: MouseEvent) => { if (e.shiftKey) e.preventDefault() /* it would select the code between both */ }}"
                            @keydown="${(e: KeyboardEvent) => this.onNumberKey(e, here)}"
                            @click="${(e: MouseEvent) => this.pick(here, e.shiftKey)}"></button>`
    }

    private mark(row: DiffRow | undefined, side?: CodeSide) {
        if (!this.placed.length) return nothing
        const mark = row && markOf(this.placed, row, side, this.firstLine || 1)
        const says = !this.lineActionId && (mark === 'one' || mark === 'start')
        return html`<span class="m" data-m="${mark ?? nothing}" role="${says ? 'img' : nothing}" aria-label="${says ? chromeText('codeMarked') : nothing}"></span>`
    }

    private text(row: DiffRow) {
        const [lines, painted, index] = row.kind === 'removed' ? [this.old, this.beforeHtml, row.before!] : [this.now, this.codeHtml, row.after!]
        const line = painted?.length === lines.length ? unsafeHTML(painted[index]) : lines[index]
        return html`<code class="t">${line}\n</code>`
    }

    private half(row: DiffRow | undefined, side: CodeSide, stop: PickedLine | undefined) {
        if (!row) return html`<div class="half ${side} none"></div>`
        return html`<div class="half ${side} ${row.kind}">${this.mark(row, side)}${this.number(row, side, stop)}<span class="s">${SIGNS[row.kind]}</span>${this.text(row)}</div>`
    }

    private note(note: PlacedNote) {
        const label = [
            note.from === note.to ? chromeTextf('codeNote', { line: String(note.to) })
                : chromeTextf('codeNoteLines', { line: String(note.from), endLine: String(note.to) }),
            ...(note.side === 'before' ? [chromeText('codePrevious')] : [])].join(', ')
        return html`<div class="note" role="group" tabindex="0" aria-label="${label}" dir="${getComputedStyle(this).direction || 'ltr'}"
                         @focusin="${() => { this.inNote = note.key; this.at = { line: note.to, side: note.side } }}"><slot name="${note.key}"></slot></div>`
    }

    private item(item: CodeItem, stop: PickedLine | undefined) {
        switch (item.kind) {
            case 'fold': return html`<button class="fold" type="button" @click="${() => { this.unfolded = new Set([...this.unfolded, ...item.rows]) }}">${
                chromeTextf('codeUnchanged', { count: String(item.rows.length) })}</button>`
            case 'pair': return html`<div class="l pair">${this.half(item.left, 'before', stop)}${this.half(item.right, 'after', stop)}</div>`
            case 'row': return html`<div class="l ${item.row.kind}">${this.mark(item.row)}${this.previous == null ? nothing : this.number(item.row, 'before', stop)}${
                this.number(item.row, 'after', stop)}${this.previous == null ? nothing : html`<span class="s">${SIGNS[item.row.kind]}</span>`}${this.text(item.row)}</div>`
            case 'notes': return html`<div class="notes">${this.columns
                ? (['before', 'after', undefined] as const).map(column => {
                    const notes = item.notes.filter(note => note.column === column)
                    return notes.length ? html`<div class="${column ?? 'both'}">${repeat(notes, note => note.key, note => this.note(note))}</div>` : nothing
                })
                : repeat(item.notes, note => note.key, note => this.note(note))}</div>`
        }
    }

    private get columns() { return this.sideBySide && this.wide && this.previous != null }

    /** The number the Tab key stops at: where the keyboard was, if it is still shown, or the first one. */
    private stop(items: CodeItem[]): PickedLine | undefined {
        if (!this.lineActionId) return undefined
        const first = this.firstLine || 1
        let start: PickedLine | undefined
        for (const item of items) {
            for (const side of ['before', 'after'] as const) {
                const index = (item.kind === 'row' ? item.row : item.kind === 'pair' ? (side === 'before' ? item.left : item.right) : undefined)?.[side]
                if (index === undefined) continue
                start ??= { line: index + first, side }
                if (!this.at || (this.at.side === side && this.at.line === index + first)) return this.at ?? start
            }
        }
        return start
    }

    render() {
        const copy = html`<button class="copy" type="button" @click="${() => void this.copy()}">${
            this.copied ? chromeText('copied') : chromeText('copy')}</button>`
        const items = codeItems({ rows: this.rows, notes: this.placed, folding: this.previous != null, unfolded: this.unfolded, sideBySide: this.columns })
        const stop = this.stop(items)
        return html`
            <figure>
                ${this.fileName ? html`<figcaption><span>${this.fileName}</span>${copy}</figcaption>` : copy}
                <pre tabindex="0" role="region" aria-label="${this.fileName || chromeText('codeBlock')}" aria-describedby="${this.lineActionId ? 'keys' : nothing}"
                     @pointerdown="${this.selectOneSide}"><div class="lines ${this.columns ? 'two' : ''}">${
                    repeat(items, item => item.key, item => this.item(item, stop))}</div></pre>
                ${this.lineActionId ? html`<span id="keys" hidden>${chromeText('codeKeys')}</span>` : nothing}
            </figure>`
    }

    /** Selecting in one column does not take the other one along. */
    private selectOneSide = (e: Event) => {
        const half = (e.target as Element).closest?.('.half')
        if (half) this.setAttribute('selecting', half.classList.contains('before') ? 'before' : 'after')
    }

    static styles = [css`
        :host { display: block; min-width: 0; max-width: 100%; color: var(--mateu-code-text); }
        :host { ${unsafeCSS(CODE_COLORS)} }
        :host([dark]) { ${unsafeCSS(CODE_COLORS_DARK)} }
        figure {
            position: relative; display: flex; flex-direction: column; margin: 0; max-height: 100%; box-sizing: border-box;
            border: 1px solid var(--mateu-code-line); border-radius: var(--lumo-border-radius-m, 6px);
            background: var(--mateu-code-background); overflow: hidden;
        }
        figcaption {
            display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .375rem .5rem .375rem 1rem;
            border-bottom: 1px solid var(--mateu-code-line); font: .8125rem/1.4 ui-monospace, Menlo, Consolas, monospace;
        }
        figcaption span { overflow-wrap: anywhere; }
        button { font: inherit; color: inherit; cursor: pointer; }
        .copy {
            flex: none; font: 500 .75rem/1.4 var(--lumo-font-family, system-ui, sans-serif); white-space: nowrap;
            background: var(--mateu-code-background); border: 1px solid var(--mateu-code-line); border-radius: 6px; padding: .25rem .625rem;
        }
        figure > .copy { position: absolute; z-index: 1; inset-block-start: .375rem; inset-inline-end: .5rem; opacity: 0; }
        figure:hover > .copy, figure:focus-within > .copy { opacity: 1; }
        @media (hover: none) { figure > .copy { opacity: 1; } }
        :is(button, pre, .note):focus-visible { outline: 2px solid var(--mateu-code-number); outline-offset: -2px; }
        pre { margin: 0; padding-block: .75rem; overflow: auto; min-height: 0; font: inherit; white-space: normal; direction: ltr; text-align: start; }
        .lines { width: max-content; min-width: 100%; }
        .l, .fold { font: .8125rem/1.6 ui-monospace, Menlo, Consolas, monospace; tab-size: 4; text-align: left; }
        .l { display: flex; }
        .added { background: var(--mateu-code-added); }
        .removed { background: var(--mateu-code-removed); }
        .two { width: auto; }
        .pair, .two > .notes { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        .half { display: flex; min-width: 0; }
        .half.after, .notes > .after { border-inline-start: 1px solid var(--mateu-code-line); }
        .none { background: color-mix(in srgb, currentColor 5%, transparent); }
        :host([selecting=before]) .half.after, :host([selecting=after]) .half.before { user-select: none; }
        .notes > .before { grid-column: 1; box-shadow: 1px 0 var(--mateu-code-line); }
        .notes > .after { grid-column: 2; }
        .notes > .both { grid-column: 1 / -1; }
        .note {
            box-sizing: border-box; padding: .75rem 1rem; border-block: 1px solid var(--mateu-code-line);
            background: var(--lumo-base-color, Canvas); color: var(--lumo-body-text-color, CanvasText); text-align: start;
        }
        .note + .note { border-block-start: 0; }
        /* the code scrolls sideways under it */
        .lines:not(.two) .note { position: sticky; inset-inline-start: 0; width: var(--mateu-code-width, 100%); }
        .m { flex: none; position: relative; width: 1rem; color: var(--mateu-code-text); user-select: none; }
        .m[data-m]::before { content: ''; position: absolute; left: .375rem; width: .375rem; inset-block: 0; box-sizing: border-box; border: 0 solid; border-left-width: 2px; }
        .m[data-m=start]::before { top: .8em; border-top-width: 2px; border-top-left-radius: .1875em; }
        .m[data-m=end]::before { bottom: auto; height: .8em; border-bottom-width: 2px; border-bottom-left-radius: .1875em; }
        .m[data-m=one]::before { top: .55em; bottom: auto; width: .5em; height: .5em; border-width: .25em; border-radius: 50%; background: currentColor; }
        .n {
            flex: none; box-sizing: border-box; min-width: 3.25rem; padding: 0 .75rem 0 .5rem; text-align: right;
            color: var(--mateu-code-muted); background: none; border: 0; user-select: none;
        }
        .n::before { content: attr(data-n); }
        /* a line that wraps has its number at its start */
        button.n { display: flex; align-items: flex-start; justify-content: flex-end; }
        button.n:hover { color: var(--mateu-code-number); text-decoration: underline; }
        .s { flex: none; width: 1.25rem; text-align: center; white-space: pre; color: var(--mateu-code-muted); user-select: none; }
        .t { flex: 1; padding-inline: 1rem; white-space: pre; font: inherit; }
        :is(.n, .s) + .t { padding-inline-start: .25rem; }
        :host([wrapLines]) .lines { width: auto; }
        .two .t, :host([wrapLines]) .t { white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
        .fold {
            display: block; width: 100%; padding: .25rem 1rem; text-align: left; border: 0; border-block: 1px solid var(--mateu-code-line);
            background: none; color: var(--mateu-code-number);
        }
        .fold:first-child { margin-block-start: -.75rem; border-block-start: 0; }
        .fold:last-child { margin-block-end: -.75rem; border-block-end: 0; }
        .fold:hover { text-decoration: underline; }
    `, unsafeCSS(tokenStyles('.t'))]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-code': MateuCode
    }
}
