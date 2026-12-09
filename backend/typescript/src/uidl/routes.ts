// Routes authored in CODE (Java's RouteEntrySupplier, the routes.yaml `children:` twin) and the
// deployment's feature flags (Java's FeatureFlags): a record master offers its child routes as its
// tabs; a child's `show` names a flag.

/** One authored route. `children` (or `parent`, the absolute route of the screen whose slot this
 * route fills) makes a route chain: a record master and its tabs. */
export interface RouteEntry {
  /** Path relative to the mount, with `:name` segments for path parameters. */
  route: string;
  /** The layout (definition) file, for a YAML page. */
  layout?: string;
  /** The server class (its type name). */
  viewModel?: string;
  fixedParams?: Record<string, unknown>;
  defaultParams?: Record<string, unknown>;
  state?: Record<string, unknown>;
  appState?: Record<string, unknown>;
  data?: unknown;
  appData?: unknown;
  access?: import("./decorators.js").AccessGate;
  /** The ABSOLUTE route of the parent screen (set when a `children` tree is flattened). */
  parent?: string;
  /** Child routes, relative to this one. */
  children?: RouteEntry[];
  /** The child opening when this route is reached on its own (its relative route). */
  defaultChild?: string;
  /** A feature flag (optionally negated with `!`): the tab is offered only while it is on. */
  show?: string;
  /** "page" (a level of its own) or "slot" (the content of its parent's slot). */
  display?: "page" | "slot";
  /** How this level names itself in the trail (the breadcrumb of the levels navigated): literal
   * text, or a template over the `route` scope (`Order ${route.orderId}`). Unset = the layout's
   * title, else the view model's title, else (a collection) its segment. EXPERIMENTAL. */
  title?: string;
  /** What this level is: "collection" or "record"; unset = inferred (a route ending in a `:param`
   * is a record, any other a collection; a view model's `@level` also declares it). EXPERIMENTAL. */
  kind?: "collection" | "record";
}

/** Supplies authored routes in code; registered like any view class, discovered by the handler. */
export abstract class RouteEntrySupplier {
  abstract routes(): RouteEntry[];
}

/** The deployment's feature flags: `true`/`false`, or `null`/`undefined` for a flag it does not
 * know (a flag no supplier knows is ON). */
export abstract class FeatureFlags {
  abstract isEnabled(flag: string): boolean | null | undefined;
}
