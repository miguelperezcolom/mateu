package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.GroupAction;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.ViewToolbarButton;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * What the buttons of a list say they answer goes with the list: whoever can't open the list can't
 * open it either. What closes only the records leaves it open, but for the buttons that the list
 * puts on the page of a record. .NET and Python have the same test (ButtonsOfAList); TypeScript's
 * methods don't say what they answer.
 */
class ButtonsOfAListSyncTest {

  @TempDir Path specs;

  static int reads;

  public abstract static class Loads implements PostHydrationHandler {
    public String id;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      reads++;
    }

    @Button
    public void ring() {}
  }

  public static class Within extends Loads {}

  public static class OfTheToolbar extends Loads {
    public Within held = new Within();
  }

  public static class OfThePage extends Loads {}

  public static class OfAGroup extends Loads {}

  public static class OfARow extends Loads {}

  public static class OfTheRecord extends Loads {}

  public static class Detail extends Loads {}

  public static class Row {
    public String id = "7";
  }

  public abstract static class Plain implements Listing<Row>, Navigable<Detail, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public Detail view(String id, HttpRequest httpRequest) {
      return new Detail();
    }
  }

  public abstract static class Buttons extends Plain {
    @ListToolbarButton
    public OfTheToolbar onTheTicked(List<Row> rows) {
      return new OfTheToolbar();
    }

    // not public, as many are written
    @Button
    OfThePage onThePage() {
      return new OfThePage();
    }

    @GroupAction("Group")
    public OfAGroup onAGroup(String value) {
      return new OfAGroup();
    }

    // a column names it
    public OfARow onARow(Row row) {
      return new OfARow();
    }

    @ViewToolbarButton
    public OfTheRecord onTheRecord() {
      return new OfTheRecord();
    }
  }

  @UI("/buttons")
  public static class Bare extends Buttons {}

  @UI("/buttons")
  @EyesOnly(roles = "boss")
  public static class ForTheBoss extends Buttons {}

  @UI("/holds")
  public static class HoldsIt {
    public OfTheToolbar form = new OfTheToolbar();
  }

  @UI("/answers")
  public static class AnswersIt {
    @Button
    OfTheToolbar open() {
      return new OfTheToolbar();
    }
  }

  @UI("/open-list")
  public static class OpenList extends Plain {
    @ListToolbarButton
    public OfTheToolbar open(List<Row> rows) {
      return new OfTheToolbar();
    }
  }

  public static class OtherDetail extends Loads {
    @Button
    public OfTheToolbar open() {
      return new OfTheToolbar();
    }
  }

  @UI("/open-records")
  public static class OpenRecords implements Listing<Row>, Navigable<OtherDetail, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public OtherDetail view(String id, HttpRequest httpRequest) {
      return new OtherDetail();
    }
  }

  @UI("/anyone")
  public static class Anyone {
    public String name;
  }

  /**
   * For each form, to open it and its button: 'o' when it answers, '-' when it is refused with
   * nothing read.
   */
  @ParameterizedTest
  @CsvSource({
    "ForTheBoss,,------------",
    "Bare,buttons,------------",
    "Bare,buttons/:id,oooooooooo--",
    "Bare,,oooooooooooo"
  })
  void whatTheButtonsOfAListAnswerGoesWithIt(String page, String closed, String staff) {
    assertThat(answers(closed, "staff", page)).isEqualTo(staff);
    assertThat(answers(closed, "boss", page)).isEqualTo("oooooooooooo");
  }

  @ParameterizedTest
  @CsvSource({"HoldsIt,", "AnswersIt,", "OpenList,", "OpenList,open-list/:id", "OpenRecords,"})
  void whatAnOpenPageShowsTooStaysOpen(String other, String closed) {
    assertThat(answers(closed, "staff", "ForTheBoss", other)).isEqualTo("oooo--------");
  }

  private String answers(String closed, String role, String... pages) {
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            closed == null
                ? "type: Routes\nroutes: []\n"
                : "type: Routes\nroutes:\n  - {route: '"
                    + closed
                    + "', access: {roles: [boss]}}\n"));
    var said = new StringBuilder();
    SpecsDir.over(
        specs,
        cl -> {
          var uis = new java.util.ArrayList<Class<?>>(List.of(Anyone.class));
          for (var page : pages) {
            for (var one : ButtonsOfAListSyncTest.class.getDeclaredClasses()) {
              if (one.getSimpleName().equals(page)) {
                uis.add(one);
              }
            }
          }
          try (var mateu = TestMateu.withUis(uis.toArray(new Class<?>[0]))) {
            for (var form :
                List.of(
                    OfTheToolbar.class,
                    Within.class,
                    OfThePage.class,
                    OfAGroup.class,
                    OfARow.class,
                    OfTheRecord.class)) {
              for (var action : List.of("", "ring")) {
                reads = 0;
                try {
                  mateu.run(
                      RunActionRqDto.builder()
                          .route("")
                          .consumedRoute("_empty")
                          .serverSideType(form.getName())
                          .actionId(action)
                          .initiatorComponentId("x")
                          .componentState(Map.of("id", "7"))
                          .parameters(Map.of())
                          .build(),
                      TestIdentities.headersWithRoles(role));
                  said.append(reads > 0 ? 'o' : '?');
                } catch (MateuForbiddenException refused) {
                  said.append(reads > 0 ? '!' : '-');
                }
              }
            }
          }
          return null;
        });
    return said.toString();
  }
}
