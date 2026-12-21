import { customElement, property, state } from "lit/decorators.js";
import { css, html, LitElement, nothing } from "lit";
import { notify } from "@application/Notifier.ts";
import { classifyRequestFailure, offersManualRetry, RequestFailure } from "@infra/http/requestPolicy.ts";
import { connectivity } from "@infra/http/connectivity.ts";
import { reportClientError, failureReportOf } from "@infra/http/clientErrorReporter.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { reloadPage } from '@infra/http/buildWatch.ts'
import { ISLAND_HOST_STYLE } from '@infra/ui/islandHost.ts'
import { localFeedbackFor, placeholderShownFor, veilLook, type VeilRequest } from '@infra/ui/waitIndicator.ts'

/**
 * The global busy affordance — the LAST resort, not the first.
 *
 * Feedback for an action the user triggered belongs on the control they pressed
 * ({@link ./pendingIndicator}); this veil exists for the rest: navigations, triggers, anything
 * with no single control to point at, and calls slow enough that the whole screen has gone stale.
 *
 * Two things it must not do. It must not flash — on a fast backend a veil that appears and
 * vanishes in 200ms reads as a glitch, so it only becomes visible once the wait is long enough to
 * be worth explaining. And it must not repaint the page white in dark mode, which is why the
 * scrim is a theme-aware Lumo colour rather than the hardcoded white it used to be.
 */
@customElement('mateu-api-caller')
export class MateuApiCaller extends LitElement {

    @state()
    loading: boolean | undefined

    /**
     * Whether the pressed control is already showing the wait (the busy button, pendingIndicator).
     * Then there is NO veil (waitIndicator.ts): the rest of the screen stays usable while the button
     * works. Before, a veil over a pulsing button repainted everything behind it (on a welcome
     * page, the hero visibly changed colour between the press of "Ir a Reservas" and the next
     * screen), and later a silent veil still froze the whole screen for the run.
     */
    @state()
    localFeedback = false

    /**
     * The requests in flight, by the `requestId` the transport puts on their events, each with what
     * shows its wait. Several at once is normal now that a busy button leaves the screen usable: a
     * navigation started while Save runs still gets its veil, and Save's answer does not lower it.
     */
    @state()
    requests = new Map<unknown, VeilRequest>()

    /**
     * Whether the view that sent the request paints its own placeholder for it (mateu-ux's
     * skeleton, waitIndicator.ts): then the veil is SILENT — it still blocks a second click but
     * shows nothing, so the user never sees a spinner on top of the skeleton (two indicators for
     * one request).
     */
    @state()
    placeholder = false

    /**
     * An ISLAND's caller (a micro frontend): a failure is told inside its own box, not as a
     * page-wide toast. The page around it works; a remote that is down is news about that box only.
     */
    @property({ type: Boolean, attribute: 'inline-failures' })
    inlineFailures = false

    /** The failure shown in the box (inline-failures), until the next request of the box. */
    @state()
    inlineFailure: { message: string, retry?: () => void } | undefined

