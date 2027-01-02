import { html, nothing, TemplateResult } from 'lit'
import { ifDefined } from 'lit/directives/if-defined.js'
import type FormField from '@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts'
import type { FieldLabel, FieldValue } from './fieldEvents'
import type { MateuField } from './mateu-field'
import { asSelectValues, pickedOptionsOf, selectValuesChanged, sourcedOptions } from './string/select'

const disabledLists = new WeakMap<object, FormField>()

type GridColumnNode = { metadata?: { id?: string, editable?: boolean, columns?: GridColumnNode[] } }

const readColumns = (columns: GridColumnNode[] | undefined): GridColumnNode[] => (columns ?? [])
    // (the row buttons the server adds to an editable list: edit, remove)
    .filter((c) => !c.metadata?.id?.startsWith('_'))
    .map((c) => ({ ...c, metadata: { ...c.metadata, editable: false, ...(c.metadata?.columns ? { columns: readColumns(c.metadata.columns) } : {}) } }))

/** A list a rule disables is shown to be read: no cell, row button or "+" to change it with. */
interface Picked { value?: unknown, label?: string }

/** The picked options plus the values that are none of them: what was typed (`allowCustomValue`), in the value's order. */
const customCache = new WeakMap<unknown[], { known: Picked[], items: Picked[] }>()
export const withCustomValues = (known: Picked[] | undefined, value: unknown): Picked[] => {
    if (!Array.isArray(value) || value.length === 0) return known ?? []
    const picked = known ?? []
    // the same array for the same value and picks: a new one would be a new selection, and answered as such
    const cached = customCache.get(value)
    if (cached && cached.known.length === picked.length && cached.known.every((each, i) => each === picked[i])) return cached.items
    const items = value.map(each => picked.find(option => String(option.value) === String(each)) ?? { value: each, label: String(each) })
    customCache.set(value, { known: picked, items })
    return items
}

/** A text typed and confirmed is one more element of the value. */
const customValueSet = (e: CustomEvent) => {
    const combo = e.target as HTMLElement & { selectedItems: { value: unknown, label: string }[] }
    const text = String(e.detail ?? '').trim()
    if (!text || combo.selectedItems.some(each => String(each.value) === text)) return
    combo.selectedItems = [...combo.selectedItems, { value: text, label: text }]
}

export const listFieldOf = (field: FormField): FormField => {
    if (!field.disabled || field.readOnly) return field
    let copy = disabledLists.get(field)
    if (!copy) {
        copy = { ...field, readOnly: true, columns: readColumns(field.columns as GridColumnNode[]) } as FormField
        disabledLists.set(field, copy)
    }
    return copy
}

/** dataType array: multi-selects, checkbox groups, grids, list boxes. */

