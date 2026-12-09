package io.mateu.core.application.runaction;

import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The {@code route} scope on the wire: the path parameters of EVERY level of the route a screen
 * answers ({@code /customers/acme/orders/1234} → {@code {customerId: acme, orderId: 1234}}),
 * carried in the data of each fragment that draws a view, under the reserved key {@value #KEY}.
 *
 * <p>Every renderer exposes it to its templates and expressions as {@code ${route.<name>}} — in a
 * source's url, a title, a {@code rowRoute}, a rule. Path parameters also land in {@code state}
 * (same-named fields), and that keeps working; but a form field called {@code id} collides with the
 * route's {@code id} there, which is why {@code route} is the documented scope.
 *
 * <p>It rides in {@code data} — per request, never sent back, never part of the structure hash — so
 * every client's existing data plumbing (merges, parent re-binds, static bundles) carries it with
 * no new wire member. Only routes declared in the route table ({@code routes.yaml}, a {@code
 * RouteEntrySupplier}) have a chain to read; a screen without one gets nothing.
 */
public final class RouteParamsData {

  /** The reserved data key the route scope travels under. */
  public static final String KEY = "_routeParams";

  private RouteParamsData() {}

  /** {@code increment} with the route scope of {@code route} added to each fragment with a view. */
  public static UIIncrementDto apply(UIIncrementDto increment, String route, HttpRequest rq) {
    if (increment == null || increment.fragments() == null || increment.fragments().isEmpty()) {
      return increment;
    }
    var params = RouteChains.routeParamsOf(route, rq);
    // the trail of the levels the user navigated travels next to it (see RouteTrail)
    var trail = RouteTrail.of(route, rq);
    if (params.isEmpty() && trail.isEmpty()) {
      return increment;
    }
    var changed = false;
    var fragments = new java.util.ArrayList<UIFragmentDto>(increment.fragments().size());
    for (var fragment : increment.fragments()) {
      var with = withRouteParams(fragment, params, trail);
      changed |= with != fragment;
      fragments.add(with);
    }
    return changed ? increment.withFragments(fragments) : increment;
  }

  private static UIFragmentDto withRouteParams(
      UIFragmentDto fragment,
      Map<String, Object> params,
      java.util.List<Map<String, Object>> trail) {
    if (fragment == null || fragment.component() == null) {
      return fragment;
    }
    var data = new LinkedHashMap<String, Object>();
    if (fragment.data() instanceof Map<?, ?> map) {
      map.forEach((key, value) -> data.put(String.valueOf(key), value));
    } else if (fragment.data() != null) {
      return fragment; // not a map: nothing we can add a key to
    }
    if (!params.isEmpty()) {
      data.put(KEY, new LinkedHashMap<>(params));
    }
    if (!trail.isEmpty()) {
      data.put(RouteTrail.KEY, trail);
    }
    return fragment.withData(data);
  }
}
