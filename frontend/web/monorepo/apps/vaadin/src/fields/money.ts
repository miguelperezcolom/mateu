import { fieldAttribute } from '@components/mateu-file-upload.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { html, nothing, TemplateResult } from 'lit'
import { getThemeForBadgetType, toStatus } from '@infra/ui/renderers/columnRenderers/statusColumnRenderer.ts'
import { formatMoney, optionLabels } from './fieldDisplay'
import type { FieldLabel, FieldValue } from './fieldEvents'
import type { MateuField } from './mateu-field'
import type { ValueChangedDetail } from './fieldEvents'

/** dataType money, status and range. */

/** A number declared money (@Stereotype(money) on a BigDecimal, a double, an int…). */
export const isNumberDeclaredMoney = (field?: { dataType?: string, stereotype?: string }): boolean =>
    field?.stereotype === 'money' && (field.dataType === 'number' || field.dataType === 'integer')

export function renderMoneyField(host: MateuField, _fieldId: string, value: FieldValue, label: FieldLabel, _labelText: string): TemplateResult {
    if (!host.field) return html``
        if (host.field.readOnly) {
            const formatted = formatMoney(value)
            return html`<vaadin-custom-field
                    id="${host.field.fieldId}"
                    label="${label}"
                    .helperText="${host.helperText()}"
                    data-colspan="${host.field.colspan}"
            ><div style="width: 186px; text-align: right;">${formatted}</div></vaadin-custom-field>`
        }
        // the currency an EMPTY amount starts in: the field's declared `currency` attribute, else
        // EUR — Redwood's rule (an Amount's own currency, else the declared one, else EUR)
        const declared = fieldAttribute(host.field.attributes, 'currency')
        return html`<mateu-money-field
                    id="${host.field.fieldId}"
                    label="${label}"
                    @value-changed="${host.valueChanged}"
                    .value="${value}"
                    .source="${host.field}"
                    .defaultCurrency="${declared ? String(declared).toUpperCase() : undefined}"
                    .helperText="${host.helperText()}"
                    ?numeric="${isNumberDeclaredMoney(host.field)}"
                    ?wide="${(host.field.colspan ?? 1) > 1}"
                    .placeholder="${host.field.placeholder}"
                    ?autofocus="${host.field.wantsFocus}"
                    ?required="${host.field.required || nothing}"
                    ?disabled="${host.field.disabled}"
                    data-colspan="${host.field.colspan}"
        ></mateu-money-field>`
}

export function renderStatusField(host: MateuField, _fieldId: string, value: FieldValue, label: FieldLabel, _labelText: string): TemplateResult {
    if (!host.field) return html``
        // a Status {type, message}, or the plain word a REST source answers (AVAILABLE): its tone by
        // the word, its label the option's when the field has options, else the humanised constant
        const status = toStatus(value, host.field.tones, optionLabels(host.field.options))
        return html`
            <vaadin-custom-field
                    id="${host.field.fieldId}"
                    label="${label}"
                    required="${host.field.required || nothing}"
                    .helperText="${host.helperText()}"
                    data-colspan="${host.field.colspan}"
            >
                ${status?html`<span theme="badge pill ${getThemeForBadgetType(status.type)}">${status.message}</span>`:html``}                    
            </vaadin-custom-field>
        `
}

export function renderRangeField(host: MateuField, _fieldId: string, value: FieldValue, label: FieldLabel, _labelText: string): TemplateResult {
    if (!host.field) return html``
        const range = value as {
            from: number
            to: number
        }
        return html`
            <vaadin-custom-field
                    id="${host.field.fieldId}"
                    label="${label}"
                    .helperText="${host.helperText()}"
                    data-colspan="${host.field.colspan}"
            ><mateu-range-slider start-value="${range?.from??0}" end-value="${range?.to??0}" 
                               min="${host.field.sliderMin??0}" 
                               max="${(host.field.sliderMax)??10}"
                               step="${host.field.step || nothing}"
                               from-label="${chromeText('rangeFrom')}"
                               to-label="${chromeText('rangeTo')}"
                               @change="${(e: Event) => {
                                   const values = e.target as unknown as {
                                       startValue: number
                                       endValue: number
                                   }
                                   host.dispatchEvent(new CustomEvent<ValueChangedDetail>('value-changed', {
                                       detail: {
                                           value: {
                                               from: values.startValue,
                                               to: values.endValue
                                           },
                                           fieldId: host.field!.fieldId
                                       },
                                       bubbles: true,
                                       composed: true
                                   }))
                               }}"
                               style="min-width: 10rem;"
            ></mateu-range-slider></vaadin-custom-field>
        `
}
