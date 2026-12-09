package io.mateu.maven.bundle;

import io.mateu.openapi.OpenApiUiCli;
import java.io.File;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import org.apache.maven.plugin.AbstractMojo;
import org.apache.maven.plugin.MojoExecutionException;
import org.apache.maven.plugin.MojoFailureException;
import org.apache.maven.plugins.annotations.Mojo;
import org.apache.maven.plugins.annotations.Parameter;

/**
 * OpenAPI 3.x → a Mateu UI, as specs/ui YAML:
 *
 * <pre>
 * mvn io.mateu:mateu-bundle-maven-plugin:ui-from-openapi -Dopenapi.spec=&lt;url-or-file&gt;
 *     [-Dopenapi.overrides=openapi-ui.yaml] [-Dopenapi.out=src/main/resources/specs/ui]
 *     [-Dopenapi.dryRun] [-Dopenapi.force]
 * </pre>
 *
 * <p>Writes one mount (its {@code type: UI} descriptor, routes, sources, app shell) and a listing,
 * record, edit and create page per collection, with {@code io.mateu:mateu-openapi} — the same
 * generator as {@code java -jar mateu-openapi.jar}. A file it did not write is never overwritten
 * unless {@code openapi.force}; running it again rewrites only what changed.
 */
@Mojo(name = "ui-from-openapi", requiresProject = false, threadSafe = true)
public class UiFromOpenApiMojo extends AbstractMojo {

  /** The OpenAPI document: an http(s) URL or a file (JSON or YAML). */
  @Parameter(property = "openapi.spec")
  String spec;

  /** The overrides (YAML, see openapi-overrides-schema.json in mateu-openapi). */
  @Parameter(property = "openapi.overrides")
  File overrides;

  /** Where the files go: a specs/ui folder (or a folder under it). */
  @Parameter(property = "openapi.out", defaultValue = "${basedir}/src/main/resources/specs/ui")
  File out;

  /** Report what would be written, write nothing. */
  @Parameter(property = "openapi.dryRun", defaultValue = "false")
  boolean dryRun;

  /** Overwrite files that were not generated (they are skipped otherwise). */
  @Parameter(property = "openapi.force", defaultValue = "false")
  boolean force;

  /** What the last run reported, one line per file and warning — for tests. */
  final List<String> report = new ArrayList<>();

  @Override
  public void execute() throws MojoExecutionException, MojoFailureException {
    if (spec == null || spec.isBlank()) {
      throw new MojoFailureException(
          "Say which OpenAPI document to read: -Dopenapi.spec=<its URL or file>.");
    }
    if (overrides != null && !overrides.isFile()) {
      throw new MojoFailureException("openapi.overrides: " + overrides + " does not exist");
    }
    report.clear();
    try {
      var document = OpenApiUiCli.read(spec);
      var overridesText = overrides == null ? null : Files.readString(overrides.toPath());
      report.addAll(
          OpenApiUiCli.write(
              document, overridesText, out.toPath().toAbsolutePath().normalize(), force, dryRun));
    } catch (IllegalArgumentException e) {
      throw new MojoFailureException(e.getMessage());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new MojoExecutionException("Interrupted reading " + spec, e);
    } catch (Exception e) {
      throw new MojoExecutionException(
          "Could not generate the UI from " + spec + ": " + e.getMessage(), e);
    }
    for (var line : report) {
      if (line.startsWith("warning")) getLog().warn(line.substring("warning".length()).strip());
      else getLog().info(line);
    }
  }
}
