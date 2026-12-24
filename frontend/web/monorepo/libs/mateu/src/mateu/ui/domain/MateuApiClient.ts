import UIIncrement from "@mateu/shared/apiClients/dtos/UIIncrement";
import { ComponentState } from "@infra/ui/renderers/types.ts";
import type { CachedLayoutGuard } from "@infra/http/cachedLayoutRecovery.ts";

/**
 * Per-call transport knobs. All optional: omitting the object keeps the historical behaviour
 * (the client's default timeout, no self-retry, no user-facing retry affordance).
 */
export interface RunActionOptions {
    /**
     * How long to wait for THIS action before giving up, in ms (`@Action(timeoutMillis = …)`).
     * A single global timeout cannot serve both a type-ahead lookup, which should give up in
     * seconds, and a report export, which may legitimately take minutes.
     */
    timeoutMillis?: number
    /**
     * Declared by the action: re-sending it cannot apply the same change twice, so the client
     * may retry it on a transient failure without asking.
     */
    idempotent?: boolean
    /**
     * Re-runs the whole action, handling the response as the original call would have. Offered
     * to the user as "Retry" when an action fails and cannot be retried automatically.
     */
    retry?: () => void
    /**
     * The structure hash the client already holds for this route (from its structure cache). Sent
     * up so the server can OMIT the component when it still matches, replying with only state/data
     * (template-ref / ETag, phase b). Only set for route loads; undefined = full structure.
     */
    knownStructureHash?: string
    /**
     * A background read whose failure the CALLER handles: no error toast, and its outcome says
     * nothing about connectivity. For a federated shell asking its remotes for their menus — a
     * remote that is down is that remote's section unavailable, not "no connection" for the
     * whole app (the remote is often another origin, too).
     */
    quiet?: boolean
    /**
     * True once the view this request was sent for is no longer on screen (a navigation moved
     * the ux on). Its answer — success or failure — then dies silently: nothing applied, no toast,
     * no re-authentication; the initiator is only told the run is over (cancelled). See
     * staleViewGuard.ts.
     */
    isStale?: () => boolean
    /**
     * Whether whoever is signed in now is who this request is from: a change made offline, sent when the
     * connection is back. Asked before every send, the one after a new sign-in included; when it is
     * somebody else it is not sent, and fails as the 401 it is.
     */
    stillTheirs?: () => boolean
    /**
     * Sent by an EMBEDDED micro frontend (`MicroFrontend.chrome`): NONE, COMPACT or PAGE. Travels as
     * the request's `embeddedChrome`, so the remote's server sends no window commands (title,
     * history, favicon) — the window belongs to the host page. Undefined for a top-level request.
     */
    embeddedChrome?: string
    /**
     * Where the action came from (how it was set off, the control, the field): the request's
     * `origin`, read on the server as `httpRequest.actionOrigin()`. Undefined = not known.
     */
    origin?: import('@infra/ui/actionOrigin.ts').ActionOriginWire
    /** Streams only: this run is the re-run that follows a re-authentication (one per action). */
    afterReauthentication?: boolean
    /** Streams only: Retry pressed in the task center — a failure is told even with no screen left. */
    fromTaskCenter?: boolean
    /**
     * A flow that waits for this action (flowSteps.ts): told once how it ended, after its answer
     * was applied — `ok`, `error` (a failed request, or an answer carrying any error message) or
     * `cancelled` (the view went away, the step-up was cancelled).
     */
    // `status`: the HTTP status of a run that failed in transport (a part's action load tells a 403 apart)
    flowSettle?: (outcome: 'ok' | 'error' | 'cancelled', answer?: { closesOverlay?: boolean, status?: number }) => void
    /**
     * Streams only: a `_progress-resume` stream, and the tasks it follows. They count as reported
     * from the first byte, and it is the last try: what it leaves running ends failed.
     */
    resumesTasks?: string[]
    /**
     * Set when the request was sent while its screen was a prediction of the structure cache: a
     * 403/404 then drops the cache and is settled with the server's answer instead of being told as
     * a refusal (cachedLayoutRecovery.ts).
     */
    cachedLayout?: CachedLayoutGuard
    /** Extra request headers (the offline sync's `Idempotency-Key` — the change id of a push). */
    headers?: Record<string, string>
}

export interface MateuApiClient {

    runAction(baseUrl: string, route: string, consumedRoute: string,
              actionId: string,
              initiatorComponentId: string,
              appState: ComponentState | undefined,
              serverSideType: string | undefined,
              componentState: ComponentState | undefined,
              parameters: Record<string, unknown> | undefined,
              initiator: HTMLElement,
              background: boolean,
              options?: RunActionOptions): Promise<UIIncrement>

}
