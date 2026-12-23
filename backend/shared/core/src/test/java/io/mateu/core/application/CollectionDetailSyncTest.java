package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.EmptyStateDto;
import io.mateu.dtos.ResponsiveGridDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.ActionSelection;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Chip;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * CollectionDetail archetype (the Redwood "Collection Detail" template): navigation through a
 * dataset on the left — the one listing, drawn as a list or, with a hierarchy, as a tree — and the
 * selected item's detail re-rendered in place on the right.
 */
class CollectionDetailSyncTest {

  record Hotel(String id, String name, String city, int rooms) {}

  static final List<Hotel> HOTELS =
      List.of(
          new Hotel("h1", "Mirador Palace", "Palma", 350),
          new Hotel("h2", "Mirador Plaza", "Madrid", 500),
          new Hotel("h3", "Mirador Playa", "Cancún", 420));

  @UI("/hotel-directory")
  @Title("Hotels")
  public static class HotelDirectory extends CollectionDetail<Hotel> {

    @Override
    protected List<Hotel> rows(String searchText, HttpRequest httpRequest) {
      if (searchText == null || searchText.isBlank()) {
        return HOTELS;
      }
      var needle = searchText.toLowerCase();
      return HOTELS.stream()
          .filter(hotel -> (hotel.name() + " " + hotel.city()).toLowerCase().contains(needle))
          .toList();
    }

    @Override
    protected String idOf(Hotel hotel) {
      return hotel.id();
    }

    @Override
    protected String titleOf(Hotel hotel) {
      return hotel.name();
    }

    @Override
    protected String captionOf(Hotel hotel) {
      return hotel.city();
    }

    @Override
    protected List<Chip> badgesOf(Hotel hotel) {
      return List.of(Chip.builder().label(hotel.rooms() + " rooms").color("contrast").build());
    }

    @Override
    protected Component detail(Hotel hotel, HttpRequest httpRequest) {
      return Card.builder()
          .title(Text.builder().text(hotel.name()).build())
          .content(Text.builder().text(hotel.city() + " · " + hotel.rooms()).build())
          .style("flex: 1;")
          .build();
    }
  }

  /** A queue whose decisions act on the open item (declared), next to one that does not need it. */
  @UI("/approvals-queue")
  @Title("Approvals")
  public static class ApprovalsQueue extends HotelDirectory {

    @Toolbar(selection = ActionSelection.ONE)
    public Message approve() {
      return new Message("Approved " + _selectedId);
    }

    @Toolbar
    public Message refresh() {
      return new Message("Refreshed");
    }
  }

  /** The same directory as an option of an app's menu: the app mounts it, not its own @UI. */
  @UI("/chain-office")
  @Title("Chain office")
  @App(AppVariant.MENU_ON_TOP)
  public static class ChainOffice {
    @Menu HotelDirectory hotels;
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(HotelDirectory.class, ChainOffice.class, ApprovalsQueue.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private UIIncrementDto run(
      String actionId, Map<String, Object> state, Map<String, Object> parameters) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/hotel-directory")
            .consumedRoute("/hotel-directory")
            .serverSideType(HotelDirectory.class.getName())
            .actionId(actionId)
            .initiatorComponentId("c1_app")
            .componentState(state)
            .parameters(parameters)
            .build());
  }

  /** The collection's listing (wire Crud, id "collection"). */
  static CrudlDto collection(UIIncrementDto increment) {
    var listings =
        FieldKindsSyncTest.collect(increment.fragments().get(0).component(), CrudlDto.class);
    assertThat(listings).hasSize(1);
    return listings.get(0);
  }

  /** The rows the listing draws: data["collection"].page.content. */
  @SuppressWarnings("unchecked")
  static List<Map<String, Object>> rowsOf(UIIncrementDto increment) {
    var json =
        new com.fasterxml.jackson.databind.ObjectMapper()
            .findAndRegisterModules()
            .convertValue(increment.fragments().get(0).data(), Map.class);
    var collection = (Map<String, Object>) json.get(CollectionDetail.COLLECTION_ID);
    var page = (Map<String, Object>) collection.get("page");
    return (List<Map<String, Object>>) page.get("content");
  }

