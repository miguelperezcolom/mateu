package io.mateu.core.application.runaction;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.uidl.UserFacingException;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;

/**
 * The definition files that cannot be read. One may have been closing something — a route, a field,
 * an action — so what depends on it is refused until it is fixed, and the rest of the application
 * works. The log says the file and the line; the user, only that the page is not available (in
 * development mode, the file and the line too).
 */
@Slf4j
final class UnreadableFiles {

  /** What kind of file it is ("" for a page, null when nothing says) and what is wrong with it. */
  private record Found(String kind, String problem) {}

  /** {@code fine}: the definitions known to use nothing that cannot be known. */
  private record Snapshot(SpecsIndex index, Map<String, Found> files, Set<String> fine) {}

  private static final Map<String, String> NAMED =
      Map.of(
          "routes", "Routes",
          "actions", "Actions",
          "components", "Components",
          "sources", "Sources",
          "offline", "Offline",
          "types", "Types");

  /** The other kinds that set the app up and draw nothing. */
  private static final Set<String> NO_PAGE = Set.of("UI", "Project", "Translations", "Environment");

  /** However it is written; to take a page for a file of routes only refuses more. */
  private static final Pattern ROUTES =
      Pattern.compile(
          "\\broutes[\"']?\\s*:|\\btype[\"']?\\s*:\\s*(!\\S*\\s+)?[\"']?(Routes|UI)\\b");

  private static final Pattern TYPE =
      Pattern.compile("\\btype[\"']?\\s*:\\s*(?:!\\S*\\s+)?[\"']?(Actions|Sources|Components)\\b");

  /** What says it is something else: a page, or another kind of file. */
  private static final Pattern PAGE =
      Pattern.compile("\\b(?:layout[\"']?\\s*:|type[\"']?\\s*:\\s*(?:!\\S*\\s+)?[\"']?[A-Z])");

  private static final Pattern VIEW_MODEL =
      Pattern.compile("\\bviewModel[\"']?\\s*:\\s*(?:!\\S*\\s+)?[\"']?([\\w.$-]+)");
  private static final Pattern SOURCE_KEY = Pattern.compile("(?i)(source|markRead)$");

  /** Of the index it was read from: a change in development mode makes another one. */
  private static volatile Snapshot snapshot;

  private UnreadableFiles() {}

  /** Refuses the request, for what {@code problem} says. */
  static UserFacingException refusal(String problem) {
    log.error(
        "Refused request: a definition cannot be read: {}. What depends on it is not served until"
            + " it is fixed",
        problem);
    var said = "This page is not available.";
    return new UserFacingException(
        "Not available",
        NotFoundPage.inDevelopment() ? said + " Development mode: " + problem : said);
  }

