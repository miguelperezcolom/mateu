package com.example.roles;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.mateu.dtos.RunActionRqDto;
import io.mateu.test.Identity;
import io.mateu.test.MateuTest;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The role example of the sign-in guide ({@code deploy/sign-in.mdx}): a caller without the role
 * neither opens the page nor runs its button, by its address or by its type.
 */
class GuideRoleTest {

  @Test
  void onlyAnAdministratorOpensThePageOrRunsItsButton() {
    try (var mateu = MateuTest.builder().ui(AdminPanel.class).start()) {
      for (var action : List.of("", "purge")) {
        for (var request :
            List.of(
                request("/admin-panel", null, action),
                request("", AdminPanel.class.getName(), action))) {
          for (var caller : List.of(Identity.anonymous(), Identity.withRoles("clerk"))) {
            var refused =
                assertThrows(Throwable.class, () -> mateu.exchange(request, caller)).toString();
            assertTrue(refused.contains("Forbidden"), refused);
          }
          assertFalse(mateu.exchange(request, Identity.withRoles("admin")).isEmpty());
        }
      }
    }
  }

  @Test
  void theExampleIsTheGuides() throws IOException {
    var guide = Files.readString(Path.of("../../../doc/src/content/docs/deploy/sign-in.mdx"));
    for (var file : List.of("AdminPage.java", "AdminPanel.java")) {
      var from = guide.indexOf('\n', guide.indexOf("title=\"" + file + "\""));
      var source = Files.readString(Path.of("src/test/java/com/example/roles", file));
      assertEquals(
          squeezed(guide.substring(from, guide.indexOf("```", from))),
          squeezed(source.replaceAll("(?m)^(package|import) .*$", "")));
    }
  }

  private static String squeezed(String text) {
    return text.replaceAll("\\s+", "");
  }

  private static RunActionRqDto request(String route, String type, String action) {
    return RunActionRqDto.builder().route(route).serverSideType(type).actionId(action).build();
  }
}
