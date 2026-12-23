package io.mateu.core.application.runaction;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.JarURLConnection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.jar.JarFile;
import lombok.extern.slf4j.Slf4j;

/**
 * Every {@code *.yaml}/{@code *.yml} file under {@code specs/ui/**} of one classloader, found by
 * ONE walk of the classpath and parsed ONCE.
 *
 * <p>The file kinds discovered by their {@code type:} header (mounts, route files, the project
 * descriptor, action catalogues, field types, translations, environments) used to walk the
 * classpath each on its own and re-read every file's header to find theirs — seven walks and seven
 * parses of every file to build the registries once. They all read this index instead.
 *
 * <p>The index is cached per classloader (weakly) and dropped, before anything else, whenever the
 * specs change in development mode ({@link io.mateu.core.infra.dev.DevSpecs#invalidateAll()}).
 * Outside development mode the classpath does not change, so one index lives as long as its
 * classloader.
 *
 * <p>{@link #tree(String)} answers a COPY of the parsed file, so a reader may modify what it gets
 * without affecting the next one. A file that does not parse keeps its failure, and {@link
 * #tree(String)} throws it again for each reader — each reports it in its own words, exactly as
 * when each parsed the file itself.
 */
@Slf4j
public final class SpecsIndex {

  static final String ROOT = "specs/ui";

  private static final ObjectMapper YAML = SpecsYaml.mapper();

  private static final Map<ClassLoader, SpecsIndex> BY_CLASSLOADER =
      Collections.synchronizedMap(new WeakHashMap<>());

  private static final AtomicInteger WALKS = new AtomicInteger();

  private static final AtomicInteger PARSES = new AtomicInteger();

  static {
    io.mateu.core.infra.dev.DevSpecs.registerIndex(SpecsIndex::invalidateAll);
  }

  /** One file: its parsed tree, or the failure reading it. */
  private record Entry(JsonNode tree, IOException failure) {}

  private final Map<String, Entry> files;

  private SpecsIndex(Map<String, Entry> files) {
    this.files = files;
  }

  /** The class loader a request's specs are read from: in development mode, their sources. */
  static ClassLoader classLoader() {
    var context = Thread.currentThread().getContextClassLoader();
    return io.mateu.core.infra.dev.DevSpecs.classLoader(
        context != null ? context : SpecsIndex.class.getClassLoader());
  }

  /** The index of {@code classLoader}'s {@code specs/ui/**}, built on first use. */
  public static SpecsIndex of(ClassLoader classLoader) {
    var cl = classLoader != null ? classLoader : SpecsIndex.class.getClassLoader();
    var cached = BY_CLASSLOADER.get(cl);
    if (cached != null) {
      return cached;
    }
    // built outside the lock (a walk reads jars); two racing builders produce equal indexes
    var built = build(cl);
    var raced = BY_CLASSLOADER.putIfAbsent(cl, built);
    return raced != null ? raced : built;
  }

  /** Drops every cached index: the next read walks the classpath again. */
  public static void invalidateAll() {
    BY_CLASSLOADER.clear();
  }

  /** Every spec file's resource path, in discovery order. */
  public Set<String> paths() {
    return Collections.unmodifiableSet(files.keySet());
  }

  /**
   * The {@code type:} a file declares, or {@code ""} when it declares none, is not a mapping, does
   * not parse or is not in the index.
   */
  public String type(String path) {
    var entry = files.get(path);
    if (entry == null || entry.tree() == null) {
      return "";
    }
    var root = entry.tree();
    return root.isObject() && root.hasNonNull("type") ? root.get("type").asText() : "";
  }

  /**
   * A copy of the file's parsed tree; {@code null} when the file is empty or not in the index.
   *
   * @throws IOException the failure parsing it, when it does not parse
   */
  public JsonNode tree(String path) throws IOException {
    var entry = files.get(path);
    if (entry == null) {
      return null;
    }
    if (entry.failure() != null) {
      throw entry.failure();
    }
    return entry.tree() == null ? null : entry.tree().deepCopy();
  }

  /**
   * The files of one kind, in the order their entries merge (a later file's entry replaces an
   * earlier one of the same id): the conventional file first when it exists — with or without a
   * {@code type:} header — then every other file declaring {@code type}, in discovery order.
   */
  public static Set<String> filesOfType(ClassLoader cl, String type, String conventionalPath) {
    var files = new LinkedHashSet<String>();
    if (conventionalPath != null && cl.getResource(conventionalPath) != null) {
      files.add(conventionalPath);
    }
    var index = of(cl);
    for (var path : index.paths()) {
      if (!path.equals(conventionalPath) && type.equals(index.type(path))) {
        files.add(path);
      }
    }
    return files;
  }

  /**
   * A copy of the parsed spec file at {@code path}: from the index when the walk found it, else
   * read directly (a conventional file on a classpath the walk cannot list, such as a native
   * image's resources). {@code null} when there is no such file.
   *
   * @throws IOException the failure parsing it
   */
  public static JsonNode treeOf(ClassLoader cl, String path) throws IOException {
    var index = of(cl);
    if (index.files.containsKey(path)) {
      return index.tree(path);
    }
    try (InputStream is = cl.getResourceAsStream(path)) {
      return is == null ? null : YAML.readTree(is);
    }
  }

  /** How many times the classpath was walked for {@code specs/ui} (diagnostics and tests). */
  static int walks() {
    return WALKS.get();
  }

