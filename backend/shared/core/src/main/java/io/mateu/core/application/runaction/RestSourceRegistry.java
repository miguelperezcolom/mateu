package io.mateu.core.application.runaction;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.application.export.RouteRegistrations;
import io.mateu.uidl.annotations.RestSource;
import io.mateu.uidl.annotations.RestSources;
import io.mateu.uidl.data.RestDataSource;
import io.mateu.uidl.data.RestSourceCatalog;
import io.mateu.uidl.data.RestSourceEntry;
import io.mateu.uidl.data.RestSourceProvenance;
import io.mateu.uidl.di.MateuBeanProvider;
import io.mateu.uidl.interfaces.RestSourceCatalogSupplier;
import jakarta.inject.Named;
import jakarta.inject.Singleton;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;

/**
 * The app's catalogue of named REST sources — every endpoint its screens consume, declared once so
 * no surface has to repeat a URL.
 *
 * <p>Two producers feed one catalogue, exactly like {@link RouteRegistry}. The <b>derived</b> half
 * is {@code @RestSource} annotations on the registered routed classes plus whatever {@link
 * RestSourceCatalogSupplier} beans contribute at runtime; the <b>authored</b> half is a {@code
 * specs/ui/sources.yaml}, merged on top. <b>Authored wins</b> — explicit beats derived, the same
 * precedence the route registry and the layout inference use.
 *
 * <p>Unlike routes, source names are NOT relative to a mount: a name is global, because a source is
 * an endpoint rather than a screen and two mounts consuming the same endpoint should say so with
 * the same name. So there is one conventional file rather than one per mount.
 *
 * <p>Never fails: a broken file or an unloadable class logs and yields fewer entries, not an
 * outage. A surface referencing a name the catalogue does not carry is left as declared, which the
 * consumer reports — a missing entry must not take the screen down.
 */
@Slf4j
@Named
@Singleton
public class RestSourceRegistry implements io.mateu.core.infra.dev.SpecsCache {

  /**
   * Guards the one-time load. A lock, not a monitor: the load reads the classpath and logs, and on
   * JDK 21 a virtual thread blocked on a monitor pins its carrier — enough concurrent first
   * requests pinned every carrier while the loader waited for a lock handed to an unmounted virtual
   * thread (Micronaut runs handlers on virtual threads), and the server deadlocked.
   */
  private final java.util.concurrent.locks.ReentrantLock loadLock =
      new java.util.concurrent.locks.ReentrantLock();

  /** The conventional authored catalogue. */
  static final String CONVENTIONAL_SOURCES = "specs/ui/sources.yaml";

  private final ObjectMapper yaml = SpecsYaml.mapper();

  private volatile RestSourceCatalog catalog;

  public RestSourceRegistry() {
    io.mateu.core.infra.dev.DevSpecs.register(this);
  }

  /** Dev mode: a spec changed — the catalogue is read again on next use. */
  @Override
  public void invalidateSpecs() {
    catalog = null;
  }

  /** The merged catalogue (authored over derived), loaded once. */
  public RestSourceCatalog catalog() {
    var loaded = catalog;
    if (loaded == null) {
      loadLock.lock();
      try {
        loaded = catalog;
        if (loaded == null) {
          loaded = load(classLoader());
          catalog = loaded;
        }
      } finally {
        loadLock.unlock();
      }
    }
    return loaded;
  }

  /** The entry a surface references, or empty when the catalogue does not name it. */
  public Optional<RestSourceEntry> get(String name) {
    return catalog().get(name);
  }

  RestSourceCatalog load(ClassLoader classLoader) {
    var derived = derivedFrom(classLoader);
    var authored = authoredFrom(classLoader);
    // The active deployment environment (mateu.environment / MATEU_ENVIRONMENT) re-points named
    // sources on top of everything — so the wire, the proxy and the bundle manifest all see it.
    var merged = Environments.overlayActive(authored.mergedOver(derived), classLoader);
    if (!merged.hasNoSources()) {
      log.info(
          "REST source catalogue: {} source(s) ({} derived, {} authored) — {} to implement, {}"
              + " already served elsewhere",
          merged.sources().size(),
          derived.sources().size(),
          authored.sources().size(),
          merged.toImplement().size(),
          merged.consumed().size());
    }
    return merged;
  }

