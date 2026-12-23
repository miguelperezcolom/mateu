package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.PostHydrationHandler;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.io.IOException;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The Java half of the {@code places} of {@code conformance/lists-in-tabs/page-kinds.json}: every
 * place a page can show a list × every kind of list keeps the parent the page gave it, and never
 * answers for another, nor for none.
 */
class ListPlacesSyncTest {

  static final ObjectMapper JSON = io.mateu.core.infra.WireMapper.shared();
  static final Path SPEC = Path.of("../../../conformance/lists-in-tabs/page-kinds.json");
  static final List<String> STORE = new ArrayList<>();

  public static class Row implements Identifiable {
    public String id = "r1";

    @Override
    public String id() {
      return id;
    }
  }

  private static List<Row> asked(String parentId) {
    STORE.add(parentId);
    return List.of(new Row());
  }

  private static CrudStore<Row> storeOf(java.util.function.Supplier<String> parentId) {
    return new CrudStore<>() {
      @Override
      public Optional<Row> findById(String id) {
        return asked(parentId.get()).stream().findFirst();
      }

      @Override
      public List<Row> findAll() {
        return asked(parentId.get());
      }

      @Override
      public String save(Row entity) {
        asked(parentId.get());
        return "r1";
      }

      @Override
      public void deleteAllById(List<String> selectedIds) {
        asked(parentId.get());
      }
    };
  }

  @UI("/places/crud")
  public static class Crud extends AutoCrud<Row> {
    String parentId;

    static Crud of(String parentId) {
      var list = new Crud();
      list.parentId = parentId;
      return list;
    }

    @Override
    public CrudStore<Row> store() {
      return storeOf(() -> parentId);
    }
  }

  public static class CrudHomeless extends AutoCrud<Row> {
    String parentId;

    static CrudHomeless of(String parentId) {
      var list = new CrudHomeless();
      list.parentId = parentId;
      return list;
    }

    @Override
    public CrudStore<Row> store() {
      return storeOf(() -> parentId);
    }
  }

  @UI("/places/listing")
  public static class Plain implements Listing<Row> {
    @Hidden public String parentId;

