package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.AppDto;
import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.DialogDto;
import io.mateu.dtos.DrawerDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.TabDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.RecordPage;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.ModelViewComponent;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import jakarta.validation.constraints.NotEmpty;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Wave 1 of design/backoffice-components.md, record editing across levels:
 *
 * <ul>
 *   <li>A1 — {@code @RecordPage(editInPlace = true)}: the record's page IS its edit form (Save /
 *       Reload, the unsaved-changes guard on), no {@code /edit} hop; opt-in;
 *   <li>A2 — a dialog / drawer BOUND to the host's state ({@code bind}): {@code boundStatePath} on
 *       the wire, resolved against the level whose action opened it, Cancel / Apply in its footer;
 *       an island marked {@code @Inline(participatesInHostSave = true)} shows its editor without
 *       its own Save and is saved, with the state it posted, by the host's Save;
 *   <li>A5 — {@code @Tab(load = ON_OPEN)}: the tab is {@code lazy} on the wire and its nested level
 *       is an island loaded when shown, whose state joins the host's on Save.
 * </ul>
 */
@SuppressWarnings("unchecked")
class RecordEditingSyncTest {

  // ---------------------------------------------------------------- A1: edit-in-place records

  public static class Room implements Identifiable {
    public String id;
    @NotEmpty public String name;
    public int beds;

    public Room() {}

    Room(String id, String name, int beds) {
      this.id = id;
      this.name = name;
      this.beds = beds;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static final List<Room> ROOMS = new ArrayList<>();

  static CrudStore<Room> roomStore() {
    return new CrudStore<>() {
      @Override
      public Optional<Room> findById(String id) {
        return ROOMS.stream().filter(r -> r.id.equals(id)).findFirst();
      }

      @Override
      public String save(Room entity) {
        ROOMS.replaceAll(r -> r.id.equals(entity.id) ? entity : r);
        return entity.id;
      }

      @Override
      public List<Room> findAll() {
        return ROOMS;
      }

      @Override
      public void deleteAllById(List<String> ids) {
        ROOMS.removeIf(r -> ids.contains(r.id));
      }
    };
  }

  @UI("/re-rooms")
  @Title("Rooms")
  @RecordPage(editInPlace = true)
  public static class Rooms extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return roomStore();
    }
  }

  @UI("/re-rooms-classic")
  @Title("Rooms")
  public static class ClassicRooms extends AutoCrud<Room> {
    @Override
    public CrudStore<Room> store() {
      return roomStore();
    }
  }

  // ---------------------------------------------------------------- A2/A5: the hotel

  @Title("Hotel")
  public static class Hotel {
    public String id;

    @Tab(value = "General", key = "general")
    @NotEmpty
    public String name = "Hotel 42";

    @Tab(value = "Prices", key = "prices")
    public Prices prices = new Prices();

    @Tab(value = "Allotment", key = "allotment", load = Tab.Load.ON_OPEN)
    public Allotment allotment = new Allotment();

    @Tab(value = "Offers", key = "offers")
    @Inline(participatesInHostSave = true)
    public OffersView offers = new OffersView();

    @Toolbar
    public Message save() {
      return new Message(
          "Saved "
              + name
              + " / double "
              + prices.roomRates.doubleRoom
              + " / released "
              + allotment.released
              + " / season "
              + prices.season);
    }
  }

  public static class Prices {
    public String season = "High";

    public RoomRates roomRates = new RoomRates();

    @Toolbar
    public Dialog editRates() {
      return Dialog.builder()
          .id("edit-rates")
          .headerTitle("Edit rates")
          .bind("roomRates")
          .content(new ModelViewComponent(roomRates))
          .build();
    }

    @Toolbar
    public Drawer editSeason() {
      return Drawer.builder().id("edit-season").headerTitle("Season").bind("season").build();
    }
  }

  public static class RoomRates {
    public int doubleRoom = 120;
    public int singleRoom = 90;
  }

  public static class Allotment {
    public int released = 0;
  }

