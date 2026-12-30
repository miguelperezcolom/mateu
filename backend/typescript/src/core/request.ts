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
  /** The state of a page is being bound, and not a record to save (core/heldValues.ts). */
  bindsPage?: boolean;
  /** What is bound is what a save stores: a new record, or one there is. */
  saves?: "new" | "edit";
  logger?: import("./errors.js").Logger;
  /** The request route, flags and route table the routed tabs read (core/routedTabs.ts). */
  routing?: import("./routedTabs.js").RoutingContext;
  /** What binds this request's state to its pages (core/pageScope.ts). */
  binding?: import("./pageScope.js").PageBinding;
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
  /** Per class, the names hidden from the caller for this request although the class says nothing: the page that
   *  holds it took their value from something they may not read (core/scopeSeals.ts). */
  hiddenOf?: Map<Function, Set<string>>;
  /** Notes in `hiddenOf` and `lockedOf` what the YAML of a class says, the first time one of its fields is asked for. */
  opened?: (cls: Function) => void;
  /** Per class, the names a YAML layout keeps the caller from changing (core/layoutAccess.ts). */
  lockedOf?: Map<Function, Set<string>>;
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
  /** The mount as a browser reaches it (behind a proxy that strips a prefix, with that prefix). */
  publicBaseUrl?: string;
  /** What a held action of this request is checked against (core/stepUp.ts). */
  stepUp?: import("./stepUp.js").StepUpRequest;
  /** The REST source catalogue of the handler answering. */
  restSources?: import("./restSources.js").RestSourceRegistry;
  /** The request's translator of user-facing texts (the mapper's `T`, set by the sync handler). */
  translate?: (text: string) => string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function currentRequest(): RequestContext {
  return storage.getStore() ?? {};
}

export function withRequest<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

/**
 * A busy label as it travels (Java's ActionDtoMapper.busyLabelOf): trimmed, through the request's
 * translator like the button labels; undefined when unset or blank.
 */
export function busyLabelOf(busyLabel: unknown): string | undefined {
  if (typeof busyLabel !== "string" || !busyLabel.trim()) return undefined;
  const trimmed = busyLabel.trim();
  const translate = currentRequest().translate;
  return translate ? translate(trimmed) : trimmed;
}

/** Runs `fn` with a field of the context overridden for its duration. */
export function withOverride<T>(patch: Partial<RequestContext>, fn: () => T): T {
  return storage.run({ ...currentRequest(), ...patch }, fn);
}
