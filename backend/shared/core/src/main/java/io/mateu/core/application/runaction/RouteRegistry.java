package io.mateu.core.application.runaction;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.application.export.RouteRegistrations;
import io.mateu.core.application.runaction.MountRegistry.Mount;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.RouteTable;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;

/**
 * The route registry, aggregated across the deployment's mounts.
 *
 * <p>Two producers feed one table. The <b>derived</b> half comes from the annotation processors'
 * indexes, so every {@code @UI}/{@code @Route} class keeps working untouched. The <b>authored</b>
 * half is data: each mount (a {@code type: UI} file — see {@link MountRegistry}) lists one or more
 * route files, merged into that mount's registry (on a route collision the <b>last file wins</b>).
 * Routes are RELATIVE to the mount; this registry flattens them to ABSOLUTE routes by prefixing
 * each with the mount's {@code basePath}, so resolution against a request URL is unchanged.
 * Authored wins over derived, the same precedence the layout and page inference use.
 *
 * <p>When no {@code type: UI} file is present the conventional single mount at the root is used: a
 * {@code specs/ui/routes.yaml} loaded at base path {@code ""}. (There is no longer an {@code app:}
 * block — the app is its own {@code type: AppShell} definition bound to a route.)
 */
@Slf4j
@Named
@Singleton
public class RouteRegistry implements io.mateu.core.infra.dev.SpecsCache {

  /**
   * Guards the one-time load. A lock, not a monitor: the load reads the classpath and logs, and on
   * JDK 21 a virtual thread blocked on a monitor pins its carrier — enough concurrent first
   * requests pinned every carrier while the loader waited for a lock handed to an unmounted virtual
   * thread (Micronaut runs handlers on virtual threads), and the server deadlocked.
   */
  private final java.util.concurrent.locks.ReentrantLock loadLock =
      new java.util.concurrent.locks.ReentrantLock();

  /**
   * The conventional route file of the implicit root mount, used when no {@code type: UI} exists.
   */
  static final String CONVENTIONAL_ROUTES = "specs/ui/routes.yaml";

  private final ObjectMapper yaml = SpecsYaml.mapper();
  private final MountRegistry mountRegistry = new MountRegistry();

  private volatile RouteTable table;
  private volatile RouteTable authored;
  private volatile List<Mount> mounts;
  private volatile Map<String, String> homes;

  /**
   * Route of an authored entry → what the caller must hold besides its {@code access()}: the other
   * access keys of the entry, of the file of routes it is in and of the UI that lists that file.
   */
  private volatile Map<String, List<io.mateu.uidl.data.Access>> gates = Map.of();

  /** Whether the caller holds everything {@code entry} asks for (its ancestors not included). */
  public boolean grants(RouteEntry entry, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return io.mateu.core.domain.Authorizer.isAuthorized(entry.access(), httpRequest)
        && gates.getOrDefault(normalize(entry.route()), List.of()).stream()
            .allMatch(gate -> io.mateu.core.domain.Authorizer.isAuthorized(gate, httpRequest));
  }

  public RouteRegistry() {
    io.mateu.core.infra.dev.DevSpecs.register(this);
  }

  /** Dev mode: a spec changed — the tables are read again on next use. */
  @Override
  public void invalidateSpecs() {
    loadLock.lock();
    try {
      table = null;
      authored = null;
      mounts = null;
      homes = null;
    } finally {
      loadLock.unlock();
    }
  }

  /** Mount homes already warned about (descriptor#home), so a bad home is logged once per JVM. */
  private static final Set<String> WARNED_HOMES =
      java.util.concurrent.ConcurrentHashMap.newKeySet();

  /** The merged table (authored over derived), loaded once. */
  public RouteTable table() {
    var loaded = table;
    if (loaded == null) {
      loadLock.lock();
      try {
        loaded = table;
        if (loaded == null) {
          loaded = load(Thread.currentThread().getContextClassLoader());
          table = loaded;
        }
      } finally {
        loadLock.unlock();
      }
    }
    return loaded;
  }

  /** The entry answering a concrete path, with the path parameters read off it. */
  public Optional<RouteTable.Match> match(String path) {
    return table().match(path);
  }

  /**
   * Whether the caller may reach {@code path}: every authored entry answering it — the deepest
   * entry matching the path or a prefix of it (a crud's {@code /new} and {@code /:id/edit} are
   * still that crud's route), and all its {@link RouteEntry#parent} ancestors — must have its
   * {@code access:} satisfied. A path no authored entry answers is not restricted here.
   */
  public boolean isReachable(String path, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return refusingEntry(path, httpRequest) == null;
  }

