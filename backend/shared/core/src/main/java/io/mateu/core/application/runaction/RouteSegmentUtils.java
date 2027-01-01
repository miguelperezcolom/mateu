package io.mateu.core.application.runaction;

import io.mateu.core.application.MountPaths;
import io.mateu.core.application.ResolvedRoute;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

final class RouteSegmentUtils {

  static List<String> createRoutes(RunActionCommand command) {
    List<String> routes = new ArrayList<>();
    StringBuilder currentRoute = new StringBuilder();
    var completeRoute = command.route();
    if ("/".equals(completeRoute)) {
      return List.of("");
    }
    for (String token : completeRoute.split("/")) {
      var nextRoute = currentRoute + token;
      if ("_empty".equals(command.consumedRoute())
          || (!nextRoute.isEmpty() && nextRoute.length() >= command.consumedRoute().length())) {
        if (!command.baseUrl().equals(command.consumedRoute()) || !"".equals(nextRoute)) {
          if (!nextRoute.equals(command.consumedRoute())) {
            routes.add(nextRoute);
          }
        }
      }
      currentRoute.append(token).append("/");
    }
    return routes;
  }

  private static String stripLeadingSlash(String value) {
    if (value == null) return "";
    return value.startsWith("/") ? value.substring(1) : value;
  }

  /**
   * {@link #addParameterValues} for an instance of {@code className}: the fields a page fixes for a
   * list it embeds are never taken from the client's state nor from the query string (ScopeSeals).
   */
  static Map<String, Object> hydrationState(
      String className,
      Map<String, Object> data,
      String relativeRoute,
      ResolvedRoute matchingRoute,
      HttpRequest httpRequest) {
    var route = underItsMount(relativeRoute, matchingRoute, httpRequest);
    // of a page that embeds a list, what says whose list it is comes from the address (PageScope)
    io.mateu.core.domain.out.componentmapper.ScopeSeals.pageAt(
        className, addressOf(route, matchingRoute), httpRequest);
    var folded = addParameterValues(data, route, matchingRoute, httpRequest);
    // anybody writes an address: a field a file locks for them does not take its value from it
    var path = new HashMap<>(addressOf(route, matchingRoute));
    var entry = matchingRoute.entry();
    for (var locked :
        io.mateu.core.domain.out.componentmapper.ScopeSeals.notFromTheAddress(
            className == null
                ? null
                : io.mateu.core.application.security.WireTypes.loadWithoutInit(className),
            path.keySet(),
            httpRequest)) {
      folded.remove(locked);
      if (entry != null) {
        for (var says : List.of(entry.fixedParams(), entry.state(), entry.defaultParams())) {
          if (says.get(locked) != null) {
            folded.putIfAbsent(locked, says.get(locked));
          }
        }
      }
    }
    var guard = io.mateu.core.domain.out.componentmapper.ScopeSeals.guardOf(httpRequest);
    if (guard == null) {
      return folded;
    }
    return guard.routed(
        className, folded, addParameterValues(Map.of(), route, matchingRoute, null));
  }

  /** The state an instance of {@code className} is hydrated from, with no route of its own. */
  static Map<String, Object> hydrationState(
      String className, Map<String, Object> data, HttpRequest httpRequest) {
    // the address of a UI with parameters says them on every request, whatever its route
    var type =
        className == null
            ? null
            : io.mateu.core.application.security.WireTypes.loadWithoutInit(className);
    var pattern = type == null ? null : io.mateu.core.application.RouteAnnotations.routeOf(type);
    if (MountPaths.isAddressOf(pattern, baseUrlOf(httpRequest))) {
      return hydrationState(className, data, "", new ResolvedRoute("", pattern, type), httpRequest);
    }
    var guard = io.mateu.core.domain.out.componentmapper.ScopeSeals.guardOf(httpRequest);
    return guard == null ? data : guard.stateFor(className, data);
  }

  /**
   * {@code route} as the declared path spells it. The route of a request is relative to the UI it
   * was sent to, so for {@code @UI("/orders/:id")} the parameters are in the base url ({@code
   * /orders/7}), not in the route.
   */
  private static String underItsMount(
      String route, ResolvedRoute matchingRoute, HttpRequest httpRequest) {
    var pattern = matchingRoute.pattern();
    var baseUrl = baseUrlOf(httpRequest);
    if (matchingRoute.entry() != null
        || baseUrl == null
        || route == null
        || pattern == null
        || MountPaths.parameters(pattern) == 0) {
      return route;
    }
    if (MountPaths.isAddressOf(pattern, baseUrl)) {
      return MountPaths.decoded(baseUrl);
    }
    return MountPaths.isAddressOf(pattern, baseUrl + route) ? baseUrl + route : route;
  }

