package io.mateu.core.application.security;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.core.application.runaction.SpecsIndex;
import java.util.Collections;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.WeakHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * The {@code readOnlyUnless:} / {@code disabledUnless:} of a definition file that close what they
 * are on ({@link YamlAccess#gatesOf}): on a route, a file of routes, a UI or an action. Whoever
 * wrote one may expect a read-only page, so each such file is said once.
 */
@Slf4j
public final class ClosingLocks {

  private static final Map<ClassLoader, Boolean> SAID =
      Collections.synchronizedMap(new WeakHashMap<>());

  private ClosingLocks() {}

  /** One log line for each definition file that has them. */
  public static void warnOnce(ClassLoader classLoader) {
    if (classLoader == null || SAID.putIfAbsent(classLoader, true) != null) {
      return;
    }
    var index = SpecsIndex.of(classLoader);
    for (var path : new TreeSet<>(index.paths())) {
      JsonNode root;
      try {
        root = index.tree(path);
      } catch (Exception e) {
        continue; // said where it is used
      }
      var name = path.substring(path.lastIndexOf('/') + 1).replaceAll("\\.ya?ml$", "");
      var bare =
          root != null && root.isArray() && (name.equals("routes") || name.equals("actions"));
      var keys = in(root, bare ? name : null);
      if (!keys.isEmpty()) {
        log.warn(
            "{}: '{}' on a route, a UI or an action closes it to whoever does not meet it: there is"
                + " nothing there to show read-only. Write access: there; for a read-only page, put"
                + " the key on its layout",
            path,
            String.join("' and '", keys));
      }
    }
  }

  /** The keys of {@code node}, which is in the {@code at} (routes, actions) of its file. */
  static Set<String> in(JsonNode node, String at) {
    var found = new TreeSet<String>();
    if (node != null && node.isArray()) {
      node.forEach(child -> found.addAll(in(child, at)));
    }
    if (node == null || !node.isObject()) {
      return found;
    }
    var type = node.path("type").asText();
    if (at != null || type.equals("UI") || type.equals("Routes") || node.path("routes").isArray()) {
      for (var key : new String[] {YamlAccess.DISABLED_UNLESS, YamlAccess.READ_ONLY_UNLESS}) {
        if (YamlAccess.accessOf(node.get(key)) != null) {
          found.add(key);
        }
      }
    }
    if (!"actions".equals(at)) {
      node.fields()
          .forEachRemaining(
              e -> {
                if (e.getKey().equals("routes") || e.getKey().equals("actions")) {
                  found.addAll(in(e.getValue(), e.getKey()));
                } else if (at == null) {
                  found.addAll(in(e.getValue(), null));
                } else if (e.getKey().equals("children")) {
                  found.addAll(in(e.getValue(), "routes"));
                }
              });
    }
    return found;
  }
}
