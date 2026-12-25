package io.mateu.core.infra.offline;

import static io.mateu.core.infra.reflection.read.AllFieldsProvider.getAllFields;

import com.fasterxml.jackson.databind.JsonNode;
import io.mateu.core.application.runaction.SpecsIndex;
import io.mateu.core.application.runaction.YamlUidlLoader;
import io.mateu.core.infra.declarative.orchestrators.crud.FilteredAutoCrud;
import io.mateu.core.infra.reflection.MetaAnnotations;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.InstanceFactory;
import io.mateu.uidl.offline.ConflictPolicy;
import io.mateu.uidl.offline.Offline;
import io.mateu.uidl.offline.OfflineDatasetDefinition;
import io.mateu.uidl.offline.OfflineManifest;
import io.mateu.uidl.offline.OfflineManifestSupplier;
import io.mateu.uidl.offline.Preload;
import io.mateu.uidl.offline.SyncDirection;
import io.mateu.uidl.offline.SyncSource;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;

/**
 * The RESOLVED offline manifest of one app — what its devices download, and the screens that work
 * on it. Three producers, merged by name (datasets) and route (screens), the later winning, exactly
 * like routes and sources:
 *
 * <ol>
 *   <li>the derived half — {@code @OfflineDataset} {@link SyncSource} beans, {@code
 *       OfflineDatasetSupplier} beans, and the {@code @Offline} screens the app's menu reaches;
 *   <li>the app class's {@link OfflineManifestSupplier#offline()};
 *   <li>{@code specs/ui/offline.yaml} (any {@code type: Offline} file) whose {@code mount} is the
 *       app's (or names none) — the authored half, which wins.
 * </ol>
 *
 * When the app has an authored manifest (2 or 3), its datasets are the authored ones plus the
 * derived ones one of its screens names: the datasets of another mount never travel. Resolved once
 * per app and mount (again when the specs change); the startup checks (non-UUID keys, lookups no
 * dataset covers) run then, one WARN each.
 */
@Slf4j
public final class OfflineManifests {

  /** The conventional file. */
  public static final String CONVENTIONAL = "specs/ui/offline.yaml";

  /** An app's resolved manifest. */
  public record Resolved(
      Map<String, OfflineDatasets.Dataset> datasets, List<OfflineRoutes.OfflineRoute> routes) {

    public OfflineRoutes.OfflineRoute route(String route) {
      var wanted = OfflineRoutes.normalise(route);
      for (var candidate : routes) {
        if (OfflineRoutes.normalise(candidate.route()).equals(wanted)) {
          return candidate;
        }
      }
      return null;
    }

    public boolean isEmpty() {
      return datasets.isEmpty();
    }
  }

  private static final Resolved NONE = new Resolved(Map.of(), List.of());

  private record Cached(Object provider, Object specs, Resolved resolved) {}

  private static final Map<String, Cached> CACHE = new ConcurrentHashMap<>();
  private static final Set<String> WARNED = ConcurrentHashMap.newKeySet();

  private OfflineManifests() {}

  /** The resolved manifest of the app {@code appClass} (may be null) served at {@code mount}. */
  public static Resolved of(Class<?> appClass, String mount) {
    if (!MateuBeanProvider.isInitialized()) {
      return NONE;
    }
    var key = (appClass == null ? "" : appClass.getName()) + "|" + OfflineRoutes.normalise(mount);
    var provider = MateuBeanProvider.getSingletonBean(InstanceFactory.class);
    var specs = SpecsIndex.of(classLoader());
    var cached = CACHE.get(key);
    if (cached != null && cached.provider == provider && cached.specs == specs) {
      return cached.resolved;
    }
    var resolved = resolve(appClass, mount);
    CACHE.put(key, new Cached(provider, specs, resolved));
    return resolved;
  }

  /** The app class a request is aimed at: the instance's, or the type it names. */
  public static Class<?> appClassOf(Object instance, String serverSideType) {
    if (instance != null && !(instance instanceof Map)) {
      var type = OfflineDatasets.userClass(instance.getClass());
      if (!type.getName().startsWith("io.mateu.core.")) {
        return type;
      }
    }
    if (serverSideType != null && !serverSideType.isBlank()) {
      try {
        return Class.forName(serverSideType, false, classLoader());
      } catch (ClassNotFoundException | LinkageError e) {
        return null;
      }
    }
    return null;
  }

