package io.mateu.apptemplates.common.contract;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.dataformat.yaml.YAMLFactory;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

/**
 * An app template's backend contract ({@code app-template.yaml}) with its {@code include:}
 * fragments resolved: every resource and view the template's screens need. Format and HTTP binding:
 * design/app-templates.md §4.
 */
public record AppTemplateContract(
    String id,
    String title,
    String version,
    String basePath,
    List<String> roles,
    List<ResourceSpec> resources,
    List<ViewSpec> views) {

  public static final String API_VERSION = "mateu.io/app-template/v1alpha1";

  private static final ObjectMapper YAML =
      new ObjectMapper(new YAMLFactory())
          .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

  public AppTemplateContract {
    roles = roles == null ? List.of() : List.copyOf(roles);
    resources = List.copyOf(resources);
    views = List.copyOf(views);
  }

  public Optional<ResourceSpec> resource(String name) {
    return resources.stream().filter(r -> r.name().equals(name)).findFirst();
  }

  public ResourceSpec requireResource(String name) {
    return resource(name)
        .orElseThrow(() -> new IllegalArgumentException("The contract has no resource " + name));
  }

  public Optional<ViewSpec> view(String name) {
    return views.stream().filter(v -> v.name().equals(name)).findFirst();
  }

  /** Loads a contract from the file system, resolving {@code include:} relative to each file. */
  public static AppTemplateContract load(Path file) {
    return load(
        file.toUri(),
        uri -> {
          try {
            return Files.newInputStream(Path.of(uri));
          } catch (IOException e) {
            throw new UncheckedIOException(e);
          }
        });
  }

  /**
   * Loads a contract from the classpath ({@code location} like {@code contract/app-template.yaml}),
   * resolving {@code include:} relative to it.
   */
  public static AppTemplateContract fromClasspath(String location) {
    var base = URI.create("classpath:/" + location.replaceFirst("^/", ""));
    return load(
        base,
        uri -> {
          var path = uri.getPath().replaceFirst("^/", "");
          var in = Thread.currentThread().getContextClassLoader().getResourceAsStream(path);
          if (in == null) {
            throw new IllegalArgumentException("No contract file on the classpath: " + path);
          }
          return in;
        });
  }

  static AppTemplateContract load(URI file, Function<URI, InputStream> open) {
    var root = read(file, open);
    if (!API_VERSION.equals(root.path("apiVersion").asText())) {
      throw new IllegalArgumentException(
          file + ": apiVersion must be " + API_VERSION + ", was " + root.path("apiVersion"));
    }
    Map<String, ResourceSpec> resources = new LinkedHashMap<>();
    Map<String, ViewSpec> views = new LinkedHashMap<>();
    List<String> roles = new ArrayList<>();
    collect(file, root, open, resources, views, roles, new ArrayList<>());
    var backend = root.path("backend");
    return new AppTemplateContract(
        root.path("id").asText(),
        root.path("title").asText(null),
        root.path("version").asText(null),
        backend.path("basePath").asText("/api"),
        roles,
        List.copyOf(resources.values()),
        List.copyOf(views.values()));
  }

  private static void collect(
      URI file,
      JsonNode node,
      Function<URI, InputStream> open,
      Map<String, ResourceSpec> resources,
      Map<String, ViewSpec> views,
      List<String> roles,
      List<URI> seen) {
    if (seen.contains(file)) {
      throw new IllegalArgumentException("Include cycle at " + file);
    }
    seen.add(file);
    for (var include : node.path("include")) {
      var included = file.resolve(include.asText());
      collect(included, read(included, open), open, resources, views, roles, seen);
    }
    var backend = node.path("backend");
    for (var role : backend.path("roles")) {
      if (!roles.contains(role.asText())) {
        roles.add(role.asText());
      }
    }
    try {
      for (var r : backend.path("resources")) {
        var spec = YAML.treeToValue(r, ResourceSpec.class);
        if (resources.putIfAbsent(spec.name(), spec) != null) {
          throw new IllegalArgumentException(file + ": resource " + spec.name() + " declared twice");
        }
      }
      for (var v : backend.path("views")) {
        var spec = YAML.treeToValue(v, ViewSpec.class);
        if (views.putIfAbsent(spec.name(), spec) != null) {
          throw new IllegalArgumentException(file + ": view " + spec.name() + " declared twice");
        }
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static JsonNode read(URI file, Function<URI, InputStream> open) {
    try (var in = open.apply(file)) {
      return YAML.readTree(in);
    } catch (IOException e) {
      throw new UncheckedIOException("Cannot read " + file, e);
    }
  }
}
