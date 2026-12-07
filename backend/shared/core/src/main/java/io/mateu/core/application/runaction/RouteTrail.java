package io.mateu.core.application.runaction;

import io.mateu.uidl.annotations.Level;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The trail of a screen: one entry per level of the path the user navigated ({@code /customers/acme
 * /orders/1234} → Customers › ACME › Orders › Order 1234), built from the route chain ({@link
 * RouteChains}) and carried in the data of each fragment that draws a view, under the reserved key
 * {@value #KEY}, next to the {@code route} scope (see {@link RouteParamsData}). Every renderer
 * draws it as its breadcrumb; a page's declared breadcrumbs ({@code @Breadcrumbs}, {@code
 * BreadcrumbsSupplier}) still win.
 *
 * <p>Each entry is {@code {route, label, kind}}: the level's concrete path (mount-relative, leading
 * slash), its name, and {@code collection} | {@code record}. The name comes only from CHEAP
 * sources: the route's {@code title:}, else its layout's {@code title:}, else its view model's
 * {@code @Title} — literal text, or a template whose placeholders all read the {@code route} scope
 * ({@code Order ${route.orderId}}). A template reading anything else ({@code
 * ${data.customer.name}}) would need the level's data, which a deep link to a level below it does
 * not load: the label is left out and the client names the level with the title the user saw on the
 * way down, else its id. A collection with no title is named by its segment ({@code orders} →
 * Orders).
 *
 * <p>Sent only when the request is answered by a chain of two levels or more, exactly by its leaf
 * (a crud's {@code /new} below the deepest level keeps the client's automatic trail), and not
 * inside an {@code @App(backLink = PARENT)} (its "← Parent" link replaces the trail). The .NET and
 * Python ports build the same entries, byte for byte.
 */
public final class RouteTrail {

  /** The reserved data key the trail travels under. */
  public static final String KEY = "_trail";

  /**
   * The request attribute a view sets to give the CURRENT level of its trail the records of that
   * level (navigation in depth §7, the level switcher): a {@link LevelSiblings}. A GeneralOverview
   * does — its switcher's records become the breadcrumb's.
   */
  public static final String SIBLINGS_ATTRIBUTE = "mateu.trail.siblings";

  /**
   * The records of the current level: each is the leaf route with {@code parameter} set to the
   * option's value in its query ({@code /requisitions/overview?record=r2}).
   */
  public record LevelSiblings(String parameter, List<io.mateu.uidl.data.Option> options) {}

  private static final Pattern ROUTE_PLACEHOLDER =
      Pattern.compile("\\$\\{\\s*route\\.([A-Za-z_$][A-Za-z0-9_$]*)\\s*}");

  private RouteTrail() {}

  /** The trail of {@code route} for this request, or an empty list when it has none. */
  public static List<Map<String, Object>> of(String route, HttpRequest rq) {
    if (route == null) {
      return List.of();
    }
    var chain = RouteChains.chainOf(route, rq);
    if (chain.size() < 2) {
      return List.of();
    }
    var requested = "/" + io.mateu.core.infra.Slashes.trim(route.split("[?#]")[0]);
    if (!requested.equals(chain.get(chain.size() - 1).path())) {
      return List.of();
    }
    if (rq != null && rq.runActionRq() != null && RouteChains.insideBackLinkApp(rq)) {
      return List.of();
    }
    var trail = new ArrayList<Map<String, Object>>();
    var params = new LinkedHashMap<String, Object>();
    for (var link : chain) {
      params.putAll(link.pathParams());
      var entry = link.entry();
      if (io.mateu.core.infra.Slashes.trim(entry.route()).isEmpty()) {
        continue; // the mount root is the app, not a level
      }
      var kind = kindOf(entry);
      var label = labelOf(titleOf(entry), params);
      if (label == null && RouteEntry.KIND_COLLECTION.equals(kind)) {
        label = segmentLabel(entry.route());
      }
      var item = new LinkedHashMap<String, Object>();
      item.put("route", link.path());
      if (label != null) {
        item.put("label", label);
      }
      item.put("kind", kind);
      trail.add(item);
    }
    if (trail.size() < 2) {
      return List.of();
    }
    var siblings = rq == null ? null : rq.getAttribute(SIBLINGS_ATTRIBUTE);
    if (siblings instanceof LevelSiblings level && level.options() != null) {
      var last = trail.get(trail.size() - 1);
      var path = String.valueOf(last.get("route"));
      var list = new ArrayList<Map<String, Object>>();
      for (var option : level.options()) {
        if (option == null || option.value() == null) {
          continue;
        }
        var sibling = new LinkedHashMap<String, Object>();
        sibling.put(
            "route",
            path + "?" + encode(level.parameter()) + "=" + encode(String.valueOf(option.value())));
        sibling.put(
            "label", option.label() != null ? option.label() : String.valueOf(option.value()));
        list.add(sibling);
      }
      if (!list.isEmpty()) {
        last.put("siblings", list);
      }
    }
    return trail;
  }