  /** How many spec files were parsed (diagnostics and tests). */
  static int parses() {
    return PARSES.get();
  }

  private static SpecsIndex build(ClassLoader cl) {
    var files = new LinkedHashMap<String, Entry>();
    for (var path : scan(cl)) {
      files.put(path, read(cl, path));
    }
    warnOfIgnored(files);
    return new SpecsIndex(Collections.unmodifiableMap(files));
  }

  /**
   * A page is looked for in the {@code .yaml} file of its route's name: one called {@code .yml} is
   * not read, and neither are the rules in it. The files a kind is read by ({@code type: Routes}),
   * the partials and the ones another file names are read with either ending.
   */
  private static void warnOfIgnored(Map<String, Entry> files) {
    var named = new java.util.HashSet<String>();
    files
        .values()
        .forEach(
            entry -> {
              if (entry.tree() != null) {
                namedIn(entry.tree(), named);
              }
            });
    files.forEach(
        (path, entry) -> {
          if (!path.endsWith(".yml")
              || path.startsWith(ROOT + "/partials/")
              || (entry.tree() != null && entry.tree().hasNonNull("type"))
              || named.contains(path.substring(ROOT.length() + 1))
              || named.contains("/" + path)) {
            return;
          }
          log.warn(
              "{} is not read, so the page and the rules in it do not count: page files end in"
                  + " .yaml. Rename it to {}.yaml",
              path,
              path.substring(0, path.length() - ".yml".length()));
        });
  }

  private static void namedIn(JsonNode node, Set<String> out) {
    if (node.isTextual() && node.asText().endsWith(".yml")) {
      out.add(node.asText().trim());
    }
    node.forEach(child -> namedIn(child, out));
  }

  private static Entry read(ClassLoader cl, String path) {
    if (path.endsWith("/")) {
      return new Entry(null, new IOException("the process may not list it"));
    }
    PARSES.incrementAndGet();
    try (InputStream is = cl.getResourceAsStream(path)) {
      if (is == null) {
        return new Entry(null, new IOException("the process may not read it"));
      }
      return new Entry(YAML.readTree(is), null);
    } catch (IOException e) {
      return new Entry(null, e);
    } catch (RuntimeException e) {
      return new Entry(null, new IOException(e.getMessage(), e));
    }
  }

  /** Every {@code *.yaml}/{@code *.yml} resource path under {@code specs/ui/} (recursive). */
  static Set<String> scan(ClassLoader cl) {
    WALKS.incrementAndGet();
    var paths = new LinkedHashSet<String>();
    try {
      var urls = cl.getResources(ROOT);
      while (urls.hasMoreElements()) {
        var url = urls.nextElement();
        switch (url.getProtocol()) {
          case "file" -> scanDir(new File(url.toURI()), ROOT, paths);
          case "jar" -> scanJar(url, paths);
          // a GraalVM native image: resources live in the image, under the `resource:` scheme
          case "resource" -> scanNativeImage(paths);
          default -> {}
        }
      }
    } catch (Exception e) {
      log.warn("Failed to scan {} for mounts: {}", ROOT, e.getMessage());
    }
    return paths;
  }

  private static void scanDir(File dir, String resourcePrefix, Set<String> out) {
    var children = dir.listFiles();
    if (children == null) {
      out.add(resourcePrefix + "/"); // what it holds cannot be known: said when it is read
      return;
    }
    for (var child : children) {
      var childPath = resourcePrefix + "/" + child.getName();
      if (child.isDirectory()) {
        scanDir(child, childPath, out);
      } else if (isYaml(child.getName())) {
        out.add(childPath);
      }
    }
  }

  private static void scanJar(java.net.URL url, Set<String> out) throws Exception {
    var connection = (JarURLConnection) url.openConnection();
    // our own JarFile, not the one the JVM caches for every jar: URL of this file — closing the
    // shared one makes a reader in flight (a classloader, another request) fail "zip file closed"
    connection.setUseCaches(false);
    try (JarFile jar = connection.getJarFile()) {
      var prefix = ROOT + "/";
      jar.stream()
          .map(java.util.jar.JarEntry::getName)
          .filter(name -> name.startsWith(prefix) && isYaml(name))
          .forEach(out::add);
    }
  }

  /**
   * A native image serves its resources through the {@code resource:} file system GraalVM provides
   * (only the ones included in the image: the native support of each adapter includes {@code
   * specs/**}). Walked like a directory; without it no {@code type: UI} file was found and a
   * YAML-defined app had no mount in native.
   */
  private static void scanNativeImage(Set<String> out) throws Exception {
    var uri = java.net.URI.create("resource:/");
    java.nio.file.FileSystem fs;
    try {
      fs = java.nio.file.FileSystems.newFileSystem(uri, java.util.Map.of());
    } catch (java.nio.file.FileSystemAlreadyExistsException e) {
      fs = java.nio.file.FileSystems.getFileSystem(uri);
    }
    var root = fs.getPath(ROOT);
    if (!java.nio.file.Files.isDirectory(root)) {
      return;
    }
    try (var walk = java.nio.file.Files.walk(root)) {
      walk.filter(java.nio.file.Files::isRegularFile)
          .map(path -> path.toString().replaceFirst("^/", ""))
          .filter(SpecsIndex::isYaml)
          .forEach(out::add);
    }
  }

  private static boolean isYaml(String name) {
    return name.endsWith(".yaml") || name.endsWith(".yml");
  }
}
