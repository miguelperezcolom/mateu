import { customElement, property, state } from 'lit/decorators.js'
import { css, html, LitElement, nothing, TemplateResult } from 'lit'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import {
    initialLanguage, isWritten, languageName, mergeTranslations, multilingualConfigOf, preferredText,
    snapshotOf, textsOf, translateParameters, translationTargets, translationsOf, withText,
    type MultilingualConfig, type Texts,
} from '@infra/ui/multilingual.ts'

/** How long a translation may take before the field gives up waiting (the request has its own ceiling). */
const TRANSLATION_PATIENCE_MS = 60_000

const uiLocale = (): string | undefined =>
    (typeof document !== 'undefined' && document.documentElement.lang) || undefined

/**
 * A text written in several languages (`@Multilingual`, EXPERIMENTAL) — ONE field: a language
 * switch (the UI's language first when the field has it), a "show all languages" view, and —
 * while the server offers it (`translateActionId`) — a Translate action and an "auto" switch that
 * fills the empty or machine-filled languages after the user writes one. The value is an object,
 * language → text, committed through the standard `value-changed`. A translation is asked with an
 * ordinary `action-requested` (callback only: the answer is the translations, nothing re-renders)
 * and merged here, so what the user typed meanwhile is never overwritten.
 *
 * DS-neutral (Lumo vars with fallbacks), shared by the Vaadin builds; `currentLanguage` tells a
 * `@FieldAction` which language the user is looking at.
 */
@customElement('mateu-multilingual-field')
export class MateuMultilingualField extends LitElement {

    @property() fieldId = ''

    /** The field's label, for the inputs' accessible names. */
    @property() label = ''

    @property({ attribute: false }) value: unknown

    /** The field's wire attributes (languages, multiline, autoTranslate, translatable, translateActionId). */
    @property({ attribute: false }) fieldAttributes: unknown

    @property({ type: Boolean }) readOnly = false

    @property({ type: Boolean }) required = false

    @property({ type: Boolean }) invalid = false

    @state() private language: string | undefined

    @state() private showAll = false

    /** The languages the machine filled (and nobody has edited since). Client-side only. */
    @state() private machine: Set<string> = new Set()

    /** The "auto" switch; undefined = as the field declares. */
    @state() private auto: boolean | undefined

    @state() private translating = false

    @state() private failed = false

    private patience: ReturnType<typeof setTimeout> | undefined

    private config(): MultilingualConfig {
        return multilingualConfigOf(this.fieldAttributes)
    }

    private texts(): Texts {
        return textsOf(this.value)
    }

    /** The language on screen (a `@FieldAction` is told it). */
    get currentLanguage(): string {
        const languages = this.config().languages
        return this.language && languages.includes(this.language) ? this.language : initialLanguage(languages, uiLocale())
    }

    private get autoOn(): boolean {
        return this.auto ?? this.config().autoTranslate
    }

    private get canTranslate(): boolean {
        const c = this.config()
        return !this.readOnly && !!c.translateActionId && c.translatable && c.languages.length > 1
    }

    private emit(texts: Texts) {
        this.value = texts
        this.dispatchEvent(new CustomEvent('value-changed', {
            detail: { value: texts, fieldId: this.fieldId },
            bubbles: true,
            composed: true,
        }))
    }

    private typed(language: string, text: string) {
        if (this.machine.has(language)) {
            const marks = new Set(this.machine)
            marks.delete(language)
            this.machine = marks
        }
        this.emit(withText(this.texts(), language, text))
    }

    /** After a language is committed (change / blur): the auto switch fills the others. */
    private committed(language: string) {
        if (this.autoOn && this.canTranslate && !this.machine.has(language)) this.requestTranslation(language, false)
    }

