package io.mateu.core.application.runaction;

import static io.mateu.core.application.runaction.RunActionUseCase.setResolvedPath;
import static io.mateu.core.application.runaction.RunActionUseCase.setResolvedRoute;
import static io.mateu.core.domain.out.componentmapper.ViewTypeClassifier.isApp;
import static io.mateu.core.infra.reflection.ClassLoaders.forName;

import io.mateu.core.domain.ports.InstanceFactoryProvider;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import jakarta.inject.Inject;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import reactor.core.publisher.Mono;

@Slf4j
@Named
@Singleton
@RequiredArgsConstructor(onConstructor_ = @Inject)
public class ActionInstanceCreator {

  private final InstanceFactoryProvider instanceFactoryProvider;
  private final CrudNavigationAdjuster crudNavigationAdjuster;
  private final RouteInstanceCreator routeInstanceCreator;
  private final AppMenuResolver appMenuResolver;
  private final YamlUidlLoader yamlUidlLoader;
  private final YamlAppLoader yamlAppLoader;
  private final RouteRegistry routeRegistry;
  private final RestSourceRegistry restSourceRegistry;
  private final ActionRegistry actionRegistry;
  private final io.mateu.core.application.RoutedClassResolver routedClassResolver;

  Mono<?> createInstance(RunActionCommand command) {
    log.debug("createInstance {}", command);
    command = homeContentOfConsumedMountRoot(command);

    try {
      var adjusted = crudNavigationAdjuster.adjust(command);
      command = adjusted.command();

      if (adjusted.routeFirst()) {
        RunActionCommand finalCommand = command;
        return routeInstanceCreator
            .findRouteResolver(command)
            .map(instance -> markAuthoredSubRoute(instance, finalCommand))
            .switchIfEmpty(
                (Mono)
                    Mono.defer(
                        () -> {
                          finalCommand.httpRequest().setAttribute("updateUrl", "_no_update");
                          var restoredCommand =
                              finalCommand.withRoute(
                                  (String) finalCommand.httpRequest().getAttribute("oldRoute"));
                          return instantiateWithKnownType(restoredCommand);
                        }));
      }

    } catch (Exception e) {
      // Propagated, not swallowed: an empty increment here rendered as a blank screen with nothing
      // logged above INFO. The use case's error boundary logs it at ERROR with a reference id and
      // tells the user (or answers 403 / not-found for those).
      return Mono.error(e);
    }

    // A definition-only page has no class to re-instantiate: what it IS lives in its YAML, and the
    // wire's serverSideType is only the wrapper's name. Rebuilding it by type would produce a
    // record
    // with null components — no declared actions, no catalogue — so the round trip that a write
    // needs
    // (the client asks the server to make the proxied call) would answer for a page that no longer
    // knows anything about itself. Re-resolve it from the route instead, which is where the truth
    // is.
    if (command.serverSideType() != null
        && !command.serverSideType().isEmpty()
        && !SeededYamlPage.class.getName().equals(command.serverSideType())) {
      return instantiateWithKnownType(command);
    }

    RunActionCommand finalCommand = command;
    // A FRESH deep-link (consumedRoute "_empty") to a route under a mount whose root is a
    // data-driven
    // app shell renders the SHELL — the chrome — and the client then loads the content route inside
    // it. This wraps ANY route-bound view uniformly: a class MEDIATOR (a CRUD/wizard), a plain
    // class
    // view, or a definition page. Without it a route bound to a class viewModel would resolve
    // straight
    // to that class and render WITHOUT the app chrome — the shell is a definition, not an @App
    // class,
    // so the class-prefix app lookup (resolveAsApp) never finds it. The content load (consumedRoute
    // set) still goes through findRouteResolver, so a class mediator keeps serving its own
    // sub-routes.
    if (wrapsInAppShell(command)) {
      var app = shellFor(command);
      return appMenuResolver
          .resolveMenuIfApp(finalCommand, app, routeInstanceCreator::findRouteResolver)
          .switchIfEmpty((Mono) Mono.just(app))
          // A deep link no entry of the shell claims may still belong to one of its REMOTES (a
          // bookmarked page of a federated domain): give them the chance a class-declared shell
          // gives them, instead of mounting the route on the shell, which answers "Not found".
          .flatMap(
              resolved ->
                  resolved == app && !isAuthoredHere(finalCommand.route())
                      ? appMenuResolver.resolveRemoteMenuForRoute(
                          finalCommand, app, finalCommand.httpRequest())
                      : Mono.just(resolved));
    }
    // A route routes.yaml binds to a DEFINITION only (no view model): on a fresh deep link the
    // mount's root CLASS (a plain @UI("") page) claimed it by prefix and answered itself — the
    // browser showed the root page instead of the definition. An app on a prefix still answers
    // first (it draws the chrome and loads the content inside); otherwise the definition does.
    if (isAuthoredDefinitionOnly(mountRoute(command))) {
      return routeInstanceCreator
          .findApp(command)
          .switchIfEmpty((Mono) Mono.defer(() -> loadYaml(finalCommand)))
          .switchIfEmpty(
              (Mono) Mono.defer(() -> routeInstanceCreator.findRouteResolver(finalCommand)));
    }
    // (A route bound to a definition only never gets here: it returned just above.)
    return routeInstanceCreator
        .findRouteResolver(command)
        .switchIfEmpty((Mono) Mono.defer(() -> loadYaml(finalCommand)))
        .switchIfEmpty((Mono) Mono.defer(() -> rootAppMenuContent(finalCommand)));
  }

  /**
   * The CRUD navigation action ({@code view}, {@code edit}, {@code new}) of this request moved to a
   * sub-route an AUTHORED route claims ({@code <crud>/:id} in routes.yaml or a {@code
   * RouteEntrySupplier}) — the documented way to give a record its own screen. The view model there
   * is the author's, not the crud, and knows nothing of the crud's action: the request is a
   * NAVIGATION to it, answered as a load of that view (the url is pushed as for the built-in
   * screen). Running the crud's action on the author's view refused it (403).
   */
  private static Object markAuthoredSubRoute(Object instance, RunActionCommand command) {
    var crudType = forName(command.serverSideType());
    if (instance != null && !crudType.isInstance(instance)) {
      // the browser goes where the built-in screen would have taken it (view/edit already set it)
      if (command.httpRequest().getAttribute("updateUrl") == null) {
        command.httpRequest().setAttribute("updateUrl", command.route());
      }
      command
          .httpRequest()
          .setAttribute(
              io.mateu.core.domain.act.DefaultActionRunnerProvider.AUTHORED_SUBROUTE_LOAD,
              Boolean.TRUE);
    }
    return instance;
  }