    static Plain of(String parentId) {
      var list = new Plain();
      list.parentId = parentId;
      return list;
    }

    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(asked(parentId));
    }
  }

  public static class PlainHomeless implements Listing<Row> {
    @Hidden public String parentId;

    static PlainHomeless of(String parentId) {
      var list = new PlainHomeless();
      list.parentId = parentId;
      return list;
    }

    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(asked(parentId));
    }
  }

  public static class SubresourcePage {
    public String parentId;

    @Subresource(context = "parentId")
    public Crud crud;

    @Subresource(context = "parentId")
    public CrudHomeless crudHomeless;

    @Subresource(context = "parentId")
    public Plain plain;

    @Subresource(context = "parentId")
    public PlainHomeless plainHomeless;
  }

  public static class Section {
    public String parentId;

    @Subresource(context = "parentId")
    public Crud crud;

    @Subresource(context = "parentId")
    public CrudHomeless crudHomeless;

    @Subresource(context = "parentId")
    public Plain plain;

    @Subresource(context = "parentId")
    public PlainHomeless plainHomeless;
  }

  public static class SectionPage implements PostHydrationHandler {
    public String parentId;
    public Section section = new Section();

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      section = new Section();
      section.parentId = parentId;
    }
  }

  public static class HeldCrud implements PostHydrationHandler {
    public String parentId;
    public Crud list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = Crud.of(parentId);
    }
  }

  public static class HeldCrudHomeless implements PostHydrationHandler {
    public String parentId;
    public CrudHomeless list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = CrudHomeless.of(parentId);
    }
  }

  public static class HeldPlain implements PostHydrationHandler {
    public String parentId;
    public Plain list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = Plain.of(parentId);
    }
  }

  public static class HeldPlainHomeless implements PostHydrationHandler {
    public String parentId;
    public PlainHomeless list;

    @Override
    public void onHydrated(HttpRequest httpRequest) {
      list = PlainHomeless.of(parentId);
    }
  }

  public static class TreePage implements ComponentTreeSupplier {
    public String parentId;

    @Override
    public Component component(HttpRequest httpRequest) {
      return VerticalLayout.builder()
          .content(
              List.of(
                  new EmbeddedView(Crud.of(parentId)),
                  new EmbeddedView(CrudHomeless.of(parentId)),
                  new EmbeddedView(Plain.of(parentId)),
                  new EmbeddedView(PlainHomeless.of(parentId))))
          .build();
    }
  }

  public static class OpeningPage {
    public String parentId;

    @Button
    public Object dialogCrud() {
      return Dialog.builder().headerTitle("d").content(new EmbeddedView(Crud.of(parentId))).build();
    }

    @Button
    public Object dialogCrudHomeless() {
      return Dialog.builder()
          .headerTitle("d")
          .content(new EmbeddedView(CrudHomeless.of(parentId)))
          .build();
    }

    @Button
    public Object dialogPlain() {
      return Dialog.builder()
          .headerTitle("d")
          .content(new EmbeddedView(Plain.of(parentId)))
          .build();
    }

    @Button
    public Object dialogPlainHomeless() {
      return Dialog.builder()
          .headerTitle("d")
          .content(new EmbeddedView(PlainHomeless.of(parentId)))
          .build();
    }

    @Button
    public Object drawerCrud() {
      return Drawer.builder().headerTitle("d").content(new EmbeddedView(Crud.of(parentId))).build();
    }

    @Button
    public Object drawerCrudHomeless() {
      return Drawer.builder()
          .headerTitle("d")
          .content(new EmbeddedView(CrudHomeless.of(parentId)))
          .build();
    }

    @Button
    public Object drawerPlain() {
      return Drawer.builder()
          .headerTitle("d")
          .content(new EmbeddedView(Plain.of(parentId)))
          .build();
    }

    @Button
    public Object drawerPlainHomeless() {
      return Drawer.builder()
          .headerTitle("d")
          .content(new EmbeddedView(PlainHomeless.of(parentId)))
          .build();
    }

    @Button
    public Object returnedCrud() {
      return Crud.of(parentId);
    }

    @Button
    public Object returnedCrudHomeless() {
      return CrudHomeless.of(parentId);
    }

    @Button
    public Object returnedPlain() {
      return Plain.of(parentId);
    }

    @Button
    public Object returnedPlainHomeless() {
      return PlainHomeless.of(parentId);
    }
  }

  static final Map<String, Class<?>> LISTS = new LinkedHashMap<>();
  static final Map<String, Class<?>> PLACES = new LinkedHashMap<>();

  static {
    LISTS.put("crud", Crud.class);
    LISTS.put("crud-homeless", CrudHomeless.class);
    LISTS.put("listing", Plain.class);
    LISTS.put("listing-homeless", PlainHomeless.class);
    PLACES.put("subresource", SubresourcePage.class);
    PLACES.put("held", HeldCrud.class);
    PLACES.put("section", SectionPage.class);
    PLACES.put("dialog", OpeningPage.class);
    PLACES.put("drawer", OpeningPage.class);
    PLACES.put("tree", TreePage.class);
    PLACES.put("returned", OpeningPage.class);
  }

  /**
   * What Java draws no list for: a crud with no route of its own held in a field (its island would
   * load the page it is in, so it says so), and a plain listing held in one. Nothing there answers
   * for anybody.
   */
  static final List<String> NOT_DRAWN =
      List.of("held/crud-homeless", "held/listing", "held/listing-homeless");

  private static Class<?> pageOf(String place, String list) {
    return place.equals("held") ? HELD.get(list) : PLACES.get(place);
  }

  static final Map<String, Class<?>> HELD =
      Map.of(
          "crud", HeldCrud.class,
          "crud-homeless", HeldCrudHomeless.class,
          "listing", HeldPlain.class,
          "listing-homeless", HeldPlainHomeless.class);

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return Stream.concat(PLACES.values().stream(), HELD.values().stream())
          .distinct()
          .map(
              page ->
                  RouteEntry.of("places/" + page.getSimpleName() + "/:parentId", page.getName()))
          .toList();
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Crud.class, Plain.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void clear() {
    STORE.clear();
  }

  @Test
  void everyPlaceAndEveryListIsWalked() throws IOException {
    var places = JSON.readTree(SPEC.toFile()).path("places");
    assertThat(PLACES.keySet())
        .containsExactlyInAnyOrderElementsOf(JSON.convertValue(places.path("names"), List.class));
    var lists = new ArrayList<String>();
    places.path("lists").fieldNames().forEachRemaining(lists::add);
    assertThat(LISTS.keySet()).containsExactlyInAnyOrderElementsOf(lists);
  }

  static Stream<Arguments> cases() {
    return PLACES.keySet().stream()
        .flatMap(place -> LISTS.keySet().stream().map(list -> Arguments.of(place, list)));
  }

  @ParameterizedTest(name = "{1} in {0}")
  @MethodSource("cases")
  void aListKeepsTheParentItsPageGaveIt(String place, String list) {
    var drawn = drawn(place, list, "{}");
    if (NOT_DRAWN.contains(place + "/" + list)) {
      assertThat(drawn).isNull();
      return;
    }
    assertThat(drawn).as("the list is drawn").isNotNull();
    ask(drawn, list);
    assertThat(STORE).as("honest").isNotEmpty().containsOnly("A");
    // without its seal it is refused, or answers for its own parent: never for none
    STORE.clear();
    askOrBeRefused(stripped(drawn), list);
    assertThat(STORE).as("without its seal").allMatch("A"::equals);
    STORE.clear();
    var forged = drawn(place, list, "{\"parentId\":\"B\",\"section\":{\"parentId\":\"B\"}}");
    if (forged != null) {
      askOrBeRefused(forged, list);
      assertThat(STORE).as("forged").allMatch("A"::equals);
    }
  }

  private record Drawn(String route, ObjectNode state) {}

  private static Drawn drawn(String place, String list, String state) {
    var page = pageOf(place, list);
    var route = "/places/" + page.getSimpleName() + "/A";
    var action = page == OpeningPage.class ? place + LISTS.get(list).getSimpleName() : "";
    var answer = send(route, route, page.getName(), action, json(state));
    STORE.clear();
    for (var node :
        ListsInTabsJourneyTest.Tab.all(answer, "serverSideType", LISTS.get(list).getName())) {
      if (node.path("initialData") instanceof ObjectNode initial && !initial.isEmpty()) {
        return new Drawn(node.path("route").asText(route), initial);
      }
    }
    for (var fragment : answer.path("fragments")) {
      if (LISTS
              .get(list)
              .getName()
              .equals(fragment.path("component").path("serverSideType").asText())
          && fragment.path("state") instanceof ObjectNode sent) {
        return new Drawn(fragment.path("component").path("route").asText(route), sent);
      }
    }
    return null;
  }

  private static Drawn stripped(Drawn drawn) {
    var state = drawn.state().deepCopy();
    state.remove("_seal");
    return new Drawn(drawn.route().replaceAll("&_seal=[^&]*", ""), state);
  }

  private static void ask(Drawn drawn, String list) {
    send(
        drawn.route(),
        drawn.route().split("\\?")[0],
        LISTS.get(list).getName(),
        "search",
        drawn.state());
  }

  private static void askOrBeRefused(Drawn drawn, String list) {
    try {
      ask(drawn, list);
    } catch (RuntimeException refused) {
      assertThat(io.mateu.core.application.security.MateuForbiddenException.find(refused))
          .isNotNull();
    }
  }

  private static ObjectNode json(String text) {
    try {
      return (ObjectNode) JSON.readTree(text);
    } catch (IOException e) {
      throw new IllegalArgumentException(e);
    }
  }

  @SuppressWarnings("unchecked")
  private static JsonNode send(
      String route, String consumed, String type, String action, ObjectNode state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(consumed)
                .serverSideType(type)
                .actionId(action)
                .initiatorComponentId("t")
                .componentState(JSON.convertValue(state, Map.class))
                .parameters(Map.of())
                .build()));
  }
}
