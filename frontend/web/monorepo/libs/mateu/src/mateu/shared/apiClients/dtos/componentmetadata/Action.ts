import ConfirmationTexts from "./ConfirmationTexts";
import RestActionDto from "./RestActionDto.ts";
import UICommand from "../UICommand.ts";

export default interface Action {

    id: string
    validationRequired: boolean
    confirmationRequired: boolean
    rowsSelectedRequired: boolean
    confirmationTexts: ConfirmationTexts
    modalStyle: string
    modalTitle: string
    customEvent: {
        name: string,
        detail: unknown
    }
    href: string
    runOnEnter: boolean
    onSuccess: string[]
    onError: string[]
    background: boolean
    js: string
    sse: boolean
    fieldsToValidate: string
    bubble: boolean
    shortcut: string
    /** Per-action request ceiling in ms; 0/absent uses the client default. */
    timeoutMillis: number
    /** Declared safe to re-send: the client may retry it by itself on a transient failure. */
    idempotent: boolean
    /** What the pressed button says while the action runs (`@Action(busyLabel)`), beside its
     *  spinner; absent keeps the button's own label (busyButton.ts). */
    busyLabel?: string | null
    /** @RestAction: call an arbitrary REST endpoint CLIENT-SIDE instead of dispatching to the
     *  Mateu server (fetch + toast + optional state merge). Absent for normal actions. */
    restAction?: RestActionDto | undefined
    /** A declared client-side flow (coherence-plan #3): the wire commands this action runs WITHOUT
     *  a server round-trip. Lowered from the fluent Action.steps on the server — every v0 verb is
     *  one existing command — so mateu-component applies them with its own command applier. Absent
     *  for a normal server-dispatched action. */
    commands?: UICommand[] | undefined
}
