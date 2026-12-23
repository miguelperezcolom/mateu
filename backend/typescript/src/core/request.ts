// The request in flight: the caller identity the host framework authenticated, the inbound
// request, per-request switches. Kept in an AsyncLocalStorage so a user action that awaits
// still sees its own request (the analogue of the ports' ContextVars / AsyncLocal).
import { AsyncLocalStorage } from "node:async_hooks";

/** Who is calling, as the HOST authenticated them. Mateu never authenticates. */
export interface CallerIdentity {
  name?: string;
  roles?: string[];
  groups?: string[];
  scopes?: string[];
  permissions?: string[];
}

/** The inbound sync request (the wire's RunActionRqDto). */
export interface RunActionRq {
  route?: string | null;
  consumedRoute?: string | null;
  actionId?: string | null;
  serverSideType?: string | null;
  initiatorComponentId?: string | null;
  componentState?: Record<string, unknown>;
  appState?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
  serverSideComponentRoute?: string | null;
  knownStructureHash?: string | null;
  embeddedChrome?: string | null;
  /** Where the request came from (informative, never an authorisation input). */
  origin?: { kind?: string; controlId?: string; fieldId?: string } | null;
}

export interface RequestContext {
  identity?: CallerIdentity | null;
  locale?: string | null;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  /** The crud record form being built: "new" | "edit" | "view". */
  crudMode?: string | null;
  environment?: string | null;
  /** The request route, flags and route table the routed tabs read (core/routedTabs.ts). */
  routing?: import("./routedTabs.js").RoutingContext;
  /** The path of the nested form whose action runs (`conditions-prices-`), "" for the view's own. */
  nestedFormPath?: string;
  /** A lazy tab's level island is being drawn: no page title of its own. */
  levelIsland?: boolean;
  /** The client address the adapter reports (live UI push caps anonymous sessions by it). */
  clientAddress?: string | null;
  /** The stream an `_agent-channel` request opens (only the SSE endpoint has one). */
  agentChannel?: import("./agentPush.js").AgentChannel;
  /** Set by the sync handler per answer: something in it is resolved by the host (micro frontends). */
  microFrontends?: { pending: boolean };
  /** What the page of this request says of the fields its user cannot edit (core/pageValues.ts). */
  pageValues?: import("./pageValues.js").PageValues;
  /** While the server lays over a page what it said itself: that is not the caller's to be refused. */
  serverSays?: boolean;
  /** The request's correlation id (X-Mateu-Correlation-Id of the answer). */
  correlationId?: string | null;
  /** This server's origin as the adapter sees it (a remote registered as a path on it). */
  selfBaseUrl?: string | null;
  /**
   * Set (to an array) by the SSE endpoint while it runs an action: a LongTask's stream is appended
   * to it — the endpoint streams it — and the action answers the task's first increment. Unset
   * (the sync endpoint): the task runs to the end.
   */
  pendingStreams?: AsyncGenerator<Record<string, unknown>>[];
  /** The mount the request came in under (`""` = the root). */
  baseUrl?: string;
  /** What is on screen while the request is answered: the page it is about, or the record whose
   * button was pressed. A list an EmbeddedView shows takes its parents from it. */
  onScreen?: { instance: object; record: boolean } | null;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function currentRequest(): RequestContext {
  return storage.getStore() ?? {};
}

export function withRequest<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/** Runs `fn` with a field of the context overridden for its duration. */
export function withOverride<T>(patch: Partial<RequestContext>, fn: () => T): T {
  return storage.run({ ...currentRequest(), ...patch }, fn);
}