  private static String encode(String text) {
    return java.net.URLEncoder.encode(text, java.nio.charset.StandardCharsets.UTF_8)
        .replace("+", "%20");
  }

  /** The route's declared {@code kind:}, else its view model's {@code @Level}, else inferred. */
  public static String kindOf(RouteEntry entry) {
    if (entry.kind() != null && !entry.kind().isBlank()) {
      return entry.levelKindOrInferred();
    }
    var level = levelOf(entry.viewModel());
    return level != null ? level.value().wireValue() : entry.levelKindOrInferred();
  }

  private static Level levelOf(String viewModel) {
    if (viewModel == null || viewModel.isBlank()) {
      return null;
    }
    try {
      var type = Class.forName(viewModel, false, Thread.currentThread().getContextClassLoader());
      return io.mateu.core.infra.reflection.MetaAnnotations.find(type, Level.class);
    } catch (Throwable t) {
      return null;
    }
  }

  private static String titleOf(RouteEntry entry) {
    if (entry.title() != null && !entry.title().isBlank()) {
      return entry.title();
    }
    var definitionTitle = definitionTitleOf(entry.definition());
    if (definitionTitle != null) {
      return definitionTitle;
    }
    return RouteChains.staticTitleOf(entry.viewModel());
  }

  /** The top-level {@code title:} of the route's layout file, or {@code null}. */
  private static String definitionTitleOf(String definition) {
    if (definition == null || definition.isBlank()) {
      return null;
    }
    try {
      var trimmed = definition.trim();
      var path = trimmed.startsWith("/") ? trimmed.substring(1) : "specs/ui/" + trimmed;
      var cl = Thread.currentThread().getContextClassLoader();
      var tree = SpecsIndex.treeOf(cl == null ? RouteTrail.class.getClassLoader() : cl, path);
      if (tree == null || !tree.isObject() || !tree.hasNonNull("title")) {
        return null;
      }
      var title = tree.get("title");
      return title.isTextual() && !title.asText().isBlank() ? title.asText() : null;
    } catch (Throwable t) {
      return null;
    }
  }

  /**
   * {@code template} with its {@code ${route.x}} placeholders filled from {@code params}; {@code
   * null} when there is no template, a placeholder reads another scope, or a route value is
   * missing.
   */
  public static String labelOf(String template, Map<String, Object> params) {
    if (template == null || template.isBlank()) {
      return null;
    }
    var matcher = ROUTE_PLACEHOLDER.matcher(template);
    var sb = new StringBuilder();
    while (matcher.find()) {
      var value = params.get(matcher.group(1));
      if (value == null) {
        return null;
      }
      matcher.appendReplacement(sb, Matcher.quoteReplacement(String.valueOf(value)));
    }
    matcher.appendTail(sb);
    var label = sb.toString().trim();
    return label.isEmpty() || label.contains("${") ? null : label;
  }

  /**
   * A collection named by its last segment: {@code orders} → Orders, {@code sales-orders} → Sales
   * orders.
   */
  public static String segmentLabel(String route) {
    var trimmed = io.mateu.core.infra.Slashes.trim(route);
    var last = trimmed.contains("/") ? trimmed.substring(trimmed.lastIndexOf('/') + 1) : trimmed;
    if (last.isEmpty() || last.startsWith(":")) {
      return null;
    }
    return io.mateu.uidl.Humanizer.toUpperCaseFirst(last.replace('-', ' ').replace('_', ' '));
  }
}