  /**
   * A CONTENT load (consumedRoute set, no serverSideType) of a route no class or definition claims
   * — the route of a {@code @Menu} entry of the root {@code @UI("")} app, whose target class has no
   * {@code @UI} of its own. A renderer that loads content by route alone (the Redwood shell) asks
   * exactly that; it resolves the way the same load naming the app's type does (what the Vaadin
   * shell sends): through the app's menu. Only reached when everything else found nothing, so it
   * never changes what an existing route answers.
   */
  private Mono<?> rootAppMenuContent(RunActionCommand command) {
    if (command.consumedRoute() == null
        || "_empty".equals(command.consumedRoute())
        || command.route() == null
        || stripQuery(command.route()).replaceAll("^/+", "").isEmpty()
        || isTerminalRoute(command.route())
        || (command.actionId() != null && !command.actionId().isEmpty())) {
      return Mono.empty();
    }
    try {
      // through the pre-compiled mount resolvers too: on WebFlux/Quarkus/Helidon the root @UI is
      // not a routed-class provider, so a Redwood shell's content load (route only) of a menu page
      // answered "Page not found"
      var root = routeInstanceCreator.rootClass(command);
      if (root == null || !isApp(root, command.route())) {
        return Mono.empty();
      }
      return instantiateWithKnownType(command.withServerSideType(root.getName()));
    } catch (Throwable t) {
      log.debug("rootAppMenuContent {}: {}", command.route(), t.toString());
      return Mono.empty();
    }
  }

  /**
   * Route with no Java class. When the route's mount has a data-authored app shell — the definition
   * bound to the mount's root route is a {@code type: AppShell} — wrap the route in it, exactly as
   * {@link #instantiateWithKnownType} does for an {@code @App} class: {@link
   * AppMenuResolver#resolveMenuIfApp} resolves the in-app route (or the home) and produces the
   * chrome + content. When there is no shell, or the in-app resolution finds nothing, fall through
   * to a bare YAML page. At the mount's root the shell renders on its own — its {@code AppDto}
   * carries the home route and the frontend navigates there.
   */
  private Mono<?> loadYaml(RunActionCommand command) {
    var app = shellFor(command);
    if (app == null || isTerminalRoute(command.route()) || isAppLevelAction(command)) {
      return loadYamlPage(command);
    }
    RunActionCommand finalCommand = command;
    return appMenuResolver
        .resolveMenuIfApp(command, app, routeInstanceCreator::findRouteResolver)
        .switchIfEmpty((Mono) Mono.defer(() -> loadYamlPage(finalCommand)))
        // nothing local claims it: one of the shell's remotes may — the content load of a remote
        // screen a local page navigated to (the fresh deep link goes through
        // resolveRemoteMenuForRoute in createInstance)
        .switchIfEmpty(
            (Mono) Mono.defer(() -> appMenuResolver.resolveRemoteDeepLink(finalCommand, app)))
        .switchIfEmpty(
            (Mono)
                Mono.defer(
                    () ->
                        routeRegistry.isMountRoot(finalCommand.route())
                            ? Mono.just(app)
                            : Mono.empty()));
  }

  /** Whether the layout reads any source the catalogue (or the source itself) says is proxied. */
  private boolean proxiesASource(io.mateu.uidl.fluent.Component layout) {
    return new SeededYamlPage(
            layout,
            java.util.Map.of(),
            java.util.List.of(),
            java.util.List.of(),
            restSourceRegistry.catalog(),
            null)
        .declaredRestSources().stream().anyMatch(d -> d.source() != null && d.source().proxy());
  }

  /**
   * Whether this deployment authors the route itself (routes.yaml / code suppliers): such a route
   * is never offered to a remote, even when no menu entry claims it.
   */
  /**
   * A route routes.yaml binds with NO view model (a definition page): its own page. On a fresh load
   * the mount's root class would otherwise claim it by prefix and answer itself (a plain root view
   * rendered ITSELF instead of the definition: /walk-yaml under a root {@code @UI("")} form showed
   * that form); an app on a prefix still answers first (it wraps the route in its chrome).
   */
  /**
   * The request's route as the authored table holds it: absolute when the request was served by a
   * class-declared non-root mount whose {@code basePath:} route file authors it (see {@link
   * YamlUidlLoader#authoredRouteIn}).
   */
  private String mountRoute(RunActionCommand command) {
    return yamlUidlLoader.authoredRouteIn(
        command.route(), io.mateu.core.application.MountPaths.mountOf(command));
  }

  private boolean isAuthoredDefinitionOnly(String route) {
    if (route == null) {
      return false;
    }
    var path = stripQuery(route).replaceAll("^/+", "").replaceAll("/+$", "");
    if (path.isEmpty()) {
      return false;
    }
    return routeRegistry
        .authored()
        .match(path)
        .map(match -> match.entry().viewModel() == null || match.entry().viewModel().isBlank())
        .orElse(false);
  }

  /** The {@code fixedParams} the entry answering {@code route} pins (empty when none answers). */
  java.util.Map<String, Object> fixedParamsFor(String route) {
    if (route == null) {
      return java.util.Map.of();
    }
    return routeRegistry
        .match(stripQuery(route))
        .map(match -> match.entry() == null ? null : match.entry().fixedParams())
        .<java.util.Map<String, Object>>map(java.util.Map::copyOf)
        .orElse(java.util.Map.of());
  }

  /**
   * What the route itself says of its page: the request, its query string included, says nothing.
   */
  java.util.Map<String, Object> routesOwnParams(String route) {
    return route == null
        ? java.util.Map.of()
        : routeRegistry
            .match(stripQuery(route))
            .filter(match -> match.entry() != null)
            .map(match -> match.entry().resolveParams(match.pathParams()))
            .orElse(java.util.Map.of());
  }