  private static String textOf(ClassLoader cl, String path) {
    try (var is = cl.getResourceAsStream(path)) {
      return is == null
          ? null
          : new String(is.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
    } catch (IOException e) {
      return null;
    }
  }

  /** Whether the file of a route's name holds routes, sources, actions… and not a page. */
  static boolean isNoPage(String file, com.fasterxml.jackson.databind.JsonNode root) {
    var type = root.path("type").asText("");
    return NO_PAGE.contains(type)
        || NAMED.containsValue(type)
        || type.isEmpty() && NAMED.containsKey(file) && !root.has("layout");
  }

  /** The view class a definition names, also when the rest of it cannot be read. */
  static String viewModelIn(String path) {
    var text = textOf(SpecsIndex.classLoader(), path);
    var found = text == null ? null : VIEW_MODEL.matcher(text);
    return found != null && found.find() ? found.group(1) : null;
  }

  private static Map<String, Found> files() {
    var cl = SpecsIndex.classLoader();
    var index = SpecsIndex.of(cl);
    var known = snapshot;
    if (known != null && known.index() == index) {
      return known.files();
    }
    var found = new LinkedHashMap<String, Found>();
    var listed = new LinkedHashSet<String>();
    var paths = new LinkedHashSet<>(index.paths());
    // a class path that cannot be listed still has the files of the conventional names
    NAMED.keySet().forEach(name -> paths.add(SpecsIndex.ROOT + "/" + name + ".yaml"));
    for (var path : paths) {
      try {
        var root = SpecsIndex.treeOf(cl, path);
        if (root != null && root.isObject() && "UI".equals(root.path("type").asText())) {
          var routes = root.path("routes");
          (routes.isArray() ? routes : List.of(routes))
              .forEach(file -> listed.add(definitionPath(file.asText())));
        }
      } catch (IOException e) {
        var text = textOf(cl, path);
        var name = path.substring(path.lastIndexOf('/') + 1).replaceAll("\\.ya?ml$", "");
        var kind = NAMED.get(name);
        if (kind == null && text != null) {
          var said = TYPE.matcher(text);
          kind =
              ROUTES.matcher(text).find()
                  ? "Routes"
                  : said.find() ? said.group(1) : PAGE.matcher(text).find() ? "" : null;
        }
        found.put(path, new Found(kind, describe(path, e)));
      }
    }
    found.replaceAll((p, f) -> listed.contains(p) ? new Found("Routes", f.problem()) : f);
    snapshot = new Snapshot(index, found, ConcurrentHashMap.newKeySet());
    return found;
  }

  private static String describe(String path, IOException e) {
    var parsing = e instanceof JsonProcessingException p ? p : null;
    var line =
        parsing != null && parsing.getLocation() != null ? parsing.getLocation().getLineNr() : 0;
    var why = parsing != null ? parsing.getOriginalMessage() : e.getMessage();
    return path
        + (line > 0 ? ", line " + line : "")
        + ": "
        + (why == null ? e.getClass().getSimpleName() : why.lines().findFirst().orElse(""));
  }

  private static String definitionPath(String file) {
    return YamlUidlLoader.definitionPath(file.trim());
  }

  /** Why the files of one of these kinds cannot be known, or null. */
  static String ofKind(String... kinds) {
    var wanted = List.of(kinds);
    return files().values().stream()
        .filter(f -> f.kind() != null && wanted.contains(f.kind()))
        .map(Found::problem)
        .findFirst()
        .orElse(null);
  }

  private static boolean missing(String path) {
    return of(path) == null && SpecsIndex.classLoader().getResource(path) == null;
  }

  /** What is wrong with one file, or null. */
  static String of(String path) {
    var found = files().get(path);
    return found == null ? null : found.problem();
  }

  /**
   * Why the routes cannot be known: a file that declares them cannot be read, so nobody can say
   * which it closed. One nothing is known of may be such a file, unless a route or a partial names
   * it.
   */
  static String routes(RouteRegistry registry) {
    var problem = ofKind("Routes", "UI");
    if (problem != null || files().values().stream().allMatch(f -> f.kind() != null)) {
      return problem;
    }
    var pages =
        registry.authored().routes().stream()
            .map(io.mateu.uidl.data.RouteEntry::definition)
            .filter(d -> d != null && !d.isBlank())
            .map(UnreadableFiles::definitionPath)
            .collect(Collectors.toSet());
    return files().entrySet().stream()
        .filter(f -> f.getValue().kind() == null)
        .filter(f -> !pages.contains(f.getKey()))
        .filter(f -> !f.getKey().startsWith(SpecsIndex.ROOT + "/partials/"))
        .map(f -> f.getValue().problem())
        .findFirst()
        .orElse(null);
  }

  /** Why something the definition at {@code path} uses cannot be known, or null. */
  static String usedBy(String path, io.mateu.uidl.data.RouteEntry entry) {
    files();
    var known = snapshot;
    var key = path + (entry == null ? "" : " " + entry.route());
    if (known.fine().contains(key)) {
      return null;
    }
    var problem = usedByIt(path, entry);
    if (problem == null && known.fine().size() < YamlUidlLoader.MAX_CACHED_ROUTES) {
      known.fine().add(key);
    }
    return problem;
  }

  private static String usedByIt(String path, io.mateu.uidl.data.RouteEntry entry) {
    try {
      var tree = SpecsIndex.treeOf(SpecsIndex.classLoader(), path);
      if (tree == null) {
        return null;
      }
      var actions = ofKind("Actions");
      if (actions != null
          && !YamlUidlLoader.catalogueIdsNamedBy(YamlPartials.compose(tree.deepCopy())).isEmpty()) {
        return actions;
      }
      var used = in(tree, new ArrayDeque<>());
      return used == null && entry != null && (entry.data() != null || entry.appData() != null)
          ? ofKind("Sources")
          : used;
    } catch (IOException e) {
      return describe(path, e);
    }
  }

  private static String in(JsonNode node, Deque<String> chain) throws IOException {
    if (node == null || !node.isContainerNode() || chain.size() > 20) {
      return null;
    }
    var type = node.path("type").asText("");
    var ref = node.path("ref").asText("");
    String why = null;
    if (type.equals("Partial") && !ref.isBlank()) {
      var candidates = PartialRegistry.candidatePaths(ref);
      if (candidates.stream().allMatch(path -> missing(path))
          && PartialRegistry.instance().codeComponentsOf(ref, null) == null) {
        return candidates.get(0) + ": it does not exist, and a definition names it";
      }
      for (var path : candidates) {
        if (of(path) != null) {
          return of(path);
        }
        var partial =
            chain.contains(path) ? null : SpecsIndex.treeOf(SpecsIndex.classLoader(), path);
        if (partial != null) {
          chain.push(path);
          why = in(partial, chain);
          chain.pop();
          break;
        }
      }
    } else if (type.equals("ComponentRef")) {
      why = ofKind("Components", "Sources", "Actions"); // it may draw any of them
    } else if (type.isEmpty() && !ref.isBlank()) {
      why = ofKind("Sources");
    }
    for (var fields = node.fields(); why == null && fields.hasNext(); ) {
      var field = fields.next();
      why =
          field.getValue().isTextual() && SOURCE_KEY.matcher(field.getKey()).find()
              ? ofKind("Sources")
              : in(field.getValue(), chain);
    }
    for (var items = node.isArray() ? node.elements() : null;
        why == null && items != null && items.hasNext(); ) {
      why = in(items.next(), chain);
    }
    return why;
  }
}
