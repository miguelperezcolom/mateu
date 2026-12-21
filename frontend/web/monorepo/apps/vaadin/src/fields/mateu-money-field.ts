import { css, html, LitElement, nothing, PropertyValues } from "lit";
import '@vaadin/horizontal-layout'
import '@vaadin/vertical-layout'
import '@vaadin/form-layout'
import '@vaadin/app-layout'
import '@vaadin/app-layout/vaadin-drawer-toggle'
import '@vaadin/tabs'
import '@vaadin/tabs/vaadin-tab'
import '@vaadin/text-field'
import '@vaadin/integer-field'
import "@vaadin/menu-bar"
import "@vaadin/grid"
import "@vaadin/card"
import { customElement, property, state } from 'lit/decorators.js';
import {Amount} from "@mateu/shared/apiClients/dtos/Amount.ts";
import { formatMoneyNumber, moneyEditText, parseMoneyText, uiLocale } from '@infra/ui/moneyFormat.ts'
import { ComponentState, ComponentData } from "@infra/ui/renderers/types"


/**
 * An amount of money being edited: the plain number while it has the focus, the formatted amount
 * (thousands separator, two decimals — moneyFormat's rule) once focus leaves. A text input, because
 * a numeric one cannot hold a grouped number.
 */
@customElement('mateu-money-field')
export class MateuMoneyField extends LitElement {

    @property()
    fieldId?: string

    @property()
    label?: string

    @property()
    state?: ComponentState

    @property()
    data?: ComponentData

    /**
     * An Amount — or a plain number (a YAML `initialValue: 250`, a Java BigDecimal declared
     * @Stereotype(money)): shown as the amount in the default currency and committed back as a
     * plain number, which is what the server holds.
     */
    @property()
    value?: Amount | number | string

    @property()
    autoFocus?: boolean

    @property()
    required?: boolean

    @property()
    colspan?: string

    /** `@Disabled` / `@DisabledUnless`: the amount and its currency cannot be changed. */
    @property({ type: Boolean, reflect: true })
    disabled = false

    @property()
    helperText?: string

    /** The currency an EMPTY amount starts in (the field's declared `currency`); EUR when unset. */
    @property()
    defaultCurrency?: string

    /**
     * The field is a NUMBER on the server (@Stereotype(money) on a BigDecimal, a double…): it has no
     * currency to pick, and emptied it is unset, not zero.
     */
    @property({ type: Boolean })
    numeric = false

    @property()
    placeholder?: string

    /** Spans several columns of its form: the input fills them. */
    @property({ type: Boolean, reflect: true })
    wide = false

    /** The server's validation result (mateu-field hands it to the control that owns these two). */
    @property({ type: Boolean })
    invalid = false

    @property()
    errorMessage = ''

    @state()
    private editing = false

    /** What is being typed ("12.", "0,"): the committed number alone would eat the mark. */
    @state()
    private draft = ''

    private get empty(): Amount {
        return { value: 0, currency: this.defaultCurrency || 'EUR', locale: 'es-ES' } as Amount
    }

    /** The value as an Amount (a plain number is an amount in the default currency). */
    private get amount(): Amount | undefined {
        const v = this.value
        if (v === null || v === undefined || v === '') return undefined
        if (typeof v === 'object') return v
        const n = typeof v === 'number' ? v : parseFloat(String(v))
        return Number.isNaN(n) ? undefined : { ...this.empty, value: n }
    }

    /** It was given a plain number: it answers with a plain number. */
    private get plain(): boolean {
        return typeof this.value === 'number' || typeof this.value === 'string'
    }

    private commit = (amount: Amount) => {
        if (this.plain) {
            this.value = amount.value
            this.dispatchEvent(new CustomEvent('value-changed', {
                detail: { value: amount.value, fieldId: this.fieldId }
            }))
            return
        }
        this.value = amount
        this.dispatchEvent(new CustomEvent('value-changed', {
            detail: {
                value: { ...amount },
                fieldId: this.fieldId
            }
        }))
    }

    currencyChanged = (e: CustomEvent) => {
        const current = this.amount ?? this.empty
        if (!e.detail.value || e.detail.value === current.currency) return
        this.commit({ ...current, currency: e.detail.value })
    }

    /** The locale the amount is written in: an Amount's own, else the UI's. */
    private get writtenIn(): string {
        return (typeof this.value === 'object' && this.value?.locale) || uiLocale()
    }

