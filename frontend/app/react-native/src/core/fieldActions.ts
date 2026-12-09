/**
 * A form field's own action buttons (`FormFieldDto.fieldActions`, the server's `@FieldAction`):
 * one small button per action, drawn after the field's input. Pressing one is an ordinary action
 * request — the action's id, with `_fieldId` (the field) and `_value` (what the field holds on
 * screen now) as parameters and a click origin naming the button and the field. Pure, so
 * `node --test` runs it; the React renderers (Primer/UI5/SLDS) use it through the `@rn` alias.
 */
import type { ActionOrigin } from './actionOrigin.ts';

/** One entry of the wire's `fieldActions`. */
export interface FieldAction {
  actionId: string;
  label?: string | null;
  icon?: string | null;
}

/** The request a press sends. */
export interface FieldActionRun {
  actionId: string;
  parameters: { _fieldId: string; _value: unknown; _language?: string };
  origin: ActionOrigin;
}

/** The field's actions worth drawing: an entry without an action id runs nothing, so none is drawn. */
export function fieldActionsOf(metadata: { fieldActions?: unknown } | null | undefined): FieldAction[] {
  const list = metadata?.fieldActions;
  if (!Array.isArray(list)) return [];
  const out: FieldAction[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const actionId = typeof e.actionId === 'string' ? e.actionId.trim() : '';
    if (!actionId) continue;
    const label = typeof e.label === 'string' && e.label.trim() ? e.label.trim() : null;
    const icon = typeof e.icon === 'string' && e.icon.trim() ? e.icon.trim() : null;
    out.push({ actionId, label, icon });
  }
  return out;
}

/** The button's text — the label, else the action id (the server always sends a label). */
export function fieldActionLabel(action: FieldAction): string {
  return action.label?.trim() || action.actionId;
}

/** The accessible name: the label, and the field it acts on ("Review, Description"). */
export function fieldActionAccessibleName(action: FieldAction, fieldLabel: string): string {
  const label = fieldActionLabel(action);
  const field = (fieldLabel ?? '').trim();
  return field ? `${label}, ${field}` : label;
}

/** The request a press on `action` sends for `fieldId`, whose value on screen is `value`
 *  (`language`: the one a multilingual field shows). */
export function fieldActionRun(action: FieldAction, fieldId: string, value: unknown, language?: string): FieldActionRun {
  return {
    actionId: action.actionId,
    parameters: { _fieldId: fieldId, _value: value === undefined ? null : value, ...(language ? { _language: language } : {}) },
    origin: { kind: 'click', controlId: action.actionId, fieldId },
  };
}