  private boolean isAuthoredHere(String route) {
    return route != null && routeRegistry.match(stripQuery(route)).isPresent();
  }

  /**
   * The data-authored app shell of the route's mount AS THIS REQUEST SEES IT (menu items it may not
   * reach and {@code ${i18n.…}} resolved — see {@link YamlAppLoader#load(String, String,
   * io.mateu.uidl.interfaces.HttpRequest, java.util.function.Predicate)}), or null.
   */
  private io.mateu.uidl.fluent.AppShell shellFor(RunActionCommand command) {
    var httpRequest = command.httpRequest();
    var nested = nestedShellRouteFor(command.route());
    if (nested != null) {
      var shell =
          yamlAppLoader.load(
              definitionOf(nested),
              null,
              httpRequest,
              path -> routeRegistry.isReachable(path, httpRequest));
      // its menu and home are relative to the route it is bound to, as an @UI app's are to its
      // mount (the menu is built against the request's resolved route)
      if (shell != null && httpRequest != null) {
        io.mateu.core.domain.ComponentState.setResolvedRoute(httpRequest, "/" + nested);
      }
      if (shell == null) {
        return null;
      }
      var home = shell.homeRoute();
      if (home != null && !home.isBlank() && !home.startsWith("/")) {
        // a relative home is relative to the shell, not to the mount
        shell = shell.withHomeRoute("/" + nested + "/" + home);
      }
      return shell.route() != null && !shell.route().isBlank()
          ? shell
          : shell.withRoute("/" + nested);
    }
    return yamlAppLoader.load(
        routeRegistry.rootDefinitionFor(command.route()),
        routeRegistry.mountHomeFor(command.route()),
        httpRequest,
        path -> routeRegistry.isReachable(path, httpRequest));
  }

  /**
   * The deepest route ABOVE a mount root (the route itself included) that routes.yaml binds to a
   * {@code type: AppShell} definition, or null. A shell does not have to sit at a mount root: bound
   * to {@code /museum} it draws its chrome there and wraps {@code /museum/**}. Only the definition
   * of the mount's root route used to be read as a shell, so a shell bound anywhere else answered
   * "Page not found" (its own route) and its menu routes resolved against the mount.
   */
  private String nestedShellRouteFor(String route) {
    if (route == null) {
      return null;
    }
    var path = io.mateu.core.infra.Slashes.trim(stripQuery(route));
    while (!path.isEmpty()) {
      if (routeRegistry.isMountRoot(path)) {
        return null; // a mount root's shell is the mount's: the root path below handles it
      }
      var definition = definitionOf(path);
      if (definition != null && yamlAppLoader.isAppShell(definition)) {
        return path;
      }
      var slash = path.lastIndexOf('/');
      path = slash < 0 ? "" : path.substring(0, slash);
    }
    return null;
  }

  /** The definition the authored entry for exactly {@code path} binds (no parameters), or null. */
  private String definitionOf(String path) {
    return routeRegistry.authored().routes().stream()
        .filter(entry -> path.equals(io.mateu.core.infra.Slashes.trim(entry.route())))
        .map(io.mateu.uidl.data.RouteEntry::definition)
        .filter(definition -> definition != null && !definition.isBlank())
        .findFirst()
        .orElse(null);
  }

  /**
   * The data-authored app shell ({@code type: AppShell}) of the route's mount, with what the caller
   * may see of it — or null when the mount has none. What the shell's {@code _appsource} proxy may
   * call is decided by what THIS declares, never by the request. A shell the caller may not see is
   * refused, on whatever page of it they are.
   */
  io.mateu.uidl.fluent.AppShell declaredShellFor(
      String route, io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var path = stripQuery(route == null ? "" : route);
    // mountHomeFor first: it makes sure the mounts have been scanned (rootDefinitionFor does not),
    // so a header asking before any page load of this server still finds its shell
    var home = routeRegistry.mountHomeFor(path);
    return yamlAppLoader.load(
        routeRegistry.rootDefinitionFor(path),
        home,
        httpRequest,
        to -> routeRegistry.isReachable(to, httpRequest));
  }

  /**
   * A YAML page for the route (no app shell involved). A bare layout renders as-is (static); a page
   * that declares a {@code modelView:} instantiates that class as the ModelView (state + actions),
   * and the reflective mapper re-applies the YAML layout to it (by route). Empty when there is no
   * spec.
   */
  private Mono<?> loadYamlPage(RunActionCommand command) {
    var spec = yamlUidlLoader.loadSpec(mountRoute(command), command.httpRequest());
    if (spec == null) {
      return Mono.empty();
    }
    if (spec.modelView() == null || spec.modelView().isBlank()) {
      var page =
          seedBareLayout(
              spec.layout(),
              spec.actions(),
              spec.triggers(),
              spec.pageType(),
              spec.hiddenFields(),
              command);
      if (page != null) {
        nameTheWindow(spec.layout(), page, command);
      }
      return Mono.justOrEmpty(page);
    }
    return createInstanceAndPostHydrate(spec.modelView(), command);
  }

  /**
   * A definition-only page names the window like any page: its definition's title (the root
   * component's {@code title:}, interpolated against the page state), else its route humanized. It
   * used to send no SetWindowTitle at all — a layout is not reflected as a page — so the tab kept
   * the previous (often the root) page's title and screen readers heard no route change. Only on a
   * LOAD: a fetch or a trigger answered by the same page must not re-announce it.
   */
  private void nameTheWindow(
      io.mateu.uidl.fluent.Component layout, Object page, RunActionCommand command) {
    var httpRequest = command.httpRequest();
    if (httpRequest == null
        || httpRequest.getAttribute("windowTitle") != null
        || (command.actionId() != null
            && !command.actionId().isEmpty()
            && !"__load__".equals(command.actionId()))) {
      return;
    }
    var state =
        page instanceof SeededYamlPage seeded && seeded.state() != null
            ? seeded.state()
            : command.componentState();
    var title =
        definitionTitle(
            layout, state, RouteChains.routeParamsOf(command.route(), command.httpRequest()));
    if (title == null) {
      // the route's PATTERN, not the path: `missions/:id` names the window "Missions", never the
      // id ("6") — the record's own name follows from the browser once its data is in
      title =
          humanizedRoute(
              routeRegistry
                  .match(stripQuery(command.route()))
                  .map(m -> m.entry().route())
                  .orElse(command.route()));
    }
    if (title != null && !title.isBlank()) {
      httpRequest.setAttribute("windowTitle", title);
    }
  }