    fetchStarted: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        const request = { localFeedback: localFeedbackFor(e), placeholder: placeholderShownFor(e) }
        const requests = new Map(this.requests)
        requests.set((e as CustomEvent).detail?.requestId ?? Symbol('request'), request)
        this.requests = requests
        this.localFeedback = request.localFeedback
        this.placeholder = request.placeholder
        this.loading = true
        this.inlineFailure = undefined
    }

    /**
     * One request is over: the one its event names. An event naming none (a producer that numbers
     * nothing — the SSE stream) ends the oldest request that had no number either; an event about a
     * request already settled (a failure while applying an answer that arrived) ends nothing.
     */
    private settle(e: Event) {
        const id = (e as CustomEvent).detail?.requestId
        const requests = new Map(this.requests)
        if (id !== undefined) requests.delete(id)
        else {
            const unnumbered = [...requests.keys()].find(key => typeof key === 'symbol')
            if (unnumbered !== undefined) requests.delete(unnumbered)
        }
        this.requests = requests
        this.loading = requests.size > 0
    }

    fetchFinished: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        this.settle(e)
    }

    fetchFailed: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        this.settle(e)
        const detail = (e as CustomEvent).detail ?? {}
        // The transport classifies what it saw; anything reaching here another way (an error
        // thrown while applying a response) is classified now from the raw reason.
        const failure: RequestFailure = detail.failure
            ?? classifyRequestFailure(detail.reason, { online: connectivity.isOnline() })
        // A cancellation is a decision we took (navigation, loop guard) — never news for the user.
        if (failure.kind === 'cancelled') return
        // What the user is about to see also goes to the server log (clientErrorReporter).
        reportClientError(failureReportOf(failure, detail.reason, detail.actionId))

        // Anything the client can retry by itself already has been, silently. A retry offered
        // here is the case where repeating was OUR call to make and we declined to make it —
        // so the decision goes to the user, who knows whether they can afford a duplicate.
        const retry = offersManualRetry(failure) ? detail.retry as (() => void) | undefined : undefined
        if (this.inlineFailures && !failure.reload) {
            // no answer from the island's server is not "No connection": the page's own backend is fine
            const message = failure.kind === 'offline' ? chromeText('failRemoteUnreachable') : failure.message
            this.inlineFailure = { message, retry }
            return
        }
        if (failure.reload) {
            // a stale screen (buildWatch.ts): retrying answers the same; reloading fixes it
            notify({
                text: failure.message, variant: 'error', duration: 0, position: 'bottomEnd',
                actionLabel: chromeText('reload'), onAction: reloadPage,
            }, this)
            return
        }
        notify({
            text: failure.message,
            variant: 'error',
            // Long enough to read and act on; a plain error keeps the briefer dwell.
            duration: retry ? 8000 : 5000,
            position: 'bottomEnd',
            ...(retry ? { actionLabel: chromeText('retry'), onAction: retry } : {}),
        }, this)
    }

    private retryInline = () => {
        const retry = this.inlineFailure?.retry
        this.inlineFailure = undefined
        retry?.()
    }

    connectedCallback() {
        super.connectedCallback()
        this.addEventListener('backend-called-event', this.fetchStarted)
        this.addEventListener('backend-succeeded-event', this.fetchFinished)
        this.addEventListener('backend-cancelled-event', this.fetchFinished)
        this.addEventListener('backend-failed-event', this.fetchFailed)
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.removeEventListener('backend-called-event', this.fetchStarted)
        this.removeEventListener('backend-succeeded-event', this.fetchFinished)
        this.removeEventListener('backend-cancelled-event', this.fetchFinished)
        this.removeEventListener('backend-failed-event', this.fetchFailed)
    }


    private renderVeil() {
        const look = this.requests.size ? veilLook({ requests: this.requests.values() })
            : veilLook({ loading: this.loading, placeholder: this.placeholder, localFeedback: this.localFeedback })
        if (look === 'hidden') return html`<div class="loader-frame" style="display: none;"></div>`
        // silent: mounted (it blocks pointer events) but never shown, and no spinner in it
        if (look === 'silent') return html`<div class="loader-frame silent" style="pointer-events: all;"></div>`
        return html`<div class="loader-frame delayed-show" style="pointer-events: all;"><div class="loader"></div></div>`
    }

    render() {
        return html`<div class="loader-container">
            <div style="display: flex; flex-direction: column;">
                <slot></slot>
                ${this.inlineFailure ? html`<div class="inline-failure" role="alert">
                    <span>${this.inlineFailure.message}</span>
                    ${this.inlineFailure.retry ? html`<button type="button" @click="${this.retryInline}">${chromeText('retry')}</button>` : nothing}
                </div>` : nothing}
                ${this.renderVeil()}
            </div>
        </div>`
    }

    static styles = [ISLAND_HOST_STYLE, css`

        .loader-container {
            position: relative; /* clave */
        }

        .inline-failure {
            display: flex;
            align-items: center;
            gap: var(--lumo-space-s, .5rem);
            padding: var(--lumo-space-s, .5rem) var(--lumo-space-m, 1rem);
            border-radius: var(--lumo-border-radius-m, 6px);
            background: var(--lumo-error-color-10pct, #fdecec);
            color: var(--lumo-error-text-color, #b3261e);
            font-size: var(--lumo-font-size-s, .875rem);
        }

        .inline-failure button {
            font: inherit;
            color: inherit;
            background: none;
            border: 1px solid currentColor;
            border-radius: var(--lumo-border-radius-s, 4px);
            padding: 0 var(--lumo-space-s, .5rem);
            cursor: pointer;
        }

        .loader-frame {
            position: absolute; /* se posiciona sobre el contenedor */
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;

            display: flex;
            align-items: center;
            justify-content: center;

            /* Theme-aware scrim: a hardcoded white flashed the page in dark mode. */
            background: var(--lumo-base-color, #fff);
            opacity: 0;
        }

        /*
         * Held invisible for 600ms, then faded in. Below that threshold the request usually
         * finishes first and the user sees nothing at all — which is the correct outcome for a
         * wait too short to be worth a spinner. Note the frame is mounted (and therefore blocking
         * pointer events) from the first millisecond: the delay is about what is SHOWN, not about
         * when the page stops accepting a second click.
         */
        .delayed-show {
            animation: showLoader .25s ease .6s forwards;
        }

        @keyframes showLoader {
            from {
                opacity: 0;
            }
            to {
                opacity: .6;
            }
        }

        @media (prefers-reduced-motion: reduce) {
            .loader { animation: none; }
        }

        /* HTML: <div class="loader"></div> */
        .loader {
            width: 1rem;
            --b: 1px;
            aspect-ratio: 1;
            border-radius: 50%;
            background: var(--lumo-primary-color, #514b82);
            -webkit-mask:
                    repeating-conic-gradient(#0000 0deg,#000 1deg 70deg,#0000 71deg 90deg),
                    radial-gradient(farthest-side,#0000 calc(100% - var(--b) - 1px),#000 calc(100% - var(--b)));
            -webkit-mask-composite: destination-in;
            mask-composite: intersect;
            animation: l5 1s infinite;
        }
        @keyframes l5 {to{transform: rotate(.5turn)}}
  `]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-api-caller': MateuApiCaller
    }
}
