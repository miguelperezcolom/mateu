package io.mateu.core.application.runaction;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.uidl.fluent.Component;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.io.InputStream;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * Loads a page defined in a YAML file under {@code specs/ui/} on the classpath.
 *
 * <p>Two shapes are supported:
 *
 * <ul>
 *   <li><b>Bare layout</b> (legacy): the whole file is a component tree ({@code type: ...}). It
 *       renders as a static, unbound page — good for help/landing screens with no behaviour.
 *   <li><b>Page envelope</b>: a {@code layout:} key holds the component tree and an optional {@code
 *       viewModel:} key names a Java class. When present, that class is instantiated as the page's
 *       view model — it supplies the state, actions, validations and rules — while the YAML
 *       supplies the layout. This is the inverse of {@code @UISpec} (there the class points at the
 *       YAML; here the YAML points at the class), so a page can be authored as a file that
 *       references a plain, unannotated logic class.
 * </ul>
 *
 * The binding between the YAML layout and the ModelView is by convention, exactly as everywhere
 * else in Mateu: a {@code FormField id="name"} binds to the ModelView's {@code name} property and a
 * {@code Button actionId="save"} to its {@code save()} method.
 */
@Slf4j
@Named
@Singleton
public class YamlUidlLoader implements io.mateu.core.infra.dev.SpecsCache {

  /** A parsed page spec: the layout, plus the ModelView class name when the YAML declares one. */
  /**
   * A parsed page spec.
   *
   * @param layout an explicit layout — a SNAPSHOT, which takes the screen out of inference for good
   * @param delta what a human changed about the INFERRED layout. The two are alternatives: a delta
   *     lets the screen keep re-deriving, so a field the model grows later still appears. See
   *     {@link io.mateu.uidl.data.LayoutDelta}.
   */
  public record YamlPageSpec(
      String modelView,
      Component layout,
      io.mateu.uidl.data.LayoutDelta delta,
      java.util.List<io.mateu.uidl.fluent.Action> actions,
      java.util.List<io.mateu.uidl.fluent.Trigger> triggers,
      JsonNode source,
      java.util.Set<String> refusedActions,
      java.util.Set<String> lockedFields,
      String pageType,
      java.util.Set<String> hiddenFields) {

    public YamlPageSpec {
      refusedActions = refusedActions == null ? java.util.Set.of() : refusedActions;
      lockedFields = lockedFields == null ? java.util.Set.of() : lockedFields;
      hiddenFields = hiddenFields == null ? java.util.Set.of() : hiddenFields;
    }

    /** As the canonical constructor, with no field hidden from the caller. */
    public YamlPageSpec(
        String modelView,
        Component layout,
        io.mateu.uidl.data.LayoutDelta delta,
        java.util.List<io.mateu.uidl.fluent.Action> actions,
        java.util.List<io.mateu.uidl.fluent.Trigger> triggers,
        JsonNode source,
        java.util.Set<String> refusedActions,
        java.util.Set<String> lockedFields,
        String pageType) {
      this(
          modelView,
          layout,
          delta,
          actions,
          triggers,
          source,
          refusedActions,
          lockedFields,
          pageType,
          null);
    }

    public YamlPageSpec(
        String modelView,
        Component layout,
        io.mateu.uidl.data.LayoutDelta delta,
        java.util.List<io.mateu.uidl.fluent.Action> actions,
        java.util.List<io.mateu.uidl.fluent.Trigger> triggers) {
      this(modelView, layout, delta, actions, triggers, null, null, null, null);
    }

    /** As the canonical constructor, with no declared {@code pageType:} (inferred). */
    public YamlPageSpec(
        String modelView,
        Component layout,
        io.mateu.uidl.data.LayoutDelta delta,
        java.util.List<io.mateu.uidl.fluent.Action> actions,
        java.util.List<io.mateu.uidl.fluent.Trigger> triggers,
        JsonNode source,
        java.util.Set<String> refusedActions,
        java.util.Set<String> lockedFields) {
      this(modelView, layout, delta, actions, triggers, source, refusedActions, lockedFields, null);
    }

    /**
     * Whether this spec depends on WHO asks or in which LANGUAGE — it declares access keys or
     * {@code ${i18n.…}} expressions — and so must be re-derived per request ({@link
     * YamlUidlLoader#loadSpec(String, io.mateu.uidl.interfaces.HttpRequest)}).
     */
    public boolean dependsOnRequest() {
      return source != null;
    }

    public YamlPageSpec(String modelView, Component layout) {
      this(
          modelView,
          layout,
          io.mateu.uidl.data.LayoutDelta.empty(),
          java.util.List.of(),
          java.util.List.of());
    }

    public YamlPageSpec(String modelView, Component layout, io.mateu.uidl.data.LayoutDelta delta) {
      this(modelView, layout, delta, java.util.List.of(), java.util.List.of());
    }

    public YamlPageSpec(
        String modelView,
        Component layout,
        io.mateu.uidl.data.LayoutDelta delta,
        java.util.List<io.mateu.uidl.fluent.Action> actions) {
      this(modelView, layout, delta, actions, java.util.List.of());
    }
  }

  // Specs are static files, so parse once and cache by (normalized) route. A miss is cached as
  // NONE so an unmatched route — checked on every request that has no Java class — doesn't hit the
  // classpath each time. (Editing a YAML during development needs a restart to be picked up.)
  private static final YamlPageSpec NONE = new YamlPageSpec(null, null);

  private final ObjectMapper mapper;
  private final ConcurrentHashMap<String, YamlPageSpec> byRoute = new ConcurrentHashMap<>();

  /** What could not be read, for the log and a development-mode not-found page. */
  private final YamlSpecProblems specProblems = new YamlSpecProblems();

  /** The definitions this loader could not read (see {@link YamlSpecProblems}). */
  public YamlSpecProblems specProblems() {
    return specProblems;
  }

  /**
   * The mount's route registry. When a route's entry names a {@code definition}, THAT file is the
   * layout — instead of the {@code specs/ui/<route>.yaml} convention, which ties a screen's layout
   * to its URL and so prevents one definition from serving several routes.
   */
  private final RouteRegistry routeRegistry;

  /** The translation catalogue {@code ${i18n.…}} expressions are resolved against. */
  private final io.mateu.core.application.i18n.TranslationRegistry translations;

  /**
   * The app's field types ({@code specs/ui/types.yaml} + code suppliers): a field or column naming
   * one by {@code fieldType:} takes the type's attributes as defaults before it is built.
   */
  private final FieldTypeRegistry fieldTypes;

  @jakarta.inject.Inject
  public YamlUidlLoader(
      RouteRegistry routeRegistry,
      io.mateu.core.application.i18n.TranslationRegistry translations,
      FieldTypeRegistry fieldTypes) {
    this.mapper = YamlUidlMapperFactory.create();
    this.routeRegistry = routeRegistry;
    this.translations =
        translations == null
            ? new io.mateu.core.application.i18n.TranslationRegistry()
            : translations;
    this.fieldTypes = fieldTypes == null ? new FieldTypeRegistry() : fieldTypes;
    io.mateu.core.infra.dev.DevSpecs.register(this);
  }

  public YamlUidlLoader(
      RouteRegistry routeRegistry,
      io.mateu.core.application.i18n.TranslationRegistry translations) {
    this(routeRegistry, translations, new FieldTypeRegistry());
  }

  public YamlUidlLoader(RouteRegistry routeRegistry, FieldTypeRegistry fieldTypes) {
    this(routeRegistry, new io.mateu.core.application.i18n.TranslationRegistry(), fieldTypes);
  }

  public YamlUidlLoader(RouteRegistry routeRegistry) {
    this(
        routeRegistry,
        new io.mateu.core.application.i18n.TranslationRegistry(),
        new FieldTypeRegistry());
  }

  /** Dev mode: a spec changed — every parsed definition is read again on next use. */
  @Override
  public void invalidateSpecs() {
    byRoute.clear();
    bySpecPath.clear();
    bindings = null;
    menuRoutes = null;
    menuApps = null;
    declaredPlaces = null;
    filesNoRouteNames = null;
    saidNamesNoClass.clear();
    restrictingFiles = null;
    homesNotKnown = null;
    menusMatter = null;
    askedMenus.clear();
    heardInMenus.clear();
    drawnEntries.clear();
    entriesHeard.clear();
    entriesFailed = null;
    appsWithMenusInCode = null;
    menusSaid = null;
    menusHeard = null;
    specProblems.reset();
  }

  /** Without a registry: the convention alone, as before it existed. */
  public YamlUidlLoader() {
    this(new RouteRegistry());
  }

  /**
   * Parse a YAML page from raw TEXT (not the classpath) into its layout component — the
   * live-preview path for the visual builder, which sends the editor's current, unsaved content.
   * Envelope-aware: unwraps {@code layout:} when present, else treats the whole doc as the layout.
   * Null on blank/invalid input.
   */
  public Component parseText(String yaml) {
    return parseTextReporting(yaml).component();
  }

  /**
   * What {@link #parseText} read, and — when it read nothing — WHY, in the same one-paragraph form
   * a broken spec file is reported in ({@code line N (path): what is wrong}). {@code parseText}
   * answers null for blank and for invalid input alike, which left the visual builder's preview and
   * the MCP authoring tools saying "invalid" with no reason.
   *
   * @param component the layout, or null
   * @param problem why there is no layout (null when there is one, or the text is blank, or it is a
   *     {@code layoutDelta:} envelope — which has no explicit layout on purpose)
   */
  public record ParsedText(Component component, String problem) {}

  /** {@link #parseText}, keeping the reason a definition could not be read. */
  public ParsedText parseTextReporting(String yaml) {
    if (yaml == null || yaml.isBlank()) {
      return new ParsedText(null, null);
    }
    try {
      return new ParsedText(layoutOf(mapper.readTree(yaml)), null);
    } catch (Exception e) {
      var problem = YamlSpecProblems.describeText(yaml, e);
      log.warn("Failed to parse YAML preview: {}", problem);
      return new ParsedText(null, problem);
    }
  }

  /** Load a layout from an explicit spec path (the {@code @UISpec} path); envelope-aware. */
  public Component loadFromSpec(String specPath) {
    // @UISpec paths come from annotations — a finite set — and the file is static: parse it once
    // instead of on every render of the class (the route-keyed specs were already cached).
    var cached =
        bySpecPath.computeIfAbsent(specPath, path -> Optional.ofNullable(parseSpecFile(path)));
    return cached.orElse(null);
  }

  private final ConcurrentHashMap<String, Optional<Component>> bySpecPath =
      new ConcurrentHashMap<>();