  /** The root component's own String {@code title}, when every expression in it resolves. */
  static String definitionTitle(
      io.mateu.uidl.fluent.Component layout, java.util.Map<String, Object> state) {
    return definitionTitle(layout, state, java.util.Map.of());
  }

  /**
   * {@link #definitionTitle(io.mateu.uidl.fluent.Component, java.util.Map)}, with the {@code route}
   * scope: {@code Order ${route.orderId}} names the window from the URL on the very first load.
   */
  static String definitionTitle(
      io.mateu.uidl.fluent.Component layout,
      java.util.Map<String, Object> state,
      java.util.Map<String, Object> route) {
    if (layout == null || !layout.getClass().isRecord()) {
      return null;
    }
    for (var component : io.mateu.core.domain.Records.components(layout.getClass())) {
      if (!"title".equals(component.getName()) || component.getType() != String.class) {
        continue;
      }
      try {
        var title = (String) component.getAccessor().invoke(layout);
        if (title == null || title.isBlank()) {
          return null;
        }
        if (!title.contains("${")) {
          return title;
        }
        var values = state == null ? java.util.Map.<String, Object>of() : state;
        var matcher = java.util.regex.Pattern.compile("\\$\\{[^}]+}").matcher(title);
        while (matcher.find()) {
          var value =
              io.mateu.core.infra.TemplateInterpolator.interpolate(
                  matcher.group(),
                  values,
                  route,
                  key -> "",
                  java.util.function.UnaryOperator.identity());
          if (value == null || value.isBlank()) {
            return null; // not known yet (the data arrives later): the route names the window
          }
        }
        return io.mateu.core.infra.TemplateInterpolator.interpolate(
            title, values, route, key -> "", java.util.function.UnaryOperator.identity());
      } catch (ReflectiveOperationException e) {
        return null;
      }
    }
    return null;
  }

  /**
   * The route's last literal segment, humanized ({@code orders/:id/edit-notes} → Edit notes, {@code
   * orders/:id} → Orders). Parameters are skipped, and so is a segment that is only digits: a
   * concrete path ({@code /orders/42}) must not name the window "42".
   */
  static String humanizedRoute(String route) {
    if (route == null) {
      return null;
    }
    var segments = stripQuery(route).split("/");
    for (int i = segments.length - 1; i >= 0; i--) {
      var segment = segments[i];
      if (!segment.isBlank()
          && !segment.startsWith(":")
          && !segment.startsWith("{")
          && !segment.matches("\\d+")) {
        return io.mateu.uidl.Humanizer.toUpperCaseFirst(segment);
      }
    }
    return null;
  }

  /**
   * A definition-only page has no view model to hold state, so a route that SEEDS it — a {@code
   * data:}/{@code appData:} source, {@code state:}/{@code appState:} literals, or query/path params
   * the page reads as {@code ${state.x}} — needs those applied here, exactly as the class path does
   * via {@link RouteSegmentUtils#addParameterValues}. When the route seeds something we fold it
   * into the state and wrap the layout as a {@link SeededYamlPage} so the mapping emits that state
   * and the {@code __restdata__} OnLoad the resolver stashed on the request; otherwise the bare
   * layout is returned unchanged (a plain static page).
   *
   * <p>Declared {@code actions:} are a second reason to wrap: they have to reach the wire, and a
   * bare layout carries none. A page that declares one is therefore never "plain static", even when
   * its route seeds nothing.
   */
  private Object seedBareLayout(
      io.mateu.uidl.fluent.Component layout,
      java.util.List<io.mateu.uidl.fluent.Action> actions,
      java.util.List<io.mateu.uidl.fluent.Trigger> triggers,
      String pageType,
      java.util.Set<String> hiddenFields,
      RunActionCommand command) {
    if (layout == null) {
      return null;
    }
    // what loads after the page fills the page's state, and only a server-side page has one
    var loads = LayoutLoads.of(layout, command.httpRequest());
    var declaredActions = withCatalogue(layout, loads, actions, command.httpRequest());
    var declaredTriggers =
        triggers == null ? java.util.List.<io.mateu.uidl.fluent.Trigger>of() : triggers;
    var pathOnly = stripQuery(command.route());
    var match = routeRegistry.match(pathOnly).orElse(null);
    // A proxied source (a listing's rows, a select's options) is fetched through __restfetch__,
    // which only a server-side page answers: a bare layout has no component to send it to, so a
    // select fed by a keyed API stayed empty ("no component on the page handles it").
    var proxied = proxiesASource(layout);
    if (match == null || match.entry() == null) {
      // No registry entry (e.g. a convention-only page): nothing to seed, but declared actions and
      // triggers still have to travel.
      return declaredActions.isEmpty()
              && declaredTriggers.isEmpty()
              && pageType == null
              && !proxied
              && loads.isEmpty()
          ? layout
          : new SeededYamlPage(
              layout,
              command.componentState(),
              declaredActions,
              declaredTriggers,
              restSourceRegistry.catalog(),
              pageType);
    }
    var entry = match.entry();
    var httpRequest = command.httpRequest();
    // the page has no object of its own to check: its address still says what it says
    var address = new java.util.HashMap<String, Object>(match.pathParams());
    address.putAll(entry.fixedParams());
    io.mateu.core.domain.out.componentmapper.ScopeSeals.pageAt(null, address, httpRequest);
    var hasQueryParams =
        httpRequest != null && httpRequest.getParameterNames().iterator().hasNext();
    var seeds =
        entry.data() != null
            || entry.appData() != null
            || !entry.appState().isEmpty()
            || !entry.state().isEmpty()
            || !entry.defaultParams().isEmpty()
            || !entry.fixedParams().isEmpty()
            || hasQueryParams;
    // A declared `pageType:` has to reach the wire too, and a bare layout carries no page type —
    // so, like declared actions, it is a reason to wrap.
    if (!seeds
        && declaredActions.isEmpty()
        && declaredTriggers.isEmpty()
        && pageType == null
        && !proxied
        && loads.isEmpty()) {
      return layout; // a static page: keep the bare-layout shape (unchanged wire)
    }
    var resolved =
        new io.mateu.core.application.ResolvedRoute(pathOnly, entry.route(), Void.class, entry);
    var state =
        RouteSegmentUtils.addParameterValues(
            command.componentState(), pathOnly, resolved, httpRequest);
    // a field hidden from the caller (eyesOnly:/access:) never gets a value from the route either:
    // a `state:`/`defaultParams:`/`fixedParams:` seed of it would otherwise travel to that caller
    // (a read-only field keeps its seed: it is drawn, with its value). So does one a business
    // component (components.yaml) or partial the layout names hides: those are composed while
    // the page is mapped, after this seeding
    var hidden = new java.util.LinkedHashSet<String>();
    if (hiddenFields != null) {
      hidden.addAll(hiddenFields);
    }
    hidden.addAll(
        io.mateu.core.infra.security.ClientLockedFields.hiddenByPiecesOf(layout, httpRequest));
    if (!hidden.isEmpty() && state != null) {
      var narrowed = new java.util.LinkedHashMap<String, Object>(state);
      hidden.forEach(narrowed::remove);
      state = narrowed;
    }
    return new SeededYamlPage(
        layout, state, declaredActions, declaredTriggers, restSourceRegistry.catalog(), pageType);
  }

