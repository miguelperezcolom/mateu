import { css, html, LitElement, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { FocusTrap, trapFocus } from '@infra/a11y/focusTrap.ts'
import { announce } from '@infra/a11y/announcer.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import {
    groupedSecret, isSupervisorOverride, openStepUpPopup, setStepUpAsker, type StepUpAnswer, type StepUpChallenge,
    type StepUpPopup,
} from '@infra/http/stepUp.ts'

/**
 * The step-up dialog: "Confirm it's you" with ONE field — a one-time code, a password or a text,
 * as the server's provider asks — and Confirm / Cancel. A SUPERVISOR OVERRIDE (input
 * `credentials`) shows two labelled fields instead: the approver's user id and their PIN /
 * password. It only collects what is typed; the server checks it and issues the proof (stepUp.ts).
 *
 * Password managers: the override's fields belong to ANOTHER user than the one signed in, so the
 * user field is `autocomplete="off"` (not `username`) and the secret `one-time-code` (not
 * `current-password`) with the 1Password / LastPass ignore hints — the clerk's saved credentials
 * are neither offered nor saved over. Both are cleared on every ask; nothing is kept after.
 *
 * 3.4 verifiers:
 * - `digits` (a TOTP code): the code field — or the override's secret field — is a visible numeric
 *   one-time-code field (`inputmode="numeric"`, `pattern`, `maxlength` = digits), so phones show the
 *   keypad and offer the code from SMS / the authenticator.
 * - `enrolment` (no authenticator yet): above the code field, the QR code to scan, an
 *   `otpauth://` link (on a phone it opens the app) and the key in groups of 4 for typing it by
 *   hand. It is the challenge's, so it goes with it on close — nothing of it is kept.
 * - input `redirect` (confirm at the identity provider): no field, a Continue button that opens
 *   the IdP in a popup (stepUp.ts openStepUpPopup); the popup's callback answer is handed back as
 *   if it had been typed. A blocked popup is said in the dialog; closing the popup without an
 *   answer just leaves the dialog open (retry or cancel); cancelling closes the popup.
 *
 * Accessible: role="dialog" + aria-modal, labelled and described; focus goes to the field and is
 * trapped; Escape cancels; a wrong answer is announced and shown under the field (aria-invalid).
 */
@customElement('mateu-step-up-dialog')
export class MateuStepUpDialog extends LitElement {

    @property({ attribute: false }) challenge: StepUpChallenge | undefined
    @property() error = ''
    @state() private value = ''
    @state() private user = ''
    /** Input `redirect`: the popup is open, waiting for the IdP. */
    @state() private waiting = false

    private resolve: ((value: string | StepUpAnswer | null) => void) | undefined
    private trap: FocusTrap | undefined
    private popup: StepUpPopup | undefined

    /** Shows the dialog and resolves with what the user typed, or null when they cancel. */
    ask(challenge: StepUpChallenge, error?: string): Promise<string | StepUpAnswer | null> {
        this.challenge = challenge
        this.error = error ?? ''
        this.value = ''
        this.user = ''
        this.waiting = false
        if (error) announce(error, { politeness: 'assertive' })
        return new Promise(resolve => { this.resolve = resolve })
    }