  /**
   * The derived half: {@code @RestSource} on every registered routed class, then whatever {@link
   * RestSourceCatalogSupplier} beans add. The beans go last so a catalogue built from configuration
   * can override a compiled-in default of the same name without an authored file.
   */
  RestSourceCatalog derivedFrom(ClassLoader classLoader) {
    var cl = classLoader == null ? RestSourceRegistry.class.getClassLoader() : classLoader;
    var byName = new LinkedHashMap<String, RestSourceEntry>();
    // Every registered class, the ROOT one (@UI("")) included: the app shell is where an app-wide
    // catalogue is naturally declared, and reading the routes instead of the classes skipped it.
    for (var className : RouteRegistrations.classes(cl)) {
      Class<?> viewClass;
      try {
        viewClass = Class.forName(className, false, cl);
      } catch (Throwable t) {
        // A class we cannot load contributes nothing; route resolution reports the same problem
        // already, so failing here would just be a second, noisier voice.
        log.debug("REST source catalogue: skipping {} ({})", className, t.toString());
        continue;
      }
      for (var declared : declarationsOn(viewClass)) {
        var entry = entryOf(declared);
        if (entry != null) {
          byName.put(entry.name(), entry);
        }
      }
    }
    for (var entry : fromSupplierBeans()) {
      byName.put(entry.name(), entry);
    }
    return new RestSourceCatalog(List.copyOf(byName.values()));
  }

  /**
   * The {@code @RestSource} declarations on a class: the repeated ones, plus any carried by a
   * meta-annotation so a composed annotation can bundle a source the way the rest of the
   * framework's annotations compose.
   */
  private static List<RestSource> declarationsOn(Class<?> viewClass) {
    var found = new ArrayList<RestSource>();
    found.addAll(List.of(viewClass.getAnnotationsByType(RestSource.class)));
    for (var annotation : viewClass.getAnnotations()) {
      var type = annotation.annotationType();
      if (type.getName().startsWith("java.lang.annotation")) {
        continue;
      }
      found.addAll(List.of(type.getAnnotationsByType(RestSource.class)));
      var container = type.getAnnotation(RestSources.class);
      if (container != null) {
        found.addAll(List.of(container.value()));
      }
    }
    return found;
  }

  private List<RestSourceEntry> fromSupplierBeans() {
    try {
      var beans = MateuBeanProvider.getBeans(RestSourceCatalogSupplier.class);
      if (beans == null) {
        return List.of();
      }
      var entries = new ArrayList<RestSourceEntry>();
      for (var bean : beans) {
        var contributed = bean.restSources();
        if (contributed != null) {
          contributed.stream().filter(e -> e != null && !e.name().isBlank()).forEach(entries::add);
        }
      }
      return entries;
    } catch (Throwable t) {
      // No bean provider yet (build-time export, a bare unit test) — the annotated half stands on
      // its own, so this is not worth failing over.
      log.debug("REST source catalogue: no supplier beans available ({})", t.toString());
      return List.of();
    }
  }

  /** One {@code @RestSource} as a catalogue entry. */
  static RestSourceEntry entryOf(RestSource declared) {
    if (declared == null || declared.name() == null || declared.name().isBlank()) {
      return null;
    }
    var source =
        RestDataSource.builder()
            .url(declared.url())
            .method(declared.method())
            .headers(parseHeaders(declared.headers()))
            .body(declared.body())
            .itemsPath(declared.itemsPath())
            .valuePath(declared.valuePath())
            .labelPath(declared.labelPath())
            .proxy(declared.proxy())
            .build();
    return new RestSourceEntry(
        declared.name(),
        source,
        declared.provenance(),
        parseFields(declared.fields()),
        declared.totalPath(),
        declared.description());
  }

