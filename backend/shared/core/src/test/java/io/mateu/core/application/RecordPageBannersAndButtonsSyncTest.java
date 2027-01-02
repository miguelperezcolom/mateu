package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.BannerTheme;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.PageBanner;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.BannerSupplier;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * What a record declares for its page reaches it: its banners, and its buttons when it has no form.
 */
class RecordPageBannersAndButtonsSyncTest {

  public record Row(String id, String guest) {}

  public static class Stay implements BannerSupplier {
    public String id;
    public String guest;

    @Override
    public List<PageBanner> banners() {
      return List.of(new PageBanner(BannerTheme.WARNING, "Overdue", "Since May"));
    }

    @Button
    Object pay() {
      return Message.success("paid " + guest);
    }

    @Toolbar
    Object send() {
      return Message.success("sent " + guest);
    }
  }

  static Stay stay(String id) {
    var stay = new Stay();
    stay.id = id;
    stay.guest = "Ann";
    return stay;
  }

  @UI("/stays")
  public static class Stays implements Listing<Row>, Navigable<Stay, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(List.of(new Row("1", "Ann")));
    }

    @Override
    public Stay view(String id, HttpRequest httpRequest) {
      return stay(id);
    }
  }

  @UI("/edited")
  public static class Edited extends Stays implements Editable<Stay, String> {
    @Override
    public Stay edit(String id, HttpRequest httpRequest) {
      return stay(id);
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return "1";
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Stays.class, Edited.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static String run(Class<?> ui, String route, String action, Map<String, Object> state) {
    return mateu
        .run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route.substring(0, route.indexOf('/', 1)))
                .actionId(action)
                .componentState(state)
                .parameters(Map.of())
                .serverSideType(ui.getName())
                .initiatorComponentId("x")
                .build())
        .toString();
  }

  @Test
  void aRecordThatIsOnlyOpenedShowsItsBannersAndButtons() {
    assertThat(run(Stays.class, "/stays/1", "", Map.of()))
        .contains("Overdue")
        .contains("actionId=action-on-view-pay")
        .contains("actionId=action-on-view-send");
  }

  @Test
  void itsButtonRunsOnTheRecord() {
    assertThat(
            run(Stays.class, "/stays/1", "action-on-view-pay", Map.of("id", "1", "guest", "Ann")))
        .contains("paid Ann");
  }

  @Test
  void whereItHasAFormTheButtonsAreTheFormsAndTheBannersAreOnBoth() {
    assertThat(run(Edited.class, "/edited/1", "", Map.of()))
        .contains("Overdue")
        .doesNotContain("action-on-view-pay");
    assertThat(run(Edited.class, "/edited/1/edit", "", Map.of()))
        .contains("Overdue")
        .contains("action-on-editor-pay");
  }
}
