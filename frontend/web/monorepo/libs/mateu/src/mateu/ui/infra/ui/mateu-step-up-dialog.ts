import { css, html, LitElement, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { FocusTrap, trapFocus } from '@infra/a11y/focusTrap.ts'
import { announce } from '@infra/a11y/announcer.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { setStepUpAsker, type StepUpChallenge } from '@infra/http/stepUp.ts'

/**
 * The step-up dialog: "Confirm it's you" with ONE field — a one-time code, a password or a text,
 * as the server's provider asks — and Confirm / Cancel. It only collects what the user types; the
 * server checks it and issues the proof (stepUp.ts).
 *
 * Accessible: role="dialog" + aria-modal, labelled and described; focus goes to the field and is
 * trapped; Escape cancels; a wrong answer is announced and shown under the field (aria-invalid).
 */
@customElement('mateu-step-up-dialog')
export class MateuStepUpDialog extends LitElement {

    @property({ attribute: false }) challenge: StepUpChallenge | undefined
    @property() error = ''
    @state() private value = ''

    private resolve: ((value: string | null) => void) | undefined
    private trap: FocusTrap | undefined

    /** Shows the dialog and resolves with what the user typed, or null when they cancel. */
    ask(challenge: StepUpChallenge, error?: string): Promise<string | null> {
        this.challenge = challenge
        this.error = error ?? ''
        this.value = ''
        if (error) announce(error, { politeness: 'assertive' })
        return new Promise(resolve => { this.resolve = resolve })
    }

    private finish(value: string | null) {
        const resolve = this.resolve
        this.resolve = undefined
        this.challenge = undefined
        this.trap?.release()
        this.trap = undefined
        resolve?.(value)
    }

    private onKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && this.challenge) {
            e.preventDefault()
            e.stopPropagation()
            this.finish(null)
        }
    }

    connectedCallback() {
        super.connectedCallback()
        document.addEventListener('keydown', this.onKeydown, true)
    }

    disconnectedCallback() {
        document.removeEventListener('keydown', this.onKeydown, true)
        this.finish(null)
        super.disconnectedCallback()
    }

    updated() {
        const dialog = this.renderRoot.querySelector('[role="dialog"]') as HTMLElement | null
        if (this.challenge && dialog && !this.trap) {
            this.trap = trapFocus(dialog, { initialFocus: () => this.renderRoot.querySelector('input') as HTMLElement | null })
        }
    }

    private submit(e: Event) {
        e.preventDefault()
        const typed = this.value.trim()
        if (!typed) return
        this.finish(typed)
    }

    private promptText(): string {
        const c = this.challenge
        if (c?.prompt) return c.prompt
        if (c?.input === 'password') return chromeText('stepUpPasswordPrompt')
        if (c?.input === 'text') return chromeText('stepUpTextPrompt')
        return chromeText('stepUpCodePrompt')
    }

    render() {
        const c = this.challenge
        if (!c) return nothing
        const password = c.input === 'password'
        const code = c.input === 'code'
        return html`
            <div class="backdrop"></div>
            <form class="dialog" role="dialog" aria-modal="true" aria-labelledby="su-title" aria-describedby="su-prompt"
                  @submit="${(e: Event) => this.submit(e)}">
                <h2 id="su-title">${chromeText('stepUpTitle')}</h2>
                <p id="su-prompt">${this.promptText()}</p>
                <input
                    name="response"
                    aria-labelledby="su-prompt"
                    aria-invalid="${this.error ? 'true' : 'false'}"
                    aria-describedby="${this.error ? 'su-error' : nothing}"
                    type="${password ? 'password' : 'text'}"
                    inputmode="${code ? 'numeric' : nothing}"
                    autocomplete="${password ? 'current-password' : code ? 'one-time-code' : 'off'}"
                    maxlength="1024"
                    .value="${this.value}"
                    @input="${(e: Event) => { this.value = (e.target as HTMLInputElement).value }}">
                ${this.error ? html`<p id="su-error" class="error">${this.error}</p>` : nothing}
                <div class="buttons">
                    <button class="cancel" type="button" @click="${() => this.finish(null)}">${chromeText('stepUpCancel')}</button>
                    <button class="confirm" type="submit" ?disabled="${!this.value.trim()}">${chromeText('stepUpConfirm')}</button>
                </div>
            </form>`
    }

    static styles = css`
        .backdrop { position: fixed; inset: 0; z-index: 2100; background: var(--lumo-shade-50pct, rgba(0, 0, 0, 0.45)); }
        .dialog {
            position: fixed; z-index: 2101; top: 25vh; left: 50%; transform: translateX(-50%);
            width: min(26rem, calc(100vw - 2rem)); box-sizing: border-box; margin: 0;
            padding: var(--lumo-space-l, 1.5rem); border-radius: var(--lumo-border-radius-l, 10px);
            background: var(--lumo-base-color, Canvas); color: var(--lumo-body-text-color, CanvasText);
            box-shadow: var(--lumo-box-shadow-xl, 0 12px 40px rgba(0, 0, 0, 0.3));
        }
        h2 { margin: 0 0 var(--lumo-space-s, 0.5rem); font-size: var(--lumo-font-size-xl, 1.375rem); }
        p { margin: 0 0 var(--lumo-space-s, 0.5rem); }
        input { font: inherit; width: 100%; box-sizing: border-box; padding: var(--lumo-space-s, 0.5rem);
            border-radius: var(--lumo-border-radius-m, 6px); border: 1px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, 0.3));
            background: var(--lumo-contrast-5pct, transparent); color: inherit; letter-spacing: 0.05em; }
        input[aria-invalid="true"] { border-color: var(--lumo-error-color, #c62828); }
        .error { color: var(--lumo-error-text-color, #c62828); margin-top: var(--lumo-space-xs, 0.25rem); }
        .buttons { display: flex; justify-content: flex-end; gap: var(--lumo-space-s, 0.5rem); margin-top: var(--lumo-space-m, 1rem); }
        button { font: inherit; cursor: pointer; padding: var(--lumo-space-xs, 0.25rem) var(--lumo-space-m, 1rem);
            border-radius: var(--lumo-border-radius-m, 6px); }
        button[disabled] { cursor: default; opacity: 0.5; }
        .cancel { background: none; border: 1px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, 0.3)); color: inherit; }
        .confirm { border: 0; background: var(--lumo-primary-color, Highlight); color: var(--lumo-primary-contrast-color, HighlightText); }
        button:focus-visible, input:focus-visible { outline: 2px solid var(--lumo-primary-color, Highlight); outline-offset: 2px; }
    `
}

/** The page's asker: one dialog, created on first use. */
let dialog: MateuStepUpDialog | null = null
setStepUpAsker((challenge, error) => {
    if (!dialog || !dialog.isConnected) {
        dialog = document.createElement('mateu-step-up-dialog') as MateuStepUpDialog
        document.body.appendChild(dialog)
    }
    return dialog.ask(challenge, error)
})

declare global {
    interface HTMLElementTagNameMap {
        'mateu-step-up-dialog': MateuStepUpDialog
    }
}