  private static String baseUrlOf(HttpRequest httpRequest) {
    return httpRequest != null && httpRequest.getAttribute("baseUrl") instanceof String baseUrl
        ? baseUrl
        : null;
  }

  /** What the address itself says: the path's parameters, and what the route table fixes. */
  private static Map<String, Object> addressOf(String route, ResolvedRoute matchingRoute) {
    var address = new HashMap<String, Object>();
    var tokens = stripLeadingSlash(matchingRoute.pattern()).split("/");
    var slugs = stripLeadingSlash(route).split("[?#]", 2)[0].split("/");
    for (int i = 0; i < tokens.length && i < slugs.length; i++) {
      if (tokens[i].startsWith(":")) {
        address.put(tokens[i].substring(1), slugs[i]);
      }
    }
    if (matchingRoute.entry() != null) {
      address.putAll(matchingRoute.entry().fixedParams());
    }
    return address;
  }

  static Map<String, Object> addParameterValues(
      Map<String, Object> data,
      String route,
      ResolvedRoute matchingRoute,
      HttpRequest httpRequest) {
    var newData = new HashMap<>(data != null ? data : Map.of());
    // Align pattern and route on their segments regardless of a leading slash: registry patterns
    // are normalized WITHOUT one ("customers/:id") while request routes carry it ("/customers/7"),
    // and an index-wise match then read the id off the wrong segment (id = "customers").
    var tokens = stripLeadingSlash(matchingRoute.pattern()).split("/");
    var slugs = stripLeadingSlash(route).split("/");
    for (int i = 0; i < tokens.length && i < slugs.length; i++) {
      var token = tokens[i];
      var slug = slugs[i];
      if (token.startsWith(":")) {
        var fieldName = token.substring(1);
        try {
          // A null in the client state is no value at all: the form of a child record carries its
          // own (still empty) `customerId`, and that must not hide the one the route names.
          if (newData.get(fieldName) == null) {
            newData.put(fieldName, slug);
          }
        } catch (Exception ignored) {
        }
      }
    }
    if (httpRequest != null) {
      httpRequest
          .getParameterNames()
          .forEach(
              fieldName -> {
                try {
                  // like the path: a null in the client state is no value, the query fills it
                  if (newData.get(fieldName) == null) {
                    newData.put(fieldName, httpRequest.getParameterValue(fieldName));
                  }
                } catch (Exception ignored) {
                }
              });
    }

    // The registry entry's parameters sit at the two ENDS of the precedence order, which is why
    // the entry travels whole instead of as one merged map:
    //
    //   fixed  >  client state  >  path  >  query  >  defaults
    //
    // Defaults only fill what nobody else supplied. Fixed ones are re-applied here, on the server,
    // over everything — including the state the client sent back. Resolution runs in the browser
    // too (a statically deployed mount has no server to ask), so a "fixed" parameter enforced only
    // there would be a suggestion: flipping one via the query string or a doctored component state
    // would widen the scope the route was pinned to.
    var entry = matchingRoute.entry();
    if (entry != null) {
      // `state` seeds the component/route state at the same (defaults) level as defaultParams:
      // literal values the route brings, which anything the client sent still overrides.
      entry.state().forEach(newData::putIfAbsent);
      entry.defaultParams().forEach(newData::putIfAbsent);
      newData.putAll(entry.fixedParams());
      // `appState` seeds the APP scope. It is applied on the response side (the increment mapper
      // reads this and merges it UNDER the client's app state, so the route's seeds are defaults
      // and the persisted @AppContext still wins) — stash it here where the entry is in hand.
      if (httpRequest != null && !entry.appState().isEmpty()) {
        httpRequest.setAttribute("_routeAppState", entry.appState());
      }
      // `data` is a reference to a named source: the route's component data. Stashed here so the
      // action/trigger mappers advertise the same __restdata__ action + OnLoad the @RestData
      // surface
      // uses — the client fetches it and merges it into the state, reusing the whole @RestData
      // path.
      if (httpRequest != null && entry.data() != null) {
        httpRequest.setAttribute("_routeData", entry.data());
      }
      // `appData` is a reference to a named source at APP scope: stashed so the app shell
      // (AppMapper)
      // emits it on AppDto and the client fetches it once, into the app-data store.
      if (httpRequest != null && entry.appData() != null) {
        httpRequest.setAttribute("_routeAppData", entry.appData());
      }
    }
    return newData;
  }
}
