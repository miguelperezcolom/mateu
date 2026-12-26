package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.Creatable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Editable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * The saves the framework does itself. The form being saved is not in the page drawn from its
 * route: an editable view is drawn to be read, and a crud with a drawer is its list.
 */
class FrameworkSavesLoadTest {

  static final List<String> SAVED = new ArrayList<>();

  /** A form with a part whose source fills a field a role locks and one everybody edits. */
  public static class Guest implements Identifiable {
    public String id;

    @ReadOnlyUnless(roles = "editor")
    public String name = "stored";

    public String notes = "stored notes";

    @HiddenInList
    @Load(
        url = "/filled",
        proxy = true,
        into = {"name", "notes"})
    Component person = Card.builder().id("person").content(new Text("person")).build();

    public Guest() {}

    Guest(String id) {
      this.id = id;
    }

    @Override
    public String id() {
      return id;
    }

    @Button
    void approve() {
      SAVED.add("approve");
    }

    /** No save: it validates nothing. */
    @Button
    @Action(validationRequired = false)
    void look() {
      SAVED.add("look");
    }
  }

  private static CrudStore<Guest> guests() {
    return new CrudStore<>() {
      @Override
      public Optional<Guest> findById(String id) {
        return Optional.of(new Guest(id));
      }

      @Override
      public String save(Guest guest) {
        SAVED.add("store");
        return "G-1";
      }

      @Override
      public List<Guest> findAll() {
        return List.of(new Guest("G-1"));
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/guests")
  public static class Guests extends AutoCrud<Guest> {
    @Override
    public CrudStore<Guest> store() {
      return guests();
    }
  }

  @UI("/guests-in-a-drawer")
  public static class GuestsInADrawer extends AutoCrud<Guest> {
    @Override
    public boolean editInDrawer() {
      return true;
    }

    @Override
    public CrudStore<Guest> store() {
      return guests();
    }
  }

  @UI("/guest-view")
  public static class GuestView extends AutoEditableView<Guest> {
    @Override
    public Guest load(HttpRequest httpRequest) {
      return new Guest("G-1");
    }

    @Override
    public void persist(Guest guest, HttpRequest httpRequest) {
      SAVED.add("store");
    }
  }

  public record Row(String id, String name) {}

  @UI("/guest-listing")
  public static class GuestListing
      implements Listing<Row>, Creatable<Guest, String>, Editable<Guest, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new Row("G-1", "stored")));
    }

    @Override
    public Guest creationForm(HttpRequest httpRequest) {
      return new Guest();
    }

    @Override
    public String create(HttpRequest httpRequest) {
      SAVED.add("store");
      return "G-2";
    }

    @Override
    public Guest edit(String id, HttpRequest httpRequest) {
      return new Guest(id);
    }