  /**
   * The authored half: {@code specs/ui/sources.yaml}, either a {@code sources:} envelope or a bare
   * list.
   */
  public RestSourceCatalog authoredFrom(ClassLoader classLoader) {
    var cl =
        io.mateu.core.infra.dev.DevSpecs.classLoader(
            classLoader == null ? RestSourceRegistry.class.getClassLoader() : classLoader);
    // the conventional sources.yaml AND every other file under specs/ui declaring `type: Sources`,
    // like the other authored kinds (Actions, Types, Translations…) — only sources.yaml was read
    var files = SpecsIndex.filesOfType(cl, SOURCES_TYPE, CONVENTIONAL_SOURCES);
    var byName = new java.util.LinkedHashMap<String, RestSourceEntry>();
    var fileOf = new java.util.HashMap<String, String>();
    for (var file : files) {
      for (var entry : read(cl, file)) {
        var previous = fileOf.putIfAbsent(entry.name(), file);
        if (previous != null) {
          // a source is an ENDPOINT named globally: two files naming the same one is a mistake
          // that "last wins" would hide (which file wins depends on classpath order)
          var message =
              "REST source '"
                  + entry.name()
                  + "' is declared twice: in "
                  + previous
                  + " and in "
                  + file
                  + ". Source names are global — rename one or remove the duplicate.";
          log.error(message);
          throw new IllegalStateException(message);
        }
        byName.put(entry.name(), entry);
      }
    }
    return new RestSourceCatalog(List.copyOf(byName.values()));
  }

  /** The {@code type:} of an authored source catalogue file. */
  static final String SOURCES_TYPE = "Sources";

  /** One catalogue file's entries ({@code sources:} envelope or a bare list); none on failure. */
  private List<RestSourceEntry> read(ClassLoader cl, String path) {
    try {
      var root = SpecsIndex.treeOf(cl, path);
      if (root == null) {
        return List.of();
      }
      var node = root.has("sources") ? root.get("sources") : root;
      if (!node.isArray()) {
        return List.of();
      }
      var entries = new ArrayList<RestSourceEntry>();
      for (var element : node) {
        var entry = entryOf(element);
        if (entry != null) {
          entries.add(entry);
        }
      }
      return entries;
    } catch (Exception e) {
      log.warn("Failed to read {}: {}", path, e.getMessage());
      return List.of();
    }
  }

  /**
   * One authored YAML entry as a catalogue entry.
   *
   * <p>The keys ARE the record's components — {@code name}, {@code source}, {@code provenance},
   * {@code fields}, {@code totalPath}, {@code description} — with the request nested under {@code
   * source}, exactly like a route file's keys are {@code RouteEntry}'s. That is what keeps the
   * GENERATED {@code sources-schema.json} an honest description of what this reads: a flat spelling
   * would be sugar the schema does not describe, so an editor would flag a valid file.
   */
  private RestSourceEntry entryOf(JsonNode node) {
    var name = text(node, "name");
    if (name.isBlank()) {
      log.warn("Ignoring a REST source with no name in {}", CONVENTIONAL_SOURCES);
      return null;
    }
    var sampleFile = text(node, "sampleFile");
    return new RestSourceEntry(
        name,
        sourceOf(node.get("source")),
        provenanceOf(node),
        mapOf(node, "fields"),
        text(node, "totalPath"),
        text(node, "description"),
        node.hasNonNull("sample") ? plain(node.get("sample")) : sampleFromFile(name, sampleFile),
        sampleFile,
        stepUpOf(node.get("stepUp")));
  }

  /**
   * A {@code sampleFile:} (JSON or YAML, relative to {@code specs/ui}) as plain data, or null when
   * none is declared or it cannot be read — a missing sample is WARNed about and the source simply
   * has none, it never takes the catalogue down.
   */
  private Object sampleFromFile(String sourceName, String sampleFile) {
    if (sampleFile == null || sampleFile.isBlank()) {
      return null;
    }
    var path = "specs/ui/" + sampleFile.replaceFirst("^/+", "").replaceFirst("^specs/ui/", "");
    // dev mode: the sample file is read from the sources, so editing it reloads like sources.yaml
    try (InputStream is =
        io.mateu.core.infra.dev.DevSpecs.classLoader(classLoader()).getResourceAsStream(path)) {
      if (is == null) {
        log.warn("REST source '{}': sampleFile {} not found", sourceName, path);
        return null;
      }
      return plain(yaml.readTree(is)); // YAML is a superset of JSON: one reader for both
    } catch (Exception e) {
      log.warn(
          "REST source '{}': could not read sampleFile {}: {}", sourceName, path, e.getMessage());
      return null;
    }
  }