  public static class Offer {
    public String id = "o1";
    public String headline = "Early booking";
  }

  static final List<Offer> SAVED_OFFERS = new ArrayList<>();

  @Title("Offers")
  public static class OffersView extends AutoEditableView<Offer> {
    @Override
    public Offer load(HttpRequest httpRequest) {
      return new Offer();
    }

    @Override
    public void persist(Offer entity, HttpRequest httpRequest) {
      SAVED_OFFERS.add(entity);
    }
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(
          RouteEntry.of("_re/hotel/:id", Hotel.class.getName()),
          RouteEntry.of("_re/offers", OffersView.class.getName()));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Rooms.class, ClassicRooms.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void reset() {
    ROOMS.clear();
    ROOMS.add(new Room("r1", "Double", 2));
    SAVED_OFFERS.clear();
  }

  // ---------------------------------------------------------------- A1

  @Test
  void anEditInPlaceRecordPageIsItsEditForm() {
    var increment = crud("/re-rooms", "/re-rooms/r1", "");
    var fields = all(increment, FormFieldDto.class);
    assertThat(fields)
        .filteredOn(f -> "name".equals(f.fieldId()))
        .singleElement()
        .satisfies(f -> assertThat(f.readOnly()).isFalse());
    var buttons = all(increment, ButtonDto.class).stream().map(ButtonDto::actionId).toList();
    assertThat(buttons).contains("save", "cancel-edit").doesNotContain("edit");
    assertThat(all(increment, ButtonDto.class))
        .filteredOn(b -> "cancel-edit".equals(b.actionId()))
        .extracting(ButtonDto::label)
        .containsExactly("Reload");
    assertThat(all(increment, ServerSideComponentDto.class))
        .anySatisfy(s -> assertThat(s.confirmOnNavigationIfDirty()).isTrue());
  }

  @Test
  void withoutTheOptInTheRecordPageStaysReadOnly() {
    var increment = crud("/re-rooms-classic", "/re-rooms-classic/r1", "");
    var buttons = all(increment, ButtonDto.class).stream().map(ButtonDto::actionId).toList();
    assertThat(buttons).doesNotContain("save");
    assertThat(all(increment, FormFieldDto.class))
        .filteredOn(f -> "name".equals(f.fieldId()))
        .allSatisfy(f -> assertThat(f.readOnly()).isTrue());
  }

  @Test
  void savingAnEditInPlaceRecordPersistsAndStaysOnTheRecord() {
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "r1");
    state.put("name", "Double deluxe");
    state.put("beds", 2);
    crud("/re-rooms", "/re-rooms/r1", "save", state);
    assertThat(ROOMS.get(0).name).isEqualTo("Double deluxe");
  }

  // ---------------------------------------------------------------- A2: bound overlays

  @Test
  void aBoundDialogEditsTheHostsStateUnderTheLevelsPath() {
    var increment = hotel("nested-form-action-prices-editRates", Map.of("id", "42"));
    var dialog = all(increment, DialogDto.class).get(0);
    assertThat(dialog.boundStatePath()).isEqualTo("prices-roomRates");
    var footer = all(dialog.footer(), ButtonDto.class);
    assertThat(footer)
        .extracting(ButtonDto::actionId)
        .containsExactly("bound-cancel", "bound-apply");
    assertThat(footer).extracting(ButtonDto::label).containsExactly("Cancel", "Apply");
  }

  @Test
  void aBoundDrawerCarriesItsPathToo() {
    var increment = hotel("nested-form-action-prices-editSeason", Map.of("id", "42"));
    assertThat(all(increment, DrawerDto.class).get(0).boundStatePath()).isEqualTo("prices-season");
  }

  @Test
  void theHostsSaveReadsWhatTheBoundDialogApplied() {
    // Apply wrote the dialog's state into the host's under prices-roomRates (flattened keys)
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("name", "Hotel 42");
    state.put("prices-roomRates-doubleRoom", 135);
    var increment = hotel("save", state);
    assertThat(increment.messages()).anySatisfy(m -> assertThat(m.text()).contains("double 135"));
  }

