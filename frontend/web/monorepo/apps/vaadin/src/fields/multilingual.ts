import { html, TemplateResult } from 'lit'
import { requireElement } from '@infra/ui/lazyElements.ts'
import type { FieldLabel, FieldValue } from './fieldEvents'
import type { MateuField } from './mateu-field'

/**
 * `@Multilingual` (stereotype `multilingual`): the shared mateu-multilingual-field inside a
 * vaadin-custom-field (label + helper like any field). Read-only too — the element draws its own
 * read-only form (one text, or every language under "show all").
 */
export function renderMultilingualField(host: MateuField, value: FieldValue, label: FieldLabel, labelText: string): TemplateResult {
    if (!host.field) return html``
    requireElement('mateu-multilingual-field')
    return html`
        <vaadin-custom-field
                id="${host.field.fieldId}"
                label="${label}"
                .helperText="${host.helperText()}"
                ?required="${!!host.field.required && !host.field.readOnly}"
                data-colspan="${host.field.colspan}"
                style="width: 100%;"
        >
            <mateu-multilingual-field .fieldId="${host.field.fieldId}" .label="${labelText}" .value="${value}"
                    .fieldAttributes="${host.field.attributes}" ?readOnly="${!!host.field.readOnly}"
                    ?required="${!!host.field.required}"></mateu-multilingual-field>
        </vaadin-custom-field>
    `
}