    private finish(value: string | StepUpAnswer | null) {
        const resolve = this.resolve
        this.resolve = undefined
        this.challenge = undefined
        // what was typed is not kept once handed over (a PIN must not linger in the component)
        this.value = ''
        this.user = ''
        this.waiting = false
        // cancelling while the IdP's popup is open closes it too (its answer would go nowhere)
        this.popup?.close()
        this.popup = undefined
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
            // the field; a redirect has none: its Continue button
            this.trap = trapFocus(dialog, { initialFocus: () =>
                (this.renderRoot.querySelector('input') ?? this.renderRoot.querySelector('.confirm')) as HTMLElement | null })
        }
    }

    private submit(e: Event) {
        e.preventDefault()
        if (this.challenge?.input === 'redirect') {
            this.continueAtProvider()
            return
        }
        const typed = this.value.trim()
        if (!typed) return
        if (isSupervisorOverride(this.challenge)) {
            const user = this.user.trim()
            if (!user) return
            this.finish({ user, response: typed })
            return
        }
        this.finish(typed)
    }

    /**
     * Input `redirect`: open the IdP in a popup (we are inside the Continue click: a user gesture,
     * so the browser allows it) and wait for its callback's answer.
     */
    private continueAtProvider() {
        const url = this.challenge?.url
        if (!url || this.waiting) return
        const popup = openStepUpPopup(url)
        if (!popup) {
            this.error = chromeText('stepUpPopupBlocked')
            announce(this.error, { politeness: 'assertive' })
            return
        }
        this.error = ''
        this.popup = popup
        this.waiting = true
        void popup.result.then((response) => {
            if (this.popup !== popup) return // cancelled meanwhile, or another ask
            this.popup = undefined
            this.waiting = false
            // closed without an answer: stay, the user may retry or cancel
            if (response != null) this.finish(response)
        })
    }

    private ready(): boolean {
        if (this.challenge?.input === 'redirect') return !!this.challenge.url && !this.waiting
        return !!this.value.trim() && (!isSupervisorOverride(this.challenge) || !!this.user.trim())
    }

    private promptText(): string {
        const c = this.challenge
        if (c?.prompt) return c.prompt
        if (c?.input === 'password') return chromeText('stepUpPasswordPrompt')
        if (c?.input === 'text') return chromeText('stepUpTextPrompt')
        if (isSupervisorOverride(c)) return chromeText('stepUpCredentialsPrompt')
        if (c?.input === 'redirect') return chromeText('stepUpRedirectPrompt')
        if (c?.enrolment) return chromeText('stepUpEnrolPrompt')
        return chromeText('stepUpCodePrompt')
    }

    render() {
        const c = this.challenge
        if (!c) return nothing
        const password = c.input === 'password'
        const code = c.input === 'code'
        const override = isSupervisorOverride(c)
        if (override) return this.renderOverride()
        const redirect = c.input === 'redirect'
        const enrolment = c.enrolment
        // a fixed-length numeric code (TOTP): the numeric keypad, and no more characters than it has
        const digits = code ? c.digits : undefined
        return html`
            <div class="backdrop"></div>
            <form class="dialog ${enrolment ? 'tall' : ''}" role="dialog" aria-modal="true" aria-labelledby="su-title" aria-describedby="su-prompt"
                  @submit="${(e: Event) => this.submit(e)}">
                <h2 id="su-title">${chromeText(enrolment ? 'stepUpEnrolTitle' : 'stepUpTitle')}</h2>
                <p id="su-prompt">${this.promptText()}</p>
                ${enrolment ? this.renderEnrolment(enrolment) : nothing}
                ${redirect ? nothing : html`<input
                    name="response"
                    class="${digits ? 'code' : ''}"
                    aria-labelledby="su-prompt"
                    aria-invalid="${this.error ? 'true' : 'false'}"
                    aria-describedby="${this.error ? 'su-error' : nothing}"
                    type="${password ? 'password' : 'text'}"
                    inputmode="${code ? 'numeric' : nothing}"
                    pattern="${digits ? '[0-9]*' : nothing}"
                    autocomplete="${password ? 'current-password' : code ? 'one-time-code' : 'off'}"
                    maxlength="${digits ?? 1024}"
                    .value="${this.value}"
                    @input="${(e: Event) => { this.value = (e.target as HTMLInputElement).value }}">`}
                ${this.error ? html`<p id="su-error" class="error">${this.error}</p>` : nothing}
                <div class="buttons">
                    <button class="cancel" type="button" @click="${() => this.finish(null)}">${chromeText('stepUpCancel')}</button>
                    <button class="confirm" type="submit" ?disabled="${!this.ready()}">${chromeText(redirect ? 'stepUpRedirectButton' : 'stepUpConfirm')}</button>
                </div>
            </form>`
    }

    /**
     * Setting the authenticator up: the QR code, a link that opens the app (on a phone) and the
     * key in groups of 4 — selectable, read out as the plain key (groups would be read as words).
     */
    private renderEnrolment(enrolment: NonNullable<StepUpChallenge['enrolment']>) {
        return html`
            <div class="enrolment">
                <img class="qr" src="${enrolment.qr}" alt="${chromeText('stepUpEnrolQrAlt')}" width="180" height="180">
                <a class="open-app" href="${enrolment.uri}">${chromeText('stepUpEnrolOpenApp')}</a>
                <p class="manual">${chromeText('stepUpEnrolManual')}
                    <code class="secret" aria-label="${enrolment.secret}">${groupedSecret(enrolment.secret)}</code></p>
            </div>`
    }

    /** A supervisor override: the approver's user id and secret, each with its own label. */
    private renderOverride() {
        // the approver confirms with their authenticator's code (TOTP override) instead of a PIN:
        // a visible numeric one-time code — it is worthless once used, so nothing to mask
        const digits = this.challenge?.digits
        return html`
            <div class="backdrop"></div>
            <form class="dialog" role="dialog" aria-modal="true" aria-labelledby="su-title" aria-describedby="su-prompt"
                  autocomplete="off" @submit="${(e: Event) => this.submit(e)}">
                <h2 id="su-title">${chromeText('stepUpOverrideTitle')}</h2>
                <p id="su-prompt">${this.promptText()}</p>
                <label for="su-user">${chromeText('stepUpUserLabel')}</label>
                <input
                    id="su-user"
                    name="mateu-approver"
                    type="text"
                    autocomplete="off"
                    autocapitalize="none"
                    spellcheck="false"
                    data-1p-ignore
                    data-lpignore="true"
                    maxlength="256"
                    aria-invalid="${this.error ? 'true' : 'false'}"
                    aria-describedby="${this.error ? 'su-error' : nothing}"
                    .value="${this.user}"
                    @input="${(e: Event) => { this.user = (e.target as HTMLInputElement).value }}">
                <label for="su-secret">${chromeText('stepUpSecretLabel')}</label>
                <input
                    id="su-secret"
                    name="mateu-approver-secret"
                    class="${digits ? 'code' : ''}"
                    type="${digits ? 'text' : 'password'}"
                    inputmode="${digits ? 'numeric' : nothing}"
                    pattern="${digits ? '[0-9]*' : nothing}"
                    autocomplete="one-time-code"
                    data-1p-ignore
                    data-lpignore="true"
                    maxlength="${digits ?? 1024}"
                    aria-invalid="${this.error ? 'true' : 'false'}"
                    aria-describedby="${this.error ? 'su-error' : nothing}"
                    .value="${this.value}"
                    @input="${(e: Event) => { this.value = (e.target as HTMLInputElement).value }}">
                ${this.error ? html`<p id="su-error" class="error">${this.error}</p>` : nothing}
                <div class="buttons">
                    <button class="cancel" type="button" @click="${() => this.finish(null)}">${chromeText('stepUpCancel')}</button>
                    <button class="confirm" type="submit" ?disabled="${!this.ready()}">${chromeText('stepUpConfirm')}</button>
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
        label { display: block; margin: var(--lumo-space-s, 0.5rem) 0 var(--lumo-space-xs, 0.25rem); font-size: var(--lumo-font-size-s, 0.875rem); font-weight: 600; }
        input.code { letter-spacing: 0.3em; font-variant-numeric: tabular-nums; }
        .dialog.tall { top: 5vh; max-height: 90vh; overflow-y: auto; }
        .enrolment { display: flex; flex-direction: column; align-items: center; gap: var(--lumo-space-s, 0.5rem);
            margin: 0 0 var(--lumo-space-m, 1rem); }
        .qr { background: #fff; padding: var(--lumo-space-xs, 0.25rem); border-radius: var(--lumo-border-radius-m, 6px); }
        .open-app { color: var(--lumo-primary-text-color, LinkText); }
        .manual { text-align: center; font-size: var(--lumo-font-size-s, 0.875rem); }
        .secret { display: block; margin-top: var(--lumo-space-xs, 0.25rem); font-family: var(--lumo-font-family-monospace, ui-monospace, monospace);
            font-size: var(--lumo-font-size-m, 1rem); letter-spacing: 0.08em; user-select: all; word-break: break-word; }
        input[aria-invalid="true"] { border-color: var(--lumo-error-color, #c62828); }
        .error { color: var(--lumo-error-text-color, #c62828); margin-top: var(--lumo-space-xs, 0.25rem); }
        .buttons { display: flex; justify-content: flex-end; gap: var(--lumo-space-s, 0.5rem); margin-top: var(--lumo-space-m, 1rem); }
        button { font: inherit; cursor: pointer; padding: var(--lumo-space-xs, 0.25rem) var(--lumo-space-m, 1rem);
            border-radius: var(--lumo-border-radius-m, 6px); }
        button[disabled] { cursor: default; opacity: 0.5; }
        .cancel { background: none; border: 1px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, 0.3)); color: inherit; }
        .confirm { border: 0; background: var(--lumo-primary-color, Highlight); color: var(--lumo-primary-contrast-color, HighlightText); }
        button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--lumo-primary-color, Highlight); outline-offset: 2px; }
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