  private Component parseSpecFile(String specPath) {
    var resource = resolve(specPath);
    if (resource == null) {
      log.warn("No YAML spec found at classpath:{}", specPath);
      return null;
    }
    String text = null;
    try (var is = resource) {
      text = new String(is.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
      var layout = layoutOf(mapper.readTree(text));
      specProblems.clear(specPath);
      return layout;
    } catch (Exception e) {
      var problem = YamlSpecProblems.describe(specPath, text, e);
      log.warn("Could not read the definition {}", problem);
      specProblems.record(specPath, problem);
      return null;
    }
  }

  /**
   * The parsed spec for a route ({@code specs/ui/<route>.yaml}), or {@code null} when there is
   * none.
   */
  public YamlPageSpec loadSpec(String route) {
    var key = normalize(route);
    var spec = byRoute.get(key);
    if (spec == null) {
      spec = parseSpec(key);
      // The key is the CONCRETE request route — customers/1, customers/2, … — so an uncapped map
      // grows with every record anyone opens (and with any path a client cares to send). Past the
      // cap, answer without remembering: correct, just one classpath lookup slower.
      if (byRoute.size() < MAX_CACHED_ROUTES) {
        byRoute.putIfAbsent(key, spec);
      }
    }
    return spec == NONE ? null : spec;
  }

  static final int MAX_CACHED_ROUTES = 4096;

  /** Before the path of a file a class names, where a route goes. No request's route has one. */
  private static final String CLASS_FILE = "\0";

  /** The file a view class names for its layout ({@code @UISpec}), as this request sees it. */
  public YamlPageSpec loadClassSpec(
      String specPath, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    refuse(problemOf(CLASS_FILE + specPath));
    return loadSpec(CLASS_FILE + specPath, httpRequest);
  }

  /**
   * {@link #loadClassSpec} of the file {@code type} names, or null when it names none: for what
   * draws a view, or sends its state, without its route.
   */
  public static YamlPageSpec specOf(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var named =
        type == null
            ? null
            : io.mateu.core.infra.reflection.MetaAnnotations.find(
                type, io.mateu.uidl.annotations.UISpec.class);
    if (named == null || !io.mateu.uidl.di.MateuBeanProvider.isInitialized()) {
      return null;
    }
    var loader = io.mateu.uidl.di.MateuBeanProvider.getBean(YamlUidlLoader.class);
    if (loader == null || httpRequest == null) {
      return loader == null ? null : loader.loadClassSpec(named.value(), httpRequest);
    }
    // asked of every field of every row: read once per request
    var key = CLASS_SPEC + named.value();
    if (httpRequest.getAttribute(key) instanceof YamlPageSpec known) {
      return known;
    }
    var spec = loader.loadClassSpec(named.value(), httpRequest);
    if (spec != null) {
      httpRequest.setAttribute(key, spec);
    }
    return spec;
  }

  private static final String CLASS_SPEC = "mateu.classSpec:";

  /** Where the layout file {@code type} names is kept, or null when it names none. */
  private static String classFileOf(String type) {
    var view = classNamed(type);
    var named =
        view == null
            ? null
            : io.mateu.core.infra.reflection.MetaAnnotations.find(
                view, io.mateu.uidl.annotations.UISpec.class);
    return named == null ? null : CLASS_FILE + named.value();
  }

  /**
   * The server-side half of the YAML access keys, applied to every request before anything runs:
   *
   * <ul>
   *   <li>a route whose {@code access:} (or an ancestor's) the caller does not satisfy is refused
   *       with 403, exactly like a class-level {@code @EyesOnly} on a {@code @UI};
   *   <li>a declared action whose {@code access:} the caller does not satisfy is refused with 403
   *       when it reaches the server anyway (dispatched, or proxied through {@code __restfetch__});
   *   <li>the values of fields hidden or made read-only for the caller are dropped from the
   *       incoming state, so a locked field keeps its server value rather than the client's.
   * </ul>
   *
   * @return the command to run (possibly with a narrowed state)
   * @throws io.mateu.core.application.security.MateuForbiddenException when refused
   */
  public RunActionCommand guard(RunActionCommand command) {
    return guardIn(command);
  }

  /**
   * {@code route} as the AUTHORED table holds it, for a request served by the non-root mount {@code
   * mount} ({@code shop}): routes of a class-declared mount are authored absolute (a {@code type:
   * Routes} file tagged {@code basePath: /shop} is prefixed on load) while the browser asks
   * relative to the mount ({@code /orders}). Every YAML lookup is by route, so a definition-only
   * route of such a file answered "Page not found". Returned as it came when the mount is the root,
   * the route already names it, or the mount authors nothing there.
   */
  public String authoredRouteIn(String route, String mount) {
    if (route == null
        || mount == null
        || mount.isEmpty()
        || io.mateu.core.application.MountPaths.startsWithMount(route, mount)) {
      return route;
    }
    var query = route.indexOf('?');
    var path = query < 0 ? route : route.substring(0, query);
    if (path.replaceAll("^/+", "").isEmpty()) {
      return route;
    }
    var absolute = io.mateu.core.application.MountPaths.withMount(mount, path);
    return routeRegistry.authored().match(absolute.substring(1)).isPresent()
            || routeRegistry.authored().match(absolute).isPresent()
        ? (query < 0 ? absolute : absolute + route.substring(query))
        : route;
  }

  /** {@link #authoredRouteIn(String, String)} for the mount the request was served by. */
  public String authoredRouteFor(String route, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (httpRequest == null) {
      return route;
    }
    try {
      return authoredRouteIn(
          route,
          io.mateu.core.application.MountPaths.normalize(
              httpRequest.getAttribute("baseUrl") instanceof String b ? b : null));
    } catch (RuntimeException e) {
      return route;
    }
  }

  /**
   * Refuses the caller a view none of whose own routes ({@code @UI}) they may open, wherever it is
   * asked for: {@code routes.yaml} may close a route without naming its class.
   */
  private void judgeByItsRoutes(String type, RunActionCommand command) {
    if (type == null
        || type.isBlank()
        || routeRegistry.authored().routes().stream()
            .noneMatch(io.mateu.uidl.data.RouteEntry::restrictsAccess)) {
      return;
    }
    var own = ownRoutesOf(type.trim());
    if (!own.isEmpty()
        && own.stream()
            .noneMatch(route -> routeRegistry.isReachable(route, command.httpRequest()))) {
      judge(own.iterator().next(), command);
    }
  }

  /**
   * Whether the caller may open record {@code id} of the list of class {@code type}. Only the
   * addresses the application gives the list count, never the one a request says: its own, or else
   * those of the menu entries that open it. One of them has to open the record. When it has none,
   * no closed address may hang from the page that shows it. {@code edits}: the address it is edited
   * at has to be open too.
   */
  public static boolean mayOpenRecord(
      Class<?> type, String id, boolean edits, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (id == null
        || id.isEmpty()
        || httpRequest == null
        || !(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return true;
    }
    if (loader.recordReachable(classOf(type), id, edits, httpRequest)) {
      return true;
    }
    log.warn("The caller may not open the address of a record of {}", type.getName());
    return false;
  }

  /** The name of a list's class, without the proxy a container puts over it. */
  private static String classOf(Class<?> type) {
    while (type.getName().contains("$$") && type.getSuperclass() != null) {
      type = type.getSuperclass();
    }
    return type.getName();
  }

  /**
   * What is closed to a caller among the records of a list.
   *
   * @param addresses the addresses closed to them that say something of those records
   * @param mayOpen {@link #mayOpenRecord} for many records: what it needs is looked up once
   */
  public record ClosedRecords(
      java.util.List<String> addresses, java.util.function.Predicate<String> mayOpen) {}

  /** Null when nothing is closed to the caller. */
  public static ClosedRecords closedRecordsOf(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return null;
    }
    // the address for editing one, or for a new one, closes none of them
    var closed =
        loader.closedOf(classOf(type), httpRequest).stream()
            .filter(entry -> !entry.route().matches(".*/(edit|new)/?"))
            .toList();
    return closed.isEmpty()
        ? null
        : new ClosedRecords(
            closed.stream().map(io.mateu.uidl.data.RouteEntry::route).toList(),
            loader.openRecordsOf(classOf(type), closed, false, httpRequest));
  }

  /** Whether an address closed to the caller says something of the records of a list. */
  public static boolean closesRecordsOf(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return httpRequest != null
        && httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader
        && !loader.closedOf(classOf(type), httpRequest).isEmpty();
  }

  /** The entries of the routes file whose address is closed to the caller. */
  private java.util.List<io.mateu.uidl.data.RouteEntry> closedRoutes(
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return routeRegistry.authored().routes().stream()
        .filter(entry -> entry.route() != null)
        .filter(entry -> !routeRegistry.isReachable(entry.route(), httpRequest))
        .toList();
  }

  private java.util.List<io.mateu.uidl.data.RouteEntry> closedOf(
      String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var closed = closedRoutes(httpRequest);
    if (closed.isEmpty()) {
      return java.util.List.of();
    }
    var lists = new java.util.LinkedHashSet<>(ownRoutesOf(type));
    if (lists.isEmpty()) {
      menuPlaces(httpRequest)
          .getOrDefault(type, java.util.List.of())
          .forEach(place -> lists.addAll(place.addresses()));
    }
    return closed.stream()
        .filter(
            entry -> {
              var address = normalize(entry.route());
              var segments = java.util.Arrays.asList(address.split("/"));
              return lists.isEmpty()
                  ? java.util.stream.IntStream.rangeClosed(1, Math.min(2, segments.size()))
                      .mapToObj(n -> segments.subList(segments.size() - n, segments.size()))
                      .anyMatch(last -> isOf(entry, type, String.join("/", last)))
                  : lists.stream()
                      .anyMatch(list -> alike(start(address, list), start(list, address)));
            })
        .sorted(java.util.Comparator.comparing(io.mateu.uidl.data.RouteEntry::route))
        .toList();
  }

  /**
   * The classes the application serves, whichever the app is: those with an address of their own
   * and those a menu opens.
   */
  public static java.util.Set<Class<?>> served(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var out = new java.util.LinkedHashSet<Class<?>>();
    if (httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader) {
      out.addAll(loader.menuApps());
      loader.menuPlaces(httpRequest).keySet().stream()
          .map(YamlUidlLoader::classNamed)
          .filter(java.util.Objects::nonNull)
          .forEach(out::add);
    }
    return out;
  }

  /**
   * Whether some list that declares class {@code record} as a part of itself (its records' page or
   * one of their forms, its filters, or a class nested in one of them) is closed to the caller, by
   * an address or by a role on the class of the list. Not when the class is a page of its own, nor,
   * unless an address closes the very class of the records, when a page they may open leads to it
   * without that list.
   */
  public static boolean isOfAClosedList(
      Class<?> record, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return false;
    }
    if (loader.isDeclaredPage(classOf(record)) || !loader.mayBeOfAClosedList(record, httpRequest)) {
      return false;
    }
    var served = served(httpRequest);
    if (served.contains(record)) {
      return false;
    }
    var lists = listsOf(record, served, null);
    if (lists.isEmpty()) {
      return false;
    }
    return lists.stream()
            .anyMatch(
                list ->
                    recordClassesOf(list).contains(record) && closesRecordsOf(list, httpRequest))
        || (lists.stream().anyMatch(list -> closes(list, record, httpRequest))
            && loader.openPages(httpRequest).stream()
                .noneMatch(
                    page -> leadsTo(page, record, httpRequest, new java.util.HashSet<>(), 4)));
  }

  /**
   * Whether a class, a list or a view, is only within lists that open none of it to the caller: it
   * has no page of its own, one of those lists declares it (its records, its filters, what its
   * actions answer, what is nested in them, and the lists and selectors there), and no page they
   * may open leads to it.
   */
  public static boolean isOnlyOfClosedLists(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (httpRequest == null
        || !(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return false;
    }
    if (loader.isDeclaredPage(classOf(type)) || !loader.mayBeOfAClosedList(type, httpRequest)) {
      return false;
    }
    var served = served(httpRequest);
    var name = classOf(type);
    if (isIn(served, name)) {
      return false;
    }
    var lists = new java.util.LinkedHashSet<Class<?>>();
    served.forEach(page -> lists.addAll(LISTS_IN.get(page)));
    return lists.stream()
            .anyMatch(
                list ->
                    (isIn(EVERYTHING_OF_ITS_RECORDS.get(list), name)
                            && !loader.opensSomeRecord(list, httpRequest))
                        || (isIn(EVERYTHING_BESIDE_ITS_RECORDS.get(list), name)
                            && !isListForTheCaller(list, httpRequest)))
        && !isIn(loader.openTo(httpRequest), name);
  }

  private static boolean isIn(java.util.Set<Class<?>> classes, String name) {
    return classes.stream().anyMatch(one -> one.getName().equals(name));
  }

  /** Whether the caller may open one of its records: any other, or one with a rule of its own. */
  private boolean opensSomeRecord(Class<?> list, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!isListForTheCaller(list, httpRequest)) {
      return false;
    }
    var closed = closedRecordsOf(list, httpRequest);
    return closed == null
        || java.util.stream.Stream.concat(
                java.util.stream.Stream.of("any-other"),
                routeRegistry.authored().routes().stream()
                    .filter(entry -> entry.route() != null)
                    .flatMap(entry -> java.util.Arrays.stream(entry.route().split("/")))
                    .filter(id -> !id.isBlank() && !id.contains(":"))
                    .filter(id -> !id.equals("new") && !id.equals("edit")))
            .distinct()
            .anyMatch(closed.mayOpen());
  }

