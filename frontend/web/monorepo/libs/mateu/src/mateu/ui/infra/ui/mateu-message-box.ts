import { css, html, LitElement, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { notify } from '@application/Notifier.ts'
import { underPublicBase } from '@infra/http/publicBase.ts'

interface Attached { name: string, id?: string }

/**
 * Where a message is written: a box that grows with the text, Enter sends and Shift+Enter starts a line.
 * Files are picked, dropped or pasted (`attachments`), go to `/upload` like a file field's and travel with
 * the message. While `busy` its button stops the answer instead. What is being written is this element's
 * own: an answer that redraws the page does not take it away.
 * Its actions run without the page's waiting veil: an answer is read, and stopped, while it is written.
 */
@customElement('mateu-message-box')
export class MateuMessageBox extends LitElement {

    @property() actionId?: string
    @property() stopActionId?: string
    @property() placeholder?: string
    /** What the page puts in the box (a question to ask again). Each new text it says replaces what was written. */
    @property() written?: string
    @property({ type: Boolean }) attachments = false
    @property({ type: Boolean }) busy = false

    @state() private text = ''
    @state() private files: Attached[] = []
    @state() private dropping = false

    @query('textarea') private area?: HTMLTextAreaElement
    @query('input[type=file]') private picker?: HTMLInputElement

    private get uploading() { return this.files.some(file => file.id === undefined) }
    private get sendable() { return !this.busy && !this.uploading && (this.text.trim() !== '' || this.files.length > 0) }

    private run(actionId: string, parameters: Record<string, unknown>) {
        this.dispatchEvent(new CustomEvent('action-requested', { detail: { actionId, parameters, background: true }, bubbles: true, composed: true }))
    }

    private send() {
        if (!this.actionId || !this.sendable) return
        this.run(this.actionId, { message: this.text, ...(this.attachments ? { files: this.files.map(({ id, name }) => ({ id, name })) } : {}) })
        this.text = ''
        this.files = []
        this.dispatchEvent(new CustomEvent('message-sent', { bubbles: true }))
    }

    private async attach(files: Iterable<File>) {
        for (const file of files) {
            const entry: Attached = { name: file.name }
            this.files = [...this.files, entry]
            const body = new FormData()
            body.append('file', file, file.name)
            const id = await fetch(underPublicBase('/upload'), { method: 'POST', body })
                .then(answer => answer.ok ? answer.text() : undefined, () => undefined)
            if (id === undefined) notify({ text: `${file.name}: ${chromeText('uploadFailed')}`, variant: 'error' }, this)
            this.files = this.files.flatMap(each => each !== entry ? [each] : id === undefined ? [] : [{ ...entry, id }])
        }
    }

    private onKey = (e: KeyboardEvent) => {
        // an Enter that accepts a word of an input method is not a send
        if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
        e.preventDefault()
        this.send()
    }

    private onPaste = (e: ClipboardEvent) => {
        const files = Array.from(e.clipboardData?.files ?? [])
        if (!this.attachments || !files.length) return
        e.preventDefault()
        void this.attach(files)
    }

    private onDrag = (e: DragEvent) => {
        if (!this.attachments || !e.dataTransfer?.types.includes('Files')) return
        e.preventDefault()
        this.dropping = e.type === 'dragover'
        if (e.type === 'drop') void this.attach(Array.from(e.dataTransfer.files))
    }

    willUpdate(changed: Map<string, unknown>) {
        if (changed.has('written') && this.written) this.text = this.written
    }

    updated(changed: Map<string, unknown>) {
        const area = this.area
        if (area && changed.get('written') !== this.written && changed.has('written') && this.written) area.focus()
        if (!area) return
        area.style.height = 'auto'
        area.style.height = `${area.scrollHeight}px`
    }

    focus() { this.area?.focus() }

    render() {
        const name = this.placeholder || chromeText('boxMessage')
        return html`
            <div class="box" ?data-dropping="${this.dropping}" @dragover="${this.onDrag}" @dragleave="${this.onDrag}" @drop="${this.onDrag}">
                ${this.files.length ? html`<ul>${this.files.map(file => html`
                    <li ?data-waiting="${file.id === undefined}"><span>${file.name}</span>
                        <button type="button" aria-label="${chromeText('remove')} ${file.name}"
                                @click="${() => { this.files = this.files.filter(each => each !== file) }}">✕</button></li>`)}</ul>` : nothing}
                <div class="line">
                    ${this.attachments ? html`
                        <button type="button" class="attach" aria-label="${chromeText('attachFiles')}" title="${chromeText('attachFiles')}"
                                @click="${() => this.picker?.click()}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
                        <input type="file" multiple hidden @change="${(e: Event) => {
                            const input = e.currentTarget as HTMLInputElement
                            void this.attach(Array.from(input.files ?? []))
                            input.value = ''
                        }}">` : nothing}
                    <textarea rows="1" aria-label="${name}" placeholder="${name}" .value="${this.text}"
                              @input="${(e: Event) => { this.text = (e.currentTarget as HTMLTextAreaElement).value }}"
                              @keydown="${this.onKey}" @paste="${this.onPaste}"></textarea>
                    ${this.busy && this.stopActionId
                        ? html`<button type="button" class="go" aria-label="${chromeText('boxStop')}" title="${chromeText('boxStop')}"
                                       @click="${() => this.run(this.stopActionId!, {})}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/></svg></button>`
                        : html`<button type="button" class="go" aria-label="${chromeText('send')}" title="${chromeText('send')}" ?disabled="${!this.sendable}"
                                       @click="${() => this.send()}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>`}
                </div>
            </div>`
    }

    static styles = css`
        :host { display: block; min-width: 0; }
        .box {
            border: 1px solid var(--lumo-contrast-30pct, color-mix(in srgb, currentColor 35%, transparent)); border-radius: 1rem;
            background: var(--lumo-base-color, Canvas); padding: .375rem; box-sizing: border-box;
        }
        .box:focus-within { border-color: var(--lumo-primary-color, #1a73e8); box-shadow: 0 0 0 1px var(--lumo-primary-color, #1a73e8); }
        .box[data-dropping] { border-style: dashed; background: var(--lumo-primary-color-10pct, color-mix(in srgb, currentColor 6%, transparent)); }
        .line { display: flex; align-items: flex-end; gap: .25rem; }
        textarea {
            flex: 1; min-width: 0; max-height: 12rem; box-sizing: border-box; resize: none; border: 0; outline: 0; background: none;
            font: inherit; line-height: 1.5; color: inherit; padding: .5rem;
        }
        textarea::placeholder { color: var(--lumo-secondary-text-color, GrayText); opacity: 1; }
        button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; }
        button:focus-visible { outline: 2px solid var(--lumo-primary-color, #1a73e8); outline-offset: 2px; }
        svg { width: 1.25rem; height: 1.25rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; display: block; }
        .attach, .go { flex: none; width: 2.5rem; height: 2.5rem; border-radius: 50%; display: grid; place-items: center; padding: 0; }
        .attach:hover { background: var(--lumo-contrast-5pct, color-mix(in srgb, currentColor 6%, transparent)); }
        .go { background: var(--lumo-primary-color, #1a73e8); color: var(--lumo-primary-contrast-color, #fff); }
        .go[disabled] { cursor: default; background: var(--lumo-contrast-10pct, color-mix(in srgb, currentColor 12%, transparent)); color: var(--lumo-secondary-text-color, GrayText); }
        ul { display: flex; flex-wrap: wrap; gap: .375rem; list-style: none; margin: 0; padding: .25rem .25rem .375rem; }
        li { display: flex; align-items: center; gap: .25rem; max-width: 100%; border-radius: .5rem; padding: .25rem .25rem .25rem .625rem; font-size: .875em; background: var(--lumo-contrast-5pct, color-mix(in srgb, currentColor 7%, transparent)); }
        li span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        li[data-waiting] { opacity: .6; }
        li button { width: 1.5rem; height: 1.5rem; border-radius: 50%; padding: 0; }
        @media (pointer: coarse) { li button { width: 2.75rem; height: 2.75rem; } .attach, .go { width: 2.75rem; height: 2.75rem; } }
    `
}
