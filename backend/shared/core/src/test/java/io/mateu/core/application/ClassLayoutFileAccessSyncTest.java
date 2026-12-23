package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.Message;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The layout file a view class names says who sees, changes or runs what, as a route's does. */
class ClassLayoutFileAccessSyncTest {

  @UI("/p-file")
  @UISpec("specs/ui/file.yaml")
  public static class FilePage {
    public String open = "OPENVAL";
    public String own = "HUSH-own";
    public String fixed = "server";

    @Button
    public Message act() {
      return new Message("ACTED");
    }

    @Button
    public Message tell() {
      return new Message("fixed=" + fixed + " own=" + own.replace("HUSH", "KEPT"));
    }
  }

  /** That they are there takes nothing from the class above them, and its file is theirs too. */
  public static class FilePageBelow extends FilePage {}

  public static class FilePageBeside extends FilePage {}

  @UI("/p-file-below")
  public static class RoutedFilePageBelow extends FilePage {}

  @UI("/p-host")
  public static class HostPage {
    public String name = "host";

    @Button
    public Object show() {
      return new FilePage();
    }

    @Button
    public Object drawer() {
      return Drawer.builder().headerTitle("File").content(new EmbeddedView(new FilePage())).build();
    }
  }

  static final String FILE =
      """
      layout:
        type: VerticalLayout
        content:
          - {type: FormField, id: open, dataType: string}
          - {type: Partial, ref: own}
          - {type: FormField, id: fixed, dataType: string, readOnlyUnless: {roles: [boss]}}
          - {type: Button, label: Act, actionId: act}
      actions:
        - {id: act, access: {roles: [boss]}}
      """;

  @TempDir Path dir;

  private String ask(String file, String role, Class<?> type, String route, String action) {
    io.mateu.core.application.runaction.PartialRegistry.instance().reset();
    SpecsDir.write(
        dir,
        Map.of(
            "file.yaml",
            file,
            "partials/own.yaml",
            "{type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}"));
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu =
              TestMateu.withUis(
                  FilePage.class,
                  FilePageBelow.class,
                  FilePageBeside.class,
                  RoutedFilePageBelow.class,
                  HostPage.class)) {
            var rq =
                RunActionRqDto.builder()
                    .route(route)
                    .consumedRoute("_empty")
                    .serverSideType(type == null ? "" : type.getName())
                    .actionId(action)
                    .initiatorComponentId("x")
                    .componentState(
                        type != null && FilePage.class.isAssignableFrom(type)
                            ? Map.of("fixed", "sent", "own", "sent")
                            : Map.of())
                    .build();
            return new ObjectMapper()
                .registerModule(new JavaTimeModule())
                .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS)
                .valueToTree(mateu.run(rq, TestIdentities.headersWithRoles(role)))
                .toString();
          } catch (MateuForbiddenException e) {
            return "403";
          }
        });
  }

  @Test
  void whatItHidesIsLeftOutWhereverTheViewIsDrawn() {
    for (var action : new String[] {"", "show", "drawer"}) {
      var type = action.isEmpty() ? null : HostPage.class;
      var route = action.isEmpty() ? "/p-file" : "/p-host";
      assertThat(ask(FILE, "staff", type, route, action))
          .as(action)
          .contains("OPENVAL")
          .doesNotContain("HUSH")
          .doesNotContain("\"own\"");
      assertThat(ask(FILE, "boss", type, route, action)).as(action).contains("HUSH-own");
    }
  }

  @Test
  void whatItLocksIsNotTheRequestsToSay() {
    assertThat(ask(FILE, "staff", FilePage.class, "/p-file", "tell"))
        .contains("fixed=server own=KEPT-own");
    assertThat(ask(FILE, "boss", FilePage.class, "/p-file", "tell"))
        .contains("fixed=sent own=sent");
  }

  @Test
  void anActionItClosesDoesNotRunAtAnyRoute() {
    for (var route : new String[] {"/p-file", "/p-host", "/nowhere", ""}) {
      assertThat(ask(FILE, "staff", FilePage.class, route, "act")).as(route).isEqualTo("403");
    }
    assertThat(ask(FILE, "boss", FilePage.class, "/p-file", "act")).contains("ACTED");
  }

  @Test
  void onItsRootItIsForThePage() {
    var closed =
        FILE.replace(
            "  type: VerticalLayout", "  type: VerticalLayout\n  eyesOnly: {roles: [boss]}");
    assertThat(ask(closed, "staff", null, "/p-file", "")).isEqualTo("403");
    assertThat(ask(closed, "staff", FilePage.class, "/p-file", "tell")).isEqualTo("403");
    assertThat(ask(closed, "boss", null, "/p-file", "")).contains("OPENVAL");
  }

  @Test
  void whatItSaysIsSaidOfTheClassesThatExtendIt() {
    assertThat(ask(FILE, "staff", null, "/p-file-below", ""))
        .contains("OPENVAL")
        .doesNotContain("HUSH");
    for (var type :
        new Class<?>[] {FilePageBelow.class, FilePageBeside.class, RoutedFilePageBelow.class}) {
      assertThat(ask(FILE, "staff", type, "/p-file-below", "tell"))
          .as(type.getSimpleName())
          .contains("fixed=server own=KEPT-own");
      assertThat(ask(FILE, "staff", type, "/p-file-below", "act"))
          .as(type.getSimpleName())
          .isEqualTo("403");
    }
  }
}