  /** Every class that the pages the caller may open lead to. */
  private java.util.Set<Class<?>> openTo(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return reachedFrom(
        openPages(httpRequest),
        type ->
            io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
                type, httpRequest),
        type -> {
          var next = new java.util.LinkedHashSet<Class<?>>();
          for (var field : fieldsOf(type)) {
            if (isShownTo(type, field, httpRequest)) {
              next.addAll(namedBy(field));
            }
          }
          var isList = io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type);
          var opensRecords = isList && opensSomeRecord(type, httpRequest);
          next.addAll(
              answeredBy(
                  type,
                  method ->
                      (!isList || opensRecords || !isOfARecord(method))
                          && isAnAction(method, type)
                          && isShownTo(type, method, httpRequest)));
          if (isList) {
            next.addAll(
                opensRecords ? recordsOf(type) : java.util.Collections.singleton(filtersOf(type)));
          }
          return next;
        });
  }

  /** Refuses a class that the state of a request names when nothing open to the caller has it. */
  public static void ensureOpen(Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
            type, httpRequest)
        || isOnlyOfClosedLists(type, httpRequest)
        || (isOfAClosedList(type, httpRequest) && openListsOf(type, httpRequest).isEmpty())) {
      throw new io.mateu.core.application.security.MateuForbiddenException(
          "nothing open to the caller has it: " + type.getName());
    }
  }

  /** Whether a list is closed to the caller, or its records are when the class is of them. */
  private static boolean closes(
      Class<?> list, Class<?> part, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return isClosedByRole(list, httpRequest)
        || (isOfTheFilters(list, part) && !isListForTheCaller(list, httpRequest))
        || (RECORD_PARTS_OF.get(list).contains(part) && closesRecordsOf(list, httpRequest));
  }

  /** Whether the class is of the filters of a list: they are for whoever may open the list. */
  public static boolean isOfTheFilters(Class<?> list, Class<?> part) {
    return FILTER_PARTS_OF.get(list).contains(part);
  }

  /** Whether the class of a list asks for a role the caller does not have. */
  public static boolean isClosedByRole(
      Class<?> list, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    while (list.getName().contains("$$") && list.getSuperclass() != null) {
      list = list.getSuperclass(); // a container's proxy
    }
    return !io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
        list, httpRequest);
  }

  /** Whether a list is for the caller: its class, and one of the places it is at, if it has any. */
  public static boolean isListForTheCaller(
      Class<?> list, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return !isClosedByRole(list, httpRequest)
        && (!(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)
            || loader.isAtAnOpenPlace(classOf(list), httpRequest));
  }

  private boolean isAtAnOpenPlace(String list, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var places = placesOf(list, httpRequest);
    return places == null || places.test(at -> routeRegistry.isReachable(at, httpRequest));
  }

  /** The lists in a page, whoever asks. */
  private static final ClassValue<java.util.Set<Class<?>>> LISTS_IN =
      new ClassValue<>() {
        @Override
        protected java.util.Set<Class<?>> computeValue(Class<?> page) {
          var lists = new java.util.LinkedHashSet<Class<?>>();
          listsIn(page, lists, null, 4);
          return java.util.Collections.unmodifiableSet(lists);
        }
      };

  private java.util.Set<Class<?>> openPages(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var pages = new java.util.LinkedHashSet<>(served(httpRequest));
    pages.removeIf(page -> !mayOpen(page, httpRequest));
    return pages;
  }

  /**
   * Whether the class is of some list that may be closed to the caller, going by what is known
   * without asking a menu built in code: what classes declare, and what those menus said when they
   * were drawn or asked, to anybody. They are asked for it only when nobody has seen them since the
   * application started.
   */
  private boolean mayBeOfAClosedList(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (appsWithMenusInCode().isEmpty()) {
      return true;
    }
    if (!heardInMenus.keySet().containsAll(appsWithMenusInCode())) {
      codeMenus(httpRequest);
    }
    hearDrawnEntries(httpRequest);
    var pages = new java.util.LinkedHashSet<>(menuApps());
    declaredPlaces().keySet().stream()
        .map(YamlUidlLoader::classNamed)
        .filter(java.util.Objects::nonNull)
        .forEach(pages::add);
    heardInMenus.values().forEach(pages::addAll);
    var name = classOf(type);
    var closesAddresses = !closedRoutes(httpRequest).isEmpty();
    return pages.stream()
        .flatMap(page -> LISTS_IN.get(page).stream())
        .distinct()
        .filter(
            list ->
                closesAddresses
                    || isClosedByRole(list, httpRequest)
                    || declaredPlaces().getOrDefault(classOf(list), java.util.List.of()).stream()
                        .anyMatch(place -> !place.seenBy(httpRequest)))
        .anyMatch(
            list ->
                isIn(PARTS_OF.get(list), name)
                    || isIn(EVERYTHING_OF_ITS_RECORDS.get(list), name)
                    || isIn(EVERYTHING_BESIDE_ITS_RECORDS.get(list), name));
  }

  /** App → the classes that its menu, drawn or asked, has said it opens. */
  private final ConcurrentHashMap<Class<?>, java.util.Set<Class<?>>> heardInMenus =
      new ConcurrentHashMap<>();

  /** App → the entries that its menu had when it was drawn, by the field or method they open. */
  private final ConcurrentHashMap<
          Class<?>, java.util.Map<String, io.mateu.uidl.interfaces.Actionable>>
      drawnEntries = new ConcurrentHashMap<>();

  /** The drawn entries whose class is known already. */
  private final java.util.Set<String> entriesHeard = ConcurrentHashMap.newKeySet();

  /** When the class of some drawn entry was last tried in vain; null if it never was. */
  private volatile Long entriesFailed;

  /**
   * The menu of an app is drawn: what it opens can be known then without asking it again. Its
   * entries are only noted, and nothing that goes wrong here is for whoever draws the menu.
   */
  public static void heardMenu(
      String app,
      java.util.Collection<? extends io.mateu.uidl.interfaces.Actionable> menu,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    try {
      if (httpRequest != null
          && httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader) {
        loader.appsWithMenusInCode().stream()
            .filter(type -> type.getName().equals(app))
            .forEach(
                type -> {
                  MenuRoutes.note(
                      menu,
                      loader.drawnEntries.computeIfAbsent(type, a -> new ConcurrentHashMap<>()));
                  loader.heard(type, java.util.Set.of());
                });
      }
    } catch (Exception | LinkageError | StackOverflowError | AssertionError e) {
      log.debug("the menu of {} is drawn, but not noted: {}", app, e.toString());
    }
  }

  /**
   * The classes of the entries noted when a menu was drawn, worked out when a request first needs
   * them. What holds them is created once. If it cannot be, the class that the field declares is
   * what is known, and it is tried again after a while.
   */
  private void hearDrawnEntries(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var failed = entriesFailed;
    if (failed != null && System.nanoTime() - failed < ASK_AGAIN) {
      return;
    }
    MenuRoutes.Holders holders = null;
    var someFailed = false;
    for (var drawn : drawnEntries.entrySet()) {
      for (var entry : drawn.getValue().entrySet()) {
        if (entriesHeard.contains(entry.getKey())) {
          continue;
        }
        if (holders == null) {
          holders = new MenuRoutes.Holders(null, httpRequest);
        }
        var opens = MenuRoutes.openedBy(entry.getValue(), holders);
        heard(
            drawn.getKey(),
            opens.stream().map(Class::getName).collect(java.util.stream.Collectors.toSet()));
        if (holders.failed(entry.getValue())) {
          someFailed = true;
        } else {
          entriesHeard.add(entry.getKey());
        }
      }
    }
    entriesFailed = someFailed ? (Long) System.nanoTime() : null;
  }

  private void heard(Class<?> app, java.util.Set<String> types) {
    var known = heardInMenus.computeIfAbsent(app, a -> ConcurrentHashMap.newKeySet());
    types.stream()
        .map(YamlUidlLoader::classNamed)
        .filter(java.util.Objects::nonNull)
        .forEach(known::add);
  }

  private volatile java.util.Set<Class<?>> appsWithMenusInCode;

  private java.util.Set<Class<?>> appsWithMenusInCode() {
    var known = appsWithMenusInCode;
    if (known == null) {
      known =
          menuApps().stream()
              .filter(MenuRoutes::buildsMenusInCode)
              .collect(java.util.stream.Collectors.toUnmodifiableSet());
      appsWithMenusInCode = known;
    }
    return known;
  }

  /** Whether a page holds an object of that class, or one of its actions says it answers one. */
  private static boolean leadsTo(
      Class<?> page,
      Class<?> target,
      io.mateu.uidl.interfaces.HttpRequest httpRequest,
      java.util.Set<Class<?>> seen,
      int depth) {
    if (depth == 0
        || page.isPrimitive()
        || page.isEnum()
        || isOfTheJdk(page)
        || !seen.add(page)
        || !io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
            page, httpRequest)) {
      return false;
    }
    // what closes the records of a list leaves its own actions open
    var withoutRecords =
        io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(page)
            && closesRecordsOf(page, httpRequest);
    if (withoutRecords && !isListForTheCaller(page, httpRequest)) {
      return false;
    }
    var next = new java.util.LinkedHashSet<Class<?>>();
    for (var field : io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(page)) {
      if (!withoutRecords && isShownTo(page, field, httpRequest)) {
        next.addAll(classesIn(field.getGenericType(), field.getType()));
      }
    }
    next.addAll(
        answeredBy(
            page,
            method ->
                !(withoutRecords && isOfARecord(method))
                    && isAnAction(method, page)
                    && isShownTo(page, method, httpRequest)));
    return next.contains(target)
        || next.stream().anyMatch(one -> leadsTo(one, target, httpRequest, seen, depth - 1));
  }

  /** Whether the page shows the field to the caller: its declaration, and the files of the page. */
  private static boolean isShownTo(
      Class<?> page,
      java.lang.reflect.Field field,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return io.mateu.core.domain.FieldAccess.mayRead(page, field, httpRequest);
  }

  /** Whether the caller may run the action: its declaration, and the files of the page. */
  private static boolean isShownTo(
      Class<?> page,
      java.lang.reflect.Method method,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!io.mateu.core.application.security.ActionMethods.isForTheCaller(method, httpRequest)) {
      return false;
    }
    for (Class<?> c = page;
        io.mateu.core.domain.FieldAccess.isApplicationType(c);
        c = c.getSuperclass()) {
      var named = specOf(c, httpRequest);
      if ((named != null && named.refusedActions().contains(method.getName()))
          || keptElsewhere(c, httpRequest).refused().contains(method.getName())) {
        return false;
      }
    }
    return true;
  }

  /** The lists that declare class {@code record}, on the pages the caller may open. */
  public static java.util.Set<Class<?>> openListsOf(
      Class<?> record, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return java.util.Set.of();
    }
    return listsOf(record, loader.openPages(httpRequest), httpRequest);
  }

  /**
   * Whether {@code type} is what some list served by the application, open or not, has forms of.
   */
  static boolean isOfAList(Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return !listsOf(type, served(httpRequest), null).isEmpty();
  }

  /** Every list in the pages the application serves, open or not. */
  static java.util.Set<Class<?>> listsServed(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var lists = new java.util.LinkedHashSet<Class<?>>();
    served(httpRequest).forEach(page -> lists.addAll(LISTS_IN.get(page)));
    return lists;
  }

  /** The lists the pages the caller may open show them. */
  static java.util.Set<Class<?>> listsOpen(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var lists = new java.util.LinkedHashSet<Class<?>>();
    if (httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader) {
      loader.openPages(httpRequest).forEach(page -> listsIn(page, lists, httpRequest, 4));
    }
    return lists;
  }

  /** Whether a page the caller may open, or a record of a list in one, says it has such objects. */
  static boolean isDeclaredInAnOpenPage(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return false;
    }
    var from = loader.openPages(httpRequest);
    listsOpen(httpRequest).forEach(list -> from.addAll(recordsOf(list)));
    return from.contains(type)
        || from.stream()
            .anyMatch(page -> leadsTo(page, type, httpRequest, new java.util.HashSet<>(), 4));
  }

  private boolean mayOpen(Class<?> page, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var own = ownRoutesOf(page.getName());
    return io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
            page, httpRequest)
        && (own.isEmpty()
            || own.stream().anyMatch(at -> routeRegistry.isReachable(at, httpRequest)));
  }

  /** {@code asking}: only what the pages show to them; all of it when null. */
  private static java.util.Set<Class<?>> listsOf(
      Class<?> record, java.util.Set<Class<?>> pages, io.mateu.uidl.interfaces.HttpRequest asking) {
    var lists = new java.util.LinkedHashSet<Class<?>>();
    pages.forEach(
        page -> {
          if (asking == null) {
            lists.addAll(LISTS_IN.get(page));
          } else {
            listsIn(page, lists, asking, 4);
          }
        });
    lists.removeIf(list -> !PARTS_OF.get(list).contains(record));
    return lists;
  }

  private static void listsIn(
      Class<?> page,
      java.util.Set<Class<?>> out,
      io.mateu.uidl.interfaces.HttpRequest asking,
      int depth) {
    if (depth == 0
        || page.isPrimitive()
        || page.isEnum()
        || isOfTheJdk(page)
        || (asking != null
            && !io.mateu.core.application.security.WireTypePolicy.classLevelAccessGranted(
                page, asking))) {
      return;
    }
    if (io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(page)) {
      if (out.add(page)) {
        recordsOf(page).forEach(record -> listsIn(record, out, asking, depth - 1));
      }
      return;
    }
    for (var field : io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(page)) {
      if (asking == null || isShownTo(page, field, asking)) {
        classesIn(field.getGenericType(), field.getType())
            .forEach(held -> listsIn(held, out, asking, depth - 1));
      }
    }
  }

  /** The class the application serves at that very address, or null. */
  public static Class<?> servedAt(
      String address, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (!(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)) {
      return null;
    }
    var at = io.mateu.core.infra.Slashes.trim(address);
    var page = loader.pageAt(at);
    return page != null
        ? page
        : loader.menuPlaces(httpRequest).entrySet().stream()
            .filter(of -> of.getValue().stream().anyMatch(p -> p.addresses().contains(at)))
            .map(of -> classNamed(of.getKey()))
            .filter(java.util.Objects::nonNull)
            .findFirst()
            .orElse(null);
  }

  /** The first segments of an address, as many as the other one has. */
  private static String start(String address, String other) {
    return java.util.Arrays.stream(address.split("/"))
        .limit(other.split("/").length)
        .collect(java.util.stream.Collectors.joining("/"));
  }

  /** An id is one segment of an address, whatever is written in it. */
  private static String asSegment(String id) {
    return id.matches("\\.+") ? "|" : id.replaceAll("[/?#%\\\\]", "|");
  }

  private boolean recordReachable(
      String type, String id, boolean edits, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var closed = closedRoutes(httpRequest);
    return closed.isEmpty() || openRecordsOf(type, closed, edits, httpRequest).test(id);
  }

  private java.util.function.Predicate<String> openRecordsOf(
      String type,
      java.util.List<io.mateu.uidl.data.RouteEntry> closed,
      boolean edits,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    java.util.function.Function<String, java.util.List<String>> names =
        id ->
            java.util.stream.Stream.of(id, asSegment(id))
                .distinct()
                .flatMap(
                    n ->
                        edits
                            ? java.util.stream.Stream.of(n, n + "/edit")
                            : java.util.stream.Stream.of(n))
                .toList();
    var places = placesOf(type, httpRequest);
    return id ->
        places == null
            ? closed.stream()
                .noneMatch(entry -> names.apply(id).stream().anyMatch(n -> isOf(entry, type, n)))
            : places.test(
                list ->
                    names.apply(id).stream().allMatch(n -> opens(list, n, closed, httpRequest)));
  }

  /**
   * Whether the caller may create in the list of class {@code type}: the address for it ({@code
   * recs/new}) is not closed to them.
   */
  public static boolean mayCreateIn(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return httpRequest == null
        || !(httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader loader)
        || loader.creatable(classOf(type), httpRequest);
  }

  private boolean creatable(String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var closed =
        closedRoutes(httpRequest).stream()
            .filter(entry -> ("/" + normalize(entry.route())).endsWith("/new"))
            .toList();
    if (closed.isEmpty()) {
      return true;
    }
    var places = placesOf(type, httpRequest);
    return places == null
        ? closed.stream().noneMatch(entry -> isOf(entry, type, "new"))
        : places.test(
            list -> {
              var address = asAsked(normalize(list), httpRequest) + "/new";
              return closed.stream().noneMatch(entry -> alike(normalize(entry.route()), address));
            });
  }

  /**
   * Whether one of the places the application gives a list passes: its own addresses, or else those
   * of the menu entries that open it. Null when it has none.
   */
  private java.util.function.Predicate<java.util.function.Predicate<String>> placesOf(
      String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var own = ownRoutesOf(type);
    if (!own.isEmpty()) {
      return opens -> own.stream().anyMatch(opens);
    }
    var places = menuPlaces(httpRequest).getOrDefault(type, java.util.List.of());
    if (places.isEmpty()) {
      return null;
    }
    return opens ->
        places.stream()
                .anyMatch(
                    place ->
                        place.seenBy(httpRequest) && place.addresses().stream().allMatch(opens))
            || places.stream().allMatch(place -> place.addresses().stream().allMatch(opens));
  }

  /**
   * Whether record {@code id} opens at {@code list}. With no parameters to go by, no closed address
   * may be one of them.
   */
  private boolean opens(
      String list,
      String id,
      java.util.List<io.mateu.uidl.data.RouteEntry> closed,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var address = asAsked(normalize(list), httpRequest) + "/" + id;
    return routeRegistry.isReachable(address, httpRequest)
        && (!address.contains(":")
            || closed.stream().noneMatch(entry -> alike(normalize(entry.route()), address)));
  }

  /** The address of a list with the parameters of the request, when that is where it is. */
  private String asAsked(String pattern, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var rq = httpRequest.runActionRq();
    if (!pattern.contains(":") || rq == null || rq.route() == null) {
      return pattern;
    }
    var at =
        java.util.Arrays.asList(
            normalize(authoredRouteFor(rq.route(), httpRequest)).split("[?]", 2)[0].split("/"));
    var length = pattern.split("/").length;
    var here = at.size() < length ? "" : String.join("/", at.subList(0, length));
    return alike(pattern, here) ? here : pattern;
  }

  /**
   * Whether a closed address is the one of record {@code id} of a list nobody gives an address: it
   * hangs from the page that shows the list ({@code guests/:guest/rooms/:id}, where the guest's
   * page shows {@code rooms}) and opens no page of its own.
   */
  private boolean isOf(io.mateu.uidl.data.RouteEntry entry, String type, String id) {
    var segments = normalize(entry.route()).split("/");
    var length = id.split("/").length;
    if (segments.length < length
        || (entry.viewModel() != null && !entry.viewModel().isBlank())
        || (entry.definition() != null && !entry.definition().isBlank())
        || pageAt(normalize(entry.route())) != null) {
      return false;
    }
    var all = java.util.Arrays.asList(segments);
    if (!alike(String.join("/", all.subList(all.size() - length, all.size())), id)) {
      return false;
    }
    var at = all.subList(0, all.size() - length);
    for (var n = at.size(); n >= 0; n--) {
      var page = pageAt(String.join("/", at.subList(0, n)));
      if (page != null && shows(page, type, n < at.size() ? at.get(at.size() - 1) : null, 4)) {
        return true;
      }
    }
    return false;
  }

  /** The class of the page at that very address, or null. */
  private Class<?> pageAt(String address) {
    for (var page : menuApps()) {
      if (declaredRoutesOf(page.getName()).stream().anyMatch(at -> normalize(at).equals(address))) {
        return page;
      }
    }
    return routeRegistry
        .table()
        .match(address)
        .map(match -> match.entry().viewModel())
        .filter(java.util.Objects::nonNull)
        .map(YamlUidlLoader::classNamed)
        .orElse(null);
  }

  /** A class of Java's own, and not one of an application in a package like {@code javashop}. */
  private static boolean isOfTheJdk(Class<?> type) {
    return type.getName().startsWith("java.") || type.getName().startsWith("javax.");
  }

  /** Whether a page, or a record of a list, shows the list, in that field when it is named. */
  private static boolean shows(Class<?> page, String list, String field, int depth) {
    if (depth == 0 || page.isPrimitive() || page.isEnum() || isOfTheJdk(page)) {
      return false;
    }
    if (io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(page)) {
      return field != null
          && recordsOf(page).stream().anyMatch(record -> shows(record, list, field, depth - 1));
    }
    return io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(page).stream()
        .anyMatch(
            f ->
                classesIn(f.getGenericType(), f.getType()).stream()
                    .anyMatch(
                        held ->
                            (held.getName().equals(list)
                                    && (field == null
                                        || field.replace("-", "").equalsIgnoreCase(f.getName())))
                                || shows(held, list, field, depth - 1)));
  }

  /** The class a field declares and the ones of what it holds ({@code List<House>}). */
  private static java.util.Set<Class<?>> classesIn(
      java.lang.reflect.Type declared, Class<?> field) {
    var out = new java.util.LinkedHashSet<Class<?>>();
    out.add(field.isArray() ? field.getComponentType() : field);
    if (declared instanceof java.lang.reflect.ParameterizedType generic) {
      for (var argument : generic.getActualTypeArguments()) {
        if (argument instanceof java.lang.reflect.WildcardType wildcard) {
          argument = wildcard.getUpperBounds()[0];
        }
        if (argument instanceof Class<?> held) {
          out.addAll(classesIn(held, held));
        } else if (argument instanceof java.lang.reflect.ParameterizedType inner
            && inner.getRawType() instanceof Class<?> raw) {
          out.addAll(classesIn(inner, raw));
        }
      }
    }
    return out;
  }

  /** What a list declares: its row, its record's page and its forms, and its filters. */
  private static java.util.Set<Class<?>> recordsOf(Class<?> list) {
    var out = new java.util.LinkedHashSet<Class<?>>();
    var pending = new java.util.ArrayDeque<Class<?>>(java.util.List.of(list));
    while (!pending.isEmpty()) {
      var type = pending.pop();
      var above = new java.util.ArrayList<java.lang.reflect.Type>();
      if (type.getGenericSuperclass() != null) {
        above.add(type.getGenericSuperclass());
        pending.add(type.getSuperclass());
      }
      above.addAll(java.util.Arrays.asList(type.getGenericInterfaces()));
      pending.addAll(java.util.Arrays.asList(type.getInterfaces()));
      for (var one : above) {
        if (one instanceof java.lang.reflect.ParameterizedType generic) {
          for (var argument : generic.getActualTypeArguments()) {
            if (argument instanceof Class<?> record) {
              out.add(record);
            } else if (argument instanceof java.lang.reflect.ParameterizedType inner
                && inner.getRawType() instanceof Class<?> raw) {
              out.addAll(classesIn(inner, raw));
            }
          }
        }
      }
    }
    return out;
  }

  /** The same without its filters, unless they are the class of its records too. */
  private static java.util.Set<Class<?>> recordClassesOf(Class<?> list) {
    var out = recordsOf(list);
    var filters = argumentOf(list, io.mateu.uidl.interfaces.Filterable.class, "Filters");
    if (filters != null
        && java.util.stream.Stream.of(
                argumentOf(
                    list, io.mateu.core.infra.declarative.orchestrators.crud.Crud.class, "Row"),
                argumentOf(
                    list, io.mateu.core.infra.declarative.orchestrators.crud.Crud.class, "View"),
                argumentOf(
                    list, io.mateu.core.infra.declarative.orchestrators.crud.Crud.class, "Editor"),
                argumentOf(
                    list,
                    io.mateu.core.infra.declarative.orchestrators.crud.Crud.class,
                    "CreationForm"),
                argumentOf(list, io.mateu.uidl.interfaces.Listing.class, "Row"),
                argumentOf(list, io.mateu.uidl.interfaces.Navigable.class, "Detail"),
                argumentOf(list, io.mateu.uidl.interfaces.Editable.class, "Editor"),
                argumentOf(list, io.mateu.uidl.interfaces.Creatable.class, "Form"))
            .noneMatch(filters::equals)) {
      out.remove(filters);
    }
    return out;
  }

  /** Null too when they are of the class of its records, as a crud's: then they go with those. */
  private static Class<?> filtersOf(Class<?> list) {
    var filters = argumentOf(list, io.mateu.uidl.interfaces.Filterable.class, "Filters");
    return recordClassesOf(list).contains(filters) ? null : filters;
  }

  /** What a list gives a declaration for that parameter; null when it does not say. */
  private static Class<?> argumentOf(Class<?> list, Class<?> declaration, String name) {
    if (!declaration.isAssignableFrom(list)) {
      return null;
    }
    try {
      return io.mateu.uidl.reflection.GenericClassProvider.getGenericClass(list, declaration, name);
    } catch (RuntimeException leftOpen) {
      return null;
    }
  }

  /** The classes a list declares and what is nested in them, without going into other lists. */
  private static final ClassValue<java.util.Set<Class<?>>> PARTS_OF =
      new ClassValue<>() {
        @Override
        protected java.util.Set<Class<?>> computeValue(Class<?> list) {
          return nestedIn(recordsOf(list));
        }
      };

  private static final ClassValue<java.util.Set<Class<?>>> RECORD_PARTS_OF =
      new ClassValue<>() {
        @Override
        protected java.util.Set<Class<?>> computeValue(Class<?> list) {
          return nestedIn(recordClassesOf(list));
        }
      };

  private static final ClassValue<java.util.Set<Class<?>>> FILTER_PARTS_OF =
      new ClassValue<>() {
        @Override
        protected java.util.Set<Class<?>> computeValue(Class<?> list) {
          var filters = filtersOf(list);
          return filters == null ? java.util.Set.of() : nestedIn(java.util.Set.of(filters));
        }
      };

  /**
   * What {@link #PARTS_OF} leaves out too: the lists and selectors in them, and what is of those.
   */
  private static final ClassValue<java.util.Set<Class<?>>> EVERYTHING_OF_ITS_RECORDS =
      new ClassValue<>() {
        @Override
        protected java.util.Set<Class<?>> computeValue(Class<?> list) {
          var records = recordClassesOf(list);
          records.addAll(answeredBy(list, YamlUidlLoader::isOfARecord));
          return everythingIn(records);
        }
      };

  /** The same of its filters, and of what its own actions answer. */
  private static final ClassValue<java.util.Set<Class<?>>> EVERYTHING_BESIDE_ITS_RECORDS =
      new ClassValue<>() {
        @Override
        protected java.util.Set<Class<?>> computeValue(Class<?> list) {
          var beside = answeredBy(list, method -> !isOfARecord(method));
          beside.add(filtersOf(list));
          return everythingIn(beside);
        }
      };

  /** The methods of a class that may be its actions, whatever their visibility. */
  private static final ClassValue<java.util.List<java.lang.reflect.Method>> ACTIONS_OF =
      new ClassValue<>() {
        @Override
        protected java.util.List<java.lang.reflect.Method> computeValue(Class<?> type) {
          return java.util.stream.Stream.concat(
                  io.mateu.core.infra.reflection.read.AllMethodsProvider.getAllMethods(type)
                      .stream(),
                  java.util.Arrays.stream(type.getMethods()))
              .distinct()
              .filter(
                  method ->
                      io.mateu.core.application.security.ActionMethods.mayBeAnAction(method, type))
              .toList();
        }
      };

  private static boolean isAnAction(java.lang.reflect.Method method, Class<?> type) {
    return io.mateu.core.application.security.ActionMethods.isInvocable(method, type);
  }

  /** What the methods that may be actions of a class say they answer. */
  private static java.util.Set<Class<?>> answeredBy(
      Class<?> type, java.util.function.Predicate<java.lang.reflect.Method> which) {
    var out = new java.util.LinkedHashSet<Class<?>>();
    for (var method : ACTIONS_OF.get(type)) {
      if (which.test(method)) {
        out.addAll(classesIn(method.getGenericReturnType(), method.getReturnType()));
      }
    }
    return out;
  }

  /** Whether an action of a list is one of its records' page, and not of the list. */
  private static boolean isOfARecord(java.lang.reflect.Method action) {
    return action.isAnnotationPresent(io.mateu.uidl.annotations.ViewToolbarButton.class);
  }

  private static java.util.Set<Class<?>> everythingIn(java.util.Set<Class<?>> classes) {
    return reachedFrom(
        classes,
        type -> true,
        type -> {
          var next = new java.util.LinkedHashSet<Class<?>>();
          fieldsOf(type).forEach(field -> next.addAll(namedBy(field)));
          next.addAll(answeredBy(type, method -> isAnAction(method, type)));
          if (io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type)) {
            next.addAll(recordsOf(type));
          }
          return next;
        });
  }

  /** Those classes and every one their fields hold, at any depth. */
  private static java.util.Set<Class<?>> nestedIn(java.util.Set<Class<?>> classes) {
    return reachedFrom(
        classes,
        type -> !io.mateu.uidl.interfaces.Listing.class.isAssignableFrom(type),
        type -> {
          var next = new java.util.LinkedHashSet<Class<?>>();
          fieldsOf(type)
              .forEach(field -> next.addAll(classesIn(field.getGenericType(), field.getType())));
          return next;
        });
  }

  /** The classes that pass, among those and the ones each leads to, at any depth. */
  private static java.util.Set<Class<?>> reachedFrom(
      java.util.Set<Class<?>> classes,
      java.util.function.Predicate<Class<?>> passes,
      java.util.function.Function<Class<?>, java.util.Set<Class<?>>> next) {
    var out = new java.util.LinkedHashSet<Class<?>>();
    var pending = new java.util.LinkedList<>(classes);
    while (!pending.isEmpty()) {
      var type = pending.pop();
      if (type != null
          && !type.isPrimitive()
          && !type.isEnum()
          && !isOfTheJdk(type)
          && !out.contains(type)
          && passes.test(type)) {
        out.add(type);
        pending.addAll(next.apply(type));
      }
    }
    return java.util.Collections.unmodifiableSet(out);
  }

  private static java.util.List<java.lang.reflect.Field> fieldsOf(Class<?> type) {
    try {
      return io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(type);
    } catch (LinkageError notAllOfItIsHere) {
      return java.util.List.of(); // a library's class, with something the application has not
    }
  }

  /** What a field holds, and the classes its annotations name: a selector, a composition's rows. */
  private static java.util.Set<Class<?>> namedBy(java.lang.reflect.Field field) {
    var out = classesIn(field.getGenericType(), field.getType());
    var searchable =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            field, io.mateu.uidl.annotations.Searchable.class);
    if (searchable != null) {
      out.add(searchable.selector());
    }
    var composition =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            field, io.mateu.uidl.annotations.Composition.class);
    if (composition != null) {
      out.add(composition.targetClass());
    }
    var lookup =
        io.mateu.core.infra.reflection.MetaAnnotations.find(
            field, io.mateu.uidl.annotations.Lookup.class);
    if (lookup != null) {
      out.add(lookup.search());
      out.add(lookup.label());
    }
    return out;
  }

  /** Whether the two addresses may be the same one, whatever their parameters are. */
  private static boolean alike(String one, String other) {
    var a = one.split("/");
    var b = other.split("/");
    return a.length == b.length
        && java.util.stream.IntStream.range(0, a.length)
            .allMatch(i -> a[i].startsWith(":") || b[i].startsWith(":") || a[i].equals(b[i]));
  }

  /** What the menus declare, for whoever asks: what classes say, so read once. */
  private volatile java.util.Map<String, java.util.List<MenuRoutes.Place>> declaredPlaces;

  private static final String MENU_PLACES = "mateu.menuPlaces";

  @SuppressWarnings("unchecked")
  private java.util.Map<String, java.util.List<MenuRoutes.Place>> menuPlaces(
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (httpRequest.getAttribute(MENU_PLACES) instanceof java.util.Map<?, ?> known) {
      return (java.util.Map<String, java.util.List<MenuRoutes.Place>>) known;
    }
    var places = MenuRoutes.places(declaredPlaces(), codeMenus(httpRequest).ofApp());
    httpRequest.setAttribute(MENU_PLACES, places);
    return places;
  }

  private java.util.Map<String, java.util.List<MenuRoutes.Place>> declaredPlaces() {
    var declared = declaredPlaces;
    if (declared == null) {
      declared = MenuRoutes.places(menuApps());
      declaredPlaces = declared;
    }
    return declared;
  }

  /** Whether a class is an app, or a menu entry that is a field: no menu has to be asked. */
  private boolean isDeclaredPage(String type) {
    return isIn(menuApps(), type) || declaredPlaces().containsKey(type);
  }

  private java.util.List<String> bindingsOf(String type, java.util.List<String> own) {
    var out = new java.util.ArrayList<>(bindings().getOrDefault(type, java.util.List.<String>of()));
    own.stream().filter(route -> !out.contains(route)).forEach(out::add);
    return out;
  }

  private static final String ELSEWHERE = "mateu.shownElsewhere:";

  /** The loader that judged the request, so that the container is not asked for it again. */
  private static final String LOADER = "mateu.yamlUidlLoader";

  private static final java.util.Set<String> SAID_ELSEWHERE =
      java.util.concurrent.ConcurrentHashMap.newKeySet();

  /**
   * What the layouts of the routes that open {@code type} hide from the caller, where ANOTHER page
   * shows it: at one of its own routes, that one's; anywhere else, all of them. Nothing for the
   * class the request itself runs, which {@link #guard} judged.
   */
  public static java.util.Set<String> hiddenElsewhere(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return keptElsewhere(type, httpRequest).hidden();
  }

  /**
   * As {@link #hiddenElsewhere}, what they keep the caller from CHANGING, what they hide included.
   */
  public static java.util.Set<String> lockedElsewhere(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return keptElsewhere(type, httpRequest).locked();
  }

  static {
    io.mateu.uidl.reflection.RestrictedByFile.answeredBy(
        new io.mateu.uidl.reflection.RestrictedByFile.Files() {
          @Override
          public java.util.Set<String> hiddenOf(Class<?> type) {
            return hiddenFromSome(type);
          }

          @Override
          public boolean restricts(Class<?> type) {
            return io.mateu.core.domain.FieldAccess.restrictsSome(type);
          }
        });
  }

  /**
   * The fields of {@code type} that a file shows only to some callers, whoever asks: every file
   * that says something of the class, read for a caller nobody knows.
   */
  public static java.util.Set<String> hiddenFromSome(Class<?> type) {
    if (type == null
        || type.getName().startsWith("java.")
        || !io.mateu.uidl.di.MateuBeanProvider.isInitialized()) {
      return java.util.Set.of();
    }
    var loader = io.mateu.uidl.di.MateuBeanProvider.getBean(YamlUidlLoader.class);
    return loader == null ? java.util.Set.of() : loader.hiddenFromSomeByFiles(type);
  }

  private java.util.Set<String> hiddenFromSomeByFiles(Class<?> type) {
    var nobody =
        new io.mateu.core.infra.HeadlessHttpRequest(io.mateu.dtos.RunActionRqDto.builder().build());
    var out = new java.util.HashSet<String>();
    for (Class<?> c = type;
        io.mateu.core.domain.FieldAccess.isApplicationType(c);
        c = c.getSuperclass()) {
      hiddenFromSomeByFiles(c, nobody, out);
    }
    return out;
  }

  private void hiddenFromSomeByFiles(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest nobody, java.util.Set<String> out) {
    var named = specOf(type, nobody);
    if (named != null) {
      out.addAll(named.hiddenFields());
    }
    var name = type.getName();
    var files =
        new java.util.LinkedHashSet<>(
            bindingsOf(name, ownRoutesOf(name).stream().filter(this::hasDefinition).toList()));
    files.addAll(menuFilesOf(name, null));
    for (var said : java.util.Arrays.asList(menusSaid, menusHeard)) {
      if (said != null) {
        said.getOrDefault(name, java.util.Set.of()).stream()
            .filter(this::hasDefinition)
            .forEach(files::add);
      }
    }
    for (var file : files) {
      refuse(problemOf(file));
      var spec = loadSpec(file);
      var theirs = spec == null ? null : loadSpec(file, nobody);
      if (theirs != null) {
        out.addAll(theirs.hiddenFields());
        out.addAll(
            io.mateu.core.infra.security.ClientLockedFields.ofLayout(
                    spec.layout(), theirs.layout(), nobody)
                .hidden());
      }
    }
  }

  private static KeptElsewhere keptElsewhere(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (type == null
        || httpRequest == null
        || type.getName().startsWith("java.")
        || type.getName().equals(httpRequest.getAttribute(JUDGED))
        || !io.mateu.uidl.di.MateuBeanProvider.isInitialized()) {
      return KeptElsewhere.NOTHING;
    }
    // asked of every row: worked out once per request
    var key = ELSEWHERE + type.getName();
    if (httpRequest.getAttribute(key) instanceof KeptElsewhere known) {
      return known;
    }
    var loader =
        httpRequest.getAttribute(LOADER) instanceof YamlUidlLoader judging
            ? judging
            : io.mateu.uidl.di.MateuBeanProvider.getBean(YamlUidlLoader.class);
    var kept =
        loader == null ? KeptElsewhere.NOTHING : loader.keptWhereShown(type.getName(), httpRequest);
    httpRequest.setAttribute(key, kept);
    return kept;
  }

  private record KeptElsewhere(
      java.util.Set<String> hidden, java.util.Set<String> locked, java.util.Set<String> refused) {
    static final KeptElsewhere NOTHING =
        new KeptElsewhere(java.util.Set.of(), java.util.Set.of(), java.util.Set.of());
  }

  private KeptElsewhere keptWhereShown(
      String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var own = ownRoutesOf(type).stream().filter(this::hasDefinition).toList();
    var every = bindingsOf(type, own);
    menuFilesOf(type, httpRequest).stream()
        .filter(file -> !every.contains(file))
        .forEach(every::add);
    if (every.isEmpty()) {
      return KeptElsewhere.NOTHING;
    }
    var rq = httpRequest.runActionRq();
    var path = rq == null || rq.route() == null ? null : normalize(rq.route());
    var at = path == null || hasUnsafeSegments(rq.route()) ? null : path;
    if (at != null && !every.contains(at)) {
      at = deepestSpecPrefixOf(at);
    }
    var hidden = new java.util.TreeSet<String>();
    var locked = new java.util.TreeSet<String>();
    var refused = new java.util.TreeSet<String>();
    var files = new java.util.ArrayList<String>();
    for (var each : at != null && every.contains(at) ? java.util.List.of(at) : every) {
      refuse(problemOf(each));
      var spec = loadSpec(each);
      if (spec == null) {
        continue;
      }
      var personal = loadSpec(each, httpRequest);
      if (personal == null) {
        continue;
      }
      var here = new java.util.TreeSet<>(personal.hiddenFields());
      var ofPieces =
          io.mateu.core.infra.security.ClientLockedFields.ofLayout(
              spec.layout(), personal.layout(), httpRequest);
      here.addAll(ofPieces.hidden());
      locked.addAll(personal.lockedFields());
      locked.addAll(ofPieces.locked());
      refused.addAll(personal.refusedActions());
      if (!here.isEmpty()) {
        hidden.addAll(here);
        files.add(each);
      }
    }
    if (!hidden.isEmpty() && SAID_ELSEWHERE.add(type)) {
      log.warn(
          "{}: another page shows it, without {}: the file of {} hides it from this caller. (Said"
              + " once per class.)",
          type,
          String.join(", ", hidden),
          files);
    }
    locked.addAll(hidden);
    return new KeptElsewhere(
        java.util.Set.copyOf(hidden), java.util.Set.copyOf(locked), java.util.Set.copyOf(refused));
  }

  /** Class name → the paths of the menu entries that open it; what classes say, so read once. */
  private volatile java.util.Map<String, java.util.Set<String>> menuRoutes;

  /** The paths of the menu entries that open a view class and have a definition of that name. */
  private java.util.List<String> menuFilesOf(
      String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (type == null || type.isBlank() || filesNoRouteNames().isEmpty()) {
      return java.util.List.of();
    }
    var known = menuRoutes;
    if (known == null) {
      var failed = new java.util.HashSet<String>();
      known = MenuRoutes.all(menuApps(), failed);
      menusNotRead = failed;
      menuRoutes = known;
    }
    var paths = new java.util.LinkedHashSet<>(known.getOrDefault(type.trim(), java.util.Set.of()));
    if (httpRequest != null) {
      if (!(httpRequest.getAttribute(MENUS_IN_CODE) instanceof MenusInCode)) {
        var asked = askMenusInCode(httpRequest);
        httpRequest.setAttribute(MENUS_IN_CODE, new MenusInCode(asked));
        sayWhatNamesNoClass(known, asked);
      }
      paths.addAll(
          ((MenusInCode) httpRequest.getAttribute(MENUS_IN_CODE))
              .routes()
              .getOrDefault(type.trim(), java.util.Set.of()));
      // at the path of the entry its file is of whatever opens there
      openedAt(type.trim(), httpRequest).stream()
          .map(this::deepestFileNoRouteNames)
          .filter(java.util.Objects::nonNull)
          .forEach(paths::add);
    }
    return paths.stream().filter(this::hasDefinition).toList();
  }

  private static final String MENUS_IN_CODE = "mateu.menusInCode";

  private static final long SLOW_MENU = java.util.concurrent.TimeUnit.MILLISECONDS.toNanos(250);
  private static final long ASK_AGAIN = java.util.concurrent.TimeUnit.SECONDS.toNanos(30);
  private static final int MAX_CALLERS = 1000;

  /** What one caller's menus said, for as long as they are not asked again. */
  private record Asked(long at, CodeMenus said) {}

  private final ConcurrentHashMap<String, Asked> askedMenus = new ConcurrentHashMap<>();

  /** The last answer in which every menu built in code said its entries. */
  private volatile java.util.Map<String, java.util.Set<String>> menusSaid;

  /** The last answer, also when some menu failed. */
  private volatile java.util.Map<String, java.util.Set<String>> menusHeard;

  /** Whether a file no route names says who sees or runs something, or cannot be read. */
  private volatile Boolean menusMatter;

  /**
   * The menus built in code, once per request, and only when there is a file they could tell the
   * class of. When one is slow, what it said to a caller, with the same grants, is used for a while
   * without asking again; when one fails, the last good answer, whoever got it: to know of more
   * entries only closes more. With no good answer yet there is nothing to go by, and the next
   * request asks again.
   */
  private java.util.Map<String, java.util.Set<String>> askMenusInCode(
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var matter = menusMatter;
    if (matter == null) {
      matter =
          !restrictingFilesNoRouteNames().isEmpty()
              || filesNoRouteNames().stream().anyMatch(file -> problemOf(file) != null);
      menusMatter = matter;
    }
    if (!matter) {
      return java.util.Map.of();
    }
    var said = codeMenus(httpRequest);
    var routes = new java.util.HashMap<String, java.util.Set<String>>();
    said.ofApp().values().forEach(one -> addAll(one, routes));
    menusHeard = java.util.Map.copyOf(routes);
    var good = menusSaid;
    if (said.failed() && good != null) {
      addAll(good, routes);
    }
    return routes;
  }

  private static void addAll(
      java.util.Map<String, java.util.Set<String>> some,
      java.util.Map<String, java.util.Set<String>> to) {
    some.forEach(
        (type, paths) ->
            to.computeIfAbsent(type, t -> new java.util.LinkedHashSet<>()).addAll(paths));
  }

  /** What the menus built in code say to the caller of a request: asked once, whoever needs it. */
  private CodeMenus codeMenus(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (httpRequest.getAttribute(CODE_MENUS) instanceof CodeMenus known) {
      return known;
    }
    var said = askOrRemember(httpRequest);
    httpRequest.setAttribute(CODE_MENUS, said);
    return said;
  }

  private CodeMenus askOrRemember(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var caller =
        askedMenus.isEmpty()
            ? null
            : io.mateu.core.application.progress.ProgressTasks.ownerOf(httpRequest);
    var before = caller == null ? null : askedMenus.get(caller);
    var now = System.nanoTime();
    if (before != null && now - before.at() < ASK_AGAIN) {
      return before.said();
    }
    var failed = new java.util.HashSet<String>();
    var ofApp =
        new java.util.LinkedHashMap<Class<?>, java.util.Map<String, java.util.Set<String>>>();
    for (var app : menuApps()) {
      ofApp.put(app, MenuRoutes.inCode(java.util.Set.of(app), httpRequest, failed));
    }
    ofApp.forEach((app, routes) -> heard(app, routes.keySet()));
    var said = new CodeMenus(ofApp, !failed.isEmpty());
    var after = System.nanoTime();
    if (failed.isEmpty()) {
      var all = new java.util.HashMap<String, java.util.Set<String>>();
      ofApp.values().forEach(one -> addAll(one, all));
      menusSaid = all;
    } else if (menusSaid == null) {
      return said;
    }
    if (!failed.isEmpty() || after - now > SLOW_MENU) {
      if (askedMenus.size() >= MAX_CALLERS) {
        askedMenus.values().removeIf(asked -> after - asked.at() >= ASK_AGAIN);
      }
      if (askedMenus.size() < MAX_CALLERS) {
        askedMenus.put(
            io.mateu.core.application.progress.ProgressTasks.ownerOf(httpRequest),
            new Asked(after, said));
      }
    } else if (before != null) {
      askedMenus.remove(caller);
    }
    return said;
  }

  private static final String CODE_MENUS = "mateu.codeMenus";

  /** App class → what its menu built in code says; and whether some menu failed to say it. */
  private record CodeMenus(
      java.util.Map<Class<?>, java.util.Map<String, java.util.Set<String>>> ofApp,
      boolean failed) {}

  private record MenusInCode(java.util.Map<String, java.util.Set<String>> routes) {}

  private static final String OPENED_BY_MENU = "mateu.openedByMenu";

  /** The paths at which a menu entry of the class {@code app} opened what the request shows. */
  private record OpenedByMenu(java.util.List<String> paths, String app) {}

  /** The menu of {@code app} opens the view that comes next, at one of these paths. */
  void opensByMenu(
      java.util.List<String> paths, Object app, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    if (httpRequest != null) {
      httpRequest.setAttribute(
          OPENED_BY_MENU, new OpenedByMenu(paths, app == null ? "" : app.getClass().getName()));
    }
  }

  private static java.util.List<String> openedAt(
      String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var out = new java.util.ArrayList<String>();
    if (httpRequest.getAttribute(OPENED_BY_MENU) instanceof OpenedByMenu opened) {
      if (type.equals(opened.app())) {
        return out; // the app itself, not what its menu opens
      }
      out.addAll(opened.paths());
    }
    var rq = httpRequest.runActionRq();
    if (rq != null && rq.route() != null) {
      out.add(rq.route());
      if (httpRequest.getAttribute("baseUrl") instanceof String mount && !mount.isBlank()) {
        out.add(mount + "/" + rq.route());
      }
    }
    out.removeIf(YamlUidlLoader::hasUnsafeSegments);
    return out;
  }

  private String deepestFileNoRouteNames(String path) {
    for (var at = normalize(path); !at.isEmpty(); ) {
      if (filesNoRouteNames().contains(at)) {
        return at;
      }
      var slash = at.lastIndexOf('/');
      at = slash < 0 ? "" : at.substring(0, slash);
    }
    return null;
  }

  private final java.util.Set<String> saidNamesNoClass =
      java.util.concurrent.ConcurrentHashMap.newKeySet();

  /**
   * Once per file: it says who sees or runs something of a class that only a menu built in code
   * knows, and that menu may leave the entry out for another caller.
   */
  private void sayWhatNamesNoClass(
      java.util.Map<String, java.util.Set<String>> declared,
      java.util.Map<String, java.util.Set<String>> asked) {
    java.util.Set<String> homes = null;
    for (var file : restrictingFilesNoRouteNames()) {
      if (saidNamesNoClass.contains(file)
          || declared.values().stream().anyMatch(paths -> paths.contains(file))
          || bindings().values().stream().anyMatch(routes -> routes.contains(file))) {
        continue;
      }
      var classes =
          asked.entrySet().stream()
              .filter(entry -> entry.getValue().contains(file))
              .map(java.util.Map.Entry::getKey)
              .sorted()
              .toList();
      homes = homes == null ? homesNotKnown() : homes;
      if (classes.isEmpty()
          && homes.stream().noneMatch(home -> home.isEmpty() || file.startsWith(home + "/"))) {
        continue;
      }
      if (saidNamesNoClass.add(file)) {
        log.warn(
            "{}/{}.yaml says who sees or runs something, but not of which class: it isn't"
                + " protecting the class that a menu entry opens there, only that address. If one"
                + " does, add this line to the file: viewModel: {}",
            SpecsIndex.ROOT,
            file,
            classes.isEmpty() ? "<the full name of the class>" : String.join(" or ", classes));
      }
    }
  }

  /** Read once, not in every request. */
  private volatile java.util.Set<String> restrictingFiles;

  private java.util.Set<String> restrictingFilesNoRouteNames() {
    var known = restrictingFiles;
    if (known == null) {
      known =
          filesNoRouteNames().stream()
              .filter(this::restricts)
              .collect(java.util.stream.Collectors.toUnmodifiableSet());
      restrictingFiles = known;
    }
    return known;
  }

  private volatile java.util.Set<String> homesNotKnown;

  /** The homes of the apps whose menu fields could not be read. */
  private volatile java.util.Set<String> menusNotRead = java.util.Set.of();

  private java.util.Set<String> homesNotKnown() {
    var known = homesNotKnown;
    if (known == null) {
      known = new java.util.HashSet<>(menusNotRead);
      known.addAll(MenuRoutes.homesNotKnown(menuApps()));
      homesNotKnown = known;
    }
    return known;
  }

  private boolean restricts(String file) {
    if (!mayRestrict(file) || problemOf(file) != null) {
      return false; // one that cannot be read is refused, and said, as such
    }
    var spec = loadSpec(file);
    return spec != null
        && spec.source() != null
        && (io.mateu.core.application.security.YamlAccess.declaresAccess(spec.source())
            || referencesRestrictedCatalogueAction(spec.source()));
  }

  /**
   * Whether {@code file} is a page that says, itself or in a partial, who sees or runs something:
   * only those are read as pages before anybody asks for them. The files of routes, of sources or
   * of partials are none, and to read one as a page would report it as broken.
   */
  private static boolean mayRestrict(String file) {
    if (file.startsWith("partials/")) {
      return false;
    }
    try {
      var root =
          SpecsIndex.treeOf(SpecsIndex.classLoader(), SpecsIndex.ROOT + "/" + file + ".yaml");
      return root != null
          && root.isObject()
          && !UnreadableFiles.isNoPage(file, root)
          && (io.mateu.core.application.security.YamlAccess.declaresAccess(root)
              || YamlPartials.mentionsYamlPartial(root)
              || referencesRestrictedCatalogueAction(root));
    } catch (java.io.IOException e) {
      return false;
    }
  }

  /** What classes say, so asked of the container once. */
  private volatile java.util.Set<Class<?>> menuApps;

  private java.util.Set<Class<?>> menuApps() {
    var known = menuApps;
    if (known == null) {
      known = MenuRoutes.apps(viewModels());
      menuApps = known;
    }
    return known;
  }

  private java.util.List<String> viewModels() {
    return routeRegistry.table().routes().stream()
        .map(io.mateu.uidl.data.RouteEntry::viewModel)
        .filter(viewModel -> viewModel != null && !viewModel.isBlank())
        .toList();
  }

  /**
   * The files that may be of a menu entry: those no route is called after. Without one, no menu is
   * asked.
   */
  private volatile java.util.Set<String> filesNoRouteNames;

  private java.util.Set<String> filesNoRouteNames() {
    var known = filesNoRouteNames;
    if (known == null) {
      known = new java.util.HashSet<>();
      var cl = Thread.currentThread().getContextClassLoader();
      for (var file :
          SpecsIndex.of(cl != null ? cl : YamlUidlLoader.class.getClassLoader()).paths()) {
        if (file.startsWith(SpecsIndex.ROOT + "/") && file.endsWith(".yaml")) {
          known.add(file.substring(SpecsIndex.ROOT.length() + 1, file.length() - ".yaml".length()));
        }
      }
      routeRegistry.table().routes().stream()
          .filter(entry -> entry.route() != null)
          .map(entry -> normalize(entry.route()))
          .forEach(known::remove);
      filesNoRouteNames = known;
    }
    return known;
  }

  /** Every route that opens a view class: the ones that name it and the ones it declares. */
  private java.util.Set<String> ownRoutesOf(String type) {
    var own = new java.util.LinkedHashSet<String>();
    routeRegistry.table().routes().stream()
        .filter(entry -> type.equals(entry.viewModel()) && entry.route() != null)
        .forEach(entry -> own.add(normalize(entry.route())));
    declaredRoutesOf(type).forEach(route -> own.add(normalize(route)));
    return own;
  }

  /** The routes a view class declares itself ({@code @UI}). */
  private static java.util.List<String> declaredRoutesOf(String type) {
    var out = new java.util.ArrayList<String>();
    try {
      var context = Thread.currentThread().getContextClassLoader();
      var view =
          Class.forName(
              type.trim(),
              false,
              context != null ? context : YamlUidlLoader.class.getClassLoader());
      for (var ui : view.getAnnotationsByType(io.mateu.uidl.annotations.UI.class)) {
        out.add(ui.value());
      }
    } catch (ClassNotFoundException | LinkageError e) {
      log.debug("no view class {}: {}", type, e.toString());
    }
    return out;
  }

  /** The type of the view the request was last judged for, as a request attribute. */
  private static final String JUDGED = "mateu.judgedType";

  /** What the files of the view of {@code type} the request was judged for lock, if it is that. */
  public static java.util.Collection<String> lockedOfJudged(
      Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return isJudged(type, httpRequest)
            && httpRequest.getAttribute(io.mateu.core.infra.security.PageScope.LOCKED_ELSEWHERE)
                instanceof java.util.Set<?> names
        ? names.stream().map(String::valueOf).toList()
        : java.util.List.of();
  }

  /** Whether the request was judged for a view of {@code type}: what is said of it is known. */
  public static boolean isJudged(Class<?> type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    return httpRequest != null && type.getName().equals(httpRequest.getAttribute(JUDGED));
  }

  /**
   * {@link #guard} once more, for the view that was opened: it may be another than the one the
   * request names (an app's menu, a method that answers one), and what is said of who may open it,
   * see its fields or run its actions is said of it. Null when there is nothing to add; else the
   * command to run instead, without what the caller may not write into that view.
   *
   * @throws io.mateu.core.application.security.MateuForbiddenException when refused
   */
  public RunActionCommand guardOpened(RunActionCommand command, Object view) {
    if (view == null || command.route() == null || command.httpRequest() == null) {
      return null;
    }
    var type = view.getClass();
    while (type.getName().contains("$$") && type.getSuperclass() != null) {
      type = type.getSuperclass(); // a container's proxy
    }
    if (type.getName().equals(command.httpRequest().getAttribute(JUDGED))) {
      return null;
    }
    judgeByItsRoutes(type.getName(), command);
    if (!bindings().containsKey(type.getName())
        && ownRoutesOf(type.getName()).stream().noneMatch(this::hasDefinition)
        && filesOf(type.getName(), command.httpRequest()).isEmpty()) {
      return null; // no YAML says anything else of it
    }
    var judged = guardIn(command.withServerSideType(type.getName()));
    return judged.componentState().equals(command.componentState())
        ? null
        : command.withComponentState(judged.componentState());
  }

  /**
   * Refuses the caller {@code route}, whoever says it: the request, or the menu entry it reached.
   */
  void judge(String route, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var refusing = routeRegistry.refusingEntry(route, httpRequest);
    var mount = io.mateu.core.application.MountPaths.mountOf(command);
    if (refusing == null
        && !mount.isEmpty()
        && !io.mateu.core.application.MountPaths.startsWithMount(route, mount)) {
      // a class-declared non-root mount's routes are authored ABSOLUTE (basePath: /shop) while the
      // browser asks relative to the mount: their access: applies to that spelling too
      refusing =
          routeRegistry.refusingEntry(
              io.mateu.core.application.MountPaths.withMount(mount, route), httpRequest);
    }
    if (refusing == null) {
      // the access: of a route holds for its DEFINITION FILE, whatever spelling reaches it: a path
      // no authored entry answers is served by convention from specs/ui/<path>.yaml — the layout
      // file of a parameterised or sub-folder route (/pages/user for backoffice/users/:id), or a
      // case variant on a case-insensitive file system (/Admin)
      refusing = refusingByDefinition(normalize(route), httpRequest);
      if (refusing == null) {
        var relativeToMount = normalize(authoredRouteIn(route, mount));
        if (!relativeToMount.equals(normalize(route))) {
          refusing = refusingByDefinition(relativeToMount, httpRequest);
        }
      }
    }
    if (refusing != null) {
      log.warn(
          "Refused request: route '{}' declares access: and the caller's token does not satisfy"
              + " it",
          refusing.route());
      throw new io.mateu.core.application.security.MateuForbiddenException(
          "route not allowed for caller: " + refusing.route());
    }
  }

  /**
   * The files that say something of a view of {@code type} at any route: the ones of the menu
   * entries that open it and the one it names, and every one of the classes it extends. What is
   * said of a class is said of the ones that extend it; whose routes may be opened is not.
   */
  private java.util.Set<String> filesOf(
      String type, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var out = new java.util.LinkedHashSet<String>(menuFilesOf(type, httpRequest));
    if (classFileOf(type) != null) {
      out.add(classFileOf(type));
    }
    var view = classNamed(type);
    for (var c = view == null ? null : view.getSuperclass();
        io.mateu.core.domain.FieldAccess.isApplicationType(c);
        c = c.getSuperclass()) {
      var name = c.getName();
      out.addAll(bindingsOf(name, ownRoutesOf(name).stream().filter(this::hasDefinition).toList()));
      out.addAll(menuFilesOf(name, httpRequest));
      if (classFileOf(name) != null) {
        out.add(classFileOf(name));
      }
    }
    return out;
  }

  private static Class<?> classNamed(String type) {
    if (type == null || type.isBlank()) {
      return null;
    }
    try {
      var context = Thread.currentThread().getContextClassLoader();
      return Class.forName(
          type.trim(), false, context != null ? context : YamlUidlLoader.class.getClassLoader());
    } catch (ClassNotFoundException | LinkageError e) {
      return null; // no view: whoever creates it says so
    }
  }

  private RunActionCommand guardIn(RunActionCommand command) {
    var route = command.route();
    if (route == null) {
      return command;
    }
    var httpRequest = command.httpRequest();
    if (httpRequest != null) {
      httpRequest.setAttribute(LOADER, this);
    }
    if (hasUnsafeSegments(route)) {
      // /hello/../admin, /./admin: a spelling the authored table never matches, which a directory
      // class path (dev mode, exploded images) resolves to admin.yaml all the same — the page then
      // answered with none of its route's access: (GA round 2, J1). No real route has one.
      log.warn("Refused request: route '{}' carries a dot segment or a backslash", route);
      throw new io.mateu.core.application.security.MateuForbiddenException(
          "route not allowed for caller: " + route);
    }
    refuse(UnreadableFiles.routes(routeRegistry));
    judge(route, command);
    var mount = io.mateu.core.application.MountPaths.mountOf(command);
    var path = normalize(authoredRouteIn(route, mount));
    // The view model that runs is the one the request NAMES (serverSideType), not the one the route
    // binds. When the named type is bound by authored routes and this route is not one of them, the
    // route's own access:/locks say nothing about it: the type's routes decide instead — at least
    // one of them must be reachable for the caller, and the locks and refused actions of every one
    // of them apply. Without it, sending another route (or none) with the same serverSideType
    // walked past the access: and the field locks of the routes that bind it.
    var specs = new java.util.ArrayList<String>();
    // the type that RUNS: the one the request names, else the one its route resolves to — deciding
    // from the wire name alone let a request that names none skip the union of locks at the bound
    // class's own @UI route (GA round 2, J4)
    var runningType = typeThatRuns(command);
    if (httpRequest != null && runningType != null) {
      httpRequest.setAttribute(JUDGED, runningType);
    }
    judgeByItsRoutes(runningType, command);
    var foreign = foreignBindingsOf(runningType, path);
    if (foreign != null) {
      if (foreign.stream().noneMatch(bound -> routeRegistry.isReachable(bound, httpRequest))) {
        log.warn(
            "Refused request: '{}' is bound by routes that declare access: the caller does not"
                + " satisfy, and was named at route '{}', which does not bind it",
            command.serverSideType(),
            route);
        throw new io.mateu.core.application.security.MateuForbiddenException(
            "route not allowed for caller: " + route);
      }
      specs.addAll(foreign);
    } else {
      // a sub-path of a bound route (a crud's /payroll/7, /payroll/7/edit) is still that route's
      // screen: its locks hold there too
      specs.add(hasDefinition(path) ? path : deepestSpecPrefixOf(path));
    }
    // the files of the menu entries that open the class, the one it names for its layout, and
    // those of the classes it extends: all of them, wherever it is asked for
    filesOf(runningType, httpRequest).stream()
        .filter(file -> !specs.contains(file))
        .forEach(specs::add);
    specs.forEach(specRoute -> refuse(problemOf(specRoute)));
    // the business components (components.yaml) and partials lock fields too: they are resolved
    // while the tree is mapped, after the view model is hydrated. STRICT, like a code view: every
    // piece of the app is checked, not only the ones this layout names
    var lockedByPieces =
        io.mateu.core.infra.security.ClientLockedFields.appWideLockedFor(httpRequest);
    var actionId = command.actionId();
    var narrowed = command;
    var anySpec = false;
    var hidden = new java.util.HashSet<String>();
    var locked = new java.util.HashSet<String>();
    for (var specRoute : specs) {
      var spec = loadSpec(specRoute);
      anySpec |= spec != null;
      if (spec == null) {
        continue;
      }
      var personal = loadSpec(specRoute, httpRequest);
      if (personal == null) {
        continue;
      }
      // what the business components and partials it is made of keep from the caller
      var ofPieces =
          io.mateu.core.infra.security.ClientLockedFields.ofLayout(
              spec.layout(), personal.layout(), httpRequest);
      narrowed = withoutLocked(narrowed, ofPieces.locked());
      locked.addAll(ofPieces.locked());
      hidden.addAll(ofPieces.hidden());
      if (httpRequest != null && actionId != null && !actionId.isBlank()) {
        // a save is checked against what its form loads after the page (BlankSaves)
        DeclaredLoads.inItsFiles(LayoutLoads.of(spec.layout(), httpRequest), httpRequest);
      }
      if (!spec.dependsOnRequest()) {
        continue;
      }
      if (actionId != null && personal.refusedActions().contains(actionId)) {
        throw refusedAction(actionId);
      }
      if ("__restfetch__".equals(actionId) && httpRequest != null) {
        var rq = httpRequest.runActionRq();
        var sourceId =
            rq != null && rq.parameters() != null ? rq.parameters().get("_sourceId") : null;
        if (sourceId != null && personal.refusedActions().contains(String.valueOf(sourceId))) {
          throw refusedAction(String.valueOf(sourceId));
        }
      }
      narrowed = withoutLocked(narrowed, personal.lockedFields());
      locked.addAll(personal.lockedFields());
      hidden.addAll(personal.hiddenFields());
    }
    locked.addAll(hidden);
    if (anySpec) {
      locked.addAll(lockedByPieces.keySet());
    }
    if (!locked.isEmpty() && httpRequest != null) {
      // what the page says of them is not the request's to say, for what the server does for it
      httpRequest.setAttribute(
          io.mateu.core.infra.security.PageScope.LOCKED_ELSEWHERE, java.util.Set.copyOf(locked));
    }
    if (!hidden.isEmpty() && httpRequest != null) {
      // ...and what they hide from the caller is not SENT in the view model's state either: the
      // layout leaves the field out, its value travelled in the state all the same
      var type =
          runningType != null && !runningType.isBlank()
              ? runningType.trim()
              : loadSpec(path) != null ? loadSpec(path).modelView() : null;
      if (type != null) {
        io.mateu.core.domain.ComponentState.hide(type, hidden, httpRequest);
      }
    }
    return anySpec ? withoutLockedByPieces(narrowed, path, lockedByPieces) : narrowed;
  }

  /**
   * The view model the request will run: the {@code serverSideType} it names, else the class its
   * route resolves to. Null when neither names one.
   */
  private String typeThatRuns(RunActionCommand command) {
    var named = command.serverSideType();
    if (named != null && !named.isBlank()) {
      return named;
    }
    if (command.route() == null) {
      return named;
    }
    try {
      var resolver =
          io.mateu.uidl.di.MateuBeanProvider.getSingletonBean(
              io.mateu.core.application.RoutedClassResolver.class);
      if (resolver == null) {
        return named;
      }
      return resolver
          .resolveAnyAdapter(command.route(), command)
          .map(io.mateu.core.application.ResolvedRoute::resolvedClass)
          .map(Class::getName)
          .orElse(named);
    } catch (RuntimeException | LinkageError e) {
      log.debug("Could not resolve the type of route {}: {}", command.route(), e.toString());
      return named;
    }
  }

  /**
   * Whether {@code route} (its path, before any query) has a {@code .} or {@code ..} segment — also
   * percent-encoded — or a backslash: spellings that name another file than the route says.
   */
  static boolean hasUnsafeSegments(String route) {
    if (route == null || route.isEmpty()) {
      return false;
    }
    var q = route.indexOf('?');
    var path = q >= 0 ? route.substring(0, q) : route;
    var decoded =
        path.replaceAll("(?i)%2e", ".").replaceAll("(?i)%2f", "/").replaceAll("(?i)%5c", "\\\\");
    if (decoded.indexOf('\\') >= 0 || decoded.indexOf('\0') >= 0) {
      return true;
    }
    for (var segment : decoded.split("/", -1)) {
      if (segment.equals(".") || segment.equals("..")) {
        return true;
      }
    }
    return false;
  }

  /**
   * The authored entry whose {@code access:} refuses the caller {@code path} when {@code path} is
   * served BY CONVENTION ({@code specs/ui/<path>.yaml}, no authored entry answers it) and that file
   * is the definition of an authored entry — its {@code layout:}, or the convention file of its own
   * route. Compared without regard to case: a case-insensitive file system serves {@code
   * Admin.yaml} for {@code admin.yaml}. Null when nothing refuses.
   */
  io.mateu.uidl.data.RouteEntry refusingByDefinition(
      String path, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var table = routeRegistry.authored();
    if (path == null
        || path.isEmpty()
        || table.routes().stream().noneMatch(io.mateu.uidl.data.RouteEntry::restrictsAccess)) {
      return null;
    }
    // an authored entry that NAMES its layout is served from that file, not by convention: its own
    // access: (checked by the caller) is the one that holds. An entry WITHOUT a layout (pages/:name
    // + viewModel:) is still served by convention from specs/ui/<path>.yaml — which may be the
    // layout of a restricted route (GA round 2, J1 residual on rc.1), so it does not stand down.
    if (table
        .match(path)
        .map(match -> match.entry().definition())
        .filter(definition -> definition != null && !definition.isBlank())
        .isPresent()) {
      return null;
    }
    var served = canonicalFile("specs/ui/" + path + ".yaml");
    for (var entry : table.routes()) {
      var file = definitionFileOf(entry);
      if (file == null || !canonicalFile(file).equals(served)) {
        continue;
      }
      if (!routeRegistry.grants(entry, httpRequest)) {
        return entry;
      }
      if (entry.hasParent()) {
        var parent = routeRegistry.refusingEntry(entry.parent(), httpRequest);
        if (parent != null) {
          return parent;
        }
      }
    }
    return null;
  }

  /** The definition file an authored entry renders (classpath name), or null when it has none. */
  private static String definitionFileOf(io.mateu.uidl.data.RouteEntry entry) {
    if (entry.definition() != null && !entry.definition().isBlank()) {
      return definitionPath(entry.definition().trim());
    }
    var route = entry.route() == null ? "" : entry.route().replaceAll("^/+", "");
    if (route.isEmpty() || route.contains(":")) {
      return null;
    }
    return "specs/ui/" + route + ".yaml";
  }

  /** {@code file} with dot segments and repeated slashes resolved, in lower case. */
  private static String canonicalFile(String file) {
    var out = new java.util.ArrayDeque<String>();
    for (var segment : file.replace('\\', '/').split("/")) {
      if (segment.isEmpty() || segment.equals(".")) {
        continue;
      }
      if (segment.equals("..")) {
        out.pollLast();
      } else {
        out.addLast(segment);
      }
    }
    return String.join("/", out).toLowerCase(java.util.Locale.ROOT);
  }

  /**
   * The authored routes binding {@code serverSideType} when the request names it at {@code path}, a
   * route that does NOT bind it (another route, an unknown one, none); {@code null} when the type
   * is bound by no authored route (code views, definition-only pages) or {@code path} is one of its
   * own routes — those are guarded by the route as before.
   */
  java.util.List<String> foreignBindingsOf(String serverSideType, String path) {
    if (serverSideType == null || serverSideType.isBlank()) {
      return null;
    }
    // the class's own routes open it too, with the definition of their name
    var own = ownRoutesOf(serverSideType.trim()).stream().filter(this::hasDefinition).toList();
    var bindings = bindingsOf(serverSideType.trim(), own);
    if (bindings.isEmpty() || own.contains(path)) {
      return null;
    }
    var spec = loadSpec(path);
    if (spec != null && serverSideType.trim().equals(spec.modelView())) {
      return null;
    }
    var exact = routeRegistry.table().match(path);
    if (exact.isPresent() && serverSideType.trim().equals(exact.get().entry().viewModel())) {
      return null;
    }
    // under one of its own routes (a crud's /payroll/7) it is that one's
    var under =
        own.stream()
            .filter(route -> !route.isEmpty() && path.startsWith(route + "/"))
            .max(java.util.Comparator.comparingInt(String::length));
    if (exact.isEmpty() && under.isPresent()) {
      return java.util.List.of(under.get());
    }
    return bindings;
  }

  private static void refuse(String problem) {
    if (problem != null) {
      throw UnreadableFiles.refusal(problem);
    }
  }

  /** Whether a definition says what {@code route} draws, readable or not. */
  private boolean hasDefinition(String route) {
    return loadSpec(route) != null || problemOf(route) != null;
  }

  /**
   * Why what {@code route} draws, or who may see it, cannot be known: its layout is named and
   * missing, or cannot be read, or uses something that cannot be. Null when it can.
   */
  private String problemOf(String route) {
    var key = normalize(route);
    if (!key.startsWith(CLASS_FILE) && hasUnsafeSegments(key)) {
      return null;
    }
    if (key.startsWith(CLASS_FILE)) {
      var file = key.substring(CLASS_FILE.length());
      var problem = UnreadableFiles.of(file);
      if (problem == null && loadSpec(key) == null) {
        problem = specProblems.of(file);
      }
      return problem != null ? problem : UnreadableFiles.usedBy(file, null);
    }
    var entry = routeRegistry.authored().match(key).map(match -> match.entry()).orElse(null);
    var declared =
        entry != null && entry.definition() != null && !entry.definition().isBlank()
            ? entry.definition()
            : null;
    var file = declared != null ? definitionPath(declared) : "specs/ui/" + key + ".yaml";
    var problem = UnreadableFiles.of(file);
    if (problem == null && loadSpec(key) == null) {
      problem = specProblems.of(file);
    }
    return problem != null ? problem : UnreadableFiles.usedBy(file, entry);
  }

  /**
   * The longest proper prefix of {@code path} an authored entry answers with a definition (the
   * route a sub-path belongs to), else {@code path} itself.
   */
  private String deepestSpecPrefixOf(String path) {
    var segments = path.isEmpty() ? new String[0] : path.split("/");
    for (int n = segments.length - 1; n >= 1; n--) {
      var prefix = String.join("/", java.util.Arrays.copyOf(segments, n));
      if (routeRegistry.authored().match(prefix).isPresent() && hasDefinition(prefix)) {
        return prefix;
      }
    }
    return path;
  }

  /** view model class name → the routes whose definition binds it (authored or inline). */
  private volatile java.util.Map<String, java.util.List<String>> bindings;

  private java.util.Map<String, java.util.List<String>> bindings() {
    var loaded = bindings;
    if (loaded == null) {
      loaded = computeBindings();
      bindings = loaded;
    }
    return loaded;
  }

  private java.util.Map<String, java.util.List<String>> computeBindings() {
    var candidates = new java.util.LinkedHashSet<String>();
    var unread = new java.util.LinkedHashMap<String, String>();
    try {
      for (var entry : routeRegistry.authored().routes()) {
        if (entry.route() != null) {
          candidates.add(normalize(entry.route()));
        }
      }
    } catch (RuntimeException e) {
      log.debug("no authored routes: {}", e.toString());
    }
    // a definition at the conventional path may name its view model inline (viewModel:)
    try {
      var cl = Thread.currentThread().getContextClassLoader();
      var index = SpecsIndex.of(cl != null ? cl : YamlUidlLoader.class.getClassLoader());
      for (var file : index.paths()) {
        if (!file.startsWith(SpecsIndex.ROOT + "/") || !file.endsWith(".yaml")) {
          continue;
        }
        try {
          var tree = index.tree(file);
          if (tree != null && tree.isObject() && tree.hasNonNull("viewModel")) {
            candidates.add(
                file.substring(SpecsIndex.ROOT.length() + 1, file.length() - ".yaml".length()));
          }
        } catch (java.io.IOException | RuntimeException e) {
          // an unreadable file still binds the view it names: its page is refused
          var viewModel = UnreadableFiles.viewModelIn(file);
          if (viewModel != null) {
            unread.put(
                file.substring(SpecsIndex.ROOT.length() + 1, file.length() - ".yaml".length()),
                viewModel);
          }
        }
      }
    } catch (RuntimeException e) {
      log.debug("no specs index: {}", e.toString());
    }
    var out = new java.util.HashMap<String, java.util.List<String>>();
    unread.forEach(
        (route, viewModel) ->
            out.computeIfAbsent(viewModel, k -> new java.util.ArrayList<>()).add(route));
    for (var candidate : candidates) {
      var spec = loadSpec(candidate);
      var viewModel = spec != null ? spec.modelView() : null;
      if (viewModel == null) {
        viewModel =
            routeRegistry
                .authored()
                .match(candidate)
                .map(match -> match.entry().viewModel())
                .orElse(null);
      }
      if (viewModel != null && !viewModel.isBlank()) {
        out.computeIfAbsent(viewModel.trim(), k -> new java.util.ArrayList<>()).add(candidate);
      }
    }
    var frozen = new java.util.HashMap<String, java.util.List<String>>();
    out.forEach((k, v) -> frozen.put(k, java.util.List.copyOf(v)));
    return java.util.Map.copyOf(frozen);
  }

  /** {@code command} without the posted state the YAML pieces of the app lock for the caller. */
  private static RunActionCommand withoutLockedByPieces(
      RunActionCommand command, String owner, java.util.Map<String, String> lockedByPieces) {
    var state = command.componentState();
    var narrowed =
        io.mateu.core.infra.security.ClientLockedFields.without(owner, state, lockedByPieces);
    return narrowed == state ? command : command.withComponentState(narrowed);
  }

  /** {@code command} without the posted state of the fields {@code locked} names. */
  private static RunActionCommand withoutLocked(
      RunActionCommand command, java.util.Set<String> locked) {
    if (locked.isEmpty()
        || command.componentState() == null
        || locked.stream().noneMatch(command.componentState()::containsKey)) {
      return command;
    }
    var narrowed = new java.util.LinkedHashMap<>(command.componentState());
    locked.forEach(narrowed::remove);
    return command.withComponentState(narrowed);
  }

  /**
   * {@code command} without what the page's files keep from the caller, in every spelling its state
   * has it once the levels are in it.
   */
  static RunActionCommand withoutKept(RunActionCommand command) {
    if (command.componentState() == null
        || command.httpRequest() == null
        || !(command
                .httpRequest()
                .getAttribute(io.mateu.core.infra.security.PageScope.LOCKED_ELSEWHERE)
            instanceof java.util.Collection<?> names)) {
      return command;
    }
    var state = new java.util.LinkedHashMap<>(command.componentState());
    names.forEach(
        name -> io.mateu.core.domain.ComponentState.withoutHidden(state, String.valueOf(name)));
    return state.equals(command.componentState()) ? command : command.withComponentState(state);
  }

  /** The action catalogue, when there is a bean context to ask (null in a bare unit test). */
  private static ActionRegistry actionRegistry() {
    try {
      return io.mateu.uidl.di.MateuBeanProvider.getBean(ActionRegistry.class);
    } catch (Throwable t) {
      return null;
    }
  }

  /** Whether {@code tree} names a catalogue action that declares {@code access:}. */
  private static boolean referencesRestrictedCatalogueAction(JsonNode tree) {
    var registry = actionRegistry();
    if (registry == null || !registry.restrictsAny()) {
      return false;
    }
    return catalogueIdsNamedBy(tree).stream().anyMatch(registry.restrictedIds()::contains);
  }

  /**
   * The action ids {@code tree} names that its own {@code actions:} do not declare — OWNER FIRST:
   * an id the page declares is the page's, never the catalogue's.
   */
  static java.util.Set<String> catalogueIdsNamedBy(JsonNode tree) {
    var ids = new java.util.LinkedHashSet<String>();
    ActionRegistry.collectIds(tree, ids);
    var own = tree == null ? null : tree.get("actions");
    if (own != null && own.isArray()) {
      own.forEach(action -> ids.remove(action.path("id").asText()));
    }
    return ids;
  }

  /**
   * The catalogue actions {@code tree} names that the caller may NOT run — enforced like a page's
   * own restricted actions: buttons disabled, a call that reaches the server refused.
   */
  private static java.util.Set<String> catalogueActionsRefusedIn(
      JsonNode tree, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var registry = actionRegistry();
    if (registry == null || !registry.restrictsAny()) {
      return java.util.Set.of();
    }
    var ids = catalogueIdsNamedBy(tree);
    ids.retainAll(registry.refusedFor(httpRequest));
    return ids;
  }

  private static io.mateu.core.application.security.MateuForbiddenException refusedAction(
      String actionId) {
    log.warn(
        "Refused request: action '{}' declares access: and the caller's token does not satisfy it",
        actionId);
    return new io.mateu.core.application.security.MateuForbiddenException(
        "action not allowed for caller: " + actionId);
  }

  /**
   * The spec for a route AS THIS REQUEST SEES IT. The cached spec is shared by everybody; one that
   * declares access keys ({@code eyesOnly:}, {@code readOnlyUnless:}, {@code disabledUnless:},
   * {@code access:}) or {@code ${i18n.…}} expressions is re-derived from its source tree for the
   * caller's identity and locale — on the server, so what reaches the wire is already what this
   * caller may see, in their language.
   */
  public YamlPageSpec loadSpec(String route, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var spec = loadSpec(route);
    if (spec == null || !spec.dependsOnRequest()) {
      return spec;
    }
    // Who may see what is decided FIRST, and a failure there is never answered with the shared
    // spec: that one has no restriction applied, so falling back to it handed a caller the very
    // layout, state and actions the access keys were taking away from them.
    var source = spec.source();
    JsonNode tree;
    java.util.Set<String> refused = java.util.Set.of();
    java.util.Set<String> locked = java.util.Set.of();
    java.util.Set<String> hidden = java.util.Set.of();
    try {
      var catalogueRefused = catalogueActionsRefusedIn(source, httpRequest);
      if (io.mateu.core.application.security.YamlAccess.declaresAccess(source)
          || !catalogueRefused.isEmpty()) {
        var applied =
            io.mateu.core.application.security.YamlAccess.apply(
                source,
                httpRequest,
                path -> routeRegistry.isReachable(path, httpRequest),
                catalogueRefused);
        tree = applied.tree();
        refused = applied.refusedActions();
        locked = applied.lockedFields();
        hidden = applied.hiddenFields();
      } else {
        tree = source.deepCopy();
      }
    } catch (Exception e) {
      log.error("Could not apply the access keys of the YAML spec for {}", named(route), e);
      throw new IllegalStateException(
          "the access keys of the definition for route '" + named(route) + "' could not be applied",
          e);
    }
    if (hidesThePage(source, tree)) {
      // The caller may see NOTHING of the page: refused like a class-level @EyesOnly, before any
      // state is hydrated or any action runs — there is no restricted version of it to serve.
      log.warn(
          "Refused request: the definition of route '{}' is hidden from the caller (eyesOnly:/"
              + "access: on its root)",
          named(route));
      throw new io.mateu.core.application.security.MateuForbiddenException(
          "page not visible to caller: " + named(route));
    }
    if (!io.mateu.core.application.i18n.TranslationRegistry.isRaw(httpRequest)) {
      try {
        translations.translateTree(
            tree, io.mateu.core.application.i18n.TranslationRegistry.localeOf(httpRequest));
      } catch (Exception e) {
        // A translation problem is not an authorization one: the caller keeps the page THEY may
        // see, restrictions applied, just untranslated.
        log.warn(
            "Could not translate the YAML spec for {} (served untranslated): {}",
            named(route),
            e.getMessage());
      }
    }
    try {
      return new YamlPageSpec(
          spec.modelView(),
          layoutOf(tree),
          deltaOf(tree),
          actionsOf(mapper, tree),
          triggersOf(tree),
          null,
          refused,
          locked,
          spec.pageType(),
          hidden);
    } catch (Exception e) {
      log.error("Could not build the personalised YAML spec for {}", named(route), e);
      throw new IllegalStateException(
          "the definition for route '"
              + named(route)
              + "' could not be personalised for the caller",
          e);
    }
  }

  /** {@code route} for a log: a file a class names is said by its path. */
  private static String named(String route) {
    return route.startsWith(CLASS_FILE) ? route.substring(CLASS_FILE.length()) : route;
  }

  /**
   * Whether applying the access keys took the whole page away: the root itself was removed, or the
   * {@code layout:} of an envelope was (what is left is no page, and reading the envelope as a bare
   * layout would fail).
   */
  static boolean hidesThePage(JsonNode source, JsonNode applied) {
    if (applied == null) {
      return true;
    }
    return source != null
        && source.isObject()
        && source.hasNonNull("layout")
        && !applied.hasNonNull("layout");
  }

  int cachedRoutes() {
    return byRoute.size();
  }

  /**
   * The YAML layout for {@code route}, but only when the route's spec declares {@code modelView}
   * and it matches {@code modelViewClass} — i.e. this instance IS the page's declared ModelView.
   * This is what re-applies the YAML layout on an action round-trip (which routes by
   * serverSideType), not just on the first load. Returns {@code null} otherwise.
   */
  public Component layoutForRoute(String route, Class<?> modelViewClass) {
    return layoutForRoute(route, modelViewClass, null);
  }

  /** As {@link #layoutForRoute(String, Class)}, as the request sees it (access keys, i18n). */
  public Component layoutForRoute(
      String route, Class<?> modelViewClass, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var spec = httpRequest == null ? loadSpec(route) : loadSpec(route, httpRequest);
    if (spec == null || spec.modelView() == null || modelViewClass == null) {
      return null;
    }
    return spec.modelView().equals(modelViewClass.getName()) ? spec.layout() : null;
  }

  /**
   * The layout DELTA for {@code route}, under the same "this instance IS the page's declared
   * ModelView" rule as {@link #layoutForRoute}. Empty when the route has no spec, no delta, or
   * belongs to another class — so the caller can apply it unconditionally.
   */
  public io.mateu.uidl.data.LayoutDelta deltaForRoute(String route, Class<?> modelViewClass) {
    var spec = loadSpec(route);
    if (spec == null || spec.modelView() == null || modelViewClass == null) {
      return io.mateu.uidl.data.LayoutDelta.empty();
    }
    return spec.modelView().equals(modelViewClass.getName())
        ? spec.delta()
        : io.mateu.uidl.data.LayoutDelta.empty();
  }

  private YamlPageSpec parseSpec(String normalizedRoute) {
    var ofClass = normalizedRoute.startsWith(CLASS_FILE);
    if (!ofClass && hasUnsafeSegments(normalizedRoute)) {
      return NONE; // never a file outside the route's own (see guard)
    }
    var entry =
        ofClass
            ? java.util.Optional.<io.mateu.uidl.data.RouteEntry>empty()
            : routeRegistry.authored().match(normalizedRoute).map(match -> match.entry());
    var declaredDefinition =
        entry.map(io.mateu.uidl.data.RouteEntry::definition).filter(d -> !d.isBlank()).orElse(null);
    var yamlPath =
        declaredDefinition != null
            ? definitionPath(declaredDefinition)
            : ofClass
                ? normalizedRoute.substring(CLASS_FILE.length())
                : "specs/ui/" + normalizedRoute + ".yaml";
    specProblems.routeUses(normalizedRoute, yamlPath);
    var resource = resolve(yamlPath);
    if (resource == null) {
      if (declaredDefinition != null) {
        // routes.yaml names a layout file that is not there: say so, or the route answers "Page
        // not found" with nothing anywhere to tell a typo in the file name from a missing route
        var unread = UnreadableFiles.of(yamlPath);
        if (unread != null) {
          log.warn("Could not read the definition {}", unread);
          return NONE;
        }
        var problem =
            "routes.yaml: route \""
                + normalizedRoute
                + "\" names layout \""
                + declaredDefinition
                + "\", but "
                + yamlPath
                + " does not exist. Check the file name (it is relative to specs/ui/) or create"
                + " the file.";
        log.warn(problem);
        specProblems.record(yamlPath, problem);
      } else if (ofClass) {
        specProblems.record(yamlPath, yamlPath + ": it does not exist, and a class names it");
      } else {
        log.debug("No YAML spec found at {}", yamlPath);
      }
      return NONE;
    }
    String text = null;
    try (var is = resource) {
      text = new String(is.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
      // YAML partials inlined as source first: the access and translation passes — and the decision
      // to re-derive per request below — then see a partial's eyesOnly:/${i18n.…} like inline
      // content
      var root = YamlPartials.compose(mapper.readTree(text));
      if (root == null) {
        return NONE;
      }
      // The definition is layout; the binding to a view model belongs to the route entry. A YAML
      // that declares the view model inline keeps working and wins, so nothing that exists today
      // changes — but a definition shared by several routes must NOT name one, or it could only
      // ever serve the class it names.
      var modelView = root.hasNonNull("viewModel") ? root.get("viewModel").asText() : null;
      if (modelView == null) {
        modelView =
            entry
                .map(io.mateu.uidl.data.RouteEntry::viewModel)
                .filter(viewModel -> !viewModel.isBlank())
                .orElse(null);
      }
      var layout = layoutOf(root);
      var delta = deltaOf(root);
      if (layout == null
          && delta.isEmpty()
          && !io.mateu.core.application.security.YamlAccess.declaresAccess(root)
          && !referencesRestrictedCatalogueAction(root)) {
        // neither a layout nor a delta, nor who sees the page or runs its actions: nothing this
        // file
        // can contribute
        return NONE;
      }
      var actions = actionsOf(mapper, root);
      var triggers = triggersOf(root);
      log.debug(
          "Loaded YAML spec {} (modelView={}, {})",
          yamlPath,
          modelView,
          delta.isEmpty() ? "explicit layout" : "layout delta");
      // A spec that depends on who asks or in which language keeps its source tree, so it can be
      // re-derived per request (loadSpec(route, httpRequest)); everything else is shared as-is.
      var dependsOnRequest =
          io.mateu.core.application.security.YamlAccess.declaresAccess(root)
              || io.mateu.core.application.i18n.TranslationRegistry.mentionsI18n(root)
              || referencesRestrictedCatalogueAction(root);
      specProblems.clear(yamlPath);
      return new YamlPageSpec(
          modelView,
          layout,
          delta,
          actions,
          triggers,
          dependsOnRequest ? root : null,
          null,
          null,
          pageTypeOf(root, yamlPath));
    } catch (Exception e) {
      var problem = YamlSpecProblems.describe(yamlPath, text, e);
      log.warn("Could not read the definition {}", problem);
      specProblems.record(yamlPath, problem);
      return NONE;
    }
  }

  /**
   * The {@code actions:} a definition declares, or none.
   *
   * <p>What an action IS was never the thing missing from the DSL — a {@code Button} could already
   * name one, and an {@code Action} carrying a {@code restAction} already travels to the wire and
   * is run client-side. What was missing is a place for a page with NO view model to declare one,
   * since every other producer of actions reads them off a Java class. This is that place, and it
   * sits beside {@code layout:} because an action belongs to the screen, not to the route that
   * reaches it: two routes on the same definition should not have to repeat it.
   *
   * <p>Package-visible and static because an app shell definition ({@code type: AppShell}, read by
   * {@link YamlAppLoader}) declares its flows with exactly the same shape.
   */
  static java.util.List<io.mateu.uidl.fluent.Action> actionsOf(ObjectMapper mapper, JsonNode root) {
    var node = root == null ? null : root.get("actions");
    if (node == null || !node.isArray()) {
      return java.util.List.of();
    }
    var actions = new java.util.ArrayList<io.mateu.uidl.fluent.Action>();
    for (var item : node) {
      try {
        actions.add(mapper.treeToValue(item, io.mateu.uidl.fluent.Action.class));
      } catch (Exception e) {
        // One malformed action must not cost the page: the rest still render, and the id that did
        // not parse simply has nothing behind it — which the log says out loud.
        log.warn("Ignoring an unparseable action in a YAML spec: {}", e.getMessage());
      }
    }
    return java.util.List.copyOf(actions);
  }

  /**
   * The {@code triggers:} a definition declares, or none.
   *
   * <p>The mirror of {@link #actionsOf}: what a trigger IS was never missing from the DSL — a class
   * annotated {@code @Trigger}/{@code @SubscribeTo}/{@code @AutoSave} already reaches the wire, and
   * {@code TriggerMapper} already maps every {@code Trigger} record a {@code TriggersSupplier}
   * yields. What was missing is a place for a page with NO view model to declare one. This is that
   * place, and it sits beside {@code layout:}/{@code actions:} because a trigger belongs to the
   * screen: a definition serving two routes should not repeat it. The list is polymorphic — each
   * entry is discriminated by {@code type} ({@code OnLoadTrigger}, {@code OnCustomEventTrigger},
   * …), registered in {@link YamlUidlMapperFactory}.
   */
  private java.util.List<io.mateu.uidl.fluent.Trigger> triggersOf(JsonNode root) {
    var node = root == null ? null : root.get("triggers");
    if (node == null || !node.isArray()) {
      return java.util.List.of();
    }
    var triggers = new java.util.ArrayList<io.mateu.uidl.fluent.Trigger>();
    for (var item : node) {
      try {
        triggers.add(mapper.treeToValue(item, io.mateu.uidl.fluent.Trigger.class));
      } catch (Exception e) {
        // One malformed trigger must not cost the page: the rest still fire, and the one that did
        // not parse simply does nothing — which the log says out loud.
        log.warn("Ignoring an unparseable trigger in a YAML spec: {}", e.getMessage());
      }
    }
    return java.util.List.copyOf(triggers);
  }

  /**
   * Where a declared {@code definition} lives. Relative to {@code specs/ui/} — where the
   * definitions and the {@code routes.yaml} that routes to them sit together — unless it starts
   * with a slash, which addresses the classpath root.
   */
  static String definitionPath(String definition) {
    return definition.startsWith("/") ? definition.substring(1) : "specs/ui/" + definition;
  }

  /**
   * The page type a definition DECLARES ({@code pageType:} beside {@code layout:}), as its wire
   * name, or {@code null} when it declares none — the YAML twin of {@code @PageTemplate}: a
   * declared type wins over the shape inference, an absent one leaves it alone. Matched without
   * regard to case; an unknown value is ignored (logged), so a typo never costs the page.
   */
  static String pageTypeOf(JsonNode root, String where) {
    var node = root == null || !root.isObject() ? null : root.get("pageType");
    if (node == null || node.isNull() || node.asText().isBlank()) {
      return null;
    }
    var declared = node.asText().trim();
    for (var type : io.mateu.uidl.annotations.PageType.values()) {
      if (type.name().equalsIgnoreCase(declared)) {
        return type.name().toLowerCase();
      }
    }
    log.warn(
        "{}: unknown pageType '{}' ignored (expected one of landing, collection, detail, form,"
            + " process, dashboard) — the page type is inferred instead",
        where,
        declared);
    return null;
  }

  /**
   * The declared {@code pageType:} of the route's definition (wire name), under the same "this
   * instance IS the page's declared ModelView" rule as {@link #layoutForRoute}; {@code null} when
   * the definition declares none or belongs to another class.
   */
  public String pageTypeForRoute(String route, Class<?> modelViewClass) {
    var spec = loadSpec(route);
    if (spec == null || spec.modelView() == null || modelViewClass == null) {
      return null;
    }
    return spec.modelView().equals(modelViewClass.getName()) ? spec.pageType() : null;
  }

  /**
   * The {@code layoutDelta:} of a page, or an empty one.
   *
   * <p>The alternative to {@code layout:}: instead of freezing what the screen looked like, it
   * records what a human decided about it — anchored to field ids, so inference keeps running and a
   * field the model grows later still appears.
   */
  private io.mateu.uidl.data.LayoutDelta deltaOf(JsonNode root) {
    var node = root == null ? null : root.get("layoutDelta");
    if (node == null || !node.isObject()) {
      return io.mateu.uidl.data.LayoutDelta.empty();
    }
    var order = new java.util.ArrayList<String>();
    if (node.has("order") && node.get("order").isArray()) {
      node.get("order").forEach(n -> order.add(n.asText()));
    }
    var hidden = new java.util.ArrayList<String>();
    if (node.has("hidden") && node.get("hidden").isArray()) {
      node.get("hidden").forEach(n -> hidden.add(n.asText()));
    }
    var overrides =
        new java.util.LinkedHashMap<String, io.mateu.uidl.data.LayoutDelta.FieldOverride>();
    if (node.has("overrides") && node.get("overrides").isObject()) {
      node.get("overrides")
          .fields()
          .forEachRemaining(
              entry -> {
                var value = entry.getValue();
                overrides.put(
                    entry.getKey(),
                    new io.mateu.uidl.data.LayoutDelta.FieldOverride(
                        value.hasNonNull("label") ? value.get("label").asText() : null,
                        value.hasNonNull("colspan") ? value.get("colspan").asInt() : null,
                        value.hasNonNull("section") ? value.get("section").asText() : null));
              });
    }
    return new io.mateu.uidl.data.LayoutDelta(order, hidden, overrides);
  }

  /**
   * The component tree of a parsed doc: the {@code layout:} node in an envelope, else the whole
   * doc.
   */
  private Component layoutOf(JsonNode root) throws Exception {
    if (root == null) {
      return null;
    }
    // A page that carries a `layoutDelta:` and no `layout:` has NO explicit layout on purpose —
    // that is the whole point of a delta. Falling back to "the whole document is the tree" here
    // would try to parse the delta itself as components and lose the page.
    if (!root.has("layout") && root.has("layoutDelta")) {
      return null;
    }
    var node = root.has("layout") ? root.get("layout") : root;
    // Field types are defaults resolved BEFORE the tree becomes components, so a FormField and a
    // GridColumn share one vocabulary and the wire never carries `fieldType`.
    return mapper.treeToValue(LoadedNodes.wrapped(fieldTypes.resolve(node)), Component.class);
  }

  private InputStream resolve(String path) {
    var context = Thread.currentThread().getContextClassLoader();
    var resource =
        context != null
            ? io.mateu.core.infra.dev.DevSpecs.classLoader(context).getResourceAsStream(path)
            : null;
    if (resource == null) {
      resource =
          io.mateu.core.infra.dev.DevSpecs.classLoader(YamlUidlLoader.class.getClassLoader())
              .getResourceAsStream(path);
    }
    return resource;
  }

  private String normalize(String route) {
    var r = route == null ? "" : route;
    int idx = r.indexOf('?');
    if (idx >= 0) {
      r = r.substring(0, idx);
    }
    while (r.startsWith("/")) {
      r = r.substring(1);
    }
    return r;
  }
}
