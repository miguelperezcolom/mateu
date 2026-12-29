package io.mateu.explorer.catalog;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The conformance cases of this checkout, as {@code scripts/contract-examples.mjs} writes them at
 * build time: the fixture of each server, the request and the reference answer.
 */
public final class ConformanceCases {

  /** The languages in the order of the Code tabs. A shared YAML case has its file names instead. */
  public static final Map<String, String> LANGUAGES = new LinkedHashMap<>();

  static {
    LANGUAGES.put("java", "Java");
    LANGUAGES.put("cs", "C#");
    LANGUAGES.put("ts", "TypeScript");
    LANGUAGES.put("py", "Python");
    LANGUAGES.put("rs", "Rust");
  }

  private static final Map<String, String> HIGHLIGHT =
      Map.of("java", "java", "cs", "csharp", "ts", "typescript", "py", "python", "rs", "rust");

  private static final String FOLDER = "/static/explorer/contracts/";
  private static final JsonMapper JSON = JsonMapper.builder().build();
  private static final Map<String, JsonNode> READ = new ConcurrentHashMap<>();

  private ConformanceCases() {}

  /** One case; {@code sources} are keys of {@link #LANGUAGES} or names of YAML files. */
  public record Case(String id, String description, List<String> sources) {

    public boolean sharedYaml() {
      return sources.stream().noneMatch(LANGUAGES::containsKey);
    }
  }

  /** A text of a case: where it comes from, and the language to colour it in. */
  public record Source(String label, String file, String language, String text) {}

  public static List<Case> all() {
    return read("index")
        .valueStream()
        .map(
            c ->
                new Case(
                    c.path("id").asString(),
                    c.path("description").asString(),
                    c.path("sources").valueStream().map(JsonNode::asString).toList()))
        .toList();
  }

  public static Optional<Case> find(String id) {
    return all().stream().filter(c -> c.id().equals(id)).findFirst();
  }

  /** A source of a case by its key, or its {@code request} or {@code expected} answer. */
  public static Optional<Source> source(String id, String key) {
    return find(id)
        .flatMap(
            found -> {
              var content = read(found.id());
              if (key.equals("request") || key.equals("expected")) {
                var json = content.path(key);
                return json.isContainer()
                    ? Optional.of(
                        new Source(
                            key.equals("request") ? "Request" : "Expected response",
                            "conformance/cases/" + id + "/" + key + ".json",
                            "json",
                            json.toPrettyString()))
                    : Optional.empty();
              }
              if (!found.sources().contains(key)) {
                return Optional.empty();
              }
              var source = content.path("tabs").path(key);
              return Optional.of(
                  new Source(
                      LANGUAGES.getOrDefault(key, key),
                      source.path("path").asString() + ":" + source.path("line").asString(),
                      HIGHLIGHT.getOrDefault(key, "yaml"),
                      source.path("text").asString()));
            });
  }

  private static JsonNode read(String name) {
    return READ.computeIfAbsent(
        name,
        n -> {
          try (var in = ConformanceCases.class.getResourceAsStream(FOLDER + n + ".json")) {
            return JSON.readTree(in);
          } catch (IOException e) {
            throw new UncheckedIOException(e);
          }
        });
  }
}