  @Test
  void openedFromAnAppsMenuItAlsoCarriesItsRows() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/hotels")
                .consumedRoute("")
                .serverSideType(ChainOffice.class.getName())
                .actionId("")
                .initiatorComponentId("")
                .componentState(Map.of())
                .parameters(Map.of())
                .build());
    assertThat(collection(increment).subtitle()).isEqualTo("3 items");
    assertThat(rowsOf(increment))
        .extracting(row -> row.get("title"))
        .containsExactly("Mirador Palace", "Mirador Plaza", "Mirador Playa");
  }

  @Test
  void initialRenderShowsTheFullListAndTheEmptyDetail() {
    var increment = mateu.sync("/hotel-directory");
    var root = increment.fragments().get(0).component();
    var listing = collection(increment);
    assertThat(listing.gridLayout()).isEqualTo("list");
    assertThat(listing.subtitle()).isEqualTo("3 items");
    assertThat(rowsOf(increment))
        .extracting(row -> row.get("title"))
        .containsExactly("Mirador Palace", "Mirador Plaza", "Mirador Playa");
    assertThat(rowsOf(increment).get(0))
        .containsEntry("id", "h1")
        .containsEntry("caption", "Palma")
        .containsEntry("badges", "350 rooms")
        .doesNotContainKey("children");
    assertThat(FieldKindsSyncTest.collect(root, EmptyStateDto.class)).isNotEmpty();
  }

  @Test
  void openingARowOfTheListingSelectsItAndRendersItsDetail() {
    // the listing's own "view", carrying the row (what every renderer sends on a row click)
    var increment = run("view", Map.of(), Map.of("id", "h2", "title", "Mirador Plaza"));
    var root = increment.fragments().get(0).component();
    assertThat(
            new com.fasterxml.jackson.databind.ObjectMapper()
                .convertValue(increment.fragments().get(0).state(), Map.class))
        .containsEntry("_selectedId", "h2");
    assertThat(FieldKindsSyncTest.collect(root, EmptyStateDto.class)).isEmpty();
    var texts = FieldKindsSyncTest.collect(root, io.mateu.dtos.TextDto.class);
    assertThat(texts).anySatisfy(text -> assertThat(text.text()).isEqualTo("Madrid · 500"));
  }

  @Test
  void theFirstColumnOpensTheRowAndTheViewActionIsAdvertised() {
    var increment = mateu.sync("/hotel-directory");
    var listing = collection(increment);
    var first = (io.mateu.dtos.ClientSideComponentDto) listing.columns().get(0);
    assertThat(((io.mateu.dtos.GridColumnDto) first.metadata()).actionId()).isEqualTo("view");
    var server = (io.mateu.dtos.ServerSideComponentDto) increment.fragments().get(0).component();
    assertThat(server.actions()).extracting(a -> a.id()).contains("view");
  }

  private static String approve(Map<String, Object> state) {
    return mateu
        .run(
            RunActionRqDto.builder()
                .route("/approvals-queue")
                .consumedRoute("/approvals-queue")
                .serverSideType(ApprovalsQueue.class.getName())
                .actionId("approve")
                .initiatorComponentId("c1_app")
                .componentState(state)
                .parameters(Map.of())
                .build())
        .toString();
  }

  @Test
  void anActionThatNeedsASelectionNeedsAnOpenItem() {
    var buttons =
        FieldKindsSyncTest.collect(
                mateu.sync("/approvals-queue").fragments().get(0).component(),
                io.mateu.dtos.PageDto.class)
            .get(0)
            .toolbar();
    var approve =
        buttons.stream().filter(b -> "approve".equals(b.actionId())).findFirst().orElseThrow();
    var refresh =
        buttons.stream().filter(b -> "refresh".equals(b.actionId())).findFirst().orElseThrow();
    // checked rows would never exist here: the rule reads the open item, for every renderer
    assertThat(approve.enabledWhen()).isEqualTo("!!state._selectedId");
    assertThat(approve.disabledReason()).isEqualTo("Select an item");
    assertThat(refresh.enabledWhen()).isNull();
  }

  @Test
  void theServerRefusesItWithNothingOpenAndRunsItWithAnItemOpen() {
    assertThat(approve(Map.of())).contains("Select an item").doesNotContain("Approved");
    assertThat(approve(Map.of("_selectedId", "h2"))).contains("Approved h2");
  }

  @Test
  void theOldSelectionActionStillSelects() {
    var increment = run("selectCollectionItem", Map.of(), Map.of("_item", "h2"));
    var root = increment.fragments().get(0).component();
    assertThat(FieldKindsSyncTest.collect(root, EmptyStateDto.class)).isEmpty();
    var texts = FieldKindsSyncTest.collect(root, io.mateu.dtos.TextDto.class);
    assertThat(texts).anySatisfy(text -> assertThat(text.text()).isEqualTo("Madrid · 500"));
  }

  @Test
  void theLayoutIsANamedSlotTemplateOnTheOneResponsiveGrid() {
    // coherence-plan #7/#9: the archetype's layout is a Screen = Template + slots on the grid — a
    // "list detail" template, not the bespoke ContentLayout.
    var increment = mateu.sync("/hotel-directory");
    var root = increment.fragments().get(0).component();
    var grids = FieldKindsSyncTest.collect(root, ResponsiveGridDto.class);
    assertThat(grids).hasSize(1);
    assertThat(grids.get(0).gridTemplateAreas()).isEqualTo("\"list detail\"");
    assertThat(grids.get(0).stackBelow()).isEqualTo("48rem");
    // the list and detail are placed by slot into the named areas.
    var slots = new java.util.ArrayList<String>();
    collectSlots(root, slots);
    assertThat(slots).contains("list", "detail");
  }

  private static void collectSlots(Object node, List<String> out) {
    if (node == null) {
      return;
    }
    if (node instanceof io.mateu.dtos.ClientSideComponentDto client) {
      if (client.slot() != null) {
        out.add(client.slot());
      }
      client.children().forEach(child -> collectSlots(child, out));
      if (client.metadata() != null) {
        descendMetadata(client.metadata(), out);
      }
    } else if (node instanceof io.mateu.dtos.ServerSideComponentDto server) {
      server.children().forEach(child -> collectSlots(child, out));
    }
  }

  /** A grid nested in a form field lives in the field's metadata, not its children — descend it. */
  private static void descendMetadata(Object metadata, List<String> out) {
    if (!metadata.getClass().isRecord()) {
      return;
    }
    for (var rc : metadata.getClass().getRecordComponents()) {
      Object value;
      try {
        value = rc.getAccessor().invoke(metadata);
      } catch (ReflectiveOperationException e) {
        continue;
      }
      if (value instanceof io.mateu.dtos.ComponentDto child) {
        collectSlots(child, out);
      } else if (value instanceof List<?> list) {
        list.forEach(item -> collectSlots(item, out));
      }
    }
  }

  @Test
  void typingInTheSearchBoxFiltersTheListThroughTheAutoSaveTrigger() {
    var increment = run("filterCollection", Map.of("search", "cancún"), Map.of());
    assertThat(rowsOf(increment))
        .extracting(row -> row.get("title"))
        .containsExactly("Mirador Playa");
    // one result is "1 item", not "1 items"
    assertThat(collection(increment).subtitle()).isEqualTo("1 item");
  }

  /** The urls the answer writes into the browser's history. */
  static List<Object> pushedUrls(UIIncrementDto increment) {
    return increment.commands().stream()
        .filter(command -> command.type() == io.mateu.dtos.UICommandTypeDto.PushStateToHistory)
        .map(io.mateu.dtos.UICommandDto::data)
        .toList();
  }

  @Test
  void openingARowWritesTheSelectionIntoTheUrl() {
    var increment = run("view", Map.of(), Map.of("id", "h2", "title", "Mirador Plaza"));
    assertThat(pushedUrls(increment)).containsExactly("/hotel-directory?item=h2");
    // the old selection action too
    assertThat(pushedUrls(run("selectCollectionItem", Map.of(), Map.of("_item", "h3"))))
        .containsExactly("/hotel-directory?item=h3");
  }

  @Test
  void theUrlKeepsItsOtherParametersAndReplacesTheSelection() {
    var increment =
        mateu.run(
            RunActionRqDto.builder()
                .route("/hotel-directory?item=h1&tab=rooms")
                .consumedRoute("/hotel-directory")
                .serverSideType(HotelDirectory.class.getName())
                .actionId("view")
                .initiatorComponentId("c1_app")
                .componentState(Map.of("_selectedId", "h1"))
                .parameters(Map.of("id", "h2 b"))
                .build());
    assertThat(pushedUrls(increment)).containsExactly("/hotel-directory?tab=rooms&item=h2%20b");
  }

  @Test
  void loadingTheUrlWithASelectionOpensIt() {
    // a reload, a shared link, Back/forward: the browser loads the route with its query
    var increment = mateu.sync("/hotel-directory?item=h2");
    var root = increment.fragments().get(0).component();
    assertThat(FieldKindsSyncTest.collect(root, EmptyStateDto.class)).isEmpty();
    var texts = FieldKindsSyncTest.collect(root, io.mateu.dtos.TextDto.class);
    assertThat(texts).anySatisfy(text -> assertThat(text.text()).isEqualTo("Madrid · 500"));
    // loading pushes nothing: the browser is already on that url
    assertThat(pushedUrls(increment)).isEmpty();
  }

  @Test
  void loadingTheUrlWithoutASelectionShowsTheEmptyDetail() {
    var increment = mateu.sync("/hotel-directory");
    var root = increment.fragments().get(0).component();
    assertThat(FieldKindsSyncTest.collect(root, EmptyStateDto.class)).isNotEmpty();
    assertThat(pushedUrls(increment)).isEmpty();
  }
}