  /**
   * The authored entry whose {@code access:} refuses the caller {@code path}, or null when it is
   * reachable (see {@link #isReachable}).
   */
  public RouteEntry refusingEntry(String path, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var table = authored();
    if (table.routes().stream().noneMatch(RouteEntry::restrictsAccess)) {
      return null; // the common case: nothing in the table is restricted
    }
    var normalized = normalize(stripQuery(path == null ? "" : path));
    var segments = normalized.isEmpty() ? new String[0] : normalized.split("/");
    // the root entry ("") guards the root path only: it must not guard routes it does not own
    for (int n = segments.length; n >= (segments.length == 0 ? 0 : 1); n--) {
      var prefix = String.join("/", java.util.Arrays.copyOf(segments, n));
      if (table.match(prefix).isEmpty()) {
        continue;
      }
      for (var link : chain(prefix)) {
        if (!grants(link.entry(), httpRequest)) {
          return link.entry();
        }
      }
      return null; // the deepest answering entry decides; a shallower one is a different route
    }
    return null;
  }

  /**
   * One level of a route chain: an authored entry, the concrete path it answers in this request
   * (its pattern with the {@code :params} filled in from the URL, with a leading slash) and the
   * path parameters read off that path.
   */
  public record ChainLink(RouteEntry entry, String path, Map<String, Object> pathParams) {}

  /**
   * The route CHAIN answering {@code path}: the authored entry that matches it, preceded by its
   * {@link RouteEntry#parent} ancestors, outermost first. A route with no parent is a chain of one;
   * a path the authored table does not know is an empty chain.
   *
   * <p>This is what makes {@code parent} real at runtime: a child route ({@code
   * customers/:customerId/orders}) is not a page of its own but the content of its parent's slot,
   * so whoever resolves it has to render the outermost ancestor not yet on screen and let that one
   * render the rest. Each ancestor's concrete path is the request path cut to the ancestor's
   * segment count — a parent's route is always a prefix of its child's, because the child is
   * authored relative to it.
   */
  public List<ChainLink> chain(String path) {
    var normalized = normalize(stripQuery(path));
    var table = authored();
    var segments = normalized.isEmpty() ? new String[0] : normalized.split("/");
    var leaf = table.match(normalized).orElse(null);
    var leafPath = normalized;
    if (leaf == null) {
      // Past a CHILD route the path is that child's own business — a crud's record
      // (orders/7-2), its /new — not another level: the leaf is the longest prefix the table
      // answers. Only for a child, so a top-level route keeps resolving exactly as before.
      for (int n = segments.length - 1; n > 0 && leaf == null; n--) {
        var prefix = String.join("/", java.util.Arrays.copyOf(segments, n));
        var match = table.match(prefix).orElse(null);
        if (match != null) {
          if (!match.entry().hasParent()) {
            return List.of();
          }
          leaf = match;
          leafPath = prefix;
        }
      }
      if (leaf == null) {
        return List.of();
      }
    }
    var links = new ArrayList<ChainLink>();
    links.add(new ChainLink(leaf.entry(), "/" + leafPath, leaf.pathParams()));
    var current = leaf.entry();
    var guard = 0;
    while (current.hasParent() && guard++ < 32) {
      var parentRoute = normalize(current.parent());
      var parent = entryAt(table, parentRoute);
      if (parent == null) {
        break;
      }
      var depth = parentRoute.isEmpty() ? 0 : parentRoute.split("/").length;
      if (depth > segments.length) {
        break;
      }
      var concrete = String.join("/", java.util.Arrays.copyOf(segments, depth));
      var params =
          table.match(concrete).map(RouteTable.Match::pathParams).orElse(Map.<String, Object>of());
      links.add(0, new ChainLink(parent, "/" + concrete, params));
      current = parent;
    }
    return links;
  }

  /**
   * The outermost link of {@code path}'s chain that is NOT already on screen, i.e. whose concrete
   * path reaches beyond {@code consumedRoute} (the part of the URL an enclosing app already
   * rendered). Empty when the path has no authored chain or every level is consumed.
   */
  public Optional<ChainLink> outermostPending(String path, String consumedRoute) {
    var consumed =
        consumedRoute == null || "_empty".equals(consumedRoute)
            ? ""
            : normalize(stripQuery(consumedRoute));
    for (var link : chain(path)) {
      var linkPath = normalize(link.path());
      if (linkPath.length() > consumed.length()
          && (consumed.isEmpty() || linkPath.startsWith(consumed))) {
        return Optional.of(link);
      }
    }
    return Optional.empty();
  }

  /** The authored children of the entry at {@code route} (absolute pattern), in authored order. */
  public List<RouteEntry> childrenOf(String route) {
    var normalized = normalize(route);
    return authored().routes().stream()
        .filter(entry -> entry.hasParent() && normalize(entry.parent()).equals(normalized))
        .toList();
  }

  /**
   * The child that opens when the entry at {@code route} is reached on its own: the one its {@code
   * defaultChild} names, else the first one authored. Empty for a route without children.
   */
  public Optional<RouteEntry> defaultChildOf(String route) {
    var normalized = normalize(route);
    var children = childrenOf(normalized);
    if (children.isEmpty()) {
      return Optional.empty();
    }
    var parent = entryAt(authored(), normalized);
    if (parent != null && parent.defaultChild() != null && !parent.defaultChild().isBlank()) {
      var wanted =
          normalized.isEmpty() ? parent.defaultChild() : normalized + "/" + parent.defaultChild();
      for (var child : children) {
        if (normalize(child.route()).equals(normalize(wanted))) {
          return Optional.of(child);
        }
      }
      log.warn(
          "Route '{}' declares defaultChild '{}', which is not one of its children; using the first"
              + " child",
          normalized,
          parent.defaultChild());
    }
    return Optional.of(children.get(0));
  }

