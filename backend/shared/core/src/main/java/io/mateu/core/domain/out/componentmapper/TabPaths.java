package io.mateu.core.domain.out.componentmapper;

import io.mateu.uidl.interfaces.HttpRequest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Tabs that are URLs ({@code @Tab(key)}), at any depth: the keys are a SUFFIX of the record level,
 * outermost first — {@code /hotels/42/conditions/prices} opens {@code conditions} in the outer
 * strip and {@code prices} in the strip that tab holds. A strip knows its own keys and the keys of
 * the tabs holding it (its ancestors). The rule is pinned by {@code
 * conformance/client/tab-paths.json}, which every renderer runs too; .NET and Python mark the same
 * tabs active.
 */
public final class TabPaths {

  /** Request attribute: the keys of the tabs holding the form being built, outermost first. */
  static final String ENCLOSING_TAB_KEYS = "_enclosingTabKeys";

  /**
   * The index of the strip's tab the path names — the key ending the LAST occurrence of {@code
   * ancestors + key} among the path's segments — or -1.
   */
  public static int selectedIndex(String path, List<String> ancestors, List<String> keys) {
    var segments = segmentsOf(path);
    var outer = ancestors.stream().filter(k -> k != null && !k.isEmpty()).toList();
    for (int i = segments.size() - 1; i >= 0; i--) {
      var index = indexOf(keys, segments.get(i));
      if (index >= 0 && precededBy(segments, i, outer)) {
        return index;
      }
    }
    return -1;
  }

  /** The keys of the tabs holding the form being built for this request (outermost first). */
  @SuppressWarnings("unchecked")
  static List<String> enclosing(HttpRequest httpRequest) {
    if (httpRequest == null
        || !(httpRequest.getAttribute(ENCLOSING_TAB_KEYS) instanceof List<?> list)) {
      return List.of();
    }
    return (List<String>) list;
  }

  /** Runs {@code body} with {@code key} added to the enclosing tab keys (a null key adds none). */
  static <T> T within(HttpRequest httpRequest, String key, java.util.function.Supplier<T> body) {
    if (httpRequest == null || key == null || key.isBlank()) {
      return body.get();
    }
    var previous = httpRequest.getAttribute(ENCLOSING_TAB_KEYS);
    var keys = new ArrayList<>(enclosing(httpRequest));
    keys.add(key);
    httpRequest.setAttribute(ENCLOSING_TAB_KEYS, List.copyOf(keys));
    try {
      return body.get();
    } finally {
      httpRequest.setAttribute(ENCLOSING_TAB_KEYS, previous);
    }
  }

  private static int indexOf(List<String> keys, String segment) {
    for (int i = 0; i < keys.size(); i++) {
      var key = keys.get(i);
      if (key != null && !key.isEmpty() && key.equals(segment)) {
        return i;
      }
    }
    return -1;
  }

  private static boolean precededBy(List<String> segments, int at, List<String> ancestors) {
    if (at - ancestors.size() < 0) {
      return false;
    }
    for (int i = 0; i < ancestors.size(); i++) {
      if (!segments.get(at - ancestors.size() + i).equals(ancestors.get(i))) {
        return false;
      }
    }
    return true;
  }

  private static List<String> segmentsOf(String path) {
    if (path == null) {
      return List.of();
    }
    var clean = path;
    if (clean.contains("?")) clean = clean.substring(0, clean.indexOf('?'));
    if (clean.contains("#")) clean = clean.substring(0, clean.indexOf('#'));
    return Arrays.stream(clean.split("/")).filter(s -> !s.isEmpty()).toList();
  }

  private TabPaths() {}
}
