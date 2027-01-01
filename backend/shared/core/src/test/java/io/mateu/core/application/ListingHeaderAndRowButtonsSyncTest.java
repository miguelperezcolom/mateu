package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.PageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.GroupBy;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.BannerTheme;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.PageBanner;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.BannerSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.SubtitleSupplier;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * What a plain listing says over its rows (subtitle, banners, groups) is said too once the listing
 * declares a capability; and the row buttons of a form's own list run the form's method.
 */
class ListingHeaderAndRowButtonsSyncTest {

  public record Guest(String id, String name, @GroupBy String movement) {}

  @UI("/today")
  @Title("Today")
  public static class Today
      implements Listing<Guest>, Navigable<Guest, String>, SubtitleSupplier, BannerSupplier {
    @Override
    public ListingData<Guest> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(
          List.of(
              new Guest("1", "Ann", "Arrivals"),
              new Guest("2", "Bob", "Arrivals"),
              new Guest("3", "Cy", "Departures")));
    }

    @Override
    public Guest view(String id, HttpRequest httpRequest) {
      return new Guest(id, "Ann", "Arrivals");
    }

    @Override
    public String subtitle() {
      return "2 to check in";
    }

    @Override
    public List<PageBanner> banners() {
      return List.of(new PageBanner(BannerTheme.INFO, "Fire drill", "At noon"));
    }
  }

  public record Line(String id, String concept, ColumnAction move) {}

  @UI("/account")
  public static class Account {
    @ReadOnly
    @Stereotype(FieldStereotype.grid)
    List<Line> lines = List.of(new Line("1", "Bar", new ColumnAction("move", "Move")));

    @io.mateu.uidl.annotations.Action
    public Message move(Line line) {
      return new Message("moved " + line.concept());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Today.class, Account.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private UIIncrementDto run(Class<?> ui, String route, String action, Map<String, Object> params) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .actionId(action)
            .componentState(Map.of())
            .parameters(params)
            .serverSideType(ui.getName())
            .initiatorComponentId("x")
            .build());
  }

  @Test
  void aNavigableListingShowsItsTitleSubtitleAndBannersOnThePage() {
    var increment = run(Today.class, "/today", "", Map.of());
    var page = find(increment, PageDto.class);
    assertThat(page.title()).isEqualTo("Today");
    assertThat(page.subtitle()).isEqualTo("2 to check in");
    assertThat(page.banners()).hasSize(1);
    assertThat(find(increment, CrudlDto.class).title()).isNull();
  }

  @Test
  void aNavigableListingCountsItsGroups() {
    var increment = run(Today.class, "/today", "search", Map.of());
    assertThat(increment.toString()).contains("value=Arrivals, count=2");
  }

  @Test
  void aRowButtonOfAFormsListRunsTheFormsMethodWithTheRow() {
    var loaded = run(Account.class, "/account", "", Map.of());
    assertThat(find(loaded, ServerSideComponentDto.class).actions())
        .anyMatch(action -> "action-on-row-*".equals(action.id()));
    var moved =
        run(
            Account.class,
            "/account",
            "action-on-row-move",
            Map.of("_clickedRow", Map.of("id", "1", "concept", "Bar")));
    assertThat(moved.messages()).anyMatch(message -> message.toString().contains("moved Bar"));
  }

  /** The first object of {@code type} in an answer, whatever it hangs from. */
  private static <T> T find(Object node, Class<T> type) {
    if (node == null || type.isInstance(node)) {
      return type.cast(node);
    }
    if (node instanceof Iterable<?> items) {
      for (var item : items) {
        var found = find(item, type);
        if (found != null) return found;
      }
    } else if (node.getClass().isRecord() && node.getClass().getName().startsWith("io.mateu.")) {
      for (var component : node.getClass().getRecordComponents()) {
        try {
          var found = find(component.getAccessor().invoke(node), type);
          if (found != null) return found;
        } catch (ReflectiveOperationException e) {
          throw new IllegalStateException(e);
        }
      }
    }
    return null;
  }
}