  /**
   * The concrete path of the default child of the entry answering {@code concretePath} — {@code
   * /customers/7/orders} for {@code /customers/7} — or empty when that entry has no children.
   */
  public Optional<String> defaultChildPath(String concretePath) {
    var normalized = normalize(stripQuery(concretePath));
    var match = authored().match(normalized).orElse(null);
    if (match == null) {
      return Optional.empty();
    }
    var parentRoute = normalize(match.entry().route());
    return defaultChildOf(parentRoute)
        .map(
            child -> {
              var suffix = normalize(child.route()).substring(parentRoute.length());
              return "/" + normalized + (suffix.startsWith("/") ? suffix : "/" + suffix);
            })
        .map(p -> p.replaceAll("/+", "/"));
  }

  private static RouteEntry entryAt(RouteTable table, String normalizedRoute) {
    for (var entry : table.routes()) {
      if (normalize(entry.route()).equals(normalizedRoute)) {
        return entry;
      }
    }
    return null;
  }

  private static String stripQuery(String path) {
    if (path == null) {
      return "";
    }
    var q = path.indexOf('?');
    return q >= 0 ? path.substring(0, q) : path;
  }

  /**
   * The authored half alone (absolute routes across all mounts), cached. Route resolution consults
   * only this one: the derived (annotation) half is what the {@code RoutedClassProvider}s already
   * carry, and they carry it better (they also serve the CRUD sub-routes). The merged {@link
   * #table()} is what the static bundle ships, where there are no providers to ask.
   *
   * <p>The authored half has two producers of its own — data ({@code routes.yaml} and the {@code
   * type: UI} mounts) and code (a {@link RouteEntrySupplier} bean) — merged so that <b>YAML wins
   * over the code supplier</b>, the last-mile override that re-points a deployment without a
   * rebuild.
   */
  public RouteTable authored() {
    var loaded = authored;
    if (loaded == null) {
      loadLock.lock();
      try {
        loaded = authored;
        if (loaded == null) {
          var cl = classLoader();
          var yaml = authoredFrom(cl); // also populates `mounts`
          loaded = yaml.mergedOver(suppliedFrom(cl));
          authored = loaded;
        }
      } finally {
        loadLock.unlock();
      }
    }
    return loaded;
  }

  /** The discovered mounts (base paths + route files). Loaded together with {@link #authored()}. */
  public List<Mount> mounts() {
    authored(); // ensures the scan ran and populated `mounts`
    var loaded = mounts;
    return loaded == null ? List.of() : loaded;
  }

  /**
   * The definition bound to the ROOT route ({@code ""}) of the mount that owns {@code route}, or
   * {@code null}. This is where a mount's app shell lives: a root entry whose {@code definition} is
   * a {@code type: AppShell} file. Used to render the shell for any route under the mount.
   */
  public String rootDefinitionFor(String route) {
    var normalized = normalize(route);
    Mount best = null;
    for (var mount : mounts()) {
      var basePath = mount.basePath();
      var owns =
          basePath.isEmpty()
              || normalized.equals(basePath)
              || normalized.startsWith(basePath + "/");
      if (owns && (best == null || basePath.length() > best.basePath().length())) {
        best = mount;
      }
    }
    if (best == null) {
      return null;
    }
    return authored()
        .match(best.basePath())
        .map(match -> match.entry().definition())
        .filter(definition -> definition != null && !definition.isBlank())
        .orElse(null);
  }

  /** Whether {@code route} is the ROOT of some mount (its {@code basePath}). */
  public boolean isMountRoot(String route) {
    var normalized = normalize(route);
    return mounts().stream().anyMatch(mount -> mount.basePath().equals(normalized));
  }

  /**
   * An app a jar contributes: a mount root, with the class that backs it ({@code null} for a
   * purely-DSL app) and the definition it renders ({@code null} for a class-based app).
   */
  public record AppRef(String route, String className, String definition) {
    public boolean isDsl() {
      return className == null || className.isBlank();
    }
  }

  /**
   * Every app on the classpath, from TWO producers merged into ONE table — the same "authored wins"
   * rule the routes and sources use:
   *
   * <ul>
   *   <li><b>derived</b>: the {@code @UI} classes in the annotation index (each is an app at its
   *       path);
   *   <li><b>authored</b>: the {@code type: UI} mounts discovered in {@code specs/ui/**} — which
   *       need NO Java class, so a jar can ship a purely-DSL app and be announced here like any
   *       other.
   * </ul>
   *
   * A mount at the same base path as a {@code @UI} class replaces it (authored wins). This is the
   * enumeration a federated shell (or a bundle/tool) reads to announce apps uniformly, with or
   * without a class behind them.
   */
  public List<RouteRegistry.AppRef> apps() {
    return appsFrom(classLoader());
  }

