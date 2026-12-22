package io.mateu.core.application;

import static io.mateu.core.application.LayoutSyncTest.allMetadata;
import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.BadgeDto;
import io.mateu.dtos.PageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.BadgeInHeader;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Badge;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.interfaces.HeaderBadgesSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The header badges of a record opened from a listing follow the rule of every other page: a
 * supplier's badges win, else the {@code @BadgeInHeader} fields and the {@code Status} ones. The
 * record page used to read the {@code Status} fields alone, so an annotated field was drawn neither
 * in the header nor in the form.
 */
class RecordHeaderBadgesSyncTest {

  public record Row(String id, String name) {}

  public static class Machine {
    public String id = "m1";
    public String name = "api-01";

    @BadgeInHeader(label = "Running", color = "success")
    public boolean running = true;

    public Status backup = new Status(StatusType.WARNING, "Backup late");
  }

  public static class SuppliedMachine extends Machine implements HeaderBadgesSupplier {
    @Override
    public List<Badge> headerBadges() {
      return List.of(Badge.builder().text("Protected").color("contrast").build());
    }
  }

  @UI("/badge-machines")
  public static class Machines implements Listing<Row>, Navigable<Machine, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row("m1", "api-01"), new Row("m2", "api-02"));
    }

    @Override
    public Machine view(String id, HttpRequest httpRequest) {
      return "m2".equals(id) ? new SuppliedMachine() : new Machine();
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void start() {
    mateu = TestMateu.withUis(Machines.class);
  }

  @AfterAll
  static void stop() {
    mateu.close();
  }

  private static UIIncrementDto open(String id) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/badge-machines/" + id)
            .consumedRoute("/badge-machines")
            .actionId("")
            .serverSideType(Machines.class.getName())
            .initiatorComponentId("ux_main")
            .componentState(Map.of())
            .parameters(Map.of())
            .appState(Map.of())
            .build());
  }

  private static List<String> badgesOf(UIIncrementDto increment) {
    return allMetadata(increment, PageDto.class).stream()
        .flatMap(page -> page.badges().stream())
        .map(BadgeDto::text)
        .toList();
  }

  @Test
  void anAnnotatedFieldAndAStatusAreBothInTheHeader() {
    var increment = open("m1");

    assertThat(badgesOf(increment))
        .containsExactly("${state.running ? 'Running' : ''}", "${state.backup.message}");
    // the badge is bound to the record's state: the value has to travel
    assertThat(increment.fragments().toString()).contains("running=true");
  }

  @Test
  void aSuppliersBadgesWin() {
    assertThat(badgesOf(open("m2"))).containsExactly("Protected");
  }
}
