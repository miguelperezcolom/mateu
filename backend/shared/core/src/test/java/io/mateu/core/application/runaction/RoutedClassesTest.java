package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * MVC and Micronaut register a RoutedClassProvider for each page, and WebFlux, Quarkus and Helidon
 * a RouteResolver. Code that asks for the first kind only doesn't see the pages of the other three.
 */
class RoutedClassesTest {

  /**
   * The one that asks and the resolver, that completes the list the container gives it; and,
   * outside this module, those that register the providers.
   */
  private static final Set<String> ALLOWED =
      Set.of(
          "RoutedClasses.java",
          "DefaultRoutedClassResolver.java",
          "RoutedClassIndex.java",
          "RoutedClassProvider.java",
          "QuarkusCDIProducer.java",
          "HelidonCDIProducer.java",
          "MateuTest.java",
          "BootContext.java",
          "BundleMojo.java",
          "UISourceFileGenerator.java");

  private static final Pattern COMMENT = Pattern.compile("(?s)/\\*.*?\\*/|//[^\\n]*");

  @Test
  void nobodyElseAsksForTheRoutedClassProviders() throws Exception {
    // the adapters too, not only this module
    var backend = Path.of("").toAbsolutePath().getParent().getParent();
    var main = Path.of("src", "main", "java").toString();
    try (var sources = Files.walk(backend)) {
      var read =
          sources
              .filter(file -> file.toString().endsWith(".java"))
              .filter(file -> file.toString().contains(main))
              .toList();
      assertThat(read.stream().map(Path::toString))
          .anyMatch(file -> file.contains("webflux-core"))
          .anyMatch(file -> file.contains("quarkus-core"))
          .anyMatch(file -> file.contains("helidon-mp-core"));

      assertThat(
              read.stream()
                  .filter(file -> !ALLOWED.contains(file.getFileName().toString()))
                  .filter(RoutedClassesTest::asks))
          .as("ask RoutedClasses.all() instead")
          .isEmpty();
    }
  }

  private static boolean asks(Path file) {
    try {
      return COMMENT
          .matcher(Files.readString(file))
          .replaceAll("")
          .replaceAll("(?m)^import .*$", "")
          .contains("RoutedClassProvider");
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}
