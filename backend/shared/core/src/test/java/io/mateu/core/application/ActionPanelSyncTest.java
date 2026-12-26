package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionPanelDto;
import io.mateu.dtos.ActionPanelItemDto;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ActionPanel;
import io.mateu.uidl.data.ActionPanelCategory;
import io.mateu.uidl.data.ActionPanelItem;
import io.mateu.uidl.fluent.Component;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The categorised action panel ("I want to…"): categories travel in order with their actions, a
 * count implies populated, and the defaults (label, 10 per column) are filled on the server so
 * every renderer gets the same panel.
 */
class ActionPanelSyncTest {

  @SuppressWarnings("unused")
  @UI("/action-panel")
  @Title("Reservation")
  public static class ReservationPage {
    String status = "IN_HOUSE";

    @Label("")
    Callable<Component> iWantTo =
        () ->
            ActionPanel.builder()
                .shortcut("ctrl+i")
                .hideUnpopulatedToggle(true)
                .categories(
                    List.of(
                        new ActionPanelCategory(
                            "Modify",
                            List.of(
                                new ActionPanelItem("Check out", "checkOut"),
                                ActionPanelItem.builder()
                                    .label("Traces")
                                    .actionId("traces")
                                    .count(3)
                                    .build())),
                        new ActionPanelCategory(
                            "Go to",
                            List.of(
                                ActionPanelItem.builder()
                                    .label("Billing")
                                    .actionId("goTo")
                                    .parameters(Map.of("target", "billing"))
                                    .populated(true)
                                    .build(),
                                ActionPanelItem.builder()
                                    .label("Reinstate")
                                    .actionId("reinstate")
                                    .disabled(true)
                                    .build()))))
                .build();
  }

  /** A record page with its related records drawn IN the page: the inline link cloud. */
  @SuppressWarnings("unused")
  @UI("/link-cloud")
  @Title("Customer")
  public static class CustomerPage {
    String name = "Ada";

    @Label("")
    Callable<Component> related =
        () ->
            ActionPanel.builder()
                .inline(true)
                .hideUnpopulatedToggle(true)
                .categories(
                    List.of(
                        new ActionPanelCategory(
                            "Activity",
                            List.of(
                                ActionPanelItem.builder()
                                    .label("Notes")
                                    .actionId("notes")
                                    .count(3)
                                    .build(),
                                new ActionPanelItem("Changes", "changes")))))
                .build();

    @io.mateu.uidl.annotations.Action
    io.mateu.uidl.data.Drawer notes() {
      return io.mateu.uidl.data.Drawer.builder()
          .headerTitle("Notes")
          .content(new io.mateu.uidl.data.Text("3 notes"))
          .build();
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(ReservationPage.class, CustomerPage.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @Test
  void panelTravelsWithItsCategoriesAndDefaults() {
    var increment = mateu.sync("/action-panel");
    var panels =
        FieldKindsSyncTest.collect(increment.fragments().get(0).component(), ActionPanelDto.class);
    assertThat(panels).hasSize(1);
    var panel = panels.get(0);
    assertThat(panel.label()).isEqualTo("I want to…");
    assertThat(panel.shortcut()).isEqualTo("ctrl+i");
    assertThat(panel.maxPerCategory()).isEqualTo(10);
    assertThat(panel.hideUnpopulatedToggle()).isTrue();
    assertThat(panel.categories()).extracting(c -> c.title()).containsExactly("Modify", "Go to");
    assertThat(panel.categories().get(0).actions())
        .extracting(ActionPanelItemDto::actionId, ActionPanelItemDto::populated)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("checkOut", false),
            org.assertj.core.groups.Tuple.tuple("traces", true));
    var goTo = panel.categories().get(1).actions().get(0);
    assertThat(goTo.parameters()).containsEntry("target", "billing");
    assertThat(panel.categories().get(1).actions().get(1).disabled()).isTrue();
  }

  @Test
  void overlayPanelSendsNoInlineFields() {
    var panel =
        FieldKindsSyncTest.collect(
                mateu.sync("/action-panel").fragments().get(0).component(), ActionPanelDto.class)
            .get(0);
    assertThat(panel.inline()).isFalse();
    assertThat(panel.columns()).isZero();
  }

  @Test
  void inlinePanelIsALinkCloudWithThreeColumnsByDefaultAndNoTriggerLabel() {
    var increment = mateu.sync("/link-cloud");
    var panels =
        FieldKindsSyncTest.collect(increment.fragments().get(0).component(), ActionPanelDto.class);
    assertThat(panels).hasSize(1);
    var panel = panels.get(0);
    assertThat(panel.inline()).isTrue();
    assertThat(panel.columns()).isEqualTo(3);
    assertThat(panel.label()).isNull();
    assertThat(panel.shortcut()).isNull();
    assertThat(panel.categories().get(0).actions())
        .extracting(ActionPanelItemDto::actionId, ActionPanelItemDto::populated)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("notes", true),
            org.assertj.core.groups.Tuple.tuple("changes", false));
  }

  @Test
  void aLinkOfTheCloudOpensItsPanelAsAnOverlay() {
    var increment =
        mateu.run(
            io.mateu.dtos.RunActionRqDto.builder()
                .route("/link-cloud")
                .actionId("notes")
                .serverSideType(CustomerPage.class.getName())
                .initiatorComponentId("cmp-1")
                .componentState(Map.of("name", "Ada"))
                .build());
    assertThat(increment.fragments()).hasSize(1);
    assertThat(
            FieldKindsSyncTest.collect(
                increment.fragments().get(0).component(), io.mateu.dtos.DrawerDto.class))
        .hasSize(1);
  }

  @Test
  void inlineColumnsAreKeptAndTheJsonOmitsTheDefaults() throws Exception {
    var dto =
        io.mateu.core.domain.out.fragmentmapper.mappers.ActionPanelMapper.mapActionPanelToDto(
            ActionPanel.builder().inline(true).columns(4).label("Related").build());
    var panel = (ActionPanelDto) dto.metadata();
    assertThat(panel.columns()).isEqualTo(4);
    assertThat(panel.label()).isEqualTo("Related");
    var json =
        new com.fasterxml.jackson.databind.ObjectMapper()
            .writeValueAsString(
                io.mateu.core.domain.out.fragmentmapper.mappers.ActionPanelMapper
                    .mapActionPanelToDto(ActionPanel.builder().build())
                    .metadata());
    assertThat(json).doesNotContain("inline").doesNotContain("columns");
  }
}