  List<RouteRegistry.AppRef> appsFrom(ClassLoader classLoader) {
    var cl = classLoader == null ? RouteRegistry.class.getClassLoader() : classLoader;
    var byRoute = new LinkedHashMap<String, AppRef>();
    for (var ref : RouteRegistrations.read(cl)) {
      var route = normalize(ref.route());
      byRoute.put(route, new AppRef(route, ref.className(), null));
    }
    // authored (DSL) mounts win over a @UI class at the same base path.
    var authoredTable = authoredFrom(cl);
    for (var mount : mountRegistry.mounts(cl)) {
      var basePath = mount.basePath();
      var definition =
          authoredTable
              .match(basePath)
              .map(match -> match.entry().definition())
              .filter(value -> value != null && !value.isBlank())
              .orElse(null);
      byRoute.put(basePath, new AppRef(basePath, null, definition));
    }
    return new ArrayList<>(byRoute.values());
  }

  private static ClassLoader classLoader() {
    var contextClassLoader = Thread.currentThread().getContextClassLoader();
    return contextClassLoader == null ? RouteRegistry.class.getClassLoader() : contextClassLoader;
  }

  RouteTable load(ClassLoader classLoader) {
    var cl = classLoader == null ? RouteRegistry.class.getClassLoader() : classLoader;
    // The registry loads at startup (or on the first request): the moment to say, once, that the
    // project's declared renderer is not the one this classpath serves.
    io.mateu.core.infra.ProjectRendererCheck.warnOnce(cl);
    io.mateu.core.application.security.ClosingLocks.warnOnce(cl);
    var derived = derivedFrom(cl);
    var supplied = suppliedFrom(cl);
    var authoredTable = authoredFrom(cl);
    // Precedence: routes.yaml > code supplier > annotation-derived.
    var merged = authoredTable.mergedOver(supplied.mergedOver(derived));
    log.info(
        "Route registry: {} entries ({} derived from annotations, {} supplied in code, {} authored"
            + " across {} mount(s))",
        merged.routes().size(),
        derived.routes().size(),
        supplied.routes().size(),
        authoredTable.routes().size(),
        mounts == null ? 0 : mounts.size());
    return merged;
  }

  /**
   * The code-authored half: the entries contributed by {@link RouteEntrySupplier} beans. A supplier
   * builds full {@link RouteEntry} objects — the same rich model {@code routes.yaml} authors, view
   * models optional — so, unlike the annotation index, its routes join the AUTHORED side and are
   * consulted by resolution. Routes are ABSOLUTE (a supplier is not tied to a mount); a nested
   * {@code children} tree is flattened exactly like the YAML one, each child carrying its parent's
   * absolute route. Never fails — a missing or throwing provider yields no routes, not an outage.
   */
  RouteTable suppliedFrom(ClassLoader classLoader) {
    try {
      var beans = MateuBeanProvider.getBeans(RouteEntrySupplier.class);
      if (beans == null) {
        return RouteTable.empty();
      }
      var entries = new ArrayList<RouteEntry>();
      for (var bean : beans) {
        var contributed = bean.routes();
        if (contributed == null) {
          continue;
        }
        for (var entry : contributed) {
          if (entry != null && entry.route() != null) {
            flattenEntry(entry, null, "", entries);
          }
        }
      }
      return new RouteTable(entries);
    } catch (Throwable t) {
      log.debug("Route registry: no route supplier beans available ({})", t.toString());
      return RouteTable.empty();
    }
  }

  /**
   * Flattens one code-authored entry and its nested {@code children} into flat absolute entries,
   * the object-tree twin of {@link #flattenNode} for the YAML path: a child's route is composed
   * relative to its parent and carries the parent's absolute route as {@link RouteEntry#parent}.
   */
  private void flattenEntry(
      RouteEntry node, String parentRoute, String prefix, List<RouteEntry> out) {
    var relative = normalize(node.route());
    var full = prefix.isEmpty() ? relative : relative.isEmpty() ? prefix : prefix + "/" + relative;
    out.add(
        new RouteEntry(
            full,
            node.definition(),
            node.viewModel(),
            node.fixedParams(),
            node.defaultParams(),
            parentRoute,
            null,
            node.state(),
            node.appState(),
            node.data(),
            node.appData(),
            node.defaultChild(),
            node.show(),
            node.access(),
            node.display(),
            node.title(),
            node.kind()));
    for (var child : node.children()) {
      flattenEntry(child, full, full, out);
    }
  }

  /**
   * The annotation-derived half. The AP indexes already ARE a route table — a route and the class
   * that answers it — so they map straight onto entries with no definition and no parameters.
   */
  RouteTable derivedFrom(ClassLoader classLoader) {
    var entries = new ArrayList<RouteEntry>();
    for (var ref : RouteRegistrations.read(classLoader)) {
      entries.add(RouteEntry.of(normalize(ref.route()), ref.className()));
    }
    return new RouteTable(entries);
  }