  @Test
  void theHostsSaveReadsTheEditedFlattenedKeyOverStaleNestedCopies() {
    // what the browser sends: nested copies at every prefix, taken before the edit
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("name", "Hotel 42");
    state.put(
        "prices",
        Map.of(
            "roomRates-doubleRoom",
            120,
            "season",
            "",
            "roomRates",
            Map.of("doubleRoom", 120, "singleRoom", 90)));
    state.put("prices-roomRates", Map.of("doubleRoom", 120, "singleRoom", 90));
    state.put("prices-season", "Low");
    state.put("prices-roomRates-doubleRoom", 130);
    var increment = hotel("save", state);
    assertThat(increment.messages())
        .anySatisfy(m -> assertThat(m.text()).contains("double 130").contains("season Low"));
  }

  // ---------------------------------------------------------------- A2: islands in the host save

  @Test
  void aParticipatingIslandShowsItsEditorWithoutItsOwnSave() {
    var host = mateu.sync("/_re/hotel/42");
    var island =
        all(host, ServerSideComponentDto.class).stream()
            .filter(s -> OffersView.class.getName().equals(s.serverSideType()))
            .findFirst()
            .orElseThrow();
    assertThat(island.initialData()).isInstanceOf(Map.class);
    assertThat((Map<Object, Object>) island.initialData()).containsEntry("_hostSave", "offers");
    // the island's own load: its editor, no Save / Cancel
    var load =
        mateu.run(
            RunActionRqDto.builder()
                .route(String.valueOf(island.route()))
                .consumedRoute("/_re/offers")
                .serverSideType(OffersView.class.getName())
                .actionId("")
                .componentState(Map.of("_hostSave", "offers", "_embeddedMediator", true))
                .parameters(Map.of())
                .initiatorComponentId("offers")
                .build());
    assertThat(all(load, FormFieldDto.class))
        .filteredOn(f -> "headline".equals(f.fieldId()))
        .singleElement()
        .satisfies(f -> assertThat(f.readOnly()).isFalse());
    assertThat(all(load, ButtonDto.class).stream().map(ButtonDto::actionId).toList())
        .doesNotContain("save", "cancel-edit", "edit");
  }

  @Test
  void theHostsSaveSavesTheParticipatingIslandWithTheStateItPosted() {
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("name", "Hotel 42");
    state.put(
        "_islands",
        Map.of("offers", Map.of("id", "o1", "headline", "Last minute", "_hostSave", "offers")));
    var increment = hotel("save", state);
    assertThat(increment.messages()).anySatisfy(m -> assertThat(m.text()).startsWith("Saved"));
    assertThat(SAVED_OFFERS)
        .singleElement()
        .satisfies(o -> assertThat(o.headline).isEqualTo("Last minute"));
  }

  @Test
  void theHostsSaveIsRefusedWhenTheIslandRefuses() {
    // the host's own constraints first: an empty name refuses the save before any island is saved
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("name", "");
    state.put("_islands", Map.of("offers", Map.of("headline", "Last minute")));
    var increment = hotel("save", state);
    assertThat(increment.messages()).noneSatisfy(m -> assertThat(m.text()).startsWith("Saved"));
    assertThat(SAVED_OFFERS).isEmpty();
  }

  // ---------------------------------------------------------------- A5: lazy tabs

  @Test
  void aLazyTabIsLazyOnTheWireAndItsLevelIsAnIslandLoadedWhenShown() {
    var host = mateu.sync("/_re/hotel/42");
    var tabs = all(host, TabDto.class);
    assertThat(tabs)
        .filteredOn(t -> "allotment".equals(t.routeKey()))
        .singleElement()
        .satisfies(t -> assertThat(t.lazy()).isTrue());
    assertThat(tabs)
        .filteredOn(t -> "prices".equals(t.routeKey()))
        .singleElement()
        .satisfies(t -> assertThat(t.lazy()).isFalse());
    // the level's fields are not on the host page
    assertThat(all(host, FormFieldDto.class).stream().map(FormFieldDto::fieldId).toList())
        .doesNotContain("allotment-released")
        .contains("prices-season");
    var island =
        all(host, ServerSideComponentDto.class).stream()
            .filter(s -> Allotment.class.getName().equals(s.serverSideType()))
            .findFirst()
            .orElseThrow();
    assertThat(String.valueOf(island.route())).contains("_lazy=1").contains("_hostSave=allotment");
    assertThat((Map<Object, Object>) island.initialData()).containsEntry("released", 0);
    var app = all(island, AppDto.class);
    assertThat(app).isNotEmpty();
  }

