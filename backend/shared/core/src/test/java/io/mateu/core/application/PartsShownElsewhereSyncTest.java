package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * What a button of a list's record says it opens goes with the list ({@link PartsOfAListSyncTest});
 * where something open shows it too, it stays open. Each class here is shown by one place only.
 */
class PartsShownElsewhereSyncTest {

  private static final List<String> DID = new ArrayList<>();

  public abstract static class Piece implements Identifiable {
    public String id = "7";

    @Override
    public String id() {
      return id;
    }

    @Button
    public void ring() {
      DID.add("ring");
    }
  }

  public static class Row extends Piece {}

  public static class OfAMenu extends Piece {}

  public static class OfAPage extends Piece {}

  public static class OfAnotherList extends Piece {}

  public static class Parent extends Piece {}

  public static class ChildOfAPage extends Parent {}

  public interface Face {}

  public static class FaceOfAPage extends Piece implements Face {}

  public static class Detail extends Piece {
    @Button
    public OfAMenu openOfAMenu() {
      return null;
    }

    @Button
    public OfAPage openOfAPage() {
      return null;
    }

    @Button
    public OfAnotherList openOfAnotherList() {
      return null;
    }

    @Button
    public Parent openAParent() {
      return null;
    }

    @Button
    public Face openAnInterface() {
      return null;
    }
  }

  public abstract static class Lists implements Listing<Row>, Navigable<Detail, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public Detail view(String id, HttpRequest httpRequest) {
      return new Detail();
    }
  }

  @UI("/shown-open")
  public static class Open extends Lists {}

  @UI("/shown-role")
  @EyesOnly(roles = "boss")
  public static class ByRole extends Lists {}

  @UI("/shown-address")
  public static class ByAddress extends Lists {}

  @UI("/shown-record")
  public static class ByRecord extends Lists {}

  @UI("/shown-another")
  public static class Another implements Listing<OfAnotherList> {
    @Override
    public ListingData<OfAnotherList> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new OfAnotherList());
    }
  }

  @UI("/shown-page")
  public static class APage {
    public OfAPage one = new OfAPage();
    public ChildOfAPage child = new ChildOfAPage();
    public FaceOfAPage face = new FaceOfAPage();
  }

  @UI("/shown-menu")
  @App
  public static class AMenu {
    @Menu OfAMenu entry;
  }

  private static final Map<Class<?>, Class<?>> SHOWN_BY =
      Map.of(
          OfAMenu.class, AMenu.class,
          OfAPage.class, APage.class,
          ChildOfAPage.class, APage.class,
          FaceOfAPage.class, APage.class,
          OfAnotherList.class, Another.class);

  static Stream<Class<?>> lists() {
    return Stream.of(Open.class, ByRole.class, ByAddress.class, ByRecord.class);
  }

  @ParameterizedTest
  @MethodSource("lists")
  void itStaysOpen(Class<?> list, @TempDir Path specs) throws IOException {
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n"
                + "  - {route: 'shown-address', access: {roles: [boss]}}\n"
                + "  - {route: 'shown-record/:id', access: {roles: [boss]}}\n"));
    SpecsDir.over(
        specs,
        cl -> {
          for (var each : SHOWN_BY.entrySet()) {
            try (var mateu = TestMateu.withUis(list, each.getValue())) {
              for (var role : List.of("boss", "staff")) {
                assertThat(rings(mateu, each.getKey(), role))
                    .as(each.getKey().getSimpleName() + " for " + role)
                    .isTrue();
              }
            }
            // and nobody without the role gets it where nothing open shows it
            try (var mateu = TestMateu.withUis(list)) {
              if (!isAChild(each.getKey())) {
                assertThat(rings(mateu, each.getKey(), "staff")).isEqualTo(list == Open.class);
              }
            }
          }
          return null;
        });
  }

  /** The method names its parent or its interface: nothing says this one is of the list. */
  private static boolean isAChild(Class<?> shown) {
    return shown == ChildOfAPage.class || shown == FaceOfAPage.class;
  }

  private static boolean rings(TestMateu mateu, Class<?> part, String role) {
    DID.clear();
    try {
      mateu.run(
          RunActionRqDto.builder()
              .route("")
              .consumedRoute("_empty")
              .serverSideType(part.getName())
              .actionId("ring")
              .initiatorComponentId("x")
              .componentState(Map.of("id", "7"))
              .parameters(Map.of())
              .build(),
          TestIdentities.headersWithRoles(role));
    } catch (MateuForbiddenException refused) {
      return false;
    }
    return !DID.isEmpty();
  }
}