  /**
   * The authored half: every mount's route files, grouped by base path, merged (last wins) and
   * prefixed with the base path into absolute routes. Three producers feed it, all keyed by base
   * path so they compose:
   *
   * <ol>
   *   <li><b>{@code type: UI} mounts</b> — a descriptor listing the route files of its base path.
   *   <li><b>standalone {@code type: Routes} files</b> — a route file that tags itself with a
   *       {@code basePath}, so a class-declared {@code @UI("/shop")} mount authors its inner routes
   *       with no separate descriptor. This is the common case now that inner routes are data, not
   *       annotations.
   *   <li><b>the conventional {@code specs/ui/routes.yaml}</b> at the root — kept for back-compat
   *       when no {@code type: UI} mount is declared AT THE ROOT (mounts at other base paths live
   *       beside it).
   * </ol>
   *
   * <p>A declared base path is validated against the known mounts ({@code type: UI} + the
   * {@code @UI} classes in the derived index); an unknown one is logged loudly rather than silently
   * prefixing routes onto a mount that does not exist. Never fails — a broken file logs and yields
   * fewer routes, not an outage.
   */
  public RouteTable authoredFrom(ClassLoader classLoader) {
    var cl = classLoader == null ? RouteRegistry.class.getClassLoader() : classLoader;
    var discovered = mountRegistry.mounts(cl);
    this.mounts = discovered;

    // base path -> relative entries, last write winning on a route collision.
    var byBasePath = new LinkedHashMap<String, LinkedHashMap<String, RouteEntry>>();
    var consumed = new LinkedHashSet<String>();
    var asked = new java.util.IdentityHashMap<RouteEntry, List<io.mateu.uidl.data.Access>>();

    // 1. type: UI descriptors — their listed route files.
    for (var mount : discovered) {
      var bucket = byBasePath.computeIfAbsent(mount.basePath(), key -> new LinkedHashMap<>());
      var ofUi = gatesOfFile(cl, mount.descriptor());
      for (var routeFile : mount.routeFiles()) {
        var resourcePath = resolveRouteFilePath(routeFile);
        consumed.add(resourcePath);
        for (var entry : readRouteEntries(cl, resourcePath, ofUi, asked)) {
          bucket.put(entry.route(), entry);
        }
      }
    }

    // 2. Standalone type: Routes files tagging themselves with a base path.
    for (var routeFile : mountRegistry.routeFileMounts(cl)) {
      if (!consumed.add(routeFile.resourcePath())) {
        continue; // already loaded as part of a type: UI mount, or seen twice
      }
      var bucket = byBasePath.computeIfAbsent(routeFile.basePath(), key -> new LinkedHashMap<>());
      for (var entry : readRouteEntries(cl, routeFile.resourcePath(), List.of(), asked)) {
        bucket.put(entry.route(), entry);
      }
    }

    // 3. The conventional root routes.yaml, unless a mount AT THE ROOT already owns the root. A
    // mount at another base path (a `type: UI` for /yaml-mount) says nothing about the root: it
    // used to switch this file off ("only when no mount at all"), and every route of the root app
    // answered "Not found".
    if (discovered.stream().noneMatch(mount -> mount.basePath().isEmpty())
        && consumed.add(CONVENTIONAL_ROUTES)) {
      var conventional = readRouteEntries(cl, CONVENTIONAL_ROUTES, List.of(), asked);
      if (!conventional.isEmpty()) {
        var bucket = byBasePath.computeIfAbsent("", key -> new LinkedHashMap<>());
        for (var entry : conventional) {
          bucket.putIfAbsent(entry.route(), entry);
        }
      }
    }

    validateBasePaths(cl, byBasePath.keySet(), discovered);
    this.homes = applyHomes(discovered, byBasePath, asked);

    var byRoute = new LinkedHashMap<String, List<io.mateu.uidl.data.Access>>();
    byBasePath.forEach(
        (basePath, bucket) ->
            bucket
                .values()
                .forEach(
                    entry -> {
                      var also = asked.getOrDefault(entry, List.of());
                      if (!also.isEmpty()) {
                        byRoute.put(normalize(prefix(basePath, entry.route())), also);
                      }
                    }));
    this.gates = Map.copyOf(byRoute);

    var entries = new ArrayList<RouteEntry>();
    byBasePath.forEach(
        (basePath, bucket) ->
            bucket
                .values()
                .forEach(
                    entry ->
                        entries.add(
                            withRoute(
                                entry,
                                prefix(basePath, entry.route()),
                                entry.hasParent() ? prefix(basePath, entry.parent()) : null))));
    return new RouteTable(entries);
  }