  /**
   * The page's own actions plus the catalogue entries its layout (or its own flows) names but does
   * not declare — OWNER FIRST: a declared id is never replaced. Carrying them on the page is what
   * makes a button naming a catalogue id work on every renderer with no lookup of its own (a
   * component only claims the actions it advertises).
   */
  private java.util.List<io.mateu.uidl.fluent.Action> withCatalogue(
      io.mateu.uidl.fluent.Component layout,
      java.util.List<io.mateu.uidl.data.Load> loads,
      java.util.List<io.mateu.uidl.fluent.Action> actions,
      io.mateu.uidl.interfaces.HttpRequest httpRequest) {
    var own = actions == null ? java.util.List.<io.mateu.uidl.fluent.Action>of() : actions;
    var owned = new java.util.HashSet<String>();
    own.forEach(a -> owned.add(a.id()));
    var fromCatalogue =
        new java.util.ArrayList<>(actionRegistry.referencedBy(layout, own, owned, httpRequest));
    // ...and those its parts load with
    var loadedWith =
        loads.stream()
            .map(io.mateu.uidl.data.Load::action)
            .filter(action -> action != null && !action.isBlank())
            .map(action -> java.util.Map.of("actionId", action))
            .toList();
    if (!loadedWith.isEmpty()) {
      fromCatalogue.forEach(a -> owned.add(a.id()));
      fromCatalogue.addAll(
          actionRegistry.referencedBy(loadedWith, java.util.List.of(), owned, httpRequest));
    }
    if (fromCatalogue.isEmpty()) {
      return own;
    }
    var all = new java.util.ArrayList<>(own);
    all.addAll(fromCatalogue);
    return java.util.List.copyOf(all);
  }

  private static String stripQuery(String route) {
    if (route == null) {
      return "";
    }
    var q = route.indexOf('?');
    var path = q >= 0 ? route.substring(0, q) : route;
    return path.startsWith("/") ? path.substring(1) : path;
  }

  /**
   * Whether the content route of a request naming its APP by type is a route an author REGISTERED
   * (routes.yaml or a {@code RouteEntrySupplier}) with path parameters and a view model of its own
   * — a record's page, e.g. {@code runtime/runs/:id} — rather than something the app's menu
   * resolves. The menu matches its entries by prefix, so {@code runtime/runs/r-1001} went to the
   * «Runs» entry ({@code runtime/runs}) and answered the list. Narrow on purpose:
   *
   * <ul>
   *   <li>only an AUTHORED entry counts, matched on the full (mount-prefixed) path — a crud's own
   *       sub-routes ({@code /orders/7}, {@code /new}) are not authored and stay the crud's;
   *   <li>its pattern has a path parameter and is longer than the app's route — the app's own
   *       route, its home and its menu entries are never it;
   *   <li>its view model is not the app itself (an app mounted with parameters stays an app);
   *   <li>only a LOAD naming an APP: an action, or a type that is not an app, never takes it;
   *   <li>an embedded level ({@code /_level/…}) or a technical route ({@code _page}, {@code
   *       _empty}) never takes this path.
   * </ul>
   */
  private boolean authoredRecordRouteUnderTheApp(RunActionCommand command, Object app) {
    if (app == null || command.route() == null) {
      return false;
    }
    // a LOAD of an APP's content only: an action (a crud island's «new» sent with the host's
    // route) or a type that is not an app keeps its own resolution
    if (command.actionId() != null
        && !command.actionId().isEmpty()
        && !"__load__".equals(command.actionId())) {
      return false;
    }
    if (!(app instanceof io.mateu.uidl.fluent.AppShell
        || app instanceof io.mateu.uidl.fluent.AppSupplier
        || isApp(app.getClass(), removeQueryParams(command.route())))) {
      return false;
    }
    var route = removeQueryParams(command.route());
    if (route.isBlank()
        || route.equals("/")
        || route.contains("_level")
        || route.contains("/_")
        || route.startsWith("_")) {
      return false;
    }
    var mount = io.mateu.core.application.MountPaths.mountOf(command);
    var full =
        io.mateu.core.application.MountPaths.startsWithMount(route, mount)
            ? route
            : io.mateu.core.application.MountPaths.withMount(mount, route);
    var match = routeRegistry.authored().match(full.startsWith("/") ? full.substring(1) : full);
    if (match.isEmpty()) {
      match = routeRegistry.authored().match(full);
    }
    if (match.isEmpty()) {
      return false;
    }
    var entry = match.get().entry();
    var pattern = entry.route() == null ? "" : entry.route();
    var appRoute = mount;
    var normalizedPattern = pattern.startsWith("/") ? pattern.substring(1) : pattern;
    return entry.viewModel() != null
        && !entry.viewModel().isBlank()
        && !entry.viewModel().equals(app.getClass().getName())
        && normalizedPattern.contains(":")
        && normalizedPattern.length() > appRoute.length()
        && !match.get().pathParams().isEmpty();
  }

