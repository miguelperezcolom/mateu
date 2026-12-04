import { html, nothing, TemplateResult } from 'lit'
import { fieldActionName, fieldActionRequest, fieldActionsOf } from '@infra/ui/fieldActions.ts'
import type FormField from '@mateu/shared/apiClients/dtos/componentmetadata/FormField.ts'
import type FieldAction from '@mateu/shared/apiClients/dtos/componentmetadata/FieldAction.ts'

/**
 * The field's own action buttons (`@FieldAction`), drawn after its control on the same row: one
 * tertiary vaadin-button each — the icon when there is one (the label is then its accessible name
 * and tooltip), else the label as text. A press dispatches the standard `action-requested` FROM
 * THE BUTTON (so the busy state lands on it and the origin names it through `data-action-id`),
 * with `_fieldId` and the value the field holds right now; the owning mateu-component claims it
 * because the view advertises the id. Read-only fields get them too (a «Copy», a «Review»).
 *
 * `marginTop` aligns the buttons on the control's input row (measured by mateu-field, like the
 * nav link); before it is measured it approximates the label height. Only Lumo tokens and
 * vaadin-button theme variants, which the Aura bridge maps.
 */
export function renderFieldActionButtons(field: FormField | undefined,
                                         currentValue: () => unknown,
                                         marginTop: string | null,
                                         currentLanguage?: () => string | undefined): TemplateResult | typeof nothing {
    const actions = fieldActionsOf(field)
    if (!field || actions.length === 0) return nothing
    const press = (action: FieldAction) => (e: Event) => {
        e.stopPropagation()
        const detail = fieldActionRequest(action, field.fieldId, currentValue(), currentLanguage?.())
        ;(e.currentTarget as HTMLElement).dispatchEvent(new CustomEvent('action-requested', {
            detail, bubbles: true, composed: true,
        }))
    }
    const top = marginTop ?? 'calc(var(--lumo-font-size-s) * 1.6)'
    return html`<div data-field-actions
            role="group"
            aria-label="${field.label ? String(field.label) : field.fieldId}"
            style="display: flex; align-items: center; gap: var(--lumo-space-xs); align-self: flex-start; flex: none; margin-top: ${top};"
    >${actions.map(action => {
        const name = fieldActionName(action)
        const icon = action.icon?.trim()
        return icon
            ? html`<vaadin-button theme="tertiary icon" data-action-id="${action.actionId}"
                    aria-label="${name}" title="${name}" @click=${press(action)}
                ><vaadin-icon icon="${icon}"></vaadin-icon></vaadin-button>`
            : html`<vaadin-button theme="tertiary" data-action-id="${action.actionId}"
                    @click=${press(action)}>${name}</vaadin-button>`
    })}</div>`
}
