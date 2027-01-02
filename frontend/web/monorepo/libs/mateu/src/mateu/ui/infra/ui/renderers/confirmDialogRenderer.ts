import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import ConfirmDialog from "@mateu/shared/apiClients/dtos/componentmetadata/ConfirmDialog";
import { html, LitElement, nothing } from "lit";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { interpolateAndEvaluate, interpolateFields } from "@infra/ui/interpolation.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { declineText } from '@infra/ui/confirmationTexts.ts'

/*
 * Design-system-neutral ConfirmDialog — a native modal (backdrop + card) with confirm/reject/cancel
 * buttons wired to their action ids (no `@vaadin`). The Vaadin adapter overrides it with
 * vaadin-confirm-dialog. NOTE: this native version wires confirmActionId/rejectActionId/cancelActionId
 * — the old vaadin-confirm-dialog path never dispatched them.
 */
// Answered once: the dialog is dismissed (a ConfirmDialog an action RETURNS has no openedCondition
// to turn false), and its ids were named by the server in an answer to the enclosing component —
// which may not advertise them (see mateu-component's `serverNamed`).
const dismissed = new WeakSet<object>()
const dispatchAction = (target: EventTarget | null, actionId: string | undefined, metadata: object,
                        container: LitElement) => {
    dismissed.add(metadata)
    container.requestUpdate()
    if (!target || !actionId) return
    ;(target as Element).dispatchEvent(new CustomEvent('action-requested', {
        detail: { actionId, serverNamed: true }, bubbles: true, composed: true,
    }))
}

const BTN = 'font:inherit; font-weight:500; cursor:pointer; padding:.45rem 1rem; border-radius:var(--lumo-border-radius-m,6px);'
const SECONDARY = `${BTN} background:var(--lumo-contrast-5pct,rgba(0,0,0,.04)); color:var(--lumo-body-text-color,#161513); border:1px solid var(--lumo-contrast-20pct,rgba(0,0,0,.16));`
const PRIMARY = `${BTN} background:var(--lumo-primary-color,#3b5bdb); color:var(--lumo-primary-contrast-color,#fff); border:1px solid transparent;`

export const renderConfirmDialog = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    // its texts may name the page's state; the wire object stays the one remembered as answered
    const wire = component.metadata as ConfirmDialog
    const metadata = interpolateFields(wire, ['header', 'confirmText', 'rejectText'], state, data,
        { appState: appState ?? {}, appData: appData ?? {} })
    // no condition = open: a ConfirmDialog returned by an action is shown as soon as it arrives
    let opened = !metadata.openedCondition;
    if (metadata.openedCondition) {
        try {
            opened = interpolateAndEvaluate(metadata.openedCondition, state, data, appState, appData) as boolean
        } catch (e) {
            console.error('when evaluating ' + metadata.openedCondition + ' :' + e + ', where data is ' + data
                + ' and state is ' + state)
        }
    }
    // answered: closed until the server sends this dialog again (a new metadata object)
    if (dismissed.has(wire)) opened = false
    if (!opened) {
        return html``
    }
    return html`
        <div class="mateu-confirm-dialog ${component.cssClasses ?? ''}"
             style="position:fixed; inset:0; z-index:1000; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.4); ${component.style ?? ''}"
             slot="${component.slot ?? nothing}">
            <div style="background:var(--lumo-base-color,#fff); color:var(--lumo-body-text-color,#161513); border-radius:var(--lumo-border-radius-l,12px); box-shadow:var(--lumo-box-shadow-l,0 8px 24px rgba(0,0,0,.2)); width:100%; max-width:min(90vw,32rem); padding:1.5rem; box-sizing:border-box;">
                ${metadata.header ? html`<h3 style="margin:0 0 .75rem; font-size:1.15rem;">${metadata.header}</h3>` : nothing}
                <div>${component.children?.map(child => renderComponent(container, child, baseUrl, state, data, appState, appData))}</div>
                <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1.25rem;">
                    ${metadata.canCancel ? html`<button style="${SECONDARY}" @click="${(e: Event) => dispatchAction(e.currentTarget, metadata.cancelActionId, wire, container)}">${metadata.rejectText && !metadata.canReject ? metadata.rejectText : declineText([metadata.header, metadata.confirmText])}</button>` : nothing}
                    ${metadata.canReject ? html`<button style="${SECONDARY}" @click="${(e: Event) => dispatchAction(e.currentTarget, metadata.rejectActionId, wire, container)}">${metadata.rejectText || chromeText('no')}</button>` : nothing}
                    <button style="${PRIMARY}" @click="${(e: Event) => dispatchAction(e.currentTarget, metadata.confirmActionId, wire, container)}">${metadata.confirmText || chromeText('ok')}</button>
                </div>
            </div>
        </div>
    `
}
