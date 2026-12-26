package io.mateu.core.build;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * Every published jar of the backend is listed in {@code io.mateu:mateu-bom} — so an application
 * that imports the BOM never has to give a Mateu artifact a version of its own. A module added
 * without its BOM entry fails here instead of being discovered by a user.
 */
class MateuBomCompletenessTest {

  private static final Path BACKEND = Path.of("../..").toAbsolutePath().normalize();

  @Test
  void everyPublishedJarIsInTheBom() throws IOException {
    String bom = Files.readString(BACKEND.resolve("mateu-bom/pom.xml"));
    List<String> missing = new ArrayList<>();
    for (Path pom : publishedJarPoms()) {
      String artifactId = artifactIdOf(Files.readString(pom));
      if (!bom.contains("<artifactId>" + artifactId + "</artifactId>")) {
        missing.add(artifactId + " (" + BACKEND.relativize(pom) + ")");
      }
    }
    assertThat(missing).as("artifacts missing from mateu-bom").isEmpty();
  }

  @Test
  void everyPublishedJarCarriesTheMateuPrefix() throws IOException {
    List<String> offenders = new ArrayList<>();
    for (Path pom : publishedJarPoms()) {
      String artifactId = artifactIdOf(Files.readString(pom));
      if (!artifactId.startsWith("mateu-")) {
        offenders.add(artifactId + " (" + BACKEND.relativize(pom) + ")");
      }
    }
    assertThat(offenders).as("published artifacts without the mateu- prefix").isEmpty();
  }

  /** A checkout under a folder called src or target is as good as any other. */
  @Test
  void whereTheRepositoryIsDoesNotHideItsModules() {
    var backend = Path.of("home", "src", "target", "python", "mateu", "backend");

    assertThat(isOfAModule(backend, backend.resolve("shared/core/pom.xml"))).isTrue();
    assertThat(isOfAModule(backend, backend.resolve("shared/core/target/x/pom.xml"))).isFalse();
    assertThat(isOfAModule(backend, backend.resolve("starters/a/src/it/pom.xml"))).isFalse();
    assertThat(isOfAModule(backend, backend.resolve("dotnet/pom.xml"))).isFalse();
  }

  /** By the folders inside the backend: what the repository itself sits in says nothing. */
  private static boolean isOfAModule(Path backend, Path pom) {
    for (Path folder : backend.relativize(pom)) {
      if (List.of("target", "node_modules", "src", "dotnet", "python")
          .contains(folder.toString())) {
        return false;
      }
    }
    return true;
  }

  private static List<Path> publishedJarPoms() throws IOException {
    List<Path> poms = new ArrayList<>();
    try (Stream<Path> walk = Files.walk(BACKEND)) {
      for (Path pom :
          walk.filter(p -> p.getFileName().toString().equals("pom.xml"))
              .filter(p -> isOfAModule(BACKEND, p))
              .toList()) {
        String content = Files.readString(pom);
        String header = content.replaceAll("(?s)<parent>.*?</parent>", "");
        boolean aggregator = header.contains("<packaging>pom</packaging>");
        // A Maven plugin or an archetype is never a dependency, so it has no place in a BOM.
        boolean plugin =
            header.contains("<packaging>maven-plugin</packaging>")
                || header.contains("<packaging>maven-archetype</packaging>");
        boolean internal = content.contains("<maven.deploy.skip>true</maven.deploy.skip>");
        if (!aggregator && !plugin && !internal) {
          poms.add(pom);
        }
      }
    }
    assertThat(poms).as("the backend's module poms are found from the core module").isNotEmpty();
    return poms;
  }

  private static String artifactIdOf(String pom) {
    var header = pom.replaceAll("(?s)<parent>.*?</parent>", "");
    var matcher = Pattern.compile("<artifactId>(.*?)</artifactId>").matcher(header);
    return matcher.find() ? matcher.group(1) : "?";
  }
}
