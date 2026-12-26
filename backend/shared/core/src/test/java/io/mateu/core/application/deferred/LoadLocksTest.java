package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.declarative.orchestrators.editableview.EditableView;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Inline;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * What a source may fill, for two callers of the same page: one with the role and one without; and
 * what a save after a late value is worth. With the two ways the adapters register their pages.
 */
class LoadLocksTest {

  enum Pages {
    ROUTED_CLASSES,
    ROUTE_RESOLVERS
  }

  static String storedName;
  static String storedNotes;
  static String seen;
  static String saved;
  static String booking;

  private static Card card(String id) {
    return Card.builder().id(id).content(new Text(id)).build();
  }

  /** A part whose source fills a field a role locks and one everybody edits. */
  @UI("/mixed")
  static class Mixed {
    @ReadOnlyUnless(roles = "editor")
    String name = storedName;

    String notes = storedNotes;

    @Load(
        url = "/person",
        proxy = true,
        into = {"name", "notes"})
    Component person = card("person");

    @Button
    void save() {
      storedName = name;
      storedNotes = notes;
    }
  }

  /** A part whose source fills only what the role locks. */
  @UI("/locked")
  static class Locked {
    @ReadOnlyUnless(roles = "editor")
    String name = storedName;

    String notes = storedNotes;

    @Load(url = "/person", proxy = true, into = "name")
    Component person = card("person");

    @Button
    void save() {
      storedName = name;
      storedNotes = notes;
    }
  }

  /** What nobody edits is only shown: a source fills it for everybody. */
  @UI("/shown")
  static class Shown {
    @ReadOnly String total;

    String notes = storedNotes;

    @Load(
        url = "/person",
        proxy = true,
        into = {"total", "notes"})
    Component person = card("person");

    @Button
    void save() {
      storedNotes = notes;
    }
  }

  /** Figures an action loads: one a role locks, one nobody edits. */
  @UI("/figures")
  static class Figures {
    @ReadOnlyUnless(roles = "editor")
    String total = "the page's";

    @ReadOnly String sum;

    @Load(
        action = "loadFigures",
        into = {"total", "sum"})
    Component figures = card("figures");

    @Button
    void loadFigures() {
      total = "loaded";
      sum = "loaded";
    }

    /** Never what came back in the fields: computed again. */
    @Button
    void save() {
      seen = total;
      saved = computed();
    }

    private static String computed() {
      return "computed";
    }
  }

  public record Line(String id, String bookingId) {}

  public static class Lines implements Listing<Line> {
    public String bookingId;