  /**
   * Applies each mount's {@code home} to its bucket of relative routes and answers the VALID homes
   * by base path. A home that names no route of its mount (or carries {@code :params}, which a root
   * cannot fill) is warned about once and ignored — the mount behaves as if it declared none. When
   * the mount authors no root route {@code ""}, the root becomes an alias of the home entry (same
   * definition, view model and parameters), so every consumer of the table — server resolution, the
   * static bundle, the browser's route resolution over the shipped table — renders the home page at
   * the root. An authored {@code ""} (typically the app shell) always wins: explicit beats derived;
   * the shell then lands on the home through {@link #mountHomeFor}.
   */
  private static Map<String, String> applyHomes(
      List<Mount> discovered,
      Map<String, LinkedHashMap<String, RouteEntry>> byBasePath,
      Map<RouteEntry, List<io.mateu.uidl.data.Access>> asked) {
    var valid = new LinkedHashMap<String, String>();
    for (var mount : discovered) {
      var home = mount.home();
      if (home == null || home.isEmpty() || valid.containsKey(mount.basePath())) {
        continue;
      }
      var bucket = byBasePath.get(mount.basePath());
      var homeEntry = bucket == null ? null : bucket.get(home);
      if (homeEntry == null || home.contains(":")) {
        var key = mount.descriptor() + "#" + home;
        if (WARNED_HOMES.add(key)) {
          log.warn(
              "Mount {} declares home '{}', which {}; ignoring it",
              mount.descriptor() != null ? mount.descriptor() : "/" + mount.basePath(),
              home,
              homeEntry == null
                  ? "is not a route of the mount"
                  : "has path parameters the mount root cannot fill");
        }
        continue;
      }
      valid.put(mount.basePath(), home);
      if (!bucket.containsKey("")) {
        bucket.put(
            "",
            new RouteEntry(
                "",
                homeEntry.definition(),
                homeEntry.viewModel(),
                homeEntry.fixedParams(),
                homeEntry.defaultParams(),
                null,
                null,
                homeEntry.state(),
                homeEntry.appState(),
                homeEntry.data(),
                homeEntry.appData(),
                null,
                homeEntry.show(),
                homeEntry.access(),
                null,
                homeEntry.title(),
                homeEntry.kind()));
        asked.put(bucket.get(""), asked.getOrDefault(homeEntry, List.of()));
      }
    }
    return valid;
  }

  /**
   * The validated mount homes (base path → home route, both relative, no slashes) found by the last
   * {@link #authoredFrom} on this registry — empty before it ran.
   */
  public Map<String, String> mountHomes() {
    var loaded = homes;
    return loaded == null ? Map.of() : Map.copyOf(loaded);
  }

  /**
   * The validated {@code home} (relative to its mount, no slashes) of the mount that owns {@code
   * route}, or {@code null} when that mount declares none (or an invalid one). This is what an app
   * shell bound to the mount root lands on when it declares no {@code homeRoute:} itself.
   */
  public String mountHomeFor(String route) {
    authored(); // ensures the scan ran
    var normalized = normalize(route);
    Mount best = null;
    for (var mount : mounts()) {
      var basePath = mount.basePath();
      var owns =
          basePath.isEmpty()
              || normalized.equals(basePath)
              || normalized.startsWith(basePath + "/");
      if (owns && (best == null || basePath.length() > best.basePath().length())) {
        best = mount;
      }
    }
    var loaded = homes;
    return best == null || loaded == null ? null : loaded.get(best.basePath());
  }

  /**
   * Warns when a route file declares a {@code basePath} that matches no known mount — a {@code
   * type: UI} descriptor or a {@code @UI} class. The routes are still applied (they resolve as
   * absolute paths regardless), but the mismatch is almost always a typo against the owning
   * {@code @UI}, so it is named with both the declared value and what is available.
   */
  private void validateBasePaths(ClassLoader cl, Set<String> declared, List<Mount> discovered) {
    var known = new LinkedHashSet<String>();
    known.add("");
    for (var mount : discovered) {
      known.add(mount.basePath());
    }
    for (var entry : derivedFrom(cl).routes()) {
      known.add(normalize(entry.route()));
    }
    if (known.size() == 1) {
      // Only the root is known: there is no annotation index and no descriptor to validate
      // against (a unit test or a static bundle), so a mismatch cannot be told from a valid mount.
      return;
    }
    // The annotation index is only one producer: an app compiled with a framework annotation
    // processor alone (the Spring Boot starter's one-processor setup) writes no ui-registrations
    // for its OWN @UI classes — only the jars it depends on do —, so its @UI("/shop") was missing
    // here and a valid `basePath: /shop` was reported as matching no mount. The generated
    // controllers (every adapter) and the routed-class providers name every mount served.
    // Asked only when a basePath is still unknown: listing the controllers instantiates them, and
    // on Helidon MP (Jersey + Weld) doing that while the container starts bound a controller to
    // the injection manager of an earlier container in the same JVM (every later request: 500).
    if (!known.containsAll(declared)) {
      known.addAll(registeredMounts());
    }
    for (var basePath : declared) {
      if (!known.contains(basePath)) {
        log.error(
            "Route file declares basePath '{}', which matches no @UI mount. Known mounts: {}. The"
                + " routes are applied as-is, but this is almost certainly a typo against the owning"
                + " @UI base path.",
            basePath,
            known);
      }
    }
  }

