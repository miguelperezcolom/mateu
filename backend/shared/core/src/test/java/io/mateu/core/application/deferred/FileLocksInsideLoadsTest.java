package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * A source fills nothing that the layout file of an object inside the page locks for the caller,
 * whether the object's class declares the field or inherits it.
 */
class FileLocksInsideLoadsTest {

  public static class Base {
    public String notes = "stored";
  }

  @UISpec("specs/ui/details.yaml")
  public static class Inheriting extends Base {
    public String other = "stored";
  }

  @UISpec("specs/ui/details.yaml")
  public static class Declaring {
    public String notes = "stored";
    public String other = "stored";
  }

  @UI("/inheriting")
  public static class InheritingPage {
    public String title;
    public Inheriting details = new Inheriting();

    @Load(url = "/person", into = "details-notes")
    public Component person = Card.builder().id("person").content(new Text("Person")).build();
  }

  @UI("/declaring")
  public static class DeclaringPage {
    public String title;
    public Declaring details = new Declaring();

    @Load(url = "/person", into = "details-notes")
    public Component person = Card.builder().id("person").content(new Text("Person")).build();
  }

  private static final String FILE =
      """
      layout:
        type: VerticalLayout
        content:
          - {type: FormField, id: notes, dataType: string, readOnlyUnless: {roles: [boss]}}
          - {type: FormField, id: other, dataType: string}
      """;

  @TempDir Path dir;

  @ParameterizedTest(name = "{0}, route resolvers: {1}")
  @CsvSource({"declaring,false", "declaring,true", "inheriting,false", "inheriting,true"})
  void whatTheFileOfAnObjectInsideLocksIsNotLoaded(String shape, boolean resolvers) {
    var page = shape.equals("declaring") ? DeclaringPage.class : InheritingPage.class;
    SpecsDir.write(dir, Map.of("details.yaml", FILE));
    var answers =
        SpecsDir.over(
            dir,
            cl -> {
              Class<?>[] uis = {DeclaringPage.class, InheritingPage.class};
              try (var mateu =
                  resolvers ? TestMateu.withCompiledRouteResolvers(uis) : TestMateu.withUis(uis)) {
                mateu.renderer(TestMateu.LOADS_LATER);
                return List.of(drawn(mateu, page, "boss"), drawn(mateu, page, "clerk"));
              }
            });
    assertThat(answers.get(0)).contains("\"id\":\"person\"").contains("/person");
    assertThat(answers.get(1)).contains("\"id\":\"person\"").doesNotContain("/person");
  }

  private static String drawn(TestMateu mateu, Class<?> page, String role) {
    return new ObjectMapper()
        .valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route(page.getAnnotation(UI.class).value())
                    .serverSideType(page.getName())
                    .actionId("")
                    .componentState(Map.of())
                    .parameters(Map.of())
                    .build(),
                TestIdentities.headersWithRoles(role)))
        .toString();
  }
}
