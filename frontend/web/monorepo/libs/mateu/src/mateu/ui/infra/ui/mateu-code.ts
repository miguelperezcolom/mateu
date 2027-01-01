import { css, html, LitElement, nothing, PropertyValues, unsafeCSS } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { announce } from '@infra/a11y/announcer.ts'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { CODE_COLORS, CODE_COLORS_DARK, followTheme, highlighted, isOnDark, languageOfFile, tokenStyles } from '@infra/ui/codeHighlight.ts'
import { diffRows, DiffRow, foldRows, htmlLinesOf, linesOf } from '@infra/ui/codeText.ts'

/**
 * A piece of code: monospaced, with its spaces as written, in colour, with a Copy button and, when asked,
 * line numbers. With `previous` it shows what changed from that text to this one. With a `lineActionId`
 * each line's number is a button that runs the action with `_line` (and `_side`, in a diff).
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

    @state() private codeHtml: string[] | undefined
    @state() private beforeHtml: string[] | undefined
    @state() private copied = false
    @state() private unfolded = new Set<number>()

    private stopFollowing: (() => void) | undefined
    private copiedTimer: ReturnType<typeof setTimeout> | undefined

    connectedCallback() {
        super.connectedCallback()
        this.stopFollowing = followTheme(() => this.toggleAttribute('dark', isOnDark(
            this.parentElement ?? (this.getRootNode() as ShadowRoot).host ?? document.body)))
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.stopFollowing?.()
        if (this.copiedTimer) clearTimeout(this.copiedTimer)
    }

    protected willUpdate(changed: PropertyValues) {
        if (!['code', 'previous', 'language', 'fileName'].some(name => changed.has(name))) return
        this.codeHtml = undefined
        this.beforeHtml = undefined
        this.unfolded = new Set()
        void this.paint()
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

    private pickLine(line: number, side: 'before' | 'after' | undefined) {
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.lineActionId, parameters: { _line: line, ...(side ? { _side: side } : {}) } },
            bubbles: true, composed: true,
        }))
    }

    private number(index: number | undefined, side?: 'before' | 'after') {
        if (!this.lineNumbers && !this.lineActionId) return nothing
        if (index === undefined) return html`<span class="n"></span>`
        const line = index + (this.firstLine || 1)
        // drawn by the style sheet: selecting the code does not take the numbers along
        return this.lineActionId
            ? html`<button class="n" type="button" data-n="${line}" aria-label="${chromeTextf('codeLine', { line: String(line) })}"
                           @click="${() => this.pickLine(line, side)}"></button>`
            : html`<span class="n" data-n="${line}" aria-hidden="true"></span>`
    }

    private text(lines: string[], painted: string[] | undefined, index: number) {
        const line = painted?.length === lines.length ? unsafeHTML(painted[index]) : lines[index]
        return html`<span class="t">${line}\n</span>`
    }

    private renderRow(row: DiffRow, old: string[], now: string[]) {
        const sign = row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ' '
        return html`<div class="l ${row.kind}">${this.number(row.before, 'before')}${this.number(row.after, 'after')}<span class="s">${sign}</span>${
            row.kind === 'removed' ? this.text(old, this.beforeHtml, row.before!) : this.text(now, this.codeHtml, row.after!)}</div>`
    }

    private renderDiff(now: string[]) {
        const old = linesOf(this.previous ?? '')
        return foldRows(diffRows(old, now)).map((group, at) => group.folded && !this.unfolded.has(at)
            ? html`<button class="fold" type="button" @click="${() => { this.unfolded = new Set([...this.unfolded, at]) }}">${
                chromeTextf('codeUnchanged', { count: String(group.rows.length) })}</button>`
            : group.rows.map(row => this.renderRow(row, old, now)))
    }

    render() {
        const now = linesOf(this.code ?? '')
        const copy = html`<button class="copy" type="button" @click="${() => void this.copy()}">${
            this.copied ? chromeText('copied') : chromeText('copy')}</button>`
        return html`
            <figure>
                ${this.fileName ? html`<figcaption><span>${this.fileName}</span>${copy}</figcaption>` : copy}
                <pre tabindex="0" role="region" aria-label="${this.fileName || chromeText('codeBlock')}"><code>${
                    this.previous != null ? this.renderDiff(now)
                        : now.map((_, index) => html`<div class="l">${this.number(index)}${this.text(now, this.codeHtml, index)}</div>`)
                }</code></pre>
            </figure>`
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
        :is(button, pre):focus-visible { outline: 2px solid var(--mateu-code-number); outline-offset: -2px; }
        pre { margin: 0; padding-block: .75rem; overflow: auto; min-height: 0; tab-size: 4; font: .8125rem/1.6 ui-monospace, Menlo, Consolas, monospace; direction: ltr; text-align: left; }
        code { display: block; width: max-content; min-width: 100%; font: inherit; }
        .l { display: flex; }
        .l.added { background: var(--mateu-code-added); }
        .l.removed { background: var(--mateu-code-removed); }
        .n {
            flex: none; box-sizing: border-box; min-width: 3.25rem; padding: 0 .75rem 0 .5rem; text-align: right;
            color: var(--mateu-code-muted); background: none; border: 0; user-select: none;
        }
        .n::before { content: attr(data-n); }
        button.n:hover { color: var(--mateu-code-number); text-decoration: underline; }
        .s { flex: none; width: 1.25rem; text-align: center; white-space: pre; color: var(--mateu-code-muted); user-select: none; }
        .t { flex: 1; padding-inline: 1rem; white-space: pre; }
        :is(.n, .s) + .t { padding-inline-start: .25rem; }
        :host([wrapLines]) code { width: auto; }
        :host([wrapLines]) .t { white-space: pre-wrap; overflow-wrap: anywhere; min-width: 0; }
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
