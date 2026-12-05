package io.mateu.maven.bundle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Files;
import java.nio.file.Path;
import org.apache.maven.plugin.MojoFailureException;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** {@code mateu-bundle:ui-from-openapi}: the generator (pinned in mateu-openapi) behind a goal. */
public class UiFromOpenApiMojoTest {

  static final Path CLINIC = Path.of("../shared/openapi/src/test/resources/openapi/clinic.yaml");

  @Rule public TemporaryFolder tmp = new TemporaryFolder();

  private UiFromOpenApiMojo mojo(Path out) {
    var m = new UiFromOpenApiMojo();
    m.spec = CLINIC.toAbsolutePath().toString();
    m.out = out.toFile();
    return m;
  }

  @Test
  public void writesTheMountAndItsPagesAndRewritesNothingUnchanged() throws Exception {
    var out = tmp.newFolder("specs", "ui").toPath();
    var m = mojo(out);
    m.execute();
    assertThat(out.resolve("pet-clinic.ui.yaml")).exists();
    assertThat(out.resolve("owners-pets.yaml")).exists();
    assertThat(m.report).anyMatch(l -> l.startsWith("warning") && l.contains("cursor paging"));
    m.execute();
    assertThat(m.report).noneMatch(l -> l.startsWith("written"));
  }

  @Test
  public void keepsAFileItDidNotWriteAndADryRunWritesNothing() throws Exception {
    var out = tmp.newFolder("ui").toPath();
    Files.writeString(out.resolve("owners.yaml"), "type: Listing\ntitle: mine\n");
    var m = mojo(out);
    m.execute();
    assertThat(Files.readString(out.resolve("owners.yaml"))).contains("title: mine");
    var dry = mojo(out.resolve("dry"));
    dry.dryRun = true;
    dry.execute();
    assertThat(out.resolve("dry")).doesNotExist();
  }

  @Test
  public void refusesWithAReason() throws Exception {
    var m = new UiFromOpenApiMojo();
    m.out = tmp.newFolder("x");
    assertThatThrownBy(m::execute)
        .isInstanceOf(MojoFailureException.class)
        .hasMessageContaining("-Dopenapi.spec");
    var bad = tmp.newFile("swagger.yaml").toPath();
    Files.writeString(bad, "swagger: '2.0'\npaths: {}\n");
    m.spec = bad.toString();
    assertThatThrownBy(m::execute)
        .isInstanceOf(MojoFailureException.class)
        .hasMessageContaining("Swagger 2.0");
  }
}