  private static String removeQueryParams(String route) {
    var q = route.indexOf('?');
    return q >= 0 ? route.substring(0, q) : route;
  }

  private Mono<?> instantiateWithKnownType(RunActionCommand command) {
    if (command.serverSideType() == null || command.serverSideType().isEmpty()) {
      return Mono.empty();
    }
    setResolvedRoute(command.httpRequest(), command.consumedRoute());
    // The client already knows the class, but the ROUTE still says where it is mounted and what
    // its path parameters are. Those have to be applied on every request, not only on the first
    // resolution: a tab of a record master (/customers/7/orders, sst = the orders listing) is
    // loaded straight by its type, and without this it ran with no customerId at all.
    var mount = mountOf(command);
    // An APP the client names by type but that is not on screen yet — the record master a deep
    // link to one of its tabs is homed on — renders ITSELF: its chrome (title, tabs) with the rest
    // of the path as its home. Resolving its menu here would answer the tab alone, and resolving
    // the route from scratch would answer the enclosing app all over again.
    var appNotOnScreen =
        mount != null
            && isApp(mount.resolvedClass(), mount.route())
            && longerThanConsumed(mount.route(), command.consumedRoute());
    if (appNotOnScreen) {
      setResolvedRoute(command.httpRequest(), mount.route());
    }
    if (mount != null) {
      command.httpRequest().setAttribute(KNOWN_TYPE_MOUNT, mount.route());
      command =
          command.withComponentState(
              RouteSegmentUtils.hydrationState(
                  command.serverSideType(),
                  command.componentState(),
                  mount.route(),
                  mount,
                  command.httpRequest()));
      if (command.httpRequest().getAttribute("resolvedPath") == null) {
        setResolvedPath(command.httpRequest(), mount.route());
      }
    }
    if (command.httpRequest().getAttribute("resolvedPath") == null) {
      setResolvedPath(command.httpRequest(), command.route());
    }
    var request = command.httpRequest();
    var mono =
        createInstanceAndPostHydrate(command.serverSideType(), command)
            .doOnNext(app -> request.setAttribute("resolvedApp", app));
    if (isTerminalRoute(command.route()) || isAppLevelAction(command) || appNotOnScreen) {
      return mono;
    }
    RunActionCommand finalCommand = command;
    return mono.flatMap(
        app ->
            // A RECORD route an author registered under a menu entry's route (runtime/runs/:id
            // under the «Runs» entry runtime/runs): the menu's prefix match answered the list, so
            // Redwood — whose content load names the app — opened the list for a record link.
            authoredRecordRouteUnderTheApp(finalCommand, app)
                ? routeInstanceCreator.findRouteResolver(finalCommand)
                : appMenuResolver
                    .resolveMenuIfApp(finalCommand, app, routeInstanceCreator::findRouteResolver)
                    .switchIfEmpty((Mono) routeInstanceCreator.findRouteResolver(finalCommand))
                    // A route bound to a DEFINITION only has no class to find: the content load an
                    // app shell sends naming its own type (the fresh deep link's second request)
                    // answered "Page not found", while the same load with no type (an embedded
                    // page)
                    // rendered the definition. Only for an app the client named and a route it does
                    // not claim as a menu entry.
                    .switchIfEmpty(
                        (Mono)
                            Mono.defer(
                                () ->
                                    isAuthoredDefinitionOnly(mountRoute(finalCommand))
                                            && (isApp(app.getClass(), finalCommand.route())
                                                // a view returning a fluent AppShell is an app too
                                                || AppMenuResolver.shellTreeOf(finalCommand, app)
                                                    != null)
                                        ? loadYamlPage(finalCommand)
                                        : Mono.empty())));
  }

  /**
   * Where the known server-side type is mounted inside the request route: the SHORTEST prefix of
   * the route that resolves to that very class, with the pattern it matched (shortest, because a
   * crud also answers its own sub-routes — {@code /items/1/edit} — and those are not its mount).
   * {@code null} when no prefix does (an action on a component reached by another channel — a
   * field, a method link).
   */
  private io.mateu.core.application.ResolvedRoute mountOf(RunActionCommand command) {
    var route = command.route();
    if (route == null || route.isBlank() || isTerminalRoute(route)) {
      return null;
    }
    var path = stripQuery(route);
    if (path.isEmpty()) {
      return null;
    }
    var segments = path.replaceAll("^/+", "").split("/");
    for (int n = 1; n <= segments.length; n++) {
      var prefix = "/" + String.join("/", java.util.Arrays.copyOf(segments, n));
      try {
        var resolved = routedClassResolver.resolve(prefix, command).orElse(null);
        if (resolved != null
            && resolved.resolvedClass() != null
            && resolved.resolvedClass().getName().equals(command.serverSideType())
            // inside its own mount the app is at "" — a /library prefix of the /library app is
            // its @Menu library entry, not the app once more (it rendered itself, never the page)
            && !MountPrefixedRoutes.isMenuRouteNamedLikeTheMount(
                prefix, command.baseUrl(), resolved.resolvedClass())) {
          var own = n < segments.length ? ownAuthoredRoute(path, resolved, command) : null;
          if (own != null) {
            return own;
          }
          return new io.mateu.core.application.ResolvedRoute(
              prefix, resolved.pattern(), resolved.resolvedClass(), resolved.entry());
        }
      } catch (Throwable t) {
        log.debug("mountOf {}: {}", prefix, t.toString());
      }
    }
    return null;
  }

