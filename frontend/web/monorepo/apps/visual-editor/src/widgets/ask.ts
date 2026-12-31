import { css, html, render, type CSSResultGroup } from 'lit'

/**
 * The editor's own questions. `window.prompt` / `confirm` / `alert` do nothing inside a VS Code
 * webview (they are blocked: prompt answers null, confirm false), so every command that asked with
 * them was dead there. These draw the question inside the editor, the same in every host.
 */
export const askStyles: CSSResultGroup = css`
    .ask { position: fixed; inset: 0; z-index: 2000; display: flex; align-items: flex-start; justify-content: center; padding-top: 12vh;
           background: var(--ve-scrim, rgba(15, 23, 42, 0.35)); }
    .ask form { box-sizing: border-box; width: min(32rem, calc(100% - 2rem)); max-height: 76vh; overflow: auto; padding: 1rem; border-radius: 10px;
                background: var(--ve-base, #fff); color: var(--ve-text, #1f2937); border: 1px solid var(--ve-border, #e3e5e8);
                box-shadow: var(--ve-shadow-popup, 0 8px 30px rgba(0, 0, 0, .25)); font: 13px var(--ve-font, system-ui); }
    .ask .q { margin: 0 0 .75rem; line-height: 1.45; white-space: pre-line; }
    .ask label { display: block; margin: .5rem 0 .2rem; color: var(--ve-secondary, #6b7280); }
    .ask input, .ask textarea { box-sizing: border-box; width: 100%; padding: .4rem .5rem; font: inherit; color: inherit; background: var(--ve-base, #fff);
                                border: 1px solid var(--ve-input-border, #d7dade); border-radius: 6px; }
    .ask textarea { min-height: 9rem; font-family: ui-monospace, monospace; font-size: var(--ve-font-size-code, 12px); }
    .ask .wrong { margin-top: .5rem; color: var(--ve-error, #b00020); }
    .ask .do { display: flex; justify-content: flex-end; gap: .5rem; margin-top: 1rem; }
    .ask button { padding: .4rem .9rem; font: inherit; border-radius: 6px; cursor: pointer; color: inherit; background: var(--ve-base, #fff);
                  border: 1px solid var(--ve-input-border, #d7dade); }
    .ask button.ok { color: var(--ve-on-primary, #fff); background: var(--ve-primary, #2f6fde); border-color: transparent; }
`

export interface AskField {
    label: string
    value?: string
    placeholder?: string
    multiline?: boolean
}

export interface AskOptions {
    ok?: string
    /** Why these answers will not do, or undefined when they will. */
    check?: (values: string[]) => string | undefined
}

/** One or more texts, trimmed; undefined when the question is cancelled. */
export function askTexts(root: ParentNode & Node, question: string, fields: AskField[], options: AskOptions = {}): Promise<string[] | undefined> {
    return open(root, question, fields, options, true)
}

export async function askText(root: ParentNode & Node, question: string, field: AskField, options?: AskOptions): Promise<string | undefined> {
    return (await askTexts(root, question, [field], options))?.[0]
}

export async function askYes(root: ParentNode & Node, question: string, ok: string): Promise<boolean> {
    return !!(await open(root, question, [], { ok }, true))
}

function open(root: ParentNode & Node, question: string, fields: AskField[], options: AskOptions, canCancel: boolean): Promise<string[] | undefined> {
    root.querySelector('.ask-host')?.remove()
    const host = document.createElement('div')
    host.className = 'ask-host'
    root.appendChild(host)
    const before = (root as unknown as DocumentOrShadowRoot).activeElement as HTMLElement | null
    return new Promise((resolve) => {
        const close = (answer: string[] | undefined) => { host.remove(); before?.focus?.(); resolve(answer) }
        const values = () => [...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].map((f) => f.value.trim())
        const paint = (wrong?: string) => render(html`
            <div class="ask" role="dialog" aria-modal="true" aria-label=${question}
                @keydown=${(e: KeyboardEvent) => {
                    e.stopPropagation() // the editor's shortcuts (Delete, arrows, ⌘Z) are not for the question
                    if (e.key === 'Escape') close(undefined)
                    if (e.key === 'Tab') keepInside(e, host)
                }}>
                <form @submit=${(e: Event) => {
                    e.preventDefault()
                    const said = values()
                    const no = options.check?.(said)
                    if (no) paint(no)
                    else close(said)
                }}>
                    <p class="q">${question}</p>
                    ${fields.map((f, i) => html`<label for=${`ask-${i}`}>${f.label}</label>${f.multiline
                        ? html`<textarea id=${`ask-${i}`} placeholder=${f.placeholder ?? ''} .value=${f.value ?? ''}></textarea>`
                        : html`<input id=${`ask-${i}`} placeholder=${f.placeholder ?? ''} value=${f.value ?? ''}>`}`)}
                    ${wrong ? html`<div class="wrong" role="alert">${wrong}</div>` : ''}
                    <div class="do">
                        ${canCancel ? html`<button type="button" class="cancel" @click=${() => close(undefined)}>Cancel</button>` : ''}
                        <button type="submit" class="ok">${options.ok ?? 'OK'}</button>
                    </div>
                </form>
            </div>`, host)
        paint()
        const first = host.querySelector<HTMLInputElement>('input, textarea') ?? host.querySelector<HTMLElement>('.ok')
        first?.focus()
        if (first instanceof HTMLInputElement) first.select()
    })
}

/** Tab goes round the question's own controls. */
function keepInside(e: KeyboardEvent, host: HTMLElement) {
    const stops = [...host.querySelectorAll<HTMLElement>('input, textarea, button')]
    const at = (host.getRootNode() as unknown as DocumentOrShadowRoot).activeElement
    const next = e.shiftKey ? (at === stops[0] ? stops[stops.length - 1] : undefined) : (at === stops[stops.length - 1] ? stops[0] : undefined)
    if (next) { e.preventDefault(); next.focus() }
}