    @Override
    public String save(HttpRequest httpRequest) {
      SAVED.add("store");
      return "G-1";
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper();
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
  void forget() {
    SAVED.clear();
  }

  @AfterEach
  void close() {
    if (mateu != null) {
      mateu.close();
    }
  }

  private void boot(boolean routeResolvers) {
    Class<?>[] uis = {Guests.class, GuestsInADrawer.class, GuestView.class, GuestListing.class};
    mateu = routeResolvers ? TestMateu.withCompiledRouteResolvers(uis) : TestMateu.withUis(uis);
    mateu.renderer(TestMateu.LOADS_LATER);
  }

  private String run(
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
                roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)))
        .toString();
  }

  /** The page, where its form is, what opens the form (none: its route) and what saves it. */
  static Stream<Arguments> forms() {
    return Stream.of(false, true)
        .flatMap(
            resolvers ->
                Stream.of(
                    Arguments.of(resolvers, Guests.class, "/G-1/edit", "", "save"),
                    Arguments.of(resolvers, Guests.class, "/new", "", "create"),
                    Arguments.of(resolvers, GuestsInADrawer.class, "", "edit", "save"),
                    Arguments.of(resolvers, GuestsInADrawer.class, "", "new", "create"),
                    Arguments.of(resolvers, GuestView.class, "/edit", "", "save"),
                    Arguments.of(resolvers, GuestListing.class, "/G-1/edit", "", "save"),
                    Arguments.of(resolvers, GuestListing.class, "/new", "", "create")));
  }

  private static final Map<String, Object> TYPED = Map.of("id", "G-1", "notes", "typed");

  private String save(Class<?> page, String path, String action, String... roles) {
    // as a browser does: the form's state beside the crud's
    return run(
        page,
        path,
        action,
        Map.of("id", "G-1"),
        Map.of("initiatorState", new java.util.HashMap<>(TYPED)),
        roles);
  }

  @ParameterizedTest
  @MethodSource("forms")
  void theFormIsDrawnWithoutTheLoadToWhoCannotEditSomeOfIt(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    Map<String, Object> state = Map.of("id", "G-1");
    assertThat(run(page, path, open, state, Map.of(), "editor")).contains("/filled");
    assertThat(run(page, path, open, state, Map.of()))
        .contains("\"id\":\"person\"")
        .doesNotContain("/filled");
  }

  @ParameterizedTest
  @MethodSource("forms")
  void theSaveOfAFormWithABlankPartIsRefused(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    assertThat(save(page, path, save)).contains(REFUSAL);
    assertThat(SAVED).isEmpty();
    assertThat(save(page, path, save, "editor")).doesNotContain("isn't available to you");
    assertThat(SAVED).containsExactly("store");
  }

  @ParameterizedTest
  @MethodSource("forms")
  void aBareRequestIsRefusedToo(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    assertThat(run(page, path, save, TYPED, Map.of())).contains(REFUSAL);
    assertThat(SAVED).isEmpty();
  }

  /** Validated or not, it would run on what nobody was shown. */
  @ParameterizedTest
  @MethodSource("cruds")
  void noButtonOfTheFormRunsForARendererThatWasGivenANotice(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    var prefix = "create".equals(save) ? "action-on-creation-form-" : "action-on-editor-";
    mateu.renderer(null);
    assertThat(save(page, path, prefix + "look", "editor")).contains(NOTICE);
    assertThat(save(page, path, prefix + "approve", "editor")).contains(NOTICE);
    assertThat(SAVED).isEmpty();
  }

  static Stream<Arguments> cruds() {
    return forms().filter(one -> AutoCrud.class.isAssignableFrom((Class<?>) one.get()[1]));
  }

  @ParameterizedTest
  @MethodSource("cruds")
  void aValidatedButtonOfTheFormIsASaveToo(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    var prefix = "create".equals(save) ? "action-on-creation-form-" : "action-on-editor-";
    assertThat(save(page, path, prefix + "approve")).contains(REFUSAL);
    assertThat(SAVED).isEmpty();
    save(page, path, prefix + "look");
    save(page, path, prefix + "approve", "editor");
    assertThat(SAVED).containsExactly("look", "approve");
  }

  private static final String NOTICE = "This part isn't available in this version of the app yet.";

  @ParameterizedTest
  @MethodSource("forms")
  void aRendererThatDoesNotLoadLaterGetsANoticeInsteadOfTheForm(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    Map<String, Object> state = Map.of("id", "G-1");
    for (var renderer : new String[] {null, "other/1 wire/3.0 flows/1"}) {
      mateu.renderer(renderer);
      for (var roles : List.of(new String[0], new String[] {"editor"})) {
        assertThat(run(page, path, open, state, Map.of(), roles))
            .contains(NOTICE)
            .doesNotContain("/filled", "\"load\":{", "\"fieldId\":\"notes\"", "\"Save\"");
      }
    }
    mateu.renderer(TestMateu.LOADS_LATER);
    assertThat(run(page, path, open, state, Map.of(), "editor"))
        .contains("\"fieldId\":\"notes\"")
        .doesNotContain(NOTICE);
  }

  @ParameterizedTest
  @MethodSource("forms")
  void whatSuchARendererSendsOfTheFormIsNotSaved(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    Map<String, Object> part = Map.of("_sourceKind", "part", "_sourceId", "person");
    for (var renderer : new String[] {null, "other/1 wire/3.0 flows/1"}) {
      mateu.renderer(renderer);
      assertThat(save(page, path, save, "editor")).contains(NOTICE);
      assertThat(run(page, path, save, TYPED, Map.of(), "editor")).contains(NOTICE);
      assertThat(run(page, path, "__restfetch__", Map.of("id", "G-1"), part, "editor"))
          .contains("\"reason\":\"refused\"");
    }
    assertThat(SAVED).isEmpty();
    mateu.renderer(TestMateu.LOADS_LATER);
    save(page, path, save, "editor");
    assertThat(SAVED).containsExactly("store");
  }

  @ParameterizedTest
  @MethodSource("forms")
  void thePartOfAFormIsLoadedForWhoGetsIt(
      boolean resolvers, Class<?> page, String path, String open, String save) {
    boot(resolvers);
    Map<String, Object> part = Map.of("_sourceKind", "part", "_sourceId", "person");
    var state = Map.<String, Object>of("id", "G-1");
    assertThat(run(page, path, "__restfetch__", state, part)).contains("\"reason\":\"refused\"");
    assertThat(run(page, path, "__restfetch__", state, part, "editor"))
        .contains("\"_restfetch\":{\"found\":true");
  }
}