  /**
   * The routes.yaml entry answering the WHOLE {@code path} with the same class as the shorter route
   * {@code shorter} — two authored entries sharing a view model with different parameters pinned
   * ({@code orders/pending} pins status, {@code orders} only defaults it). The longer one is the
   * screen's own route: taking the shorter made a reload of orders/pending (a load by type) answer
   * the defaults of orders. Null in every other case (a crud's sub-route, a child tab…).
   */
  private io.mateu.core.application.ResolvedRoute ownAuthoredRoute(
      String path, io.mateu.core.application.ResolvedRoute shorter, RunActionCommand command) {
    if (shorter.entry() == null) {
      return null;
    }
    try {
      var exact = routedClassResolver.resolve(path, command).orElse(null);
      if (exact != null
          && exact.entry() != null
          && exact.entry() != shorter.entry()
          && !exact.entry().hasParent()
          && shorter.resolvedClass().equals(exact.resolvedClass())) {
        return new io.mateu.core.application.ResolvedRoute(
            path, exact.pattern(), exact.resolvedClass(), exact.entry());
      }
    } catch (Throwable t) {
      log.debug("mountOf {}: {}", path, t.toString());
    }
    return null;
  }

  /**
   * Request attribute: where the server-side type the client named is mounted in the request route
   * (see {@link #mountOf}), when some prefix of the route resolves to it.
   */
  public static final String KNOWN_TYPE_MOUNT = "_knownTypeMount";

  public static boolean longerThanConsumed(String path, String consumedRoute) {
    var p = stripQuery(path);
    var c =
        consumedRoute == null || "_empty".equals(consumedRoute) ? "" : stripQuery(consumedRoute);
    return p.length() > c.length();
  }

  private boolean isTerminalRoute(String route) {
    return route.endsWith("_page") || route.endsWith("_no_home_route");
  }

  /**
   * A FRESH deep-link ({@code consumedRoute == "_empty"}) to a route under a mount whose root
   * definition is a {@code type: AppShell} — the case that should render the shell (chrome) and let
   * the client load the content inside. False for the annotation world (no data-driven mount, so
   * {@code rootDefinitionFor} is null), for content loads (a non-{@code _empty} consumedRoute), and
   * for terminal / app-level actions.
   */
  /**
   * A load of a nested mount's ROOT that has already CONSUMED that root (route and consumed route
   * both {@code /orders}): what a federated shell asks a remote for on a deep link to the remote's
   * menu path — its home CONTENT, not its app shell again. A data-defined mount answers it with the
   * route of its declared {@code home:}; without this it answered its shell, which the shell's
   * content slot then reloaded forever. Anything else is returned unchanged.
   */
  private RunActionCommand homeContentOfConsumedMountRoot(RunActionCommand command) {
    if (command == null
        || command.route() == null
        || command.consumedRoute() == null
        || (command.actionId() != null && !command.actionId().isEmpty())) {
      return command;
    }
    var route = io.mateu.core.infra.Slashes.trim(command.route());
    if (route.isEmpty()
        || !route.equals(io.mateu.core.infra.Slashes.trim(command.consumedRoute()))
        || !routeRegistry.isMountRoot(route)) {
      return command;
    }
    var home = routeRegistry.mountHomeFor(route);
    if (home == null || home.isBlank()) {
      return command;
    }
    return command.withRoute("/" + route + "/" + io.mateu.core.infra.Slashes.trim(home));
  }

  private boolean wrapsInAppShell(RunActionCommand command) {
    if (!"_empty".equals(command.consumedRoute())
        || isTerminalRoute(command.route())
        || isAppLevelAction(command)) {
      return false;
    }
    return nestedShellRouteFor(command.route()) != null
        || yamlAppLoader.isAppShell(routeRegistry.rootDefinitionFor(command.route()));
  }

  /**
   * An action addressed to the APP INSTANCE itself (e.g. the header context selectors' {@code
   * _appcontext-search-<field>}) must skip menu/home resolution: on a ROOT app (route "") there is
   * no menu actionable for the empty route, so resolving would come back empty and the action would
   * answer "Not found." instead of dispatching to its runner.
   */
  /**
   * Whether {@code actionId} is the action of one of the app's {@code @AppShortcut}s. A blank id
   * never is: a route load has actionId "" and most shortcuts have no action either — matching the
   * two blanks answered every page load of such an app with the shell (blank screens on Redwood).
   */
  static boolean isAppShortcutAction(Class<?> appClass, String actionId) {
    if (actionId == null || actionId.isBlank()) {
      return false;
    }
    return java.util.Arrays.stream(
            appClass.getAnnotationsByType(io.mateu.uidl.annotations.AppShortcut.class))
        .anyMatch(shortcut -> actionId.equals(shortcut.actionId()));
  }

