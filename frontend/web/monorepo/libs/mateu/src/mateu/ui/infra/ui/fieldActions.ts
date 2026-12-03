import type FieldAction from '@mateu/shared/apiClients/dtos/componentmetadata/FieldAction.ts'

/**
 * A form field's own action buttons (`@FieldAction`, wire `FormFieldDto.fieldActions`).
 *
 * A press is an ORDINARY action request of the view that owns the field — the view advertises the
 * ids among its actions, so the enclosing `mateu-component` claims it — carrying `_fieldId` and
 * `_value` (what the field holds in the browser right now, typed or not yet sent). The request's
 * origin is completed by actionOrigin.ts: the control is the button (`data-action-id`), the field
 * is `_fieldId`.
 */

export interface FieldActionRequest {
    actionId: string
    parameters: { _fieldId: string, _value: unknown, _language?: string }
}

/** The actions a field declares that can be drawn: an id and something to show (label or icon). */
export function fieldActionsOf(field: { fieldActions?: FieldAction[] | null } | null | undefined): FieldAction[] {
    const declared = field?.fieldActions
    if (!Array.isArray(declared)) return []
    return declared.filter(a => !!a && typeof a.actionId === 'string' && a.actionId.trim() !== ''
        && (!!a.label?.trim() || !!a.icon?.trim()))
}

/** The `action-requested` detail a press sends. `_language` only for a multilingual field. */
export function fieldActionRequest(action: FieldAction, fieldId: string, value: unknown,
                                   language?: string): FieldActionRequest {
    const parameters: FieldActionRequest['parameters'] = { _fieldId: fieldId, _value: value === undefined ? null : value }
    if (language) parameters._language = language
    return { actionId: action.actionId, parameters }
}

/** What a button shows as its accessible name: the label, else the action id. */
export function fieldActionName(action: FieldAction): string {
    return action.label?.trim() || action.actionId
}