  private static final ObjectMapper PLAIN = new ObjectMapper();

  /** A JSON tree as plain maps/lists/scalars — what the wire and the manifest carry. */
  static Object plain(JsonNode node) {
    return node == null || node.isNull() ? null : PLAIN.convertValue(node, Object.class);
  }

  /** The nested {@code source:} object as a descriptor. */
  private static RestDataSource sourceOf(JsonNode node) {
    if (node == null || !node.isObject()) {
      return RestDataSource.builder().build();
    }
    return RestDataSource.builder()
        .ref(text(node, "ref"))
        .url(text(node, "url"))
        .method(node.hasNonNull("method") ? node.get("method").asText() : "GET")
        .headers(mapOf(node, "headers"))
        .body(text(node, "body"))
        .itemsPath(text(node, "itemsPath"))
        .valuePath(node.hasNonNull("valuePath") ? node.get("valuePath").asText() : "value")
        .labelPath(node.hasNonNull("labelPath") ? node.get("labelPath").asText() : "label")
        .proxy(node.hasNonNull("proxy") && node.get("proxy").asBoolean())
        .sample(node.hasNonNull("sample") ? plain(node.get("sample")) : null)
        .build();
  }

  /** {@code stepUp: {maxAge, method}} ({@code stepUp: true} = the defaults); null when absent. */
  private static io.mateu.uidl.data.StepUpPolicy stepUpOf(JsonNode node) {
    if (node == null || node.isNull() || (node.isBoolean() && !node.asBoolean())) {
      return null;
    }
    if (node.isObject()) {
      return new io.mateu.uidl.data.StepUpPolicy(text(node, "maxAge"), text(node, "method"));
    }
    return new io.mateu.uidl.data.StepUpPolicy(null, null);
  }

  private RestSourceProvenance provenanceOf(JsonNode node) {
    var declared = text(node, "provenance");
    if (declared.isBlank()) {
      return RestSourceProvenance.auto;
    }
    try {
      return RestSourceProvenance.valueOf(declared.trim());
    } catch (IllegalArgumentException e) {
      log.warn(
          "Unknown provenance '{}' in {} — inferring it from the url instead",
          declared,
          CONVENTIONAL_SOURCES);
      return RestSourceProvenance.auto;
    }
  }

  /** A YAML object of string values as a map; empty when absent or not an object. */
  private static Map<String, String> mapOf(JsonNode node, String field) {
    var map = new LinkedHashMap<String, String>();
    if (node != null && node.hasNonNull(field) && node.get(field).isObject()) {
      node.get(field)
          .fields()
          .forEachRemaining(entry -> map.put(entry.getKey(), entry.getValue().asText()));
    }
    return map;
  }

  private static String text(JsonNode node, String field) {
    return node != null && node.hasNonNull(field) ? node.get(field).asText() : "";
  }

  /** {@code "Name: Value"} header declarations into a map. */
  static Map<String, String> parseHeaders(String[] headers) {
    var map = new LinkedHashMap<String, String>();
    if (headers == null) {
      return map;
    }
    for (var header : headers) {
      int separator = header == null ? -1 : header.indexOf(':');
      if (separator > 0) {
        map.put(header.substring(0, separator).trim(), header.substring(separator + 1).trim());
      }
    }
    return map;
  }

  /** {@code "name=dot.path"} field declarations into a map. */
  static Map<String, String> parseFields(String[] fields) {
    var map = new LinkedHashMap<String, String>();
    if (fields == null) {
      return map;
    }
    for (var field : fields) {
      int separator = field == null ? -1 : field.indexOf('=');
      if (separator > 0) {
        map.put(field.substring(0, separator).trim(), field.substring(separator + 1).trim());
      }
    }
    return map;
  }

  private static ClassLoader classLoader() {
    var contextClassLoader = Thread.currentThread().getContextClassLoader();
    return contextClassLoader == null
        ? RestSourceRegistry.class.getClassLoader()
        : contextClassLoader;
  }
}