  /**
   * The mounts the container serves, normalized like a {@code basePath}: the base url of every
   * generated {@link io.mateu.core.infra.MateuController} and the {@code @UI} path of every {@link
   * io.mateu.uidl.interfaces.RoutedClassProvider}'s class. Empty when the container is not up yet
   * (a unit test, a bundle build) — never fails.
   */
  static Set<String> registeredMounts() {
    var mounts = new LinkedHashSet<String>();
    try {
      if (!MateuBeanProvider.isInitialized()) {
        return mounts;
      }
      var controllers = MateuBeanProvider.getBeans(io.mateu.core.infra.MateuController.class);
      if (controllers != null) {
        for (var controller : controllers) {
          var baseUrl = controller.getBaseUrl();
          if (baseUrl != null) {
            mounts.add(normalize(baseUrl));
          }
        }
      }
      var providers =
          MateuBeanProvider.getBeans(io.mateu.uidl.interfaces.RoutedClassProvider.class);
      if (providers != null) {
        for (var provider : providers) {
          var type = provider.routedClass();
          var ui = type == null ? null : type.getAnnotation(io.mateu.uidl.annotations.UI.class);
          if (ui != null) {
            mounts.add(normalize(ui.value()));
          }
        }
      }
    } catch (Throwable t) {
      log.debug("Route registry: could not list the registered mounts ({})", t.toString());
    }
    return mounts;
  }

  /** What the access keys at the root of {@code resourcePath} ask of the caller. */
  private static List<io.mateu.uidl.data.Access> gatesOfFile(ClassLoader cl, String resourcePath) {
    if (resourcePath == null) {
      return List.of();
    }
    try {
      return io.mateu.core.application.security.YamlAccess.gatesOf(
          SpecsIndex.of(io.mateu.core.infra.dev.DevSpecs.classLoader(cl)).tree(resourcePath));
    } catch (Exception e) {
      throw new IllegalStateException("cannot read who may open " + resourcePath, e);
    }
  }

  /** Reads a route file (a {@code routes:} envelope or a bare list) into relative-route entries. */
  private List<RouteEntry> readRouteEntries(
      ClassLoader classLoader,
      String resourcePath,
      List<io.mateu.uidl.data.Access> ofUi,
      Map<RouteEntry, List<io.mateu.uidl.data.Access>> asked) {
    try (InputStream is =
        io.mateu.core.infra.dev.DevSpecs.classLoader(classLoader)
            .getResourceAsStream(resourcePath)) {
      if (is == null) {
        return List.of();
      }
      var root = yaml.readTree(is);
      if (root == null) {
        return List.of();
      }
      var routesNode = root.has("routes") ? root.get("routes") : root;
      if (!routesNode.isArray()) {
        return List.of();
      }
      var entries = new ArrayList<RouteEntry>();
      // what the file asks for, and the UI that lists it, holds for all its routes
      var ofFile = new ArrayList<>(ofUi);
      ofFile.addAll(io.mateu.core.application.security.YamlAccess.gatesOf(root));
      for (var node : routesNode) {
        flattenNode(node, null, "", entries, ofFile, asked);
      }
      return entries;
    } catch (Exception e) {
      log.warn("Failed to read route file {}: {}", resourcePath, e.getMessage());
      return List.of();
    }
  }

  /**
   * Flattens one authored node and its nested {@code children} into flat entries. A child's route
   * is composed RELATIVE to its parent ({@code orders} under {@code use-cases/rra} becomes {@code
   * use-cases/rra/orders}) and carries the parent's route as {@link RouteEntry#parent}, so the
   * sub-route renders into the parent screen's slot instead of replacing the page. Routes are still
   * relative to the mount here; the base path is applied afterwards.
   */
  private void flattenNode(
      com.fasterxml.jackson.databind.JsonNode node,
      String parentRoute,
      String prefix,
      List<RouteEntry> out,
      List<io.mateu.uidl.data.Access> ofFile,
      Map<RouteEntry, List<io.mateu.uidl.data.Access>> asked) {
    var gates = new ArrayList<>(io.mateu.core.application.security.YamlAccess.gatesOf(node));
    gates.addAll(ofFile);
    var relative = normalize(node.hasNonNull("route") ? node.get("route").asText() : "");
    var full = prefix.isEmpty() ? relative : relative.isEmpty() ? prefix : prefix + "/" + relative;
    out.add(
        new RouteEntry(
            full,
            // The authoring key for the layout file is `layout:`; the RouteEntry field / wire key
            // is `definition`.
            node.hasNonNull("layout") ? node.get("layout").asText() : null,
            node.hasNonNull("viewModel") ? node.get("viewModel").asText() : null,
            paramsOf(node, "fixedParams"),
            paramsOf(node, "defaultParams"),
            parentRoute,
            null,
            paramsOf(node, "state"),
            paramsOf(node, "appState"),
            dataSourceOf(node, "data"),
            dataSourceOf(node, "appData"),
            node.hasNonNull("defaultChild") ? normalize(node.get("defaultChild").asText()) : null,
            node.hasNonNull("show") ? node.get("show").asText() : null,
            // the first is the entry's own, so that whoever reads it knows it is restricted
            gates.isEmpty() ? null : gates.get(0),
            displayOf(node),
            node.hasNonNull("title") ? node.get("title").asText() : null,
            kindOf(node)));
    if (gates.size() > 1) {
      asked.put(out.get(out.size() - 1), List.copyOf(gates.subList(1, gates.size())));
    }
    var childrenNode = node.get("children");
    if (childrenNode != null && childrenNode.isArray()) {
      for (var child : childrenNode) {
        flattenNode(child, full, full, out, ofFile, asked);
      }
    }
  }

