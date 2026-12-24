package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.FieldDataType;
import io.mateu.uidl.data.FormField;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

/** What a renderer gets that does not load parts after the page, and what it may send back. */
class LoadFallbackTest {

  static final List<String> SAVED = new ArrayList<>();

  /** Nothing of its form is filled: the part only shows something. */
  @UI("/shows")
  public static class Shows {
    public String title = "typed here";

    @Load(url = "/figures", proxy = true)
    Component figures =
        Card.builder().id("figures").content(new Text("Open: ${state.open}")).build();

    @Button
    @Action(validationRequired = true)
    void store() {
      SAVED.add(title);
    }

    @Button
    @Action(validationRequired = false)
    void fetch() {
      SAVED.add("fetched");
    }
  }

  /** The part fills a field that is somewhere else, and nothing on the page validates. */
  @UI("/fills")
  public static class Fills {
    public String elsewhere;

    @Load(url = "/figures", proxy = true, into = "elsewhere")
    Component figures = Card.builder().id("figures").content(new Text("figures")).build();

    @Button
    @Action(validationRequired = false)
    void store() {
      SAVED.add("fills");
    }
  }

  /** The part has a field that nothing fills. */
  @UI("/holds")
  public static class Holds {
    @Load(url = "/figures", proxy = true, into = "open")
    Component figures =
        Card.builder()
            .id("figures")
            .content(FormField.builder().id("inside").dataType(FieldDataType.string).build())
            .build();

    @Button
    void store() {
      SAVED.add("holds");
    }
  }

  /** Made in code: nothing declares its load, and only some records have it. */
  @UI("/in-code")
  public static class InCode implements io.mateu.uidl.interfaces.ComponentTreeSupplier {
    public String kind = "loads";
    public String notes;

    @Override
    public Component component(HttpRequest httpRequest) {
      var notes = FormField.builder().id("notes").dataType(FieldDataType.string).build();
      return "loads".equals(kind)
          ? new io.mateu.uidl.data.LoadedPart(
              "notes",
              notes,
              io.mateu.uidl.data.Load.builder()
                  .source(
                      io.mateu.uidl.data.RestDataSource.builder()
                          .url("/figures")
                          .proxy(true)
                          .build())
                  .build())
          : notes;
    }

    @Button
    void store() {
      SAVED.add(kind);
    }
  }

  /** A role locks one of the two, so it is dropped for the others when loads are supported. */
  public static class Mixed implements Identifiable {
    public String id = "G-1";

    @ReadOnlyUnless(roles = "editor")
    public String name = "stored";

    public String notes = "stored notes";

    @io.mateu.uidl.annotations.HiddenInList
    @Load(
        url = "/filled",
        proxy = true,
        into = {"name", "notes"})
    Component person = Card.builder().id("person").content(new Text("person")).build();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/mixed")
  public static class MixedPage extends Mixed {
    @Button
    void store() {
      SAVED.add("mixed");
    }
  }

  @UI("/mixed-crud")
  public static class MixedCrud extends AutoCrud<Mixed> {
    @Override
    public CrudStore<Mixed> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Mixed> findById(String id) {
          return Optional.of(new Mixed());
        }

        @Override
        public String save(Mixed one) {
          SAVED.add("crud");
          return "G-1";
        }

        @Override
        public List<Mixed> findAll() {
          return List.of(new Mixed());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @UI("/mixed-view")
  public static class MixedView extends AutoEditableView<Mixed> {
    @Override
    public Mixed load(HttpRequest httpRequest) {
      return new Mixed();
    }

    @Override
    public void persist(Mixed one, HttpRequest httpRequest) {
      SAVED.add("island " + one.notes);
    }
  }

  public static class PlainNotes {
    public String notes = "stored notes";
  }

  @UI("/plain-notes-view")
  public static class PlainNotesView extends AutoEditableView<PlainNotes> {
    @Override
    public PlainNotes load(HttpRequest httpRequest) {
      return new PlainNotes();
    }

    @Override
    public void persist(PlainNotes one, HttpRequest httpRequest) {
      SAVED.add("plain " + one.notes);
    }
  }

  @UI("/host")
  public static class Host {
    public String title = "host";

    @Inline(participatesInHostSave = true)
    public MixedView loads = new MixedView();

    @Inline(participatesInHostSave = true)
    public PlainNotesView plain = new PlainNotesView();

    @Button
    @Action(validationRequired = true)
    void store() {
      SAVED.add("host");
    }
  }

  @UI("/orders")
  public static class Orders implements Listing<Orders.Order> {
    public record Order(
        String id, @Load(url = "/stock/${row.id}", proxy = true, valuePath = "n") Integer stock) {}

    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Order("O-1", 7), new Order("O-2", 8)));
    }