export function renderArrayField(host: MateuField, _fieldId: string, value: FieldValue, label: FieldLabel, _labelText: string): TemplateResult {
    if (!host.field) return html``
        if (host.field?.stereotype == 'choice') {
            return html`
                <vaadin-custom-field
                        id="${host.field.fieldId}"
                        label="${label}"
                        .helperText="${host.helperText()}"
                        required="${host.field.required || nothing}"
                        data-colspan="${host.field.colspan}"
                >
                    <mateu-choice
                            .field="${host.field.optionsSource ? { ...host.field, options: sourcedOptions(host) } : host.field}"
                            .value="${value}"
                            .state="${host.state}"
                            .data="${host.data}"
                            .appState="${host.appState}"
                            .appdata="${host.appData}"
                    ></mateu-choice>
                    
                </vaadin-custom-field>
                `
        }
        if (host.field?.stereotype == 'grid') {
            return html`
                <vaadin-custom-field
                        label="${label}"
                        .helperText="${host.helperText()}"
                        data-colspan="${host.field.colspan}"
                        style="width: 100%;"
                >
                <mateu-grid
                        id="${host.field.fieldId}"
                    .field="${listFieldOf(host.field)}"
                    .state="${host.state}"
                    .data="${host.data}"
                        .appState="${host.appState}"
                        .appdata="${host.appData}"
                        data-colspan="${host.field.colspan}"
                ></mateu-grid>
                </vaadin-custom-field>
`
        }
        if (host.field?.stereotype == 'listBox') {
            if (host.field?.remoteCoordinates || host.field?.optionsSource) {
                // options the server sends (remote coordinates) or a REST source fetched here: both
                // land in data[id].content, which selectedIndexes / listItemsSelected read
                if (host.field.optionsSource) sourcedOptions(host)
                else host.requestRemoteOptions(host.field.remoteCoordinates!.action)

                return html`
                    <vaadin-custom-field
                            label="${label}"
                            .helperText="${host.helperText()}"
                            data-colspan="${host.field.colspan}"
                    >
                <vaadin-list-box ?disabled="${host.field.disabled}" multiple
                                 .selectedValues="${ifDefined(host.selectedIndexes(value))}"
                                 @selected-values-changed="${host.listItemsSelected}"
                        id="${host.field.fieldId}"
                        ?autofocus="${host.field.wantsFocus}"
                >
                    ${host.data[host.id]?.content?.map((option: any) => html`
                        <vaadin-item>${option.label}</vaadin-item>
                    `)}
                </vaadin-list-box>
                    </vaadin-custom-field>
                `
            }
            return html`
                <vaadin-custom-field
                        id="${host.field.fieldId}"
                        label="${label}"
                        .helperText="${host.helperText()}"
                        data-colspan="${host.field.colspan}"
                >
                <vaadin-list-box ?disabled="${host.field.disabled}" multiple
                                 .selectedValues="${ifDefined(host.selectedIndexes(value))}"
                                 @selected-values-changed="${host.listItemsSelected}"
                                 ?autofocus="${host.field.wantsFocus}"
                                 data-colspan="${host.field.colspan}"
                >
                    ${(host.field.optionsSource ? sourcedOptions(host) : host.field.options)?.map(option => html`
                        <vaadin-item>${option.label}</vaadin-item>
                    `)}
                </vaadin-list-box>
                </vaadin-custom-field>
            `
        }
        if (host.field?.stereotype == 'combobox') {
            const custom = !!host.field.allowCustomValue
            if (host.field?.remoteCoordinates) {
                const coords = host.field.remoteCoordinates;

                const dataProvider = host.remoteComboDataProvider(coords.action)

                return html`
                    <vaadin-multi-select-combo-box ?disabled="${host.field.disabled}"
                            placeholder="${host.field?.placeholder ?? nothing}"
                        label="${label}"
                        item-label-path="label"
                        item-id-path="value"
                        item-value-path="value"
                        .dataProvider="${dataProvider}"
                        .helperText="${host.helperText()}"
                        .selectedItems="${custom ? withCustomValues(host.selectedItems(value), value) : host.selectedItems(value)}"
                        ?allow-custom-value="${custom}"
                        @custom-value-set="${customValueSet}"
                        ?autofocus="${host.field.wantsFocus}"
                        ?required="${host.field.required || nothing}"
                        @selected-items-changed="${host.multiComboBoxValueChanged}"
                        data-colspan="${host.field.colspan}"
                        style="${host.field.style}"
                        auto-expand-horizontally
                        auto-expand-vertically
                        xselected-items-on-top
                ></vaadin-multi-select-combo-box>
                `
            }
            // inline options, or a REST source's (it used to be read by the select only)
            const options = host.field.optionsSource ? sourcedOptions(host) : host.field.options
            return html`
                <vaadin-multi-select-combo-box ?disabled="${host.field.disabled}"
                        placeholder="${host.field?.placeholder ?? nothing}"
                        label="${label}"
                        item-label-path="label"
                        item-value-path="value"
                        .items="${options}"
                        .helperText="${host.helperText()}"
                        .selectedItems="${custom ? withCustomValues(pickedOptionsOf(options, value), value) : pickedOptionsOf(options, value)}"
                        ?allow-custom-value="${custom}"
                        @custom-value-set="${customValueSet}"
                        ?autofocus="${host.field.wantsFocus}"
                        ?required="${host.field.required || nothing}"
                        @selected-items-changed="${host.multiComboBoxValueChanged}"
                        data-colspan="${host.field.colspan}"
                        style="${host.field.style}"
                        auto-expand-horizontally
                        auto-expand-vertically
                        xselected-items-on-top
                ></vaadin-multi-select-combo-box>
                `
        }

        if (host.field?.remoteCoordinates) {
            const coords = host.field.remoteCoordinates;
            host.requestRemoteOptions(coords.action)

            return html`
                <vaadin-checkbox-group ?disabled="${host.field.disabled}"
                    id="${host.field.fieldId}"
                    label="${label}"
                    theme="vertical"
                    @value-changed="${host.valueChanged}"
                    .helperText="${host.helperText()}"
                    ?autofocus="${host.field.wantsFocus}"
                    ?required="${host.field.required || nothing}"
                    data-colspan="${host.field.colspan}"
                    .value="${value}"
                    class="mateu-checkbox-group-${host.field.optionsColumns > 1?'multi-column':''}"
            >
                    ${host.data[host.id]?.content?.map((option: any) => html`
                        <vaadin-checkbox
                                value="${option.value}"
                                label="${option.label}"
                        ></vaadin-checkbox>
                    `
                    )}
            </vaadin-checkbox-group>
                `
        }
        // a multiSelect (and any array field with options): inline, or a REST source's — and the
        // values as strings, since a checkbox's value is one (an id list [5, 11] checked nothing)
        const options = host.field.optionsSource ? sourcedOptions(host) : host.field.options
        return html `
            <vaadin-checkbox-group ?disabled="${host.field.disabled}"
                    id="${host.field.fieldId}"
                    label="${label}"
                    @value-changed="${selectValuesChanged(host, options)}"
                    theme="vertical"
                    .helperText="${host.helperText()}"
                    ?autofocus="${host.field.wantsFocus}"
                    ?required="${host.field.required || nothing}"
                    data-colspan="${host.field.colspan}"
                    class="mateu-checkbox-group-${host.field.optionsColumns > 1?'multi-column':''}"
                    .value="${asSelectValues(value)}"
            >
                    ${options?.map(option => html`
                    <vaadin-checkbox 
                            value="${option.value}" 
                            label="${option.label}"
                    ></vaadin-checkbox>
                    `)}
            </vaadin-checkbox-group>
        `
}
