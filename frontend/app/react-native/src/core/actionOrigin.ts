/**
 * Where an action request came from — the request's `origin` (RunActionRqDto.origin), read on the
 * server as `httpRequest.actionOrigin()`: how it was set off, the control that fired it and the
 * field it belongs to. Informative only (client data, never an authorisation input). The web
 * client's twin is libs/mateu `infra/ui/actionOrigin.ts`.
 */
export type ActionTriggerKind = 'click' | 'shortcut' | 'trigger' | 'event' | 'agent' | 'system';

export interface ActionOrigin {
  kind: ActionTriggerKind;
  controlId?: string;
  fieldId?: string;
}

/**
 * The origin a controller run tells when its caller did not say: a silent run is a trigger's (an
 * OnLoad, OnValueChange, AutoSave, a poll), anything else a press on the screen.
 */
export function defaultOrigin(origin: ActionOrigin | undefined, silent: boolean): ActionOrigin {
  if (origin?.kind) return cleanOrigin(origin);
  return { kind: silent ? 'trigger' : 'click' };
}

/** The origin without blank members (they are not sent). */
export function cleanOrigin(origin: ActionOrigin): ActionOrigin {
  const out: ActionOrigin = { kind: origin.kind };
  if (origin.controlId && origin.controlId.trim()) out.controlId = origin.controlId.trim();
  if (origin.fieldId && origin.fieldId.trim()) out.fieldId = origin.fieldId.trim();
  return out;
}
