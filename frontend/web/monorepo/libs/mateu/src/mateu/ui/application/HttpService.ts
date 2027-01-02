import { unconfirmedStepUpOf } from "@infra/http/stepUp.ts";
import { carrying, sentStates, type SentStates } from "@infra/ui/echo";
import { applyAcceptedEdits } from "@infra/ui/matrixAccepted";
import {AxiosMateuApiClient} from "@infra/http/AxiosMateuApiClient";
import { addReferencedRestSources } from "@infra/http/restSourceCatalogue.ts";
import {appData, appState, upstream} from "@domain/state";
import {runActionCommandHandler} from "@domain/commands/runAction/RunActionCommandHandler";
import {RunActionCommand} from "@domain/commands/runAction/RunActionCommand";
import UIIncrement from "@mateu/shared/apiClients/dtos/UIIncrement";
import {Service} from "@application/service.ts";
import {showServerMessage} from "@infra/notify/messageToast.ts";
import {addressed, applyGlobalCommand} from "@infra/progress/globalCommands.ts";
import {asRedirect} from "@infra/ui/redirectOfLoad.ts";
import {LitElement} from "lit";
import {nanoid} from "nanoid";
import {ComponentState} from "@infra/ui/renderers/types.ts";
import {RunActionOptions} from "@domain/MateuApiClient";
import {isStaleResponse} from "@infra/ui/staleViewGuard.ts";

export class HttpService implements Service {

    handleUIIncrement = (uiIncrement: UIIncrement | undefined, initiator: HTMLElement, callbackToken: string, sent?: SentStates) => {
        // first: the components about to render may fetch from the sources they name right away
        addReferencedRestSources(uiIncrement?.restSources)


        uiIncrement?.fragments?.forEach(fragment => {
            upstream.next({
                command: undefined,
                fragment: carrying(fragment, sent),
                ui: undefined,
                error: undefined,
                callbackToken,
                initiator
            })
        })
        applyAcceptedEdits(uiIncrement, sent)
        if (uiIncrement?.appState) {
            appState.value = {...uiIncrement.appState}
            const litElement = initiator as LitElement
            litElement.dispatchEvent(new CustomEvent('app-data-updated', {
                bubbles: true,
                composed: true
            }))
        }
        if (uiIncrement?.appData) {
            const newAppData = uiIncrement?.appData
            appData.value = {...uiIncrement.appData, ...newAppData}
            const litElement = initiator as LitElement
            litElement.dispatchEvent(new CustomEvent('app-data-updated', {
                bubbles: true,
                composed: true
            }))
        }
        uiIncrement?.messages?.forEach(message => showServerMessage(message, initiator))
        if (uiIncrement?.banners && uiIncrement.banners.length > 0) {
            document.dispatchEvent(new CustomEvent('page-banners-received', {
                detail: { banners: uiIncrement.banners, append: uiIncrement.appendBanners ?? false },
                bubbles: false,
                composed: false
            }))
        }
        uiIncrement?.commands?.forEach(command => {
            // a task's progress and an inbox change belong to the page (task center, bell)
            if (applyGlobalCommand(command, { initiator })) return
            upstream.next({
                command: addressed(command, initiator),
                fragment: undefined,
                ui: undefined,
                error: undefined,
                callbackToken,
                initiator
            })
        })
    }