  /**
   * The authored {@code display:} of a route node — {@code page} or {@code slot}, any other value
   * WARNs once and counts as not declared (the default applies).
   */
  private static String displayOf(com.fasterxml.jackson.databind.JsonNode node) {
    if (!node.hasNonNull("display")) {
      return null;
    }
    var value = node.get("display").asText().trim().toLowerCase(java.util.Locale.ROOT);
    if (RouteEntry.DISPLAY_PAGE.equals(value) || RouteEntry.DISPLAY_SLOT.equals(value)) {
      return value;
    }
    log.warn(
        "Route '{}' declares display '{}': expected 'page' or 'slot'; using the default",
        node.hasNonNull("route") ? node.get("route").asText() : "",
        value);
    return null;
  }

  /**
   * The authored {@code kind:} of a route node — {@code collection} or {@code record}, any other
   * value WARNs and counts as not declared (the kind is inferred from the route).
   */
  private static String kindOf(com.fasterxml.jackson.databind.JsonNode node) {
    if (!node.hasNonNull("kind")) {
      return null;
    }
    var value = node.get("kind").asText().trim().toLowerCase(java.util.Locale.ROOT);
    if (RouteEntry.KIND_COLLECTION.equals(value) || RouteEntry.KIND_RECORD.equals(value)) {
      return value;
    }
    log.warn(
        "Route '{}' declares kind '{}': expected 'collection' or 'record'; inferring it",
        node.hasNonNull("route") ? node.get("route").asText() : "",
        value);
    return null;
  }

  /**
   * A route file is referenced relative to {@code specs/ui/}, or classpath-absolute with a slash.
   */
  private static String resolveRouteFilePath(String routeFile) {
    return routeFile.startsWith("/") ? routeFile.substring(1) : "specs/ui/" + routeFile;
  }

  /**
   * Prefix a relative route with the mount base path: {@code (back-office, orders) →
   * back-office/orders}.
   */
  private static String prefix(String basePath, String route) {
    if (basePath == null || basePath.isEmpty()) {
      return route;
    }
    return route == null || route.isEmpty() ? basePath : basePath + "/" + route;
  }

  private static RouteEntry withRoute(RouteEntry entry, String route, String parent) {
    return new RouteEntry(
        route,
        entry.definition(),
        entry.viewModel(),
        entry.fixedParams(),
        entry.defaultParams(),
        parent,
        entry.children(),
        entry.state(),
        entry.appState(),
        entry.data(),
        entry.appData(),
        entry.defaultChild(),
        entry.show(),
        entry.access(),
        entry.display(),
        entry.title(),
        entry.kind());
  }

  /**
   * Parses a {@code data}/{@code appData} node into a {@link RestDataSource}. A bare string is the
   * {@code data: countries} shorthand (a reference by name); an object may also carry inline
   * endpoint fields.
   */
  private static RestDataSource dataSourceOf(
      com.fasterxml.jackson.databind.JsonNode node, String field) {
    if (!node.hasNonNull(field)) {
      return null;
    }
    var n = node.get(field);
    if (n.isTextual()) {
      return RestDataSource.ref(n.asText());
    }
    if (n.isObject()) {
      return new RestDataSource(
          n.hasNonNull("ref") ? n.get("ref").asText() : null,
          n.hasNonNull("url") ? n.get("url").asText() : null,
          n.hasNonNull("method") ? n.get("method").asText() : null,
          null,
          n.hasNonNull("body") ? n.get("body").asText() : null,
          n.hasNonNull("itemsPath") ? n.get("itemsPath").asText() : null,
          n.hasNonNull("valuePath") ? n.get("valuePath").asText() : null,
          n.hasNonNull("labelPath") ? n.get("labelPath").asText() : null,
          n.hasNonNull("proxy") && n.get("proxy").asBoolean());
    }
    return null;
  }

  private Map<String, Object> paramsOf(com.fasterxml.jackson.databind.JsonNode node, String field) {
    if (!node.hasNonNull(field) || !node.get(field).isObject()) {
      return Map.of();
    }
    var params = new LinkedHashMap<String, Object>();
    node.get(field)
        .fields()
        .forEachRemaining(
            entry -> params.put(entry.getKey(), yaml.convertValue(entry.getValue(), Object.class)));
    return params;
  }

  /** Routes are relative to the mount, so a leading or trailing slash carries no meaning. */
  private static String normalize(String route) {
    return io.mateu.core.infra.Slashes.trim(route);
  }
}