    @Override
    public ListingData<Line> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Line("L-1", bookingId)));
    }
  }

  /** A page whose list is about a field its user cannot edit. */
  @UI("/booking")
  static class Booking {
    @ReadOnly String bookingId;

    String notes;

    @Subresource(context = "bookingId")
    Lines lines = new Lines();

    @Load(action = "loadBooking", into = "bookingId")
    Component loaded = card("loaded");

    @Load(url = "/booking-id", proxy = true, into = "bookingId")
    Component wrong = card("wrong");

    @Button
    void loadBooking() {
      bookingId = bookingId == null ? "B-loaded" : bookingId + "-loaded";
    }

    @Button
    void save() {
      booking = bookingId;
      bookingId = "B-saved";
    }
  }

  /** A level of a page, posted with the page's save. */
  public static class Terms {
    @ReadOnlyUnless(roles = "editor")
    String name;

    String notes;

    @Load(
        url = "/person",
        proxy = true,
        into = {"name", "notes"})
    Component person = card("person");
  }

  public static class Doc {
    @ReadOnlyUnless(roles = "editor")
    public String name;

    public String notes;

    @Load(
        url = "/person",
        proxy = true,
        into = {"name", "notes"})
    Component person = card("person");
  }

  @UI("/doc-view")
  public static class DocView extends EditableView<Doc, Doc> {
    @Override
    public Doc view(HttpRequest httpRequest) {
      return new Doc();
    }

    @Override
    public Doc editor(HttpRequest httpRequest) {
      return new Doc();
    }

    @Override
    public void save(HttpRequest httpRequest) {
      SAVED.add("island");
    }
  }

  /** Two islands take part in its save. */
  @UI("/host")
  static class Host {
    String title;

    Terms terms = new Terms();

    @Inline(participatesInHostSave = true)
    DocView doc = new DocView();

    @Button
    void save() {
      SAVED.add("host");
    }
  }

  static final List<String> SAVED = new java.util.ArrayList<>();

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Map<String, Object> PART =
      Map.of("_sourceKind", "part", "_sourceId", "person");
  private static final Map<String, Object> TYPED = Map.of("name", "forged", "notes", "typed");
  private static final String REFUSAL =
      "person isn't available to you, so this can't be saved. Cancel to leave without saving.";
  private static HttpServer upstream;
  private TestMateu mateu;

  @BeforeAll
  static void serve() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          var bytes = "{\"name\":\"Ann\"}".getBytes(StandardCharsets.UTF_8);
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
  void store() {
    storedName = "stored";
    storedNotes = "stored notes";
    seen = saved = booking = null;
    SAVED.clear();
  }

  @AfterEach
  void close() {
    if (mateu != null) {
      mateu.close();
    }
  }

  private void boot(Pages pages) {
    Class<?>[] uis = {
      Mixed.class,
      Locked.class,
      Shown.class,
      Figures.class,
      Booking.class,
      Host.class,
      DocView.class
    };
    mateu =
        pages == Pages.ROUTED_CLASSES
            ? TestMateu.withUis(uis)
            : TestMateu.withCompiledRouteResolvers(uis);
    mateu.renderer(TestMateu.LOADS_LATER);
  }

  private ObjectNode run(
      Class<?> page,
      String action,
      Map<String, Object> state,
      Map<String, Object> parameters,
      String... roles) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(page.getAnnotation(UI.class).value())
                .serverSideType(page.getName())
                .actionId(action)
                .componentState(state)
                .parameters(parameters)
                .build(),
            roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)));
  }

  private String page(Class<?> page, String... roles) {
    return run(page, "", Map.of(), Map.of(), roles).toString();
  }

  private String part(Class<?> page, String... roles) {
    return run(page, "__restfetch__", Map.of(), PART, roles).toString();
  }

  private String save(Class<?> page, Map<String, Object> state, String... roles) {
    return run(page, "save", state, Map.of(), roles).toString();
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> stateAfter(
      Class<?> page, String action, Map<String, Object> state, String... roles) {
    var answer = run(page, action, state, Map.of(), roles);
    for (var fragment : answer.path("fragments")) {
      if (fragment.path("state").isObject()) {
        return JSON.convertValue(fragment.path("state"), Map.class);
      }
    }
    throw new AssertionError("no state in " + answer);
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void whoCanEditItAllGetsTheLoadAndSaves(Pages pages) {
    boot(pages);
    assertThat(page(Mixed.class, "editor")).contains("/person");
    assertThat(part(Mixed.class, "editor")).contains("\"_restfetch\":{\"found\":true");
    assertThat(save(Mixed.class, TYPED, "editor")).doesNotContain("isn't available to you");
    assertThat(List.of(storedName, storedNotes)).containsExactly("forged", "typed");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void whoCannotEditSomeOfItGetsThePartWithoutItsLoadAndCannotSave(Pages pages) {
    boot(pages);
    assertThat(page(Mixed.class)).contains("\"id\":\"person\"").doesNotContain("/person");
    assertThat(part(Mixed.class)).contains("\"reason\":\"refused\"");
    assertThat(save(Mixed.class, TYPED)).contains(REFUSAL);
    assertThat(List.of(storedName, storedNotes)).containsExactly("stored", "stored notes");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void whatOnlyTheRoleEditsKeepsItsStoredValueAtASave(Pages pages) {
    boot(pages);
    assertThat(page(Locked.class)).doesNotContain("/person");
    assertThat(part(Locked.class)).contains("\"reason\":\"refused\"");
    assertThat(save(Locked.class, TYPED)).doesNotContain("isn't available to you");
    assertThat(List.of(storedName, storedNotes)).containsExactly("stored", "typed");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void whatIsReadOnlyForEverybodyIsFilledForEverybody(Pages pages) {
    boot(pages);
    assertThat(page(Shown.class)).contains("/person");
    assertThat(part(Shown.class)).contains("\"_restfetch\":{\"found\":true");
    assertThat(save(Shown.class, TYPED)).doesNotContain("isn't available to you");
    assertThat(storedNotes).isEqualTo("typed");
  }

  static Stream<Arguments> pagesWithAndWithoutTheSeal() {
    return Stream.of(Pages.values())
        .flatMap(p -> Stream.of(Arguments.of(p, true), Arguments.of(p, false)));
  }

  /**
   * With the page's seal and without it: who leaves it out decides what is read-only for everybody,
   * so an action computes such a value again and never takes it from the request.
   */
  @ParameterizedTest
  @MethodSource("pagesWithAndWithoutTheSeal")
  void aForgedValueOfARoleLockedFieldIsDroppedAndNotRestoredFromTheSeal(
      Pages pages, boolean sealedToo) {
    boot(pages);
    var state = stateAfter(Figures.class, "loadFigures", Map.of());
    assertThat(state).containsEntry("total", "loaded").containsEntry("sum", "loaded");
    state.put("total", "forged");
    state.put("sum", "forged");
    if (!sealedToo) {
      state.remove("_pageSeal");
    }
    assertThat(save(Figures.class, state)).doesNotContain("isn't available to you");
    // what the page's own code gives it: neither the request's nor the one loaded before
    assertThat(List.of(seen, saved)).containsExactly("the page's", "computed");
    save(Figures.class, state, "editor");
    assertThat(List.of(seen, saved)).containsExactly("forged", "computed"); // theirs to write
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aSourceMayNotFillWhatThePagesListsAreAbout(Pages pages) {
    boot(pages);
    assertThat(page(Booking.class))
        .contains("\"id\":\"wrong\"")
        .doesNotContain("/booking-id")
        .contains("\"action\":\"loadBooking\""); // an action may
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aSaveAnsweredAfterTheLoadWasAskedWins(Pages pages) {
    boot(pages);
    var first = stateAfter(Booking.class, "loadBooking", Map.of());
    var after = stateAfter(Booking.class, "save", first);
    assertThat(booking).isEqualTo("B-loaded");
    assertThat(after).containsEntry("bookingId", "B-saved");
    stateAfter(Booking.class, "loadBooking", first); // answered late, and not merged
    save(Booking.class, after);
    assertThat(booking).isEqualTo("B-saved");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aLoadRunAgainAfterTheSaveIsTheOneThatCounts(Pages pages) {
    boot(pages);
    var first = stateAfter(Booking.class, "loadBooking", Map.of());
    var after = stateAfter(Booking.class, "save", first);
    var again = stateAfter(Booking.class, "loadBooking", after);
    save(Booking.class, again);
    assertThat(booking).isEqualTo("B-saved-loaded"); // computed from what the save left
    // the value of one with the seal of the other is nobody's to say
    after.put("bookingId", "B-forged");
    save(Booking.class, after);
    assertThat(booking).isEqualTo("B-saved");
  }

  static Stream<Arguments> pagesAndIslands() {
    return Stream.of(Pages.values())
        .flatMap(p -> Stream.of(Arguments.of(p, "terms"), Arguments.of(p, "doc")));
  }

  @ParameterizedTest
  @MethodSource("pagesAndIslands")
  void aPartLeftBlankInAPostedIslandKeepsItsHostFromSaving(Pages pages, String island) {
    boot(pages);
    var posted = new java.util.LinkedHashMap<String, Object>();
    posted.put("doc", Map.of("notes", "typed")); // saved first, were the refusal late
    posted.put(island, Map.of("notes", "typed"));
    Map<String, Object> state = Map.of("title", "x", "_islands", posted);
    assertThat(save(Host.class, state)).contains(REFUSAL);
    assertThat(SAVED).isEmpty();
    assertThat(save(Host.class, state, "editor")).doesNotContain("isn't available to you");
    assertThat(SAVED).containsExactly("island", "host");
    SAVED.clear();
    // an island nobody opened is not posted, and says nothing
    assertThat(save(Host.class, Map.of("title", "x"))).doesNotContain("isn't available to you");
    assertThat(SAVED).containsExactly("host");
  }
}