  private static Resolved resolve(Class<?> appClass, String mount) {
    var datasets = OfflineDatasets.derived();
    var routes = new LinkedHashMap<String, OfflineRoutes.OfflineRoute>();
    for (var route : OfflineRoutes.derived(appClass, mount)) {
      routes.put(OfflineRoutes.normalise(route.route()), route);
    }
    var authored = new LinkedHashSet<String>();
    var manifests = new ArrayList<Map.Entry<String, OfflineManifest>>();
    var supplied = supplied(appClass);
    if (supplied != null) {
      manifests.add(Map.entry(appClass.getName() + ".offline()", supplied));
    }
    for (var file : SpecsIndex.filesOfType(classLoader(), OfflineManifest.TYPE, CONVENTIONAL)) {
      var manifest = read(file);
      if (manifest != null && sameMount(manifest.mount(), mount)) {
        manifests.add(Map.entry(file, manifest));
      }
    }
    for (var entry : manifests) {
      var origin = entry.getKey();
      for (var dataset : entry.getValue().datasets()) {
        var definition = definitionOf(dataset, origin);
        if (definition != null) {
          OfflineDatasets.put(datasets, definition.definition(), origin, definition.crud());
          authored.add(dataset.name());
        }
      }
      for (var screen : entry.getValue().screens()) {
        if (screen.route() == null || screen.dataset() == null) {
          continue;
        }
        var route = OfflineRoutes.normalise(screen.route());
        var previous = routes.get(route);
        routes.put(
            route,
            new OfflineRoutes.OfflineRoute(
                route, screen.dataset(), previous != null ? previous.screen() : null));
      }
    }
    var out = new LinkedHashMap<String, OfflineDatasets.Dataset>();
    var named = new LinkedHashSet<String>();
    routes.values().forEach(r -> named.add(r.dataset()));
    for (var dataset : datasets.values()) {
      if (manifests.isEmpty()
          || authored.contains(dataset.name())
          || named.contains(dataset.name())) {
        out.put(dataset.name(), dataset);
      }
    }
    var screens = new ArrayList<OfflineRoutes.OfflineRoute>();
    for (var route : routes.values()) {
      if (out.containsKey(route.dataset())) {
        screens.add(route);
      } else if (WARNED.add("screen:" + route.route())) {
        log.warn(
            "Offline screen {} names the dataset {}, which no producer declares: it is left out",
            route.route(),
            route.dataset());
      }
    }
    var resolved = new Resolved(out, screens);
    checkCoverage(resolved);
    return resolved;
  }

  /**
   * The lists of a dataset, by class name: those its offline screens show in any of the apps, and
   * the one it is served from. Which app is asked for the dataset says nothing of them.
   */
  static List<Class<?>> listsOf(OfflineDatasets.Dataset dataset, HttpRequest httpRequest) {
    var out = new java.util.TreeMap<String, Class<?>>();
    for (var served : YamlUidlLoader.served(httpRequest)) {
      var type = OfflineDatasets.userClass(served);
      if (type == dataset.boundCrud()) {
        out.put(type.getName(), type);
      }
      var offline = MetaAnnotations.find(type, Offline.class);
      if (offline != null && offline.dataset().equals(dataset.name())) {
        out.put(type.getName(), type);
      }
      var mount = OfflineActionRunner.mountOf(type, null);
      for (var route : of(type, mount).routes()) {
        if (!route.dataset().equals(dataset.name())) {
          continue;
        }
        var screen =
            route.screen() != null
                ? route.screen()
                : YamlUidlLoader.servedAt(mount + "/" + route.route(), httpRequest);
        if (screen != null) {
          out.put(screen.getName(), screen);
        }
      }
    }
    var lists =
        out.values().stream()
            .filter(io.mateu.core.infra.declarative.orchestrators.crud.Crud.class::isAssignableFrom)
            .toList();
    return lists.isEmpty() && dataset.boundCrud() != null ? List.of(dataset.boundCrud()) : lists;
  }

