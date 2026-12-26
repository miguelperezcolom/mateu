package io.mateu.core.application.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * What a user may see or change of a FIELD is asked of {@code FieldAccess}, with the object it is
 * in: it joins the annotations and what the YAML files say of its class. Whoever reads the
 * annotations by themselves leaves the files out.
 */
class AccessReadersTest {

  /** They do not decide on a field of an object: each says why. */
  private static final List<String> MAY =
      List.of(
          "io/mateu/core/domain/FieldAccess.java", // the rule
          "io/mateu/core/domain/Authorizer.java", // the annotation against the caller
          "io/mateu/core/application/security/ActionMethods.java", // methods, and page buttons
          "io/mateu/core/application/runaction/MenuRoutes.java", // menu entries, as they are drawn
          "io/mateu/core/application/security/WireTypePolicy.java", // a class as a whole
          "io/mateu/core/application/runaction/UntoldForms.java", // a class as a whole: a warning
          "io/mateu/core/infra/offline/OfflineDatasets.java", // a class as a whole
          // a device's search leaves out every one there is, whoever asks
          "io/mateu/core/infra/offline/OfflineActionRunner.java",
          "io/mateu/core/application/export/MateuBundleExporter.java", // no caller: a static file
          "io/mateu/core/application/export/StaticSafetyCheck.java", // no caller: a static file
          "io/mateu/core/domain/out/componentmapper/AppMenuBuilder.java", // menu entries
          "io/mateu/core/domain/out/componentmapper/MenuEntryMapper.java", // menu entries
          "io/mateu/core/domain/out/componentmapper/PageButtonsBuilder.java", // buttons
          // how it is drawn, not what is accepted
          "io/mateu/core/domain/out/componentmapper/EditableNow.java",
          "io/mateu/core/domain/out/componentmapper/PageFormBuilder.java",
          "io/mateu/core/domain/out/componentmapper/RowEditing.java",
          "io/mateu/core/domain/out/fragmentmapper/mappers/RuleMapper.java");

  private static final Pattern READS =
      Pattern.compile("\\b(EyesOnly|ReadOnlyUnless|DisabledUnless)\\.class\\b");

  /** The rule without the object: only for who has none. */
  private static final Pattern WITHOUT_THE_OBJECT =
      Pattern.compile(
          "FieldAccess\\s*\\.\\s*(mayRead|mayWrite|isShown)\\(\\s*\\w+,\\s*\\w+\\s*\\)");

  private static List<String> filesWith(Pattern pattern) throws Exception {
    var root = Path.of("src/main/java");
    var found = new TreeSet<String>();
    try (var files = Files.walk(root)) {
      for (var file : files.filter(f -> f.toString().endsWith(".java")).toList()) {
        if (pattern.matcher(Files.readString(file)).find()) {
          found.add(root.relativize(file).toString().replace('\\', '/'));
        }
      }
    }
    return List.copyOf(found);
  }

  @Test
  void nobodyElseReadsTheAnnotations() throws Exception {
    assertThat(filesWith(READS)).isNotEmpty().isSubsetOf(MAY);
  }

  @Test
  void theObjectIsSaid() throws Exception {
    // a value the page itself has from its seal is told from one its files lock by asking both ways
    assertThat(filesWith(WITHOUT_THE_OBJECT))
        .containsExactlyInAnyOrder(
            "io/mateu/core/infra/reflection/write/Hydrater.java",
            "io/mateu/core/infra/security/PageScope.java");
  }
}
