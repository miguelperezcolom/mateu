package io.mateu.core.infra.declarative.orchestrators;

import static io.mateu.core.domain.ComponentState.wrap;
import static io.mateu.core.infra.declarative.orchestrators.crud.DataLayer.addData;

import io.mateu.core.domain.out.componentmapper.DeclaredPageType;
import io.mateu.core.domain.out.componentmapper.PageTypeResolver;
import io.mateu.core.domain.out.fragmentmapper.mappers.TriggerMapper;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.dtos.ComponentDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.uidl.annotations.ConfirmOnNavigationIfDirty;
import io.mateu.uidl.annotations.Internal;
import io.mateu.uidl.annotations.PageTemplate;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.data.UICommandType;
import io.mateu.uidl.fluent.*;
import io.mateu.uidl.interfaces.*;
import java.util.List;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;

@Slf4j
public abstract class MultiView
    implements ActionHandler, ActionSupplier, RouteHandler, DtoSupplier {

  String _route = "";
  String _componentRoute = "";

  /**
   * Whether {@link #setComponentRouteTo} has been called at all, as opposed to {@code
   * _componentRoute} merely still holding its empty initial value.
   *
   * <p>The two are different things and the difference is load bearing: a crud that IS its app's
   * root legitimately has an empty component route, while a crud reached through an ACTION has
   * never been told its own — the route-load path is the only one that calls the setter. Without
   * this flag those two are indistinguishable, and {@link #pathForHistory} cannot tell "prepend
   * nothing, correctly" from "prepend nothing, because nobody said".
   */
  boolean _componentRouteEstablished = false;

  public String route() {
    return _route;
  }

  /**
   * The routing fields as they travel in the page state, for an orchestrator whose state is SOMEONE
   * ELSE's object (the capability bridge serializes the listing it wraps). Without them the record
   * a deep link, a reload or a forward asked for was lost on the way to the nested view, which then
   * rendered the listing under the record's url.
   */
  public java.util.Map<String, Object> routingState() {
    var state = new java.util.LinkedHashMap<String, Object>();
    state.put("_route", _route);
    state.put("_componentRoute", _componentRoute);
    state.put("_componentRouteEstablished", _componentRouteEstablished);
    return state;
  }

  /** The inverse of {@link #routingState}: what the page state says about where this view is. */
  public void restoreRouting(java.util.Map<String, Object> state) {
    if (state == null) return;
    if (state.get("_route") instanceof String route) {
      _route = route;
    }
    if (state.get("_componentRoute") instanceof String componentRoute) {
      _componentRoute = componentRoute;
    }
    if (Boolean.TRUE.equals(state.get("_componentRouteEstablished"))) {
      _componentRouteEstablished = true;
    }
  }

  public void setRouteTo(String route) {
    _route = route;
  }

  public void setComponentRouteTo(String route) {
    _componentRoute = route;
    _componentRouteEstablished = true;
  }

  public String getComponentRoute() {
    return _componentRoute;
  }

  /**
   * The views this orchestrator builds (a crud's listing, its forms, their columns and options) are
   * built HERE, while the route is handled — before the response is mapped — so they need the app's
   * translator as the context too: outside it their titles, labels and enum options reached the
   * wire untranslated while the plain pages and the menu around them were translated.
   */
  @Override
  public Object handleRoute(String route, HttpRequest httpRequest) {
    return io.mateu.core.domain.out.componentmapper.TranslatorContext.within(
        httpRequest, () -> handleRouteInContext(route, httpRequest));
  }

  private Object handleRouteInContext(String route, HttpRequest httpRequest) {
    log.debug("route is {}, action is {}", route, httpRequest.runActionRq().actionId());
    try {

      if (route.contains("?")) {
        route = route.substring(0, route.indexOf("?"));
      }

      if (httpRequest.runActionRq().actionId() == null
          || "".equals(httpRequest.runActionRq().actionId())) {

        if (!serverSideTypeName().equals(httpRequest.runActionRq().serverSideType())
            || isFirstLoadByType(httpRequest)) {
          var componentRoute = (String) httpRequest.getAttribute("resolvedPath");
          if (componentRoute == null) {
            componentRoute = "";
            httpRequest.setAttribute("resolvedPath", componentRoute);
          }
          setComponentRouteTo(componentRoute);
          // `route`, not runActionRq().route(): the query string was stripped off it a few lines
          // above and the raw one still carries it. Using the raw one made this view's own route
          // the QUERY — "?status=CANCELLED" rather than "" — which the browser round-trips and
          // appends to a url that already has it. The doubled query then parses as a single
          // parameter whose VALUE contains the second copy, and a listing filtered from the chat
          // showed a chip reading `Status: CANCELLED?status=CANCELLED` and matched nothing.
          setRouteTo(
              route.startsWith(componentRoute) ? route.substring(componentRoute.length()) : route);
          return this;
        }

        var orchestrationResult = resolveInternalRoute(route, httpRequest);

        if (orchestrationResult != null) {
          if (orchestrationResult.component() instanceof Component component) {
            return wrapView(
                orchestrationResult.route(),
                orchestrationResult.modelView(),
                component,
                httpRequest);
          }
          return orchestrationResult.component();
        } else {
          throw new UnsupportedOperationException(
              "route " + route + " not supported by " + getClass().getSimpleName());
        }
      }
    } catch (Throwable e) {
      var missing = io.mateu.core.application.runaction.NotFoundPage.find(e);
      if (missing != null) {
        // the record this route names does not exist (a detail of a deleted row): not an error to
        // log and toast — RunActionUseCase answers the not-found page in place of the content
        throw missing;
      }
      var forbidden = io.mateu.core.application.security.MateuForbiddenException.find(e);
      if (forbidden != null) {
        throw forbidden; // a refused request answers 403, it is not an error to toast
      }
      // logged at ERROR with a reference id; the user sees a UserFacingException's message or a
      // generic one — never the raw exception
      return io.mateu.core.application.runaction.ErrorBoundary.toMessage(e, route, httpRequest);
    }
    return this;
  }

  /**
   * A route LOAD that names this orchestrator's type but carries none of its state: the client
   * learnt the type from an app's home (a record master's default tab is typed with the tab's
   * class) and never saw this orchestrator's mediator. It has to get the mediator, exactly as if
   * the type were unknown — treating it as an internal route made the listing read its own mount
   * ({@code /orders}) as a record id and answer "No value present".
   */
  private static boolean isFirstLoadByType(HttpRequest httpRequest) {
    var state = httpRequest.runActionRq().componentState();
    if (state != null && state.containsKey("_componentRoute")) {
      return false;
    }
    var mount =
        httpRequest.getAttribute(
            io.mateu.core.application.runaction.ActionInstanceCreator.KNOWN_TYPE_MOUNT);
    return mount instanceof String path
        && io.mateu.core.application.runaction.ActionInstanceCreator.longerThanConsumed(
            path, httpRequest.runActionRq().consumedRoute());
  }

  /**
   * The type name advertised on the wire so actions route back to this orchestrator. The capability
   * bridge overrides it with the underlying listing's class, so round-trips re-create the listing
   * (and re-bridge it) instead of the anonymous bridge.
   */
  public String serverSideTypeName() {
    return getClass().getName();
  }

  /**
   * The name that travels on the wire for the orchestrator's OWN component, which has to be the
   * same one {@link #serverSideTypeName()} advertises everywhere else.
   *
   * <p>The default from {@code ComponentTreeSupplier} answers "this class", and for the capability
   * bridge that is a class the client must never name back: it stands in for a listing, it is built
   * around one, and recreating it from a bare class name produces a bridge with nothing behind it —
   * the listing page rendered, and its very first search died with a NullPointerException on the
   * missing target.
   */
  @Override
  public String serverSideType() {
    return serverSideTypeName();
  }

  /**
   * Orchestrators own their whole action vocabulary (delete, bulk methods, action-on-row-*…).
   * {@code Listing} — which {@code Crud} also implements — narrows the claim to {@code search} for
   * plain listings; materializing the broad {@link ActionHandler} default as a class method makes
   * it win over that interface default for every orchestrator.
   */
  @Override
  public boolean supportsAction(String actionId) {
    return ActionHandler.super.supportsAction(actionId);
  }

  protected abstract OrchestrationResult resolveInternalRoute(
      String route, HttpRequest httpRequest);

  private Object wrapView(
      String viewName, Object modelView, Component component, HttpRequest httpRequest) {
    return wrapView(
        viewName,
        modelView,
        component,
        httpRequest.runActionRq().initiatorComponentId() + "_" + viewName,
        getConsumedRoute(httpRequest),
        httpRequest);
  }

  /**
   * A routed page of this orchestrator ({@code view}, {@code edit}, {@code new}, …) under the id
   * and consumed route it is known by on the client.
   *
   * <p>On a route load the id is the loading component's + {@code "_" + viewName} and the route is
   * {@link #getConsumedRoute}. An action of the page that bubbles up to an ancestor (an editor's
   * {@code @Button}, a {@code @ViewToolbarButton}) is answered with the page re-rendered under the
   * SAME id and route, which it reads back from the page's own state ({@link RoutedPage}): the
   * ancestor that sent the action has a different id and route in every hosting shape (the crud as
   * its app's home, as a menu entry inside another app…), so neither can be derived from it.
   */
  @Internal
  public ServerSideComponentDto wrapView(
      String viewName,
      Object modelView,
      Component component,
      String pageId,
      String consumedRoute,
      HttpRequest httpRequest) {
    setRouteTo(viewName);
    httpRequest.setAttribute(viewName, true);
    addData(modelView, httpRequest);
    var dto =
        wrap(
                component,
                modelView,
                (String) httpRequest.getAttribute("baseUrl"),
                consumedRoute,
                consumedRoute,
                null,
                httpRequest)
            .withId(pageId)
            .withTriggers(
                Stream.concat(
                        triggers(viewName, httpRequest).stream().map(TriggerMapper::mapTrigger),
                        TriggerMapper.mapTriggers(modelView, httpRequest).stream())
                    .toList())
            .withConfirmOnNavigationIfDirty(
                viewName.equals("edit")
                    || viewName.equals("new")
                    || MetaAnnotations.isPresent(
                        modelView.getClass(), ConfirmOnNavigationIfDirty.class))
            .withPageType(pageTypeOfView(viewName, modelView));
    if (RoutedPage.tracks(viewName)) {
      // the record shown: the resolver that rendered it says so, else (a page re-rendered by one
      // of its own buttons) the page's state already did
      var recordId =
          httpRequest.getAttribute(RoutedPage.RECORD_ATTRIBUTE) instanceof String id
              ? id
              : RoutedPage.recordId(httpRequest);
      dto =
          dto.withInitialData(
              RoutedPage.stampEmbedded(
                  RoutedPage.stamp(dto.initialData(), pageId, consumedRoute, recordId),
                  httpRequest));
    }
    return dto;
  }

  /**
   * One class is often a crud's record page AND its editor, and the type inferred from the class
   * cannot tell them apart: the sub-route can. Viewing a record is a detail page, editing or
   * creating one a form (the Redwood families) — so an edge-to-edge declaration meant for the
   * record's foldout no longer makes its editor bleed. An explicit {@code @PageTemplate} still
   * wins.
   */
  static String pageTypeOfView(String viewName, Object modelView) {
    var inferred = PageTypeResolver.wirePageType(modelView);
    if (modelView instanceof DeclaredPageType
        || MetaAnnotations.find(modelView.getClass(), PageTemplate.class) != null) {
      return inferred;
    }
    return switch (viewName) {
      case "view" -> "form".equals(inferred) ? "detail" : inferred;
      case "edit", "new" -> "form";
      default -> inferred;
    };
  }

  public List<Trigger> triggers(String viewName, HttpRequest httpRequest) {
    return List.of();
  }

  public String getConsumedRoute(HttpRequest httpRequest) {
    var componentRoute = getComponentRoute();
    if (componentRoute != null && !componentRoute.isEmpty()) {
      // Trust the component's own route only when the current request route actually lives under
      // it. When navigating to a SIBLING nested route (e.g. /workflow/definitions ->
      // /workflow/processes) the componentRoute is stale — it still points at the previous
      // sibling — and using it would make ListRouteResolver miss the list route and
      // ViewRouteResolver substring past the end of the (shorter) target route
      // (StringIndexOutOfBoundsException). In that case fall back to the request's consumedRoute.
      var requestRoute = httpRequest.runActionRq().route();
      if (requestRoute != null) {
        var cleanRoute =
            requestRoute.contains("?")
                ? requestRoute.substring(0, requestRoute.indexOf('?'))
                : requestRoute;
        if (cleanRoute.startsWith(componentRoute)) {
          return componentRoute;
        }
      }
    }
    // "/" is the ROOT of the mount, the same as "": routes are relative to the mount, and a crud
    // mounted at @UI("") resolves its listing against "" — "/" made its own home a record id
    var consumed = httpRequest.runActionRq().consumedRoute();
    return "/".equals(consumed) ? "" : consumed;
  }

  @Override
  public ComponentDto dto(HttpRequest httpRequest) {
    return wrapRoute(requestedRoute(httpRequest), httpRequest);
  }

  /**
   * What the browser ASKED for, falling back to the consumed path when there is nothing else.
   *
   * <p>They differ exactly when a link points INSIDE the listing — at one record — and opening the
   * mediator on the consumed part alone drops the id, so a pasted link to a record lands on the
   * list of them all. {@code wrapRoute} already knows what to do with a remainder; until now it was
   * never given one.
   */
  public static String requestedRoute(HttpRequest httpRequest) {
    var resolved = (String) httpRequest.getAttribute("resolvedPath");
    var requested = withoutQuery(httpRequest.runActionRq().route());
    return requested != null && resolved != null && requested.startsWith(resolved)
        ? requested
        : resolved;
  }

  /**
   * A route is a path. Filters live in the query string and the browser reads them back out of
   * {@code window.location.search} itself, so the query is not part of what a view is routed to.
   *
   * <p>Letting it through made a view's own route the QUERY — {@code "?status=CANCELLED"} instead
   * of {@code ""} — because {@code wrapRoute} takes the remainder after the consumed path, and the
   * consumed path never contains a query. The browser round-trips that route and appends it to a
   * url that already carries the query, and {@code ?status=CANCELLED?status=CANCELLED} parses as
   * ONE parameter whose value holds the second copy: a listing asked for from the chat showed a
   * filter chip reading {@code Status: CANCELLED?status=CANCELLED}, and matched nothing.
   */
  static String withoutQuery(String route) {
    if (route == null) {
      return null;
    }
    var q = route.indexOf('?');
    return q < 0 ? route : route.substring(0, q);
  }

  public ServerSideComponentDto wrapRoute(String route, HttpRequest httpRequest) {
    httpRequest.setAttribute("mediator", true);
    var consumedRoute = (String) httpRequest.getAttribute("resolvedPath");
    if (!route.equals(consumedRoute)) setRouteTo(route.substring(consumedRoute.length()));
    httpRequest.setAttribute(
        "upstreamComponentId", httpRequest.runActionRq().initiatorComponentId() + "_app");
    return wrap(
        AppShell.builder()
            .clientSideComponentId(httpRequest.runActionRq().initiatorComponentId() + "_cs")
            .homeRoute(route)
            .serverSideType(serverSideTypeName())
            .homeConsumedRoute(consumedRoute)
            .variant(AppVariant.MEDIATOR)
            .layout(layout())
            .style("width: 100%;")
            .build(),
        this,
        (String) httpRequest.getAttribute("baseUrl"),
        consumedRoute,
        consumedRoute,
        httpRequest.runActionRq().initiatorComponentId() + "_x",
        httpRequest);
  }

  protected AppLayout layout() {
    return AppLayout.SINGLE_SLOT;
  }

  public String pathForHistory(String route) {
    // "/list" is the navigation back to the listing, "list" the listing's own view name (the route
    // an action keeps when the rows refresh in place): both are the listing's url
    if ("/list".equals(route) || "list".equals(route)) {
      return _componentRoute;
    }
    return _componentRoute + route;
  }

  /**
   * The same, for a request that reached this view as an ACTION rather than as a route load.
   *
   * <p>An action never establishes a component route: {@code handleRoute} is where {@link
   * #setComponentRouteTo} is called, and only in its {@code actionId} is-empty branch. So a crud
   * mounted under a menu at {@code /shop/products} pushed {@code /p1/edit} instead of {@code
   * /shop/products/p1/edit} — a url that 404s on reload and is useless to paste — while the very
   * same crud pushed the absolute path on a route load. One {@code PushStateToHistory} channel
   * carrying sometimes a relative path and sometimes an absolute one is the actual defect; the
   * client cannot tell them apart, and its own compensating rule (mateu-ux prepends its consumed
   * route) is skipped exactly when it would be needed.
   *
   * <p>A crud that is its app's ROOT is left alone, and is told apart by the request carrying a
   * consumed route the current route sits under: there the browser already prepends the app's base
   * url, so the relative path is the right answer and prepending anything would double it.
   */
  public String pathForHistory(String route, HttpRequest httpRequest) {
    if (_componentRouteEstablished || route == null) {
      return pathForHistory(route);
    }
    var mount = mountPathOf(httpRequest, route);
    return mount + pathForHistory(route);
  }

  /**
   * Where this view is mounted, read off the route the browser is on.
   *
   * <p>The request route is {@code mount + whatever relative route the browser currently sits on},
   * and the relative part is one of a crud's own shapes — a record, optionally followed by {@code
   * /edit}, or {@code /new}. Stripping those off the end leaves the mount. The record is taken from
   * the route being navigated TO rather than from the component state, so it does not depend on
   * what an entity happens to call its id field — and it is taken WHOLE: an id may carry slashes (a
   * composite key), and stripping only its first segment left the rest of it on the mount.
   */
  private static String mountPathOf(HttpRequest httpRequest, String route) {
    // The query string is the listing's filters, page and sort, never part of where the view is
    // mounted: a record opened from /?page=1 used to be pushed as /?page=1/B-11.
    var requested = withoutQuery(httpRequest.runActionRq().route());
    if (requested == null || requested.isBlank() || "/".equals(requested)) {
      return "";
    }
    var consumed = httpRequest.runActionRq().consumedRoute();
    // Where the route says this view is mounted (the server resolved it from the request route):
    // a crud in a record master's tab sits at /customers/7/orders while the browser's consumed
    // route is the master's (/customers/7). Pushing a path relative to the mount made the browser
    // compose it with the MASTER's route and the record landed at /customers/7/<id>.
    var known =
        httpRequest.getAttribute(
            io.mateu.core.application.runaction.ActionInstanceCreator.KNOWN_TYPE_MOUNT);
    if (known instanceof String knownMount
        && !knownMount.isBlank()
        && withoutQuery(requested).startsWith(knownMount)) {
      var mountPath = io.mateu.core.infra.Slashes.trimTrailing(knownMount);
      var consumedPath =
          consumed == null ? "" : io.mateu.core.infra.Slashes.trimTrailing(withoutQuery(consumed));
      return mountPath.equals(consumedPath) ? "" : mountPath;
    }
    // Its app's root: the browser prepends the base url itself.
    if (consumed != null && !consumed.isBlank() && requested.startsWith(consumed)) {
      return "";
    }
    var mount = requested;
    for (var tail : new String[] {"/edit", "/new"}) {
      if (mount.endsWith(tail)) {
        mount = mount.substring(0, mount.length() - tail.length());
        break;
      }
    }
    // going back to the list, the destination names no record: the one to take off is the one left
    var record = "/list".equals(route) ? recordLeft(httpRequest) : null;
    if (record == null || !mount.endsWith("/" + record)) {
      record = recordOf(route);
    }
    if (record != null && mount.endsWith("/" + record)) {
      mount = mount.substring(0, mount.length() - record.length() - 1);
    }
    return mount;
  }

  /**
   * The record on screen when the request was made, slashes and all: the view's own route, which
   * the page sends back in its state, else the id of the row the page says it shows. Null when
   * neither is there.
   */
  private static String recordLeft(HttpRequest httpRequest) {
    var state = httpRequest.runActionRq().componentState();
    if (state == null) {
      return null;
    }
    if (state.get("_route") instanceof String left && !left.isBlank()) {
      return recordOf(withoutQuery(left));
    }
    var id = state.get("idFieldForRow") instanceof String field ? state.get(field) : null;
    return id == null || String.valueOf(id).isBlank() ? null : String.valueOf(id);
  }

  /** The record a crud route points at — {@code /<id>} or {@code /<id>/edit} — slashes and all. */
  private static String recordOf(String route) {
    if (route == null || !route.startsWith("/") || route.length() < 2) {
      return null;
    }
    var record = route.substring(1);
    return record.endsWith("/edit")
        ? record.substring(0, record.length() - "/edit".length())
        : record;
  }

  public UICommand setWindowTitle(HttpRequest httpRequest) {
    var windowTitle = httpRequest.getAttribute("windowTitle");
    if (windowTitle == null) {
      return null;
    }
    return new UICommand(UICommandType.SetWindowTitle, windowTitle);
  }
}
