package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.domain.out.fragmentmapper.mappers.LastLook;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UICommandTypeDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.MapsToDto;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * The last look at an answer: whatever made it, an object in it says what its user may read, and an
 * answer with nothing to take out is the same one.
 */
class LastLookSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  public static class Deep {
    public String open = "deep";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-deep";
  }

  public static class Paper implements Identifiable {
    public String id = "1";
    public String open = "open";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    public Deep deep = new Deep();
    public Object any = new Deep();

    @Override
    public String id() {
      return id;
    }
  }

  static final Paper GIVEN = new Paper();

  /** Answers the wire's own objects: nobody but the last look sees what is in them. */
  public record Raw(UIIncrementDto answer) implements MapsToDto {
    @Override
    public UIIncrementDto toUIIncrementDto() {
      return answer;
    }
  }

  @UI("/last-look")
  public static class LastPage {
    public String name = "";
    public Paper paper = new Paper();

    @Button
    public Object inTheData() {
      return new Raw(UIIncrementDto.builder().appData(Map.of("paper", List.of(GIVEN))).build());
    }

    @Button
    public Object inTheState() {
      return new Raw(
          UIIncrementDto.builder()
              .fragments(
                  List.of(
                      new UIFragmentDto(
                          "x",
                          null,
                          Map.of("one", GIVEN),
                          Map.of("two", Optional.of(GIVEN)),
                          null,
                          null)))
              .build());
    }

    @Button
    public Object inACommand() {
      return new Raw(
          UIIncrementDto.builder()
              .commands(List.of(new UICommandDto("x", UICommandTypeDto.DispatchEvent, GIVEN)))
              .build());
    }
  }

  @UI("/last-crud")
  public static class LastCrud extends AutoCrud<Paper> {
    @Override
    public boolean csvExportable() {
      return true;
    }

    @Override
    public CrudStore<Paper> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Paper> findById(String id) {
          return Optional.of(new Paper());
        }

        @Override
        public String save(Paper entity) {
          return entity.id;
        }

        @Override
        public List<Paper> findAll() {
          return List.of(new Paper());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  private static String ask(String role, String route, String action) {
    try (var mateu = TestMateu.withUis(LastPage.class, LastCrud.class)) {
      var mount = "/" + route.split("/")[1];
      return JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(route)
                      .consumedRoute(mount)
                      .serverSideType(
                          (mount.equals("/last-crud") ? LastCrud.class : LastPage.class).getName())
                      .actionId(action)
                      .initiatorComponentId("x")
                      .componentState(Map.of())
                      .parameters(Map.of("size", 10))
                      .build(),
                  TestIdentities.headersWithRoles(role)))
          .toString();
    }
  }

  @ParameterizedTest
  @CsvSource({
    "/last-look,inTheData", "/last-look,inTheState", "/last-look,inACommand",
    "/last-look,''", "/last-crud,''", "/last-crud,search",
    "/last-crud/1/edit,''", "/last-crud/1/edit,save",
  })
  void nothingItsUserMayNotReadIsInAnAnswer(String route, String action) {
    var staff = ask("staff", route, action);
    assertTrue(!staff.contains("HUSH"), staff);
    if (action.startsWith("in")) {
      assertTrue(staff.contains("\"open\":\"open\""), staff);
      assertTrue(staff.contains("\"open\":\"deep\""), staff);
    }
    if (!route.equals("/last-crud") || action.equals("search")) {
      if (!action.equals("save")) {
        var boss = ask("boss", route, action);
        assertTrue(boss.contains("HUSH-own") && boss.contains("HUSH-deep"), boss);
      }
    }
    // the application's own object is as it was
    assertEquals("HUSH-own", GIVEN.own);
    assertEquals("HUSH-deep", ((Deep) GIVEN.any).own);
  }

  public static class Free {
    public String open = "free";
  }

  @Test
  void anAnswerWithNothingToTakeOutIsTheSameOne() {
    var answer =
        UIIncrementDto.builder()
            .appData(Map.of("free", List.of(new Free(), Map.of("a", 1)), "none", Optional.empty()))
            .build();
    assertSame(answer, LastLook.at(answer, null));
  }

  @UI("/last-optional")
  public static class Optionals {
    public String name = "";
    public Optional<Deep> maybe = Optional.of(new Deep());
    public Optional<Deep> none = Optional.empty();
    public Holder holder = new Holder();
  }

  public static class Holder {
    public String title = "t";
    public Optional<Deep> maybe = Optional.of(new Deep());
    public Optional<java.time.LocalDate> day = Optional.of(java.time.LocalDate.of(2026, 1, 2));
  }

  /** The application's own, that knows nothing of an Optional. */
  public static class Plain extends ObjectMapper {}

  @ParameterizedTest
  @CsvSource({"staff,true", "boss,true", "staff,false", "boss,false"})
  void aPageWithAnOptionalOpens(String role, boolean plain) {
    try (var mateu =
        TestMateu.withUisAndBeans(plain ? List.of(new Plain()) : List.of(), Optionals.class)) {
      var said =
          JSON.valueToTree(
                  mateu.run(
                      RunActionRqDto.builder()
                          .route("/last-optional")
                          .consumedRoute("")
                          .serverSideType(Optionals.class.getName())
                          .actionId("")
                          .initiatorComponentId("x")
                          .componentState(Map.of())
                          .parameters(Map.of())
                          .build(),
                      TestIdentities.headersWithRoles(role)))
              .toString();
      assertTrue(said.contains("\"open\":\"deep\""), said);
      assertEquals(role.equals("boss"), said.contains("HUSH-deep"), said);
    }
  }

  public static class Throwing {
    @EyesOnly(roles = "boss")
    public String own = "HUSH";

    public String getBroken() {
      throw new IllegalStateException("not now");
    }
  }

  @Test
  void whatCannotBeReadIsLeftOutAndTheRestIsAnswered() {
    var answer =
        UIIncrementDto.builder().appData(Map.of("fine", "yes", "one", new Throwing())).build();
    var said = JSON.valueToTree(LastLook.at(answer, null)).toString();
    assertTrue(said.contains("yes") && !said.contains("HUSH"), said);
  }
}