    async runAction(mateuApiClient: AxiosMateuApiClient,
                    baseUrl: string,
                    route: string,
                    consumedRoute: string,
                    actionId: string,
                    initiatorComponentId: string,
                    _appState: ComponentState,
                    serverSideType: string,
                    componentState: ComponentState,
                    parameters: Record<string, unknown>,
                    initiator: HTMLElement,
                    background: boolean,
    callback: ((result?: unknown) => void) | undefined, callbackonly: boolean, callbackToken: string,
    options: RunActionOptions = {}) {
        // "Retry" must re-run the WHOLE action, not just re-send the HTTP request: a response
        // that arrives without this method to apply it changes nothing on screen. So the retry
        // closure re-enters here, with the same arguments, and the response is handled normally.
        const retry = () => {
            void this.runAction(mateuApiClient, baseUrl, route, consumedRoute, actionId,
                initiatorComponentId, _appState, serverSideType, componentState, parameters,
                initiator, background, callback, callbackonly, callbackToken, options)
        }
        const sent = sentStates(initiator, componentState, parameters)
        try {
            const uiIncrement = await runActionCommandHandler.handle(mateuApiClient, {
                baseUrl,
                route,
                consumedRoute,
                actionId,
                appState: appState.value,
                initiatorComponentId,
                componentState,
                parameters,
                serverSideType,
                initiator,
                background,
                options: { ...options, retry }
            } as RunActionCommand)

            if (options.isStale?.()) {
                // answered for a view no longer on screen (e.g. a short-circuited answer that did
                // not go through the transport's own check): nothing of it is applied
                console.debug?.('mateu: dropped the answer to an action of a view no longer on screen',
                    actionId, serverSideType, baseUrl)
                initiator.dispatchEvent(new CustomEvent('backend-cancelled-event', {
                    bubbles: true, composed: true, detail: { actionId },
                }))
                options.flowSettle?.('cancelled')
                return
            }

            if (uiIncrement?.commands) uiIncrement.commands = asRedirect(uiIncrement.commands, actionId, baseUrl, route)!

            if (callback) {
                callback(uiIncrement)
            }

            if (!callbackonly) {
                this.handleUIIncrement(uiIncrement, initiator, callbackToken, sent)
            }

            // The user did not confirm who they are: the action did not run. A "no" is neither a
            // success nor a failure — no trigger follows it, and whoever painted the result ahead
            // (a moved card) takes it back.
            const unconfirmed = unconfirmedStepUpOf(uiIncrement)
            if (unconfirmed === 'cancelled') {
                initiator.shadowRoot?.dispatchEvent(new CustomEvent('backend-call-cancelled', {
                    detail: {
                        actionId
                    },
                    bubbles: true,
                    composed: true
                }))
                options.flowSettle?.('cancelled')
                return
            }
            // a flow counts ANY error message as a failure (the triggers below keep their rule), and
            // so an action whose every attempt to confirm was refused
            options.flowSettle?.(unconfirmed || uiIncrement?.messages?.some(m => m?.variant == 'error') ? 'error' : 'ok',
                { closesOverlay: !!uiIncrement?.commands?.some(c => c?.type === 'CloseModal') })

            // The server answers an exception with an error message (the error boundary), not an
            // HTTP error: that answer FAILED — its OnError triggers run, and its OnSuccess ones
            // must not (they used to as well, so a failing poll kept rescheduling itself)
            if (unconfirmed || (uiIncrement.messages?.length == 1 && uiIncrement.messages[0].variant == 'error')) {
                initiator.shadowRoot?.dispatchEvent(new CustomEvent('backend-call-failed', {
                    detail: {
                        actionId
                    },
                    bubbles: true,
                    composed: true
                }))
            } else initiator.shadowRoot?.dispatchEvent(new CustomEvent('backend-call-succeeded', {
                detail: {
                    actionId,
                    evevntId: nanoid()
                },
                bubbles: true,
                composed: true
            }))

        } catch(reason) {
            if (isStaleResponse(reason)) {
                // The view that asked is gone (staleViewGuard.ts): no fragments, no commands, no
                // toast, no OnSuccess/OnError chain. The transport already released the initiator.
                console.debug?.('mateu: dropped the answer (' + reason.outcome + ') to an action of a view no longer on screen',
                    actionId, serverSideType, baseUrl)
                options.flowSettle?.('cancelled')
                return
            }
            options.flowSettle?.('error', { status: (reason as { response?: { status?: number } } | undefined)?.response?.status })
            console.warn('Action request failed', reason)
                // The transport already announced (and toasted) a failure it saw itself; raising
                // a second `backend-failed-event` here would show the user two toasts for one
                // failure. Only failures that happen AFTER a successful response — while applying
                // the increment — are still ours to report.
                if (!(reason as { __mateuReported?: boolean })?.__mateuReported) {
                    initiator.dispatchEvent(new CustomEvent('backend-failed-event', {
                        bubbles: true,
                        composed: true,
                        detail: {
                            actionId,
                            reason: this.serialize(reason),
                            retry
                        }
                    }))
                }
                initiator.shadowRoot?.dispatchEvent(new CustomEvent('backend-call-failed', {
                    detail: {
                        actionId
                    },
                    bubbles: true,
                    composed: true
                }))
            }
    }

    private serialize(reason: unknown) {
        if ((reason as Error)?.message) {
            return reason
        }
        return JSON.stringify(reason)
    }

}

export const httpService = new HttpService()