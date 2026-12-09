package io.mateu.uidl.data;

import io.mateu.uidl.annotations.Experimental;
import java.util.List;
import java.util.Map;
import lombok.Builder;

/**
 * One entry of a mount's route registry: what a URL resolves to.
 *
 * <p>A <em>mount</em> is a UI application served at a base path (declared by {@code @UI}, whose
 * annotated class is the mount's root view — the entry whose {@link #route()} is {@code ""}).
 * Everything inside the mount is resolved through its registry, whose entries are declared in a
 * {@code routes.yaml} sitting next to the definitions.
 *
 * <p><strong>Routes are relative to the mount.</strong> An entry {@code orders/:id} under a mount
 * at {@code /back-office} answers {@code /back-office/orders/42}. That is what keeps two federated
 * domains from colliding just because both have an {@code orders} screen: uniqueness only has to
 * hold within a mount, and between mount base paths (which already fails at startup today).
 *
 * <p><strong>Why a registry and not just annotations.</strong> The three parts are separable and
 * each is reusable on its own — the same definition rendered for different view models, the same
 * view model presented by different definitions, and the same pair mounted at several routes with
 * different parameters ({@code orders/pending} and {@code orders/archived} over one screen). An
 * annotation can only ever express the one-to-one case. And a registry is <em>data</em>: it can be
 * shipped to a browser, which is what a fully static deployment needs, where no server exists to be
 * asked what a URL means.
 *
 * @param route path relative to the mount, with {@code :name} segments for path parameters. {@code
 *     ""} is the mount's root view.
 * @param definition the UI definition to render (the layout). May be {@code null} when the view
 *     model supplies its own component tree.
 * @param viewModel fully qualified name of the server class backing the route. <strong>Optional on
 *     purpose</strong>: a statically deployed route has no server behind it and gets its data from
 *     client-side sources ({@code @RestData} and friends), so an entry with a definition and no
 *     view model is a valid, complete route.
 * @param fixedParams parameters the entry pins. <strong>Not overridable by the request</strong>:
 *     the server re-applies them from the entry when resolving an action, rather than trusting the
 *     copy that comes back from the client — otherwise "fixed" would be a suggestion, and flipping
 *     one via the query string would be a capability escalation.
 * @param defaultParams parameters the entry seeds but the request may override — path parameters
 *     first, then the incoming query/state.
 * @param parent the ABSOLUTE route of the screen whose slot this route fills, or {@code null} for a
 *     top-level route. A sub-route with a parent does not replace the page: the parent renders its
 *     shell (a record master with tabs — an {@code @App(TABS)}) and this route's screen is nested
 *     into the parent's slot. Route resolution walks this link at runtime (the route CHAIN): a
 *     request for the child resolves the outermost ancestor not yet rendered first, and that
 *     ancestor renders the rest of the path in its slot. It is set when the authored {@link
 *     #children} tree is flattened, so on a flat table entry it is the link back to the host.
 * @param children sub-routes nested under this one, authored RELATIVE to it (so {@code orders}
 *     under {@code use-cases/rra} answers {@code use-cases/rra/orders}). Each child fills this
 *     screen's slot. This is the AUTHORING shape; the registry flattens it into absolute entries
 *     carrying {@link #parent}, so a table entry read at runtime has an empty {@code children}.
 * @param state literal values that seed the route's <em>component/route</em> state on entry (the
 *     {@code componentState} scope). They enter at the client-state precedence level, so a {@link
 *     #fixedParams pinned} parameter still wins.
 * @param appState literal values that seed the <em>app</em> state on entry (the app-scoped store
 *     that {@code @AppContext} also feeds, persisted across navigation).
 * @param data the route's <em>component/route</em> data, as a reference to a named data source in
 *     {@code sources.yaml} — there is no literal data channel; data is always sourced. Resolved
 *     when the route loads.
 * @param appData the route's <em>app</em> data, a reference to a named data source resolved once at
 *     app scope (shared across routes).
 * @param defaultChild for a route with {@link #children}: the child (its route RELATIVE to this
 *     one, e.g. {@code orders}) that opens when this route is reached on its own — the default tab
 *     of a record master. {@code null} means the FIRST child. Ignored on a route without children.
 * @param display how a CHILD route is shown: {@code page} — its own page, a level the user drills
 *     into, with every ancestor's path parameters still available (the {@code route} scope) — or
 *     {@code slot} — the content of its parent screen's slot (a record master's tab). {@code null}
 *     = the default: {@code slot} when an ancestor is an app with a slot (an {@code @App(TABS)}
 *     record master), {@code page} otherwise. A {@code page} child is not offered as a tab.
 * @param access who may reach this route ({@code access:} in {@code routes.yaml}). An unsatisfied
 *     restriction answers 403 — for this route AND every route nested under it — the same as a
 *     class-level {@code @EyesOnly} on a {@code @UI}; a menu link to it is hidden. {@code null} =
 *     anybody. Decided on the server from the request identity.
 * @param title how this level names itself in the trail (the breadcrumb of the levels the user
 *     navigated): literal text, or a template over the {@code route} scope ({@code Order
 *     ${route.orderId}}) — the server fills those. A template reading anything else ({@code
 *     ${data.customer.name}}) is not cheap to evaluate for an ancestor: the client names the level
 *     with the title the user saw on the way down, else its id. {@code null} = a collection names
 *     itself by its view model's {@code @Title}, else its segment; a record by what the client saw.
 * @param kind what this level is: {@code collection} (a list or a tree) or {@code record}. {@code
 *     null} = inferred: a route whose last segment is a {@code :param} is a record, any other a
 *     collection (a view model's {@code @Level} also declares it).
 */
@Builder
public record RouteEntry(
    String route,
    String definition,
    String viewModel,
    Map<String, Object> fixedParams,
    Map<String, Object> defaultParams,
    String parent,
    List<RouteEntry> children,
    Map<String, Object> state,
    Map<String, Object> appState,
    RestDataSource data,
    RestDataSource appData,
    String defaultChild,
    String show,
    @Experimental("YAML access keys (since 3.0)") Access access,
    @Experimental("navigating datasets in depth (since 3.0)") String display,
    @Experimental("navigating datasets in depth (since 3.0)") String title,
    @Experimental("navigating datasets in depth (since 3.0)") String kind) {

  /** {@code display: page} — the child route renders as its own page (a drill-down level). */
  public static final String DISPLAY_PAGE = "page";

  /** {@code display: slot} — the child route renders inside its parent screen's slot (a tab). */
  public static final String DISPLAY_SLOT = "slot";

  /** {@code kind: collection} — the level is a list or a tree of records. */
  public static final String KIND_COLLECTION = "collection";

  /** {@code kind: record} — the level is one record. */
  public static final String KIND_RECORD = "record";

  public RouteEntry {
    route = route == null ? "" : route;
    fixedParams = fixedParams == null ? Map.of() : Map.copyOf(fixedParams);
    defaultParams = defaultParams == null ? Map.of() : Map.copyOf(defaultParams);
    children = children == null ? List.of() : List.copyOf(children);
    state = state == null ? Map.of() : Map.copyOf(state);
    appState = appState == null ? Map.of() : Map.copyOf(appState);
  }

  /** An entry with no declared trail title or kind (the shape before {@code title:} existed). */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams,
      String parent,
      List<RouteEntry> children,
      Map<String, Object> state,
      Map<String, Object> appState,
      RestDataSource data,
      RestDataSource appData,
      String defaultChild,
      String show,
      Access access,
      String display) {
    this(
        route,
        definition,
        viewModel,
        fixedParams,
        defaultParams,
        parent,
        children,
        state,
        appState,
        data,
        appData,
        defaultChild,
        show,
        access,
        display,
        null,
        null);
  }

  /** An entry with no declared {@code display} (the shape before {@code display:} existed). */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams,
      String parent,
      List<RouteEntry> children,
      Map<String, Object> state,
      Map<String, Object> appState,
      RestDataSource data,
      RestDataSource appData,
      String defaultChild,
      String show,
      Access access) {
    this(
        route,
        definition,
        viewModel,
        fixedParams,
        defaultParams,
        parent,
        children,
        state,
        appState,
        data,
        appData,
        defaultChild,
        show,
        access,
        null,
        null,
        null);
  }

  /** An entry with no access restriction (the shape before {@code access:} existed). */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams,
      String parent,
      List<RouteEntry> children,
      Map<String, Object> state,
      Map<String, Object> appState,
      RestDataSource data,
      RestDataSource appData,
      String defaultChild,
      String show) {
    this(
        route,
        definition,
        viewModel,
        fixedParams,
        defaultParams,
        parent,
        children,
        state,
        appState,
        data,
        appData,
        defaultChild,
        show,
        null);
  }

  /** An entry with no explicit default child (the first child, if any, is the default). */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams,
      String parent,
      List<RouteEntry> children,
      Map<String, Object> state,
      Map<String, Object> appState,
      RestDataSource data,
      RestDataSource appData) {
    this(
        route,
        definition,
        viewModel,
        fixedParams,
        defaultParams,
        parent,
        children,
        state,
        appState,
        data,
        appData,
        null,
        null);
  }

  /** An entry with no visibility condition. */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams,
      String parent,
      List<RouteEntry> children,
      Map<String, Object> state,
      Map<String, Object> appState,
      RestDataSource data,
      RestDataSource appData,
      String defaultChild) {
    this(
        route,
        definition,
        viewModel,
        fixedParams,
        defaultParams,
        parent,
        children,
        state,
        appState,
        data,
        appData,
        defaultChild,
        null);
  }

  /** A top-level entry with no slot host, no nested children and no seeded state/data. */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams,
      String parent,
      List<RouteEntry> children) {
    this(
        route,
        definition,
        viewModel,
        fixedParams,
        defaultParams,
        parent,
        children,
        null,
        null,
        null,
        null);
  }

  /** A top-level entry with no slot host and no nested children. */
  public RouteEntry(
      String route,
      String definition,
      String viewModel,
      Map<String, Object> fixedParams,
      Map<String, Object> defaultParams) {
    this(route, definition, viewModel, fixedParams, defaultParams, null, null);
  }

  /** The plain case: a route backed by a view model, no parameters pinned, no slot host. */
  public static RouteEntry of(String route, String viewModel) {
    return new RouteEntry(route, null, viewModel, null, null, null, null);
  }

  /** Whether this route declares an identity restriction (named so it is not read as a getter). */
  public boolean restrictsAccess() {
    return access != null && access.restricts();
  }

  /** Whether this route declares {@code display: page} (named so it is not read as a getter). */
  public boolean declaresPageDisplay() {
    return DISPLAY_PAGE.equalsIgnoreCase(display == null ? "" : display.trim());
  }

  /**
   * The level this route is in the trail: its declared {@code kind}, else a record when its last
   * segment is a path parameter, else a collection (named so it is not read as a getter).
   */
  public String levelKindOrInferred() {
    if (kind != null && !kind.isBlank()) {
      return kind.trim().toLowerCase(java.util.Locale.ROOT);
    }
    var segments = route.split("/");
    var last = segments.length == 0 ? "" : segments[segments.length - 1];
    return last.startsWith(":") ? KIND_RECORD : KIND_COLLECTION;
  }

  /** Whether this route fills the slot of a parent screen rather than replacing the page. */
  public boolean hasParent() {
    return parent != null && !parent.isBlank();
  }

  /** The names of the {@code :name} path parameters this route declares, in order. */
  public List<String> pathParams() {
    return java.util.Arrays.stream(route.split("/"))
        .filter(segment -> segment.startsWith(":") && segment.length() > 1)
        .map(segment -> segment.substring(1))
        .toList();
  }

  /**
   * Resolves the effective parameters for one request: whatever the request brought (incoming
   * state, path and query parameters, already ranked by {@link RouteTable.Match#params}), then
   * {@code state} and the defaults filling only what is still missing (a null counts as missing),
   * and finally the fixed ones — which win over everything, which is the whole point of declaring
   * them fixed.
   */
  public Map<String, Object> resolveParams(Map<String, Object> fromRequest) {
    var resolved = new java.util.LinkedHashMap<String, Object>();
    if (fromRequest != null) {
      resolved.putAll(fromRequest);
    }
    // `state` and the defaults fill only what the request left missing (a null counts as missing);
    // HashMap.putIfAbsent treats a key mapped to null as absent, which is exactly that.
    state.forEach(resolved::putIfAbsent);
    defaultParams.forEach(resolved::putIfAbsent);
    resolved.putAll(fixedParams);
    return resolved;
  }
}