    @io.mateu.uidl.annotations.ListToolbarButton
    Object pick(HttpRequest httpRequest) {
      return new Message("picked " + httpRequest.getSelectedRows(Order.class));
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String NOTICE = "This part isn't available in this version of the app yet.";
  private static final AtomicInteger ASKED = new AtomicInteger();
  private static HttpServer upstream;
  private TestMateu mateu;

  @BeforeAll
  static void serve() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          ASKED.incrementAndGet();
          var bytes =
              "{\"open\":3,\"name\":\"Ann\",\"notes\":\"x\",\"n\":5}"
                  .getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, bytes.length);
          exchange.getResponseBody().write(bytes);
          exchange.close();
        });
    upstream.start();
    System.setProperty(
        "mateu.self-base-url", "http://127.0.0.1:" + upstream.getAddress().getPort());
  }

  @AfterAll
  static void stop() {
    upstream.stop(0);
    System.clearProperty("mateu.self-base-url");
  }

  @BeforeEach
  void boot() {
    SAVED.clear();
    ASKED.set(0);
    mateu =
        TestMateu.withUis(
            Shows.class,
            Fills.class,
            Holds.class,
            MixedPage.class,
            MixedCrud.class,
            Host.class,
            InCode.class,
            MixedView.class,
            PlainNotesView.class,
            Orders.class);
  }

  @AfterEach
  void close() {
    mateu.close();
  }

  private JsonNode answer(
      Class<?> page,
      String path,
      String action,
      Map<String, Object> state,
      Map<String, Object> parameters,
      String... roles) {
    var route = page.getAnnotation(UI.class).value();
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route + path)
                .consumedRoute(route)
                .serverSideType(page.getName())
                .actionId(action)
                .componentState(state)
                .parameters(parameters)
                .build(),
            roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)));
  }

  private String run(Class<?> page, String path, String action, String... roles) {
    return answer(page, path, action, Map.of(), Map.of(), roles).toString();
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = {"other/1 wire/3.0 flows/1", "other/1 preloads/1", "other/1 loads/x"})
  void aPartThatOnlyShowsSomethingIsANoticeAndTheRestIsServed(String renderer) {
    mateu.renderer(renderer);
    assertThat(run(Shows.class, "", ""))
        .contains(NOTICE, "\"fieldId\":\"title\"", "\"store\"")
        .doesNotContain("\"load\":{", "state.open");
    answer(Shows.class, "", "store", Map.of("title", "mine"), Map.of());
    assertThat(SAVED).containsExactly("mine");
    assertThat(ASKED).hasValue(0);
  }

  @ParameterizedTest
  @NullSource
  @ValueSource(strings = "other/1 wire/3.0 flows/1")
  void anActionIsNotRunToLoadAPart(String renderer) {
    mateu.renderer(renderer);
    assertThat(answer(Shows.class, "", "fetch", Map.of(), Map.of("_load", "figures")).toString())
        .contains(NOTICE);
    assertThat(SAVED).isEmpty();
    // the same action, asked for by the user
    answer(Shows.class, "", "fetch", Map.of(), Map.of());
    assertThat(SAVED).containsExactly("fetched");
    mateu.renderer(TestMateu.LOADS_LATER);
    answer(Shows.class, "", "fetch", Map.of(), Map.of("_load", "figures"));
    assertThat(SAVED).containsExactly("fetched", "fetched");
  }

  @Test
  void whoLoadsLaterGetsTheLoad() {
    mateu.renderer("vaadin/1 wire/3.0 flows/1 loads/1");
    assertThat(run(Shows.class, "", ""))
        .contains("\"load\":{", "state.open")
        .doesNotContain(NOTICE);
  }

  @ParameterizedTest
  @ValueSource(classes = {Fills.class, Holds.class, MixedPage.class})
  void aFormOneOfWhosePartsFillsOrHoldsAFieldIsANoticeWhole(Class<?> page) {
    for (var roles : List.of(new String[0], new String[] {"editor"})) {
      assertThat(run(page, "", "", roles))
          .contains(NOTICE)
          .doesNotContain("\"load\":{", "\"fieldId\"", "\"actionId\":\"store\"");
      assertThat(run(page, "", "store", roles)).contains(NOTICE);
    }
    assertThat(SAVED).isEmpty();
    mateu.renderer(TestMateu.LOADS_LATER);
    assertThat(run(page, "", "", "editor")).contains("\"fieldId\"").doesNotContain(NOTICE);
    run(page, "", "store", "editor");
    assertThat(SAVED).hasSize(1);
  }

  /** Nothing has been drawn since the server started: the save says it all. */
  @Test
  void theFirstSaveOfAFormMadeInCodeIsJudgedToo() {
    assertThat(answer(InCode.class, "", "store", Map.of("kind", "plain"), Map.of()).toString())
        .doesNotContain(NOTICE);
    assertThat(answer(InCode.class, "", "store", Map.of("kind", "loads"), Map.of()).toString())
        .contains(NOTICE);
    assertThat(SAVED).containsExactly("plain");
  }

  @Test
  void theFrameworksOwnPageOfARecordOnlyLosesThePart() {
    assertThat(run(MixedCrud.class, "/G-1", ""))
        .contains(NOTICE, "stored notes", "\"edit\"")
        .doesNotContain("\"load\":{");
    assertThat(run(MixedCrud.class, "/G-1/edit", ""))
        .contains(NOTICE)
        .doesNotContain("\"fieldId\"");
  }

  @Test
  void anIslandThatWasANoticeIsDroppedAndTheOthersAreSaved() {
    // each island as it was drawn for a renderer that has it all
    mateu.renderer(TestMateu.LOADS_LATER);
    var page = answer(Host.class, "", "", Map.of(), Map.of(), "editor");
    var islands = new HashMap<String, Object>();
    islands.put("loads", typed(page, MixedView.class));
    islands.put("plain", typed(page, PlainNotesView.class));
    Map<String, Object> state = Map.of("title", "x", "_islands", islands);

    mateu.renderer(null);
    answer(Host.class, "", "store", state, Map.of(), "editor");
    assertThat(SAVED).contains("host", "plain typed").doesNotContain("island typed");

    SAVED.clear();
    mateu.renderer(TestMateu.LOADS_LATER);
    answer(Host.class, "", "store", state, Map.of(), "editor");
    assertThat(SAVED).contains("host", "plain typed", "island typed");
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> typed(JsonNode page, Class<?> island) {
    for (var node : page.findParents("serverSideType")) {
      if (island.getName().equals(node.path("serverSideType").asText())) {
        var state =
            new HashMap<String, Object>(JSON.convertValue(node.path("initialData"), Map.class));
        state.put("notes", "typed");
        return state;
      }
    }
    throw new AssertionError("no island " + island + " in " + page);
  }

  @Test
  void aColumnThatLoadsIsAnEmptyOneWithANoticeOfItsOwn() {
    assertThat(run(Orders.class, "", ""))
        .contains("Stock isn't available in this version of the app yet.")
        .doesNotContain("\"load\":{");
    var rows = answer(Orders.class, "", "search", Map.of(), Map.of()).findPath("content");
    assertThat(rows).hasSize(2);
    for (var row : rows) {
      assertThat(row.has("stock")).isTrue();
      assertThat(row.path("stock").isNull()).isTrue();
      assertThat(row.has("_seals")).isFalse();
    }
    var picked =
        answer(
            Orders.class,
            "",
            "pick",
            Map.of("crud_selected_items", JSON.convertValue(List.of(rows.get(0)), List.class)),
            Map.of());
    assertThat(picked.toString()).contains("O-1");
    var cell = Map.<String, Object>of("_sourceKind", "cell", "_sourceId", "crud.stock");
    assertThat(answer(Orders.class, "", "__restfetch__", Map.of(), cell).toString())
        .contains("\"reason\":\"refused\"");
    assertThat(ASKED).hasValue(0);

    mateu.renderer(TestMateu.LOADS_LATER);
    assertThat(run(Orders.class, "", "")).contains("\"load\":{").doesNotContain(NOTICE);
    assertThat(
            answer(Orders.class, "", "search", Map.of(), Map.of())
                .findPath("content")
                .path(0)
                .has("_seals"))
        .isTrue();
  }
}