    willUpdate(changed: PropertyValues) {
        // changed from elsewhere (an action, a reload) while it is being edited: the draft gives way
        if (this.editing && changed.has('value')
            && (parseMoneyText(this.draft, this.writtenIn) ?? 0) !== (this.amount?.value ?? 0)) {
            this.draft = moneyEditText(this.amount?.value, this.writtenIn)
        }
    }

    private startEditing = (e: Event) => {
        // the currency picker takes the focus inside the same field: the amount is not being edited
        if (this.editing || (e.target as HTMLElement).localName !== 'input') return
        this.draft = moneyEditText(this.amount?.value, this.writtenIn)
        this.editing = true
        // The plain number goes in NOW, not on the next render: a value changed later drops the
        // selection, and typing then appended to the old figure.
        const input = e.target as HTMLInputElement
        const pressed = this.pressed
        this.pressed = false
        if (input.value === this.draft) return
        input.value = this.draft
        // Reached with the keyboard (or by a script): all of it is selected, as a browser does on Tab.
        // A click puts the caret where it lands.
        if (!pressed) input.select()
    }

    /** A pointer is going down on the field: the focus that follows is a click's. */
    private pressed = false

    private stopEditing = () => { this.editing = false; this.pressed = false }

    typed = (e: Event) => {
        const text = (e.target as HTMLInputElement).value
        this.draft = text
        this.editing = true
        const typed = parseMoneyText(text, this.writtenIn)
        // "-", "." … on the way to a number: nothing to commit yet
        if (typed === null && text.trim() !== '') return
        if (this.numeric) {
            if (typed === (this.amount?.value ?? null)) return
            this.value = typed ?? undefined
            this.dispatchEvent(new CustomEvent('value-changed', {
                detail: { value: typed, fieldId: this.fieldId }
            }))
            return
        }
        const current = this.amount ?? this.empty
        // An EMPTIED amount used to be dropped here, because '' is falsy: the field showed nothing
        // while the state kept the previous figure, so what the user saw and what would be saved
        // disagreed silently — and clearing an amount is exactly what someone does when it turns
        // out not to apply. An Amount holds a primitive on the server, so cleared means zero, and
        // committing it is what makes the field say what will be stored.
        const amount = typed ?? 0
        if (amount === current.value) return
        this.commit({ ...current, value: amount })
    }

    focus(options?: FocusOptions) {
        this.renderRoot.querySelector<HTMLElement>('vaadin-text-field')?.focus(options)
    }

    /** Euro and US Dollar, plus the amount's or the declared currency when it is another one. */
    private currencies(): { label: string, value: string }[] {
        const items = [{ label: 'Euro', value: 'EUR' }, { label: 'US Dollar', value: 'USD' }]
        for (const code of [this.amount?.currency, this.defaultCurrency]) {
            if (code && !items.some((i) => i.value === code)) items.push({ label: code, value: code })
        }
        return items
    }

    render() {
        const value = this.amount?.value
        const shown = this.editing ? this.draft
            : value === undefined ? '' : formatMoneyNumber(Number(value), this.writtenIn)
        return html`
            <vaadin-text-field
                    id="${this.fieldId}"
                    label="${this.label ?? nothing}"
                    inputmode="decimal"
                    autocomplete="off"
                    allowed-char-pattern="[\\d.,\\-\\s'’]"
                    placeholder="${this.placeholder ?? nothing}"
                    @pointerdown="${(e: Event) => { this.pressed = (e.target as HTMLElement).localName === 'input' }}"
                    @focusin="${this.startEditing}"
                    @focusout="${this.stopEditing}"
                    @input="${this.typed}"
                    .value="${shown}"
                    .helperText="${this.helperText}"
                    .errorMessage="${this.errorMessage}"
                    .invalid="${this.invalid}"
                    .manualValidation="${true}"
                    ?autofocus="${this.autofocus}"
                    ?required="${this.required || nothing}"
                    ?disabled="${this.disabled}"
                    theme="align-right"
            >${this.numeric
                ? (this.defaultCurrency ? html`<span slot="suffix">${this.defaultCurrency}</span>` : nothing)
                : html`<div slot="prefix"><vaadin-select
                    item-label-path="label"
                    item-value-path="value"
                    .items="${this.currencies()}"
                    ?disabled="${this.disabled}"
                    @value-changed="${this.currencyChanged}"
                    .value="${this.amount?.currency ?? this.empty.currency}"
                    style="max-width: 100px;"
                    theme="small"
            ></vaadin-select></div>`}</vaadin-text-field>
       `
    }

    static styles = css`
        :host([wide]) vaadin-text-field {
            width: 100%;
        }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-money-field': MateuMoneyField
    }
}