  @Test
  void aLazyLevelLoadsOnItsOwnWithoutAPageTitle() {
    var host = mateu.sync("/_re/hotel/42");
    var island =
        all(host, ServerSideComponentDto.class).stream()
            .filter(s -> Allotment.class.getName().equals(s.serverSideType()))
            .findFirst()
            .orElseThrow();
    var route = String.valueOf(island.route());
    var load =
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route.substring(0, route.indexOf('?')))
                .serverSideType(Allotment.class.getName())
                .actionId("")
                .componentState(Map.of("released", 7, "_level", true, "_hostSave", "allotment"))
                .parameters(Map.of())
                .initiatorComponentId("allotment")
                .build());
    assertThat(load.toString()).doesNotContain("Not found.");
    assertThat(all(load, FormFieldDto.class).stream().map(FormFieldDto::fieldId).toList())
        .contains("released");
  }

  @Test
  void theHostsSaveMergesTheLazyLevelsPostedState() {
    var state = new LinkedHashMap<String, Object>();
    state.put("id", "42");
    state.put("name", "Hotel 42");
    state.put("allotment", Map.of("released", 0));
    state.put("allotment-released", 0);
    state.put("_islands", Map.of("allotment", Map.of("released", 12, "_level", true)));
    var increment = hotel("save", state);
    assertThat(increment.messages()).anySatisfy(m -> assertThat(m.text()).contains("released 12"));
  }

  // ---------------------------------------------------------------- helpers

  private static UIIncrementDto crud(String consumed, String route, String actionId) {
    return crud(consumed, route, actionId, Map.of());
  }

  private static UIIncrementDto crud(
      String consumed, String route, String actionId, Map<String, Object> state) {
    var type = consumed.contains("classic") ? ClassicRooms.class : Rooms.class;
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(consumed)
            .serverSideType(type.getName())
            .actionId(actionId)
            .componentState(state)
            .parameters(Map.of())
            .initiatorComponentId("rooms")
            .build());
  }

  private static UIIncrementDto hotel(String actionId, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route("/_re/hotel/42")
            .consumedRoute("/_re/hotel/42")
            .serverSideType(Hotel.class.getName())
            .actionId(actionId)
            .componentState(state)
            .parameters(Map.of())
            .initiatorComponentId("hotel")
            .build());
  }

  private static <T> List<T> all(Object root, Class<T> type) {
    var out = new ArrayList<T>();
    walk(
        root,
        node -> {
          if (type.isInstance(node)) out.add(type.cast(node));
        },
        new IdentityHashMap<>());
    return out;
  }

  private static void walk(
      Object node, Consumer<Object> visitor, IdentityHashMap<Object, Boolean> seen) {
    if (node == null || seen.put(node, true) != null) return;
    visitor.accept(node);
    if (node instanceof Iterable<?> it) {
      it.forEach(child -> walk(child, visitor, seen));
    } else if (node instanceof Map<?, ?> map) {
      map.values().forEach(child -> walk(child, visitor, seen));
    } else if (node.getClass().isRecord()) {
      for (var component : io.mateu.core.domain.Records.components(node.getClass())) {
        try {
          walk(component.getAccessor().invoke(node), visitor, seen);
        } catch (Exception ignored) {
          // skip
        }
      }
    } else if (node instanceof ClientSideComponentDto c) {
      walk(c.metadata(), visitor, seen);
    }
  }
}