  /**
   * Whether one of the lists of a dataset is for the caller. When none is, the dataset is still
   * offered, with nothing in it, so that a device that has changes to send shows them to whoever
   * made them. One whose source says who may hold it, or that no list shows, goes by itself.
   */
  static boolean isOpenTo(OfflineDatasets.Dataset dataset, HttpRequest httpRequest) {
    if (dataset.saysWhoHoldsIt()) {
      return true;
    }
    var lists = listsOf(dataset, httpRequest);
    return lists.isEmpty()
        || lists.stream().anyMatch(list -> YamlUidlLoader.isListForTheCaller(list, httpRequest));
  }

  private static OfflineManifest supplied(Class<?> appClass) {
    if (appClass == null || !OfflineManifestSupplier.class.isAssignableFrom(appClass)) {
      return null;
    }
    try {
      var app =
          (OfflineManifestSupplier)
              MateuBeanProvider.getSingletonBean(InstanceFactory.class)
                  .newInstance(appClass, Map.of(), null);
      return app.offline();
    } catch (RuntimeException e) {
      log.warn("{}.offline() failed: {}", appClass.getName(), e.toString());
      return null;
    }
  }

  private static boolean sameMount(String declared, String mount) {
    if (declared == null || declared.isBlank()) {
      return true;
    }
    return OfflineRoutes.normalise(declared).equals(OfflineRoutes.normalise(mount));
  }

  private record SourceAndCrud(OfflineDatasetDefinition definition, Class<?> crud) {}

  /** A manifest entry as a definition, its {@code source} resolved to a {@link SyncSource}. */
  @SuppressWarnings({"unchecked", "rawtypes"})
  private static SourceAndCrud definitionOf(OfflineManifest.Dataset dataset, String origin) {
    if (dataset.name() == null || dataset.name().isBlank()) {
      warnOnce(origin + ":noname", "An offline dataset in {} has no name: ignored", origin);
      return null;
    }
    SyncSource<?> source = null;
    Class<?> crud = null;
    var name = dataset.source();
    if (dataset.rest() != null) {
      source = restSourceOf(dataset, origin);
      if (source == null) {
        return null;
      }
    } else if (name != null && !name.isBlank()) {
      for (SyncSource<?> bean : MateuBeanProvider.getSingletonBeans(SyncSource.class)) {
        var type = OfflineDatasets.userClass(bean.getClass());
        if (type.getName().equals(name) || decapitalise(type.getSimpleName()).equals(name)) {
          source = bean;
          break;
        }
      }
      if (source == null) {
        try {
          var type = Class.forName(name, true, classLoader());
          var factory = MateuBeanProvider.getSingletonBean(InstanceFactory.class);
          if (SyncSource.class.isAssignableFrom(type)) {
            source = (SyncSource<?>) factory.newInstance(type, Map.of(), null);
          } else if (FilteredAutoCrud.class.isAssignableFrom(type)) {
            var instance = (FilteredAutoCrud) factory.newInstance(type, Map.of(), null);
            source = new CrudStoreSyncSource(instance.entityClass(), instance.store());
            crud = type;
          }
        } catch (ClassNotFoundException | LinkageError | RuntimeException e) {
          source = null;
        }
      }
    }
    if (source == null) {
      warnOnce(
          origin + ":" + dataset.name(),
          "Offline dataset {} ({}): its source {} is no SyncSource bean or class, nor an AutoCrud"
              + " class: ignored",
          dataset.name(),
          origin,
          name);
      return null;
    }
    var covers = new ArrayList<Class<?>>();
    for (var cover : dataset.covers()) {
      try {
        covers.add(Class.forName(cover, false, classLoader()));
      } catch (ClassNotFoundException | LinkageError e) {
        warnOnce(
            origin + ":" + cover,
            "Offline dataset {} ({}) covers {}, which is no class",
            dataset.name(),
            origin,
            cover);
      }
    }
    return new SourceAndCrud(
        new OfflineDatasetDefinition(
            dataset.name(),
            dataset.direction(),
            dataset.key(),
            dataset.conflicts(),
            dataset.keepFor(),
            dataset.refuseStale(),
            dataset.keepAfterPush(),
            dataset.wipeOnSignOut(),
            dataset.maxRecords(),
            dataset.fileFields(),
            dataset.preload(),
            covers,
            source),
        crud);
  }