  private boolean isAppLevelAction(RunActionCommand command) {
    var actionId = command.actionId();
    if (actionId == null) {
      return false;
    }
    if (actionId.startsWith(io.mateu.core.domain.act.AppContextSearchActionRunner.ACTION_PREFIX)) {
      return true;
    }
    // The visual-builder contract request addresses the ModelView instance directly (skip
    // menu/route resolution), same as the context selectors' remote search.
    if (RunActionUseCase.CONTRACT_ACTION.equals(actionId)) {
      return true;
    }
    // The notification inbox's list/read actions are app-level too (the bell lives on the shell).
    if (actionId.startsWith(io.mateu.core.domain.act.NotificationsActionRunner.ACTION_PREFIX)) {
      return true;
    }
    // So is the phone's push token registration (remote push, @App(osNotifications)).
    if (actionId.startsWith(io.mateu.core.application.push.PushActionRunner.ACTION_PREFIX)) {
      return true;
    }
    // So is the command palette's entity search.
    if (io.mateu.core.domain.act.GlobalSearchActionRunner.ACTION_ID.equals(actionId)) {
      return true;
    }
    // So is step-up authentication's confirmation (it answers for the action that asked for it).
    // the literal of StepUpVerifyActionRunner.ACTION_ID (infra: application does not depend on it)
    if ("_step-up-verify".equals(actionId)) {
      return true;
    }
    // The idle warning's keep-alive and the live-updates event stream belong to the shell too.
    if (io.mateu.core.domain.act.KeepAliveActionRunner.ACTION_ID.equals(actionId)
        || io.mateu.core.domain.act.LiveUpdatesActionRunner.ACTION_ID.equals(actionId)) {
      return true;
    }
    // So is offline operation: the manifest, the packs, the pulls and the pushes of the datasets.
    if (io.mateu.core.infra.offline.OfflineActions.isOfflineAction(actionId)) {
      return true;
    }
    // So are saved listing views kept on the server (the literal of infra's
    // SavedViewsActionRunner.ACTION_PREFIX: application does not depend on infra)
    if (actionId.startsWith("_saved-views-")) {
      return true;
    }
    // Record presence is the shell's too: a page reports itself, the app answers who else is there.
    if (io.mateu.core.application.presence.Presence.ACTION_ID.equals(actionId)) {
      return true;
    }
    // So do the live UI push channel and its pairing (the "Connect AI" control is on the shell).
    if (io.mateu.core.application.agentpush.AgentPush.CHANNEL_ACTION.equals(actionId)
        || io.mateu.core.application.agentpush.AgentPush.PAIR_ACTION.equals(actionId)
        || io.mateu.core.application.agentpush.AgentPush.UNPAIR_ACTION.equals(actionId)
        || io.mateu.core.application.agentpush.AgentPush.SCREEN_ACTION.equals(actionId)
        || io.mateu.core.application.agentpush.AgentPush.BIND_ACTION.equals(actionId)) {
      return true;
    }
    // Header actions declared by the app's AppActionsSupplier dispatch to the app
    // instance too — same reasoning as the context selectors' remote search.
    if (command.serverSideType() == null) {
      return false;
    }
    try {
      var appClass = forName(command.serverSideType());
      // an app-level @Fab (a method of the app class) is dispatched to the app instance too: the
      // floating button lives on the shell, whatever screen is below it
      if (java.util.Arrays.stream(appClass.getMethods())
          .anyMatch(
              m ->
                  actionId.equals(m.getName())
                      && io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                          m, io.mateu.uidl.annotations.Fab.class))) {
        return true;
      }
      // an app-wide shortcut's action (@AppShortcut(actionId)) runs on the app, whatever screen
      if (isAppShortcutAction(appClass, actionId)) {
        return true;
      }
      // a menu RULE leaf's RunAction (@Menu Rule / List<Rule>) runs on the app too: the menu lives
      // on the shell, whatever screen is below it (the header-action rail, like the FAB above)
      if (isMenuRuleAction(appClass, actionId, command)) {
        return true;
      }
      // a menu rule leaf's action (@Menu Rule … RunAction) is the app's too: the menu is on the
      // shell — only worth an instance when the app has a method of that name to run
      var hasMethod =
          java.util.Arrays.stream(appClass.getMethods())
              .anyMatch(m -> actionId.equals(m.getName()));
      if (!hasMethod
          && !io.mateu.uidl.interfaces.AppActionsSupplier.class.isAssignableFrom(appClass)) {
        return false;
      }
      var app =
          io.mateu.uidl.di.MateuBeanProvider.getBean(io.mateu.uidl.interfaces.InstanceFactory.class)
              .newInstance(appClass, java.util.Map.of(), command.httpRequest());
      if (hasMethod
          && io.mateu.core.domain.out.componentmapper.MenuRuleActions.runs(
              app, actionId, command.route(), command.httpRequest())) {
        return true;
      }
      if (!(app instanceof io.mateu.uidl.interfaces.AppActionsSupplier supplier)) {
        return false;
      }
      var actions = supplier.appActions(command.httpRequest());
      // dropdown header actions dispatch their CHILDREN's ids — flatten before matching
      return actions != null && anyHeaderAction(actions, actionId);
    } catch (Exception e) {
      return false;
    }
  }

  /** Whether a header action at any depth (dropdowns nest) dispatches {@code actionId}. */
  private static boolean anyHeaderAction(
      java.util.List<io.mateu.uidl.data.AppHeaderAction> actions, String actionId) {
    for (var a : actions) {
      if (a == null) {
        continue;
      }
      if (actionId.equals(a.actionId())
          || (a.children() != null && anyHeaderAction(a.children(), actionId))) {
        return true;
      }
    }
    return false;
  }

  private static boolean isMenuRuleAction(
      Class<?> appClass, String actionId, RunActionCommand command) {
    var menuFields =
        io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields(appClass).stream()
            .filter(
                field ->
                    io.mateu.core.infra.reflection.MetaAnnotations.isPresent(
                            field, io.mateu.uidl.annotations.Menu.class)
                        && (io.mateu.uidl.data.Rule.class.equals(field.getType())
                            || java.util.List.class.isAssignableFrom(field.getType())))
            .toList();
    if (menuFields.isEmpty()) {
      return false;
    }
    var app =
        io.mateu.uidl.di.MateuBeanProvider.getBean(io.mateu.uidl.interfaces.InstanceFactory.class)
            .newInstance(appClass, java.util.Map.of(), command.httpRequest());
    for (var field : menuFields) {
      var value = io.mateu.core.infra.reflection.read.ValueProvider.getValue(field, app);
      var rules =
          value instanceof java.util.List<?> list
              ? list
              : java.util.List.of(value == null ? "" : value);
      for (var item : rules) {
        if (item instanceof io.mateu.uidl.data.Rule rule
            && rule.action() == io.mateu.uidl.data.RuleAction.RunAction
            && actionId.equals(rule.actionId())) {
          return true;
        }
      }
    }
    return false;
  }

  private Mono<Object> createInstanceAndPostHydrate(String className, RunActionCommand command) {
    return createInstance(className, command).map(object -> postHydrate(command, object));
  }

  private static Object postHydrate(RunActionCommand command, Object object) {
    if (object instanceof PostHydrationHandler postHydrationHandler) {
      postHydrationHandler.onHydrated(command.httpRequest());
    }
    return object;
  }

  private Mono<?> createInstance(String className, RunActionCommand command) {
    var instanceFactory = instanceFactoryProvider.get(className);
    return instanceFactory.createInstance(
        className,
        RouteSegmentUtils.hydrationState(
            className, command.componentState(), command.httpRequest()),
        command.httpRequest());
  }
}