    /** Asks for the translations of `source` into the open languages (all others when explicit). */
    requestTranslation(source: string = this.currentLanguage, explicit = true) {
        const config = this.config()
        const texts = this.texts()
        const text = texts[source]
        if (!this.canTranslate || !isWritten(text) || this.translating) return
        const targets = translationTargets(config, source, texts, this.machine, explicit)
        if (!targets.length) return
        const asked = snapshotOf(texts, targets)
        this.translating = true
        this.failed = false
        clearTimeout(this.patience)
        this.patience = setTimeout(() => { this.translating = false }, TRANSLATION_PATIENCE_MS)
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: {
                actionId: config.translateActionId,
                parameters: translateParameters(text, source, targets),
                callback: (answer: unknown) => this.translated(answer, asked),
                callbackonly: true,
            },
            bubbles: true,
            composed: true,
        }))
    }

    private translated(answer: unknown, asked: Texts) {
        clearTimeout(this.patience)
        this.translating = false
        const translations = translationsOf(answer)
        if (!Object.keys(translations).length) {
            this.failed = true
            return
        }
        const merged = mergeTranslations(this.texts(), this.machine, translations, asked)
        this.machine = merged.machine
        if (merged.changed) this.emit(merged.texts)
    }

    disconnectedCallback() {
        clearTimeout(this.patience)
        super.disconnectedCallback()
    }

    private inputOf(language: string, texts: Texts): TemplateResult {
        const config = this.config()
        const name = languageName(language, uiLocale())
        const accessibleName = this.label ? `${this.label} (${name})` : name
        const requiredHere = this.required && language === config.languages[0]
        const invalidHere = this.invalid && requiredHere
        const onInput = (e: Event) => this.typed(language, (e.target as HTMLInputElement).value)
        const onChange = () => this.committed(language)
        return config.multiline
            ? html`<textarea class="input" rows="3" lang="${language}" .value="${texts[language] ?? ''}"
                    aria-label="${accessibleName}" placeholder="${chromeText('multilingualMissing')}"
                    aria-required="${requiredHere ? 'true' : nothing}" aria-invalid="${invalidHere ? 'true' : nothing}"
                    @input=${onInput} @change=${onChange}></textarea>`
            : html`<input class="input" type="text" lang="${language}" .value="${texts[language] ?? ''}"
                    aria-label="${accessibleName}" placeholder="${chromeText('multilingualMissing')}"
                    aria-required="${requiredHere ? 'true' : nothing}" aria-invalid="${invalidHere ? 'true' : nothing}"
                    @input=${onInput} @change=${onChange}>`
    }

    private machineMark(language: string) {
        return this.machine.has(language)
            ? html`<span class="machine" title="${chromeText('multilingualMachine')}">auto</span>` // i18n-ok (a short mark; the title names it)
            : nothing
    }

    private renderSwitch(languages: string[], texts: Texts, current: string) {
        return html`<div class="langs" role="tablist" aria-label="${chromeText('multilingualLanguage')}">
            ${languages.map(language => html`<button type="button" role="tab" class="lang"
                    aria-selected="${language === current ? 'true' : 'false'}"
                    data-written="${isWritten(texts[language]) ? 'true' : 'false'}"
                    title="${languageName(language, uiLocale())}"
                    @click=${() => { this.language = language }}>${language.toUpperCase()}${this.machine.has(language) ? '*' : ''}</button>`)}
        </div>`
    }

    private renderReadOnly(languages: string[], texts: Texts, current: string) {
        if (this.showAll) {
            return html`<dl class="all">${languages.map(language => html`
                <dt>${languageName(language, uiLocale())}</dt>
                <dd lang="${language}">${texts[language] || html`<span class="missing">${chromeText('multilingualMissing')}</span>`}</dd>`)}</dl>`
        }
        const text = isWritten(texts[current]) ? texts[current] : preferredText(texts, current)
        return html`<div class="text" lang="${current}">${text}</div>`
    }

    render() {
        const config = this.config()
        const languages = config.languages
        const texts = this.texts()
        const current = this.currentLanguage
        const several = languages.length > 1
        const bar = several || this.canTranslate ? html`<div class="bar">
            ${several && !this.showAll ? this.renderSwitch(languages, texts, current) : nothing}
            ${several ? html`<button type="button" class="link" aria-pressed="${this.showAll ? 'true' : 'false'}"
                    @click=${() => { this.showAll = !this.showAll }}>${chromeText(this.showAll ? 'multilingualShowOne' : 'multilingualShowAll')}</button>` : nothing}
            ${this.canTranslate ? html`
                <button type="button" class="button" ?disabled=${this.translating || !isWritten(texts[current])}
                        aria-busy="${this.translating ? 'true' : nothing}"
                        title="${chromeTextf('multilingualTranslateFrom', { language: languageName(current, uiLocale()) })}"
                        @click=${() => this.requestTranslation(current, true)}>${chromeText(this.translating ? 'multilingualTranslating' : 'multilingualTranslate')}</button>
                <label class="auto"><input type="checkbox" .checked=${this.autoOn}
                        @change=${(e: Event) => { this.auto = (e.target as HTMLInputElement).checked }}>${chromeText('multilingualAuto')}</label>`
                : nothing}
        </div>` : nothing
        const failed = this.failed ? html`<div class="error" role="alert">${chromeText('multilingualTranslateFailed')}</div>` : nothing
        if (this.readOnly) return html`${bar}${this.renderReadOnly(languages, texts, current)}`
        const body = this.showAll
            ? html`<div class="all">${languages.map(language => html`<div class="row">
                    <span class="name">${languageName(language, uiLocale())}${this.machineMark(language)}</span>
                    ${this.inputOf(language, texts)}</div>`)}</div>`
            : html`<div class="row single">${this.inputOf(current, texts)}${this.machineMark(current)}</div>`
        return html`${bar}${body}${failed}`
    }

    static styles = css`
        :host { display: block; }
        .bar {
            display: flex; align-items: center; flex-wrap: wrap;
            gap: var(--lumo-space-s, 0.5rem); margin-bottom: var(--lumo-space-xs, 0.25rem);
            font-size: var(--lumo-font-size-s, 0.875rem);
        }
        .langs { display: inline-flex; gap: 2px; }
        .lang {
            font: inherit; font-size: var(--lumo-font-size-xs, 0.75rem); font-weight: 600;
            min-width: 2.25rem; min-height: 1.75rem; padding: 0 0.5rem; cursor: pointer;
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6));
            background: var(--lumo-contrast-5pct, rgba(0, 0, 0, 0.04));
            border: 1px solid transparent; border-radius: var(--lumo-border-radius-m, 0.25rem);
        }
        .lang[data-written='false'] { font-style: italic; opacity: 0.75; }
        .lang[aria-selected='true'] {
            color: var(--lumo-primary-text-color, rgb(0, 100, 200));
            background: var(--lumo-primary-color-10pct, rgba(0, 100, 200, 0.1));
            border-color: var(--lumo-primary-color-50pct, rgba(0, 100, 200, 0.5));
        }
        .link, .button {
            font: inherit; cursor: pointer; border: none; border-radius: var(--lumo-border-radius-m, 0.25rem);
            min-height: 1.75rem; padding: 0 0.5rem;
        }
        .link { background: none; color: var(--lumo-primary-text-color, rgb(0, 100, 200)); }
        .button { background: var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.06)); color: var(--lumo-body-text-color, #1a1a1a); }
        .button[disabled] { opacity: 0.5; cursor: default; }
        .auto { display: inline-flex; align-items: center; gap: 0.25rem; color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6)); }
        .row { display: flex; align-items: center; gap: var(--lumo-space-s, 0.5rem); }
        .all { display: flex; flex-direction: column; gap: var(--lumo-space-xs, 0.25rem); margin: 0; }
        .all .row { align-items: flex-start; }
        .name {
            flex: 0 0 7rem; padding-top: 0.45rem; font-size: var(--lumo-font-size-s, 0.875rem);
            color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6));
        }
        .input {
            flex: 1 1 auto; min-width: 0; box-sizing: border-box; width: 100%;
            font: inherit; font-size: var(--lumo-font-size-m, 1rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            background: var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.06));
            border: 1px solid transparent; border-radius: var(--lumo-border-radius-m, 0.25rem);
            padding: 0.4rem 0.6rem; min-height: var(--lumo-size-m, 2.25rem);
        }
        textarea.input { resize: vertical; }
        .input:focus { outline: none; border-color: var(--lumo-primary-color-50pct, rgba(0, 100, 200, 0.5)); }
        .input[aria-invalid='true'] { background: var(--lumo-error-color-10pct, rgba(179, 49, 31, 0.1)); }
        .input::placeholder { color: var(--lumo-tertiary-text-color, rgba(0, 0, 0, 0.45)); font-style: italic; }
        .machine {
            font-size: var(--lumo-font-size-xxs, 0.6875rem); text-transform: uppercase; letter-spacing: 0.04em;
            color: var(--lumo-primary-text-color, rgb(0, 100, 200));
            background: var(--lumo-primary-color-10pct, rgba(0, 100, 200, 0.1));
            border-radius: var(--lumo-border-radius-s, 0.125rem); padding: 0 0.3rem; margin-left: 0.3rem;
        }
        dt { font-size: var(--lumo-font-size-s, 0.875rem); color: var(--lumo-secondary-text-color, rgba(0, 0, 0, 0.6)); }
        dd { margin: 0 0 var(--lumo-space-xs, 0.25rem) 0; white-space: pre-wrap; }
        .text { white-space: pre-wrap; }
        .missing { font-style: italic; color: var(--lumo-tertiary-text-color, rgba(0, 0, 0, 0.45)); }
        .error { color: var(--lumo-error-text-color, rgb(179, 49, 31)); font-size: var(--lumo-font-size-s, 0.875rem); margin-top: 0.25rem; }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-multilingual-field': MateuMultilingualField
    }
}