  /**
   * The source of a dataset over REST sources, or null (one WARN) when it names no {@code list} or
   * a source the catalogue does not hold.
   */
  private static SyncSource<?> restSourceOf(OfflineManifest.Dataset dataset, String origin) {
    var binding = dataset.rest();
    if (binding.list() == null) {
      warnOnce(
          origin + ":" + dataset.name() + ":nolist",
          "Offline dataset {} ({}): its rest binding names no list source: ignored",
          dataset.name(),
          origin);
      return null;
    }
    for (var source : binding.sourceNames()) {
      if (io.mateu.core.application.runaction.RestSourceCalls.entry(source).isEmpty()) {
        warnOnce(
            origin + ":" + dataset.name() + ":" + source,
            "Offline dataset {} ({}): the REST source {} is not in the catalogue (sources.yaml):"
                + " ignored",
            dataset.name(),
            origin,
            source);
        return null;
      }
    }
    return new RestSourceSyncSource(dataset.name(), binding, dataset.key(), dataset.maxRecords());
  }

  // ------------------------------------------------------------------ coverage

  /**
   * One WARN per {@code @Lookup} field of an offline screen's record that no dataset answers
   * locally (offline, that select would be empty).
   */
  private static void checkCoverage(Resolved resolved) {
    for (var route : resolved.routes()) {
      var dataset = resolved.datasets().get(route.dataset());
      if (dataset == null || dataset.type() == null) {
        continue;
      }
      for (var entry : lookups(dataset.type(), resolved).entrySet()) {
        if (entry.getValue() == null
            && WARNED.add("lookup:" + route.route() + ":" + entry.getKey())) {
          log.warn(
              "Offline screen {}: the options of {} (a lookup or a REST options source) come from"
                  + " no offline dataset, so they are empty without connection. Declare their data as"
                  + " a DOWN dataset that covers the lookup (or is named like the source).",
              route.route(),
              entry.getKey());
        }
      }
    }
  }

  /**
   * Each field of {@code type} whose options come from elsewhere → the dataset answering it on the
   * device, or null: a {@code @Lookup} (covered by a pulled dataset that {@code covers} its search
   * class or the field's type, or whose record type is the field's type) and a
   * {@code @RestOptions(source = X)} (covered by the pulled dataset named X). Options an {@code
   * OptionsSupplier} or an enum gives are rendered into the screen's templates, so they need none.
   */
  public static Map<String, String> lookups(Class<?> type, Resolved resolved) {
    var out = new LinkedHashMap<String, String>();
    for (Field field : getAllFields(type)) {
      var lookup = MetaAnnotations.find(field, Lookup.class);
      var rest = MetaAnnotations.find(field, io.mateu.uidl.annotations.RestOptions.class);
      if (lookup == null && rest == null) {
        continue;
      }
      String covering = null;
      for (var dataset : resolved.datasets().values()) {
        if (!dataset.pulls()) {
          continue;
        }
        var covers = dataset.definition().covers();
        if (lookup != null
            && (covers.contains(lookup.search())
                || covers.contains(field.getType())
                || (dataset.type() != null && dataset.type() == field.getType()))) {
          covering = dataset.name();
          break;
        }
        if (lookup == null && rest != null && dataset.name().equals(rest.source())) {
          covering = dataset.name();
          break;
        }
      }
      out.put(field.getName(), covering);
    }
    return out;
  }

  // ------------------------------------------------------------------ YAML

  /** A {@code type: Offline} file as a manifest; null (and one WARN) when unreadable. */
  static OfflineManifest read(String path) {
    try {
      var root = SpecsIndex.treeOf(classLoader(), path);
      if (root == null) {
        return null;
      }
      return manifestOf(root);
    } catch (Exception e) {
      warnOnce("yaml:" + path, "Failed to read {}: {}", path, e.getMessage());
      return null;
    }
  }

