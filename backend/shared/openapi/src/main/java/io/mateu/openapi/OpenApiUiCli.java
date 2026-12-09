package io.mateu.openapi;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * {@code java -jar mateu-openapi.jar <openapi url or file> [--overrides file] [--out dir] [--force]
 * [--dry-run]}: writes the generated files into {@code --out} (default {@code
 * src/main/resources/specs/ui}). A file that is not generated (its first line is not {@link
 * OpenApiUi#HEADER}) is never overwritten unless {@code --force}.
 */
public final class OpenApiUiCli {

  private OpenApiUiCli() {}

  public static void main(String[] args) throws Exception {
    String input = null;
    Path overrides = null;
    Path out = Path.of("src/main/resources/specs/ui");
    boolean force = false;
    boolean dryRun = false;
    for (int i = 0; i < args.length; i++) {
      switch (args[i]) {
        case "--overrides" -> overrides = Path.of(args[++i]);
        case "--out" -> out = Path.of(args[++i]);
        case "--force" -> force = true;
        case "--dry-run" -> dryRun = true;
        case "-h", "--help" -> {
          System.out.println(usage());
          return;
        }
        default -> input = args[i];
      }
    }
    if (input == null) {
      System.err.println(usage());
      System.exit(2);
    }
    var report =
        write(
            read(input),
            overrides == null ? null : Files.readString(overrides),
            out,
            force,
            dryRun);
    report.forEach(System.out::println);
  }

  static String usage() {
    return "Usage: java -jar mateu-openapi.jar <openapi url or file> [--overrides overrides.yaml]"
        + " [--out src/main/resources/specs/ui] [--force] [--dry-run]";
  }

  /** The document at a url (http/https) or on disk. */
  public static String read(String input) throws IOException, InterruptedException {
    if (input.startsWith("http://") || input.startsWith("https://")) {
      var client =
          HttpClient.newBuilder()
              .connectTimeout(Duration.ofSeconds(20))
              .followRedirects(HttpClient.Redirect.NORMAL)
              .build();
      var response =
          client.send(
              HttpRequest.newBuilder(URI.create(input))
                  .timeout(Duration.ofSeconds(60))
                  .header("Accept", "application/json, application/yaml;q=0.9, */*;q=0.5")
                  .GET()
                  .build(),
              HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() / 100 != 2) {
        throw new IOException(input + " answered HTTP " + response.statusCode());
      }
      return response.body();
    }
    return Files.readString(Path.of(input));
  }

  /** Generates and writes; answers one line per file (written, unchanged, skipped) and warning. */
  public static List<String> write(
      String openApi, String overrides, Path out, boolean force, boolean dryRun)
      throws IOException {
    var result = OpenApiUi.generate(openApi, overrides);
    var report = new ArrayList<String>();
    for (var e : result.files().entrySet()) {
      var target = out.resolve(e.getKey()).normalize();
      if (!target.startsWith(out.normalize())) {
        throw new IOException("Refused to write outside " + out + ": " + e.getKey());
      }
      if (Files.exists(target)) {
        var current = Files.readString(target);
        if (current.equals(e.getValue())) {
          report.add("unchanged  " + e.getKey());
          continue;
        }
        if (!current.startsWith(OpenApiUi.HEADER) && !force) {
          report.add("skipped    " + e.getKey() + " (not generated: --force to overwrite it)");
          continue;
        }
      }
      if (!dryRun) {
        Files.createDirectories(target.getParent());
        Files.writeString(target, e.getValue());
      }
      report.add((dryRun ? "would write " : "written    ") + e.getKey());
    }
    result.warnings().forEach(w -> report.add("warning    " + w));
    return report;
  }
}