  /** The manifest a parsed {@code type: Offline} document describes (keys = record components). */
  static OfflineManifest manifestOf(JsonNode root) {
    var builder = OfflineManifest.builder().mount(text(root, "mount", ""));
    for (var node : list(root, "datasets")) {
      builder.dataset(
          new OfflineManifest.Dataset(
              text(node, "name", null),
              enumOf(SyncDirection.class, text(node, "direction", null)),
              text(node, "source", null),
              text(node, "key", ""),
              enumOf(ConflictPolicy.class, text(node, "conflicts", null)),
              text(node, "keepFor", ""),
              node.path("refuseStale").asBoolean(false),
              node.path("keepAfterPush").asBoolean(false),
              node.path("wipeOnSignOut").asBoolean(false),
              node.path("maxRecords").asInt(0),
              strings(node, "fileFields"),
              enumOf(Preload.class, text(node, "preload", null)),
              strings(node, "covers"),
              restOf(node.get("rest"))));
    }
    for (var node : list(root, "screens")) {
      builder.screen(text(node, "route", null), text(node, "dataset", null));
    }
    return builder.build();
  }

  /** The {@code rest:} node of a dataset, or null. */
  static io.mateu.uidl.offline.RestBinding restOf(JsonNode node) {
    if (node == null || !node.isObject()) {
      return null;
    }
    return new io.mateu.uidl.offline.RestBinding(
        text(node, "list", null),
        text(node, "record", null),
        text(node, "create", null),
        text(node, "update", null),
        text(node, "delete", null),
        strings(node, "searchable"));
  }

  private static List<JsonNode> list(JsonNode node, String key) {
    var out = new ArrayList<JsonNode>();
    var value = node.get(key);
    if (value != null && value.isArray()) {
      value.forEach(out::add);
    }
    return out;
  }

  private static List<String> strings(JsonNode node, String key) {
    var out = new ArrayList<String>();
    var value = node.get(key);
    if (value != null && value.isArray()) {
      value.forEach(v -> out.add(v.asText()));
    } else if (value != null && value.isTextual()) {
      out.add(value.asText());
    }
    return out;
  }

  private static String text(JsonNode node, String key, String fallback) {
    var value = node.get(key);
    return value == null || value.isNull() ? fallback : value.asText();
  }

  /**
   * An enum constant by its wire spelling ({@code wifiOnly}, {@code serverWins}, {@code down}) or
   * its Java name ({@code WIFI_ONLY}): letters compared without case or underscores.
   */
  static <E extends Enum<E>> E enumOf(Class<E> type, String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    var wanted = value.replace("_", "").replace("-", "").toLowerCase();
    for (var constant : type.getEnumConstants()) {
      if (constant.name().replace("_", "").toLowerCase().equals(wanted)) {
        return constant;
      }
    }
    return null;
  }

  /**
   * The wire spelling of an enum constant: lower camel case ({@code WIFI_ONLY} → {@code wifiOnly}).
   */
  public static String wire(Enum<?> constant) {
    if (constant == null) {
      return null;
    }
    var parts = constant.name().toLowerCase().split("_");
    var out = new StringBuilder(parts[0]);
    for (int i = 1; i < parts.length; i++) {
      out.append(Character.toUpperCase(parts[i].charAt(0))).append(parts[i].substring(1));
    }
    return out.toString();
  }

  private static String decapitalise(String name) {
    return name.isEmpty() ? name : Character.toLowerCase(name.charAt(0)) + name.substring(1);
  }

  private static void warnOnce(String key, String message, Object... args) {
    if (WARNED.add(key)) {
      log.warn(message, args);
    }
  }

  static ClassLoader classLoader() {
    var context = Thread.currentThread().getContextClassLoader();
    return io.mateu.core.infra.dev.DevSpecs.classLoader(
        context != null ? context : OfflineManifests.class.getClassLoader());
  }

  /** Forgets the cache and the one-time warnings (tests). */
  static void reset() {
    CACHE.clear();
    WARNED.clear();
  }
}
