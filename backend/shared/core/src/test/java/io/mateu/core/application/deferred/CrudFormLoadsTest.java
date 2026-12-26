package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.crud.Crud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EditableOnlyWhenCreating;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.HiddenInList;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Who may ask for a part of a crud's own form: whoever may open that form of that crud, now, on
 * that record. Every refusal says the same and makes no call; each has its good case beside it.
 */
class CrudFormLoadsTest {

  /** A form whose part is asked for with a value its user may not change. */
  public abstract static class Contract implements Identifiable {
    public String id;

    @ReadOnly public String customerId;

    public String notes;

    @HiddenInList
    @Load(url = "/customers/${state.customerId}", proxy = true, resultPath = "name", into = "notes")
    public Component customer = Card.builder().id("customer").content(new Text("c")).build();

    @Override
    public String id() {
      return id;
    }
  }

  public static class Open extends Pressed {}

  public static class Secret extends Pressed {}

  public static class Keyed extends Pressed {}

  public static class Fixed extends Contract {}

  public static class Existing extends Pressed {}

  public static class Drawered extends Contract {}

  private static <T extends Contract> CrudStore<T> storeOf(java.util.function.Supplier<T> made) {
    return new CrudStore<>() {
      private T stored() {
        var one = made.get();
        one.id = "1";
        one.customerId = "C-1";
        one.notes = "stored notes";
        return one;
      }

      @Override
      public Optional<T> findById(String id) {
        return "1".equals(id) ? Optional.of(stored()) : Optional.empty();
      }

      @Override
      public String save(T one) {
        return one.id();
      }

      @Override
      public List<T> findAll() {
        return List.of(stored());
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/open")
  public static class OpenCrud extends AutoCrud<Open> {
    @Override
    public CrudStore<Open> store() {
      return storeOf(Open::new);
    }
  }

  @UI("/secret")
  @EyesOnly(roles = "finance")
  public static class SecretCrud extends AutoCrud<Secret> {
    @Override
    public CrudStore<Secret> store() {
      return storeOf(Secret::new);
    }
  }

  /** Its address asks for the role, in routes.yaml. */
  @UI("/keyed")
  public static class KeyedCrud extends AutoCrud<Keyed> {
    @Override
    public CrudStore<Keyed> store() {
      return storeOf(Keyed::new);
    }
  }

  @UI("/fixed")
  public static class FixedCrud extends AutoCrud<Fixed> {
    @Override
    public boolean canEdit() {
      return false;
    }

    @Override
    public CrudStore<Fixed> store() {
      return storeOf(Fixed::new);
    }
  }

  @UI("/existing")
  public static class ExistingCrud extends AutoCrud<Existing> {
    @Override
    public boolean canCreate() {
      return false;
    }

    @Override
    public CrudStore<Existing> store() {
      return storeOf(Existing::new);
    }
  }

  @UI("/drawered")
  public static class DrawerCrud extends AutoCrud<Drawered> {
    @Override
    public boolean editInDrawer() {
      return true;
    }

    @Override
    public CrudStore<Drawered> store() {
      return storeOf(Drawered::new);
    }
  }

  public static class Lined extends Pressed {
    @ReadOnly public String ownerId;
  }

  /** Has no address of its own: a page embeds it, for the owner that page is of. */
  public static class LinedCrud extends AutoCrud<Lined> {
    public String ownerId;

    @Override
    public CrudStore<Lined> store() {
      return storeOf(Lined::new);
    }
  }

  @UI("/owner")
  public static class Owner {
    @ReadOnly public String id = "5";

    @Subresource(context = "ownerId=id", load = Subresource.Load.EAGER)
    public LinedCrud lines;
  }

  public static class Menued extends Contract {}

  public static class MenuedCrud extends AutoCrud<Menued> {
    @Override
    public CrudStore<Menued> store() {
      return storeOf(Menued::new);
    }
  }

  @UI("/office")
  public static class Office {
    @Menu MenuedCrud contracts;
  }

  /** Also a page of its own, open to everybody; its list is not. */
  @UI("/card")
  public static class Carded extends Contract {}

  @UI("/cards")
  @EyesOnly(roles = "finance")
  public static class CardedCrud extends AutoCrud<Carded> {
    @Override
    public CrudStore<Carded> store() {
      return storeOf(Carded::new);
    }
  }

  /** The page of an owner only some may open, with the same kind of list in it. */
  public static class Private extends Pressed {
    @ReadOnly public String ownerId;
  }

  public static class PrivateCrud extends AutoCrud<Private> {
    public String ownerId;

    @Override
    public CrudStore<Private> store() {
      return storeOf(Private::new);
    }
  }

  @UI("/private-owner")
  @EyesOnly(roles = "finance")
  public static class PrivateOwner {
    @ReadOnly public String id = "5";

    @Subresource(context = "ownerId=id", load = Subresource.Load.EAGER)
    public PrivateCrud lines;
  }

  public static class NewOne extends Contract {}

  public static class OldOne extends Contract {}

  public static class ReadOne extends Contract {}

  /** Declares only what its new one is of. */
  @UI("/split")
  public static class SplitCrud extends Crud<Object, Object, NewOne, Object, OldOne, String> {
    @Override
    public ListingData<OldOne> search(SearchRequest request, HttpRequest httpRequest) {
      return new ListingData<>(new Page<>("", 1, 0, 1, List.of(old())));
    }

    private static OldOne old() {
      var one = new OldOne();
      one.id = "1";
      one.customerId = "C-1";
      return one;
    }

    @Override
    public Object view(String id, HttpRequest httpRequest) {
      var one = new ReadOne();
      one.id = "1";
      one.customerId = "C-1";
      return one;
    }

    @Override
    public Object edit(String id, HttpRequest httpRequest) {
      return old();
    }

    @Override
    public NewOne creationForm(HttpRequest httpRequest) {
      return new NewOne();
    }

    @Override
    public String create(HttpRequest httpRequest) {
      return "1";
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return "1";
    }

    @Override
    public void deleteAllById(List<String> ids, HttpRequest httpRequest) {}
  }

  public static class ReadLine extends Contract {}

  public static class EditLine extends Contract {}

  /** Embedded in a page, with a class to read a record and another one to edit it. */
  public static class ReadLines
      extends Crud<ReadLine, EditLine, EditLine, Object, EditLine, String> {
    public String ownerId;

    @Override
    public ListingData<EditLine> search(SearchRequest request, HttpRequest httpRequest) {
      return new ListingData<>(new Page<>("", 1, 0, 1, List.of(edit("1", httpRequest))));
    }

    @Override
    public ReadLine view(String id, HttpRequest httpRequest) {
      return storeOf(ReadLine::new).findById(id).orElse(null);
    }

    @Override
    public EditLine edit(String id, HttpRequest httpRequest) {
      return storeOf(EditLine::new).findById(id).orElse(null);
    }

    @Override
    public EditLine creationForm(HttpRequest httpRequest) {
      return new EditLine();
    }

    @Override
    public String create(HttpRequest httpRequest) {
      return "1";
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return "1";
    }

    @Override
    public void deleteAllById(List<String> ids, HttpRequest httpRequest) {}
  }

  @UI("/reader")
  public static class Reader {
    @ReadOnly public String id = "5";

    @Subresource(context = "ownerId=id", load = Subresource.Load.EAGER)
    public ReadLines lines;
  }

  /** Its user writes the id of a new one. */
  public static class Coded implements Identifiable {
    @EditableOnlyWhenCreating public String id;
    public String notes;

    @HiddenInList
    @Load(url = "/codes/${state.id}", proxy = true, resultPath = "name", into = "notes")
    public Component customer = Card.builder().id("customer").content(new Text("c")).build();

    @Override
    public String id() {
      return id;
    }
  }

  @UI("/coded")
  public static class CodedCrud extends AutoCrud<Coded> {
    @Override
    public boolean editInDrawer() {
      return true;
    }

    @Override
    public CrudStore<Coded> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Coded> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(Coded one) {
          return one.id();
        }

        @Override
        public List<Coded> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  private static final List<String> CALLED = new CopyOnWriteArrayList<>();
  private static HttpServer upstream;

  @TempDir Path dir;

  @BeforeAll
  static void serve() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          CALLED.add(exchange.getRequestURI().toString());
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
    CALLED.clear();
  }

  /** The lists that declare their forms as Object: with one of them, no class is anybody's. */
  private static final java.util.Set<Class<?>> UNTOLD =
      java.util.Set.of(HiddenSplit.class, SplitOwner.class, SplitCrud.class);

  private <T> T over(boolean resolvers, java.util.function.Function<TestMateu, T> work) {
    return over(resolvers, true, work);
  }

  private <T> T over(
      boolean resolvers, boolean untold, java.util.function.Function<TestMateu, T> work) {
    SpecsDir.write(
        dir,
        Map.of(
            "routes.yaml",
            "routes:\n  - route: keyed\n    access: {roles: [finance]}\n"
                + "  - route: recorded/2\n    access: {roles: [finance]}\n"
                + "  - route: partly/:id/edit\n    access: {roles: [finance]}\n"));
    return SpecsDir.over(
        dir,
        cl -> {
          Class<?>[] uis = {
            OpenCrud.class,
            SecretCrud.class,
            KeyedCrud.class,
            FixedCrud.class,
            ExistingCrud.class,
            DrawerCrud.class,
            Owner.class,
            Office.class,
            CodedCrud.class,
            Carded.class,
            CardedCrud.class,
            PrivateOwner.class,
            Reader.class,
            SplitCrud.class,
            HiddenSplit.class,
            PartlyCrud.class,
            SplitOwner.class,
            Desk.class,
            Plain.class,
            Built.class,
            Holder.class,
            ClosedBuilt.class,
            Shut.class,
            Buttoned.class,
            Hub.class,
            RecordedCrud.class,
            SharedCrud.class,
            SharedShutCrud.class,
            OwnCrud.class,
            Counted.class
          };
          if (!untold) {
            uis =
                java.util.Arrays.stream(uis)
                    .filter(ui -> !UNTOLD.contains(ui))
                    .toArray(Class<?>[]::new);
          }
          try (var mateu =
              resolvers ? TestMateu.withCompiledRouteResolvers(uis) : TestMateu.withUis(uis)) {
            mateu.renderer(TestMateu.LOADS_LATER);
            return work.apply(mateu);
          }
        });
  }

  private static JsonNode part(
      TestMateu mateu, Class<?> type, String route, Map<String, Object> state, String... roles) {
    return partNamed("customer", mateu, type, route, state, roles);
  }

  private static JsonNode partNamed(
      String id,
      TestMateu mateu,
      Class<?> type,
      String route,
      Map<String, Object> state,
      String... roles) {
    return JSON.<JsonNode>valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route(route)
                    .consumedRoute("/" + route.split("/")[1])
                    .serverSideType(type.getName())
                    .actionId("__restfetch__")
                    .componentState(state)
                    .parameters(Map.of("_sourceKind", "part", "_sourceId", id))
                    .build(),
                roles.length == 0 ? Map.of() : TestIdentities.headersWithRoles(roles)))
        .path("appData");
  }

  /** As a browser sends it: to the list's own controller, with its address in both routes. */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aFormAskedForAtItsListsOwnAddressIsLoaded(boolean resolvers) {
    isLoaded(
        over(
            resolvers,
            mateu ->
                JSON.<JsonNode>valueToTree(
                        mateu.runAt(
                            "/open",
                            RunActionRqDto.builder()
                                .route("/open/1/edit")
                                .consumedRoute("/open")
                                .serverSideType(Open.class.getName())
                                .actionId("__restfetch__")
                                .componentState(RECORD)
                                .parameters(Map.of("_sourceKind", "part", "_sourceId", "customer"))
                                .build()))
                    .path("appData")),
        "/customers/C-1");
  }

  /** The same request, with a value for a locked field among its parameters. */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aParameterDoesNotChangeWhatIsLockedEither(boolean resolvers) {
    for (var type : List.of(Open.class, OpenCrud.class)) {
      isLoaded(
          over(
              resolvers,
              mateu ->
                  JSON.<JsonNode>valueToTree(
                          mateu.run(
                              RunActionRqDto.builder()
                                  .route("/open/1/edit")
                                  .consumedRoute("/open")
                                  .serverSideType(type.getName())
                                  .actionId("__restfetch__")
                                  .componentState(RECORD)
                                  .parameters(
                                      Map.of(
                                          "_sourceKind",
                                          "part",
                                          "_sourceId",
                                          "customer",
                                          "customerId",
                                          "C-99"))
                                  .build()))
                      .path("appData")),
          "/customers/C-1");
    }
  }

  private JsonNode ask(
      boolean resolvers, Class<?> form, String route, Map<String, Object> state, String... roles) {
    return over(resolvers, mateu -> part(mateu, form, route, state, roles));
  }

  private static final Map<String, Object> RECORD =
      Map.of("id", "1", "customerId", "C-1", "notes", "typed");

  private static void isRefused(JsonNode answer) {
    assertThat(answer.toString())
        .isEqualTo(
            "{\"_restfetchError\":{\"status\":403,\"reason\":\"refused\",\"message\":"
                + "\"Not available.\"}}");
    assertThat(CALLED).as("calls made for a refused request").isEmpty();
  }

  private static void isLoaded(JsonNode answer, String called) {
    assertThat(answer.path("_restfetch").path("value").asText())
        .as(answer.toString())
        .isEqualTo("Ann");
    assertThat(CALLED).containsExactly(called);
    CALLED.clear();
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theFormOfARecordLoadsForWhoMayOpenIt(boolean resolvers) {
    isLoaded(ask(resolvers, Open.class, "/open/1/edit", RECORD), "/customers/C-1");
    isLoaded(ask(resolvers, Drawered.class, "/drawered", RECORD), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theFormOfANewRecordLoadsForWhoMayCreateIt(boolean resolvers) {
    ask(resolvers, Open.class, "/open/new", Map.of("notes", "typed", "customerId", "C-9"));
    // what its user cannot change is what a new form has: nothing, here
    assertThat(CALLED).hasSize(1).noneMatch(uri -> uri.contains("C-9"));
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theClassAccessOfTheCrudHoldsWhateverRouteIsNamed(boolean resolvers) {
    isRefused(ask(resolvers, Secret.class, "/open/1/edit", RECORD, "sales"));
    isRefused(ask(resolvers, Secret.class, "/secret/1/edit", RECORD, "sales"));
    isLoaded(ask(resolvers, Secret.class, "/secret/1/edit", RECORD, "finance"), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void awayFromItsListAFormIsAskedForWithWhatTheRequestSays(boolean resolvers) {
    // by decision, and no guarantee: as a button of it, whose use case checks the id it is given
    var forged = Map.<String, Object>of("id", "99", "customerId", "C-99", "notes", "typed");
    for (var route : List.of("/open/1/edit", "/coded", "/nowhere")) {
      isLoaded(
          over(
              resolvers,
              mateu -> partNamed("closed", mateu, Existing.class, route, forged, "finance")),
          "/closed/99");
      // what its user cannot change, and nobody sealed, is not taken from the request
      isLoaded(ask(resolvers, Existing.class, route, forged), "/customers/");
    }
    isRefused(ask(resolvers, Existing.class, "/existing/99/edit", forged));
    isLoaded(ask(resolvers, Existing.class, "/existing/1/edit", RECORD), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theAccessKeyOfTheRouteHoldsWhateverRouteIsNamed(boolean resolvers) {
    isRefused(ask(resolvers, Keyed.class, "/open/1/edit", RECORD, "sales"));
    isLoaded(ask(resolvers, Keyed.class, "/keyed/1/edit", RECORD, "finance"), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aCrudThatDoesNotEditOrCreateHasNoSuchForm(boolean resolvers) {
    isRefused(ask(resolvers, Fixed.class, "/fixed/1/edit", RECORD));
    isRefused(ask(resolvers, Existing.class, "/existing/new", Map.of("notes", "typed")));
    isLoaded(ask(resolvers, Existing.class, "/existing/1/edit", RECORD), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aRecordTheCrudDoesNotFindIsRefused(boolean resolvers) {
    isRefused(
        ask(
            resolvers,
            Open.class,
            "/open/2/edit",
            Map.of("id", "2", "customerId", "C-1", "notes", "typed")));
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void whatTheUserCannotChangeComesFromTheStoredRecord(boolean resolvers) {
    var forged = Map.<String, Object>of("id", "1", "customerId", "C-99", "notes", "typed");
    isLoaded(ask(resolvers, Open.class, "/open/1/edit", forged), "/customers/C-1");
    isLoaded(ask(resolvers, Drawered.class, "/drawered", forged), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theRequestMayNameTheListInstead(boolean resolvers) {
    var forged = Map.<String, Object>of("id", "1", "customerId", "C-99", "notes", "typed");
    isLoaded(ask(resolvers, OpenCrud.class, "/open/1/edit", forged), "/customers/C-1");
    isLoaded(ask(resolvers, DrawerCrud.class, "/drawered", forged), "/customers/C-1");
    isRefused(ask(resolvers, FixedCrud.class, "/fixed/1/edit", forged));
    isRefused(
        ask(resolvers, DrawerCrud.class, "/drawered", Map.of("id", "2", "customerId", "C-1")));
    isRefused(ask(resolvers, SecretCrud.class, "/secret/1/edit", RECORD, "sales"));
    isRefused(ask(resolvers, KeyedCrud.class, "/keyed/1/edit", RECORD, "sales"));
    isLoaded(ask(resolvers, KeyedCrud.class, "/keyed/1/edit", RECORD, "finance"), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aRecordNobodyMayEditIsStillThereToBeRead(boolean resolvers) {
    var forged = Map.<String, Object>of("id", "1", "customerId", "C-99", "notes", "typed");
    isLoaded(ask(resolvers, Fixed.class, "/fixed/1", forged), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aListUnderAMenuAnswersForItsForms(boolean resolvers) {
    var forged = Map.<String, Object>of("id", "1", "customerId", "C-99", "notes", "typed");
    isLoaded(ask(resolvers, Menued.class, "/office/contracts/1/edit", forged), "/customers/C-1");
    isRefused(ask(resolvers, Menued.class, "/office/contracts/2/edit", Map.of("id", "2")));
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theIdOfANewRecordIsTypedByItsUser(boolean resolvers) {
    isLoaded(ask(resolvers, Coded.class, "/coded", Map.of("id", "N-7")), "/codes/N-7");
    isLoaded(ask(resolvers, CodedCrud.class, "/coded", Map.of("id", "N-7")), "/codes/N-7");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void theFormOfAnEmbeddedListNeedsTheSealOfItsPage(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          var form = opened(mateu, "/owner", LinedCrud.class, Lined.class);
          var own = "/" + form.path("route").asText().replaceFirst("^/", "");
          var sent = state(form.path("initialData"));
          assertThat(sent).as(form.toString()).containsKeys("_seal", "_embeddedMediator");
          for (var route : own.length() > 1 ? List.of("/owner", own) : List.of("/owner")) {
            var forged = new java.util.HashMap<>(sent);
            forged.put("customerId", "C-99");
            isLoaded(part(mateu, Lined.class, route, forged), "/customers/C-1");
          }
          sent.remove("id");
          sent.remove("_recordId");
          sent.put("customerId", "C-99"); // a new one: its user cannot give it a customer
          isLoaded(part(mateu, Lined.class, "/owner", sent), "/customers/");
          var without = new java.util.HashMap<>(sent);
          without.remove("_seal");
          isRefused(part(mateu, Lined.class, "/owner", without));
          without.put("_seal", "made.up");
          isRefused(part(mateu, Lined.class, "/owner", without));
          without.remove("_seal");
          without.remove("_embeddedMediator");
          // with nothing of its list it is like any view (by decision: as a button of it), and
          // what its user cannot change is still what it was drawn with
          assertThat(without).containsKey("_pageSeal");
          isLoaded(part(mateu, Lined.class, "/owner", without), "/customers/C-1");
          return null;
        });
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> state(JsonNode state) {
    return JSON.convertValue(state, Map.class);
  }

  private static JsonNode first(JsonNode tree, Class<?> type) {
    if (type.getName().equals(tree.path("serverSideType").asText()) && tree.has("initialData")) {
      return tree;
    }
    for (var child : tree) {
      var found = first(child, type);
      if (found != null) {
        return found;
      }
    }
    return null;
  }

  /** The edit form of an embedded list, as the browser gets it. */
  private static JsonNode opened(
      TestMateu mateu, String page, Class<?> list, Class<?> form, String... roles) {
    return openedAt("/1/edit", mateu, page, list, form, roles);
  }

  private static JsonNode openedAt(
      String record, TestMateu mateu, String page, Class<?> list, Class<?> form, String... roles) {
    var headers =
        roles.length == 0 ? Map.<String, String>of() : TestIdentities.headersWithRoles(roles);
    var host =
        mateu.run(
            RunActionRqDto.builder()
                .route(page)
                .consumedRoute("_empty")
                .actionId("")
                .initiatorComponentId("_ux")
                .componentState(Map.of())
                .parameters(Map.of())
                .build(),
            headers);
    var island = first(JSON.valueToTree(host), list);
    var own = island.path("route").asText();
    return first(
        JSON.valueToTree(
            mateu.run(
                RunActionRqDto.builder()
                    .route(own.replaceFirst("(\\?|$)", record + "$1"))
                    .consumedRoute(own.replaceFirst("\\?.*", ""))
                    .serverSideType(list.getName())
                    .actionId("")
                    .initiatorComponentId("ux_lines")
                    .componentState(state(island.path("initialData")))
                    .parameters(Map.of())
                    .build(),
                headers)),
        form);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aListInAPageThatIsNotTheCallersOpensNothing(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          var sent =
              state(
                  opened(mateu, "/private-owner", PrivateCrud.class, Private.class, "finance")
                      .path("initialData"));
          assertThat(sent).containsKey("_seal");
          isRefused(part(mateu, Private.class, "/owner", sent, "sales"));
          isRefused(part(mateu, Private.class, "/private-owner", sent, "sales"));
          isLoaded(part(mateu, Private.class, "/private-owner", sent, "finance"), "/customers/C-1");
          return null;
        });
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void anEmbeddedListWithAnOldSealIsOutOfDate(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          var sent =
              state(opened(mateu, "/owner", LinedCrud.class, Lined.class).path("initialData"));
          try {
            var clock =
                Class.forName("io.mateu.core.infra.uploads.UploadTickets")
                    .getDeclaredField("clock");
            clock.setAccessible(true);
            var now = (java.time.Clock) clock.get(null);
            try {
              clock.set(null, java.time.Clock.offset(now, java.time.Duration.ofHours(9)));
              var answer = part(mateu, Lined.class, "/owner", sent);
              assertThat(answer.path("_restfetchError").path("reason").asText())
                  .as(answer.toString())
                  .isEqualTo("stale");
              assertThat(CALLED).isEmpty();
            } finally {
              clock.set(null, now);
            }
          } catch (ReflectiveOperationException e) {
            throw new AssertionError(e);
          }
          return null;
        });
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aFormThatIsAlsoAPageIsThatPageOnlyAtItsAddress(boolean resolvers) {
    isRefused(ask(resolvers, Carded.class, "/cards/1/edit", RECORD, "sales"));
    isLoaded(ask(resolvers, Carded.class, "/open/1/edit", RECORD, "sales"), "/customers/");
    isLoaded(ask(resolvers, Carded.class, "/cards/1/edit", RECORD, "finance"), "/customers/C-1");
    ask(resolvers, Carded.class, "/card", RECORD, "sales");
    assertThat(CALLED).as("its own page, open to them").hasSize(1);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void eachModeHasItsOwnForm(boolean resolvers) {
    isLoaded(ask(resolvers, OldOne.class, "/split/1/edit", RECORD), "/customers/C-1");
    isLoaded(ask(resolvers, NewOne.class, "/split/new", Map.of("notes", "n")), "/customers/");
    isRefused(ask(resolvers, NewOne.class, "/split/1/edit", RECORD));
    isRefused(ask(resolvers, OldOne.class, "/split/new", Map.of("notes", "n")));
    isRefused(ask(resolvers, ReadOne.class, "/split/1/edit", RECORD));
  }

  /** Over its list, only the class says whether the record is open to be read or to be edited. */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void overItsListARecordIsReadOrEdited(boolean resolvers) {
    var forged = Map.<String, Object>of("id", "1", "customerId", "C-99", "notes", "typed");
    isLoaded(ask(resolvers, OldOne.class, "/split", forged), "/customers/C-1");
    isLoaded(ask(resolvers, ReadOne.class, "/split", forged), "/customers/C-1");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void insideAPageARecordIsReadOrEdited(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          for (var form : List.of(ReadLine.class, EditLine.class)) {
            var at = form == ReadLine.class ? "/1" : "/1/edit";
            var sent =
                state(openedAt(at, mateu, "/reader", ReadLines.class, form).path("initialData"));
            assertThat(sent).containsKey("_seal");
            sent.put("customerId", "C-99");
            isLoaded(part(mateu, form, "/reader", sent), "/customers/C-1");
            sent.remove("_seal");
            isRefused(part(mateu, form, "/reader", sent));
          }
          return null;
        });
  }

  /** With a button beside its part, and one of each that is not everybody's. */
  public static class Pressed extends Contract {
    @HiddenInList
    @EyesOnly(roles = "finance")
    @Load(url = "/closed/${state.id}", proxy = true, resultPath = "name", into = "notes")
    public Component closed = Card.builder().id("closed").content(new Text("c")).build();

    @HiddenInList
    @Load(action = "fill", into = "notes")
    public Component filled = Card.builder().id("filled").content(new Text("f")).build();

    @io.mateu.uidl.annotations.Button
    public void press() {
      PRESSED.add("press");
    }

    @io.mateu.uidl.annotations.Button
    @EyesOnly(roles = "finance")
    public void fill() {
      PRESSED.add("fill");
    }
  }

  public abstract static class Told extends Pressed {
    public String free;
  }

  public static class HiddenRead extends Told {}

  public static class HiddenEdit extends Told {}

  /** The role is on the form. */
  @EyesOnly(roles = "finance")
  public static class HiddenShut extends Told {}

  /** Says nothing of its forms: they are Object. */
  public abstract static class Untold extends Crud<Object, Object, Object, Object, Object, String> {
    abstract Told read();

    abstract Told edited();

    private Told stored(Told one) {
      one.id = "1";
      one.customerId = "C-1";
      return one;
    }

    @Override
    public ListingData<Object> search(SearchRequest request, HttpRequest httpRequest) {
      return new ListingData<>(new Page<>("", 1, 0, 1, List.of(stored(read()))));
    }

    @Override
    public Object view(String id, HttpRequest httpRequest) {
      return "1".equals(id) ? stored(read()) : null;
    }

    @Override
    public Object edit(String id, HttpRequest httpRequest) {
      return "1".equals(id) ? stored(edited()) : null;
    }

    @Override
    public Object creationForm(HttpRequest httpRequest) {
      return edited();
    }

    @Override
    public String create(HttpRequest httpRequest) {
      return "1";
    }

    @Override
    public String save(HttpRequest httpRequest) {
      return "1";
    }

    @Override
    public void deleteAllById(List<String> ids, HttpRequest httpRequest) {}
  }

  @UI("/hidden-split")
  @EyesOnly(roles = "finance")
  public static class HiddenSplit extends Untold {
    @Override
    HiddenRead read() {
      return new HiddenRead();
    }

    @Override
    HiddenEdit edited() {
      return new HiddenEdit();
    }
  }

  private static final Map<String, Object> FORGED =
      Map.of("id", "99", "customerId", "C-99", "notes", "forged", "free", "F");

  /**
   * Nothing declares these classes: what is known of them is that no page of the caller has one.
   */
  /** Its role is of its address: away from it nothing says that the form is of that list. */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aListThatDoesNotSayItsFormsClosesItsOwnAddress(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          for (var form : List.of(HiddenRead.class, HiddenEdit.class, HiddenShut.class)) {
            for (var route : List.of("/hidden-split/1/edit", "/hidden-split/1", "/hidden-split")) {
              isRefused(part(mateu, form, route, FORGED, "sales"));
            }
            for (var route : List.of("/open/1/edit", "/open", "/nowhere")) {
              // the role on the class of the form is what holds everywhere
              var open = form != HiddenShut.class;
              assertThat(loads(mateu, "customer", form, route, FORGED, "sales")).isEqualTo(open);
              assertThat(runs(mateu, "press", form, route, FORGED, Map.of(), "sales"))
                  .isEqualTo(open);
            }
          }
          isLoaded(
              part(mateu, HiddenEdit.class, "/hidden-split/1/edit", FORGED, "finance"),
              "/customers/C-1");
          isLoaded(
              part(mateu, HiddenRead.class, "/hidden-split/1", FORGED, "finance"),
              "/customers/C-1");
          return null;
        });
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void underAListThatIsNotTheCallersThereIsNothing(boolean resolvers) {
    for (var route : List.of("/secret/1/edit", "/hidden-split/1/edit", "/keyed/1/edit")) {
      isRefused(ask(resolvers, DeskPart.class, route, RECORD, "sales"));
    }
  }

  public static class DeskPart extends Contract {}

  /** A page that says which object it has. */
  @UI("/desk")
  public static class Desk {
    public DeskPart part = new DeskPart();
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void whatAnOpenPageSaysItHasIsNotTakenForAnUntoldForm(boolean resolvers) {
    assertThat(
            ask(resolvers, DeskPart.class, "/desk", RECORD, "sales")
                .path("_restfetch")
                .path("value")
                .asText())
        .isEqualTo("Ann");
  }

  public static class SplitLineRead extends Told {}

  public static class SplitLineEdit extends Told {}

  public static class SplitLines extends Untold {
    public String ownerId;

    @Override
    SplitLineRead read() {
      return new SplitLineRead();
    }

    @Override
    SplitLineEdit edited() {
      return new SplitLineEdit();
    }
  }

  @UI("/split-owner")
  public static class SplitOwner {
    @ReadOnly public String id = "5";

    @Subresource(context = "ownerId=id", load = Subresource.Load.EAGER)
    public SplitLines lines;
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void anEmbeddedListThatSaysNothingOfItsFormsLoadsForWhoSeesIt(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          for (var form : List.of(SplitLineRead.class, SplitLineEdit.class)) {
            var at = form == SplitLineRead.class ? "/1" : "/1/edit";
            var sent =
                state(
                    openedAt(at, mateu, "/split-owner", SplitLines.class, form)
                        .path("initialData"));
            assertThat(sent).containsKey("_seal");
            isLoaded(part(mateu, form, "/split-owner", sent), "/customers/C-1");
          }
          return null;
        });
  }

  public static class Partly extends Contract {}

  /** Anybody reads its records; only finance opens the address where they are edited. */
  @UI("/partly")
  public static class PartlyCrud extends AutoCrud<Partly> {
    @Override
    public boolean editInDrawer() {
      return true;
    }

    @Override
    public CrudStore<Partly> store() {
      return storeOf(Partly::new);
    }
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void whoMayOnlyReadTheRecordOfADrawerReadsIt(boolean resolvers) {
    var forged = Map.<String, Object>of("id", "1", "customerId", "C-99", "notes", "typed");
    for (var role : List.of("sales", "finance")) {
      isLoaded(ask(resolvers, Partly.class, "/partly", forged, role), "/customers/C-1");
      isLoaded(ask(resolvers, Partly.class, "/partly/1", forged, role), "/customers/C-1");
    }
    isRefused(ask(resolvers, Partly.class, "/partly/1/edit", forged, "sales"));
    isLoaded(ask(resolvers, Partly.class, "/partly/1/edit", forged, "finance"), "/customers/C-1");
  }

  public static class Loosed extends Contract {}

  /** A list its page gives nothing. */
  public static class LoosedCrud extends AutoCrud<Loosed> {
    @Override
    public CrudStore<Loosed> store() {
      return storeOf(Loosed::new);
    }
  }

  @UI("/plain")
  public static class Plain {
    @Subresource(load = Subresource.Load.EAGER)
    public LoosedCrud lines;
  }

  public static class BuiltOne extends Pressed {}

  /** Only code puts it in a page: no page says it has it. */
  public static class BuiltCrud extends AutoCrud<BuiltOne> {
    @Override
    public CrudStore<BuiltOne> store() {
      return storeOf(BuiltOne::new);
    }
  }

  @UI("/built")
  public static class Built implements io.mateu.uidl.interfaces.ComponentTreeSupplier {
    @Override
    public Component component(HttpRequest httpRequest) {
      return io.mateu.uidl.data.VerticalLayout.builder()
          .content(List.of(new io.mateu.uidl.data.EmbeddedView(new BuiltCrud())))
          .build();
    }
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aListItsPageGivesNothingNeedsItsSealToo(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          var sent =
              state(opened(mateu, "/plain", LoosedCrud.class, Loosed.class).path("initialData"));
          assertThat(sent).containsKeys("_seal", "_embeddedMediator");
          sent.put("customerId", "C-99");
          isLoaded(part(mateu, Loosed.class, "/plain", sent), "/customers/C-1");
          var other =
              state(opened(mateu, "/owner", LinedCrud.class, Lined.class).path("initialData"));
          for (var seal : new Object[] {null, "made.up", other.get("_seal")}) {
            var without = new java.util.HashMap<>(sent);
            without.remove("_seal");
            if (seal != null) {
              without.put("_seal", seal);
            }
            isRefused(part(mateu, Loosed.class, "/plain", without));
          }
          // one only code puts there is like any other view only code shows
          var built =
              state(opened(mateu, "/built", BuiltCrud.class, BuiltOne.class).path("initialData"));
          isLoaded(part(mateu, BuiltOne.class, "/built", built), "/customers/C-1");
          return null;
        });
  }

  public static class Held extends Contract {
    public String ownerId;

    @HiddenInList
    @Load(
        url = "/owners/${state.ownerId}/${state.customerId}",
        proxy = true,
        resultPath = "name",
        into = "notes")
    public Component owner = Card.builder().id("owner").content(new Text("o")).build();
  }

  /** What its records belong to is said by its page. */
  public static class HeldCrud extends AutoCrud<Held> {
    public String ownerId;

    @Override
    public CrudStore<Held> store() {
      return storeOf(Held::new);
    }
  }

  @UI("/holder")
  public static class Holder {
    @ReadOnly public String id = "5";

    @Subresource(context = "ownerId=id", load = Subresource.Load.EAGER)
    public HeldCrud lines;
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void whatThePageFixedInItsListIsWhatAPartIsCalledWith(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          var sent =
              state(opened(mateu, "/holder", HeldCrud.class, Held.class).path("initialData"));
          sent.put("ownerId", "66");
          sent.put("customerId", "C-99");
          isLoaded(partNamed("owner", mateu, Held.class, "/holder", sent), "/owners/5/C-1");
          sent.remove("id");
          sent.remove("_recordId");
          isLoaded(partNamed("owner", mateu, Held.class, "/holder", sent), "/owners/5/");
          return null;
        });
  }

  public static class ClosedOne extends Pressed {}

  public static class ClosedCrud extends AutoCrud<ClosedOne> {
    @Override
    public CrudStore<ClosedOne> store() {
      return storeOf(ClosedOne::new);
    }
  }

  private static Component around(Object list) {
    return io.mateu.uidl.data.VerticalLayout.builder()
        .content(List.of(new io.mateu.uidl.data.EmbeddedView(list)))
        .build();
  }

  /** Not everybody's, with a list only code puts in it. */
  @UI("/closed-built")
  @EyesOnly(roles = "finance")
  public static class ClosedBuilt implements io.mateu.uidl.interfaces.ComponentTreeSupplier {
    @Override
    public Component component(HttpRequest httpRequest) {
      return around(new ClosedCrud());
    }
  }

  public static class ShutOne extends Pressed {}

  @EyesOnly(roles = "finance")
  public static class ShutCrud extends AutoCrud<ShutOne> {
    @Override
    public CrudStore<ShutOne> store() {
      return storeOf(ShutOne::new);
    }
  }

  @UI("/shut")
  @EyesOnly(roles = "finance")
  public static class Shut implements io.mateu.uidl.interfaces.ComponentTreeSupplier {
    @Override
    public Component component(HttpRequest httpRequest) {
      return around(new ShutCrud());
    }
  }

  private static final List<String> PRESSED = new CopyOnWriteArrayList<>();

  public static class Returned extends Pressed {}

  @EyesOnly(roles = "finance")
  public static class ReturnedShut extends Pressed {}

  /** What its button answers with is said by its code only. */
  @UI("/buttoned")
  public static class Buttoned {
    @io.mateu.uidl.annotations.Button
    public Object show() {
      return new Returned();
    }
  }

  private static boolean runs(
      TestMateu mateu,
      String action,
      Class<?> type,
      String route,
      Map<String, Object> state,
      Map<String, Object> parameters,
      String role) {
    PRESSED.clear();
    try {
      mateu.run(
          RunActionRqDto.builder()
              .route(route)
              .consumedRoute("/" + route.split("/")[1])
              .serverSideType(type.getName())
              .actionId(action)
              .componentState(state)
              .parameters(parameters)
              .build(),
          TestIdentities.headersWithRoles(role));
    } catch (RuntimeException refused) {
      assertThat(PRESSED).as(refused.toString()).isEmpty();
    }
    return !PRESSED.isEmpty();
  }

  private static boolean loads(
      TestMateu mateu,
      String id,
      Class<?> type,
      String route,
      Map<String, Object> state,
      String role) {
    CALLED.clear();
    partNamed(id, mateu, type, route, state, role);
    var called = !CALLED.isEmpty();
    CALLED.clear();
    return called;
  }

  private static final List<String> UNDER_A_CLOSED_LIST =
      List.of("/secret/1/edit", "/keyed/1/edit");

  /**
   * The classes only code shows, asked with what somebody wrote: a load is one more button. Only
   * under a list that is not the caller's it is stricter.
   */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aPartIsLetThroughWhereAButtonIs(boolean resolvers) {
    for (var untold : List.of(true, false)) {
      aPartIsLetThroughWhereAButtonIs(resolvers, untold);
    }
  }

  private void aPartIsLetThroughWhereAButtonIs(boolean resolvers, boolean untold) {
    var let = new java.util.TreeSet<String>();
    over(
        resolvers,
        untold,
        mateu -> {
          var forged = Map.<String, Object>of("id", "99", "customerId", "C-99", "notes", "f");
          var marked = new java.util.HashMap<>(forged);
          marked.put("_embeddedMediator", "true");
          for (var form :
              List.of(
                  BuiltOne.class,
                  ClosedOne.class,
                  ShutOne.class,
                  Returned.class,
                  HiddenRead.class,
                  HiddenEdit.class,
                  ReturnedShut.class)) {
            for (var route :
                List.of(
                    "/built",
                    "/closed-built",
                    "/shut",
                    "/buttoned",
                    "/open",
                    "/open/1/edit",
                    "/nowhere",
                    "/secret/1/edit",
                    "/keyed/1/edit")) {
              for (var role : List.of("sales", "finance")) {
                for (var state : List.of(forged, marked)) {
                  var where = form.getSimpleName() + " " + route + " " + role;
                  var button = runs(mateu, "press", form, route, state, Map.of(), role);
                  var part = loads(mateu, "customer", form, route, state, role);
                  assertThat(part && !button).as(where).isFalse();
                  if (isFinance(role) || !UNDER_A_CLOSED_LIST.contains(route)) {
                    assertThat(part).as(where).isEqualTo(button);
                  }
                  if (part) {
                    let.add(where);
                  }
                  // the role of the part, and of the method that fills one
                  var closed = loads(mateu, "closed", form, route, state, role);
                  assertThat(closed).as("closed part, " + where).isEqualTo(part && isFinance(role));
                  var pressed = runs(mateu, "fill", form, route, state, Map.of(), role);
                  assertThat(pressed).as("fill, " + where).isEqualTo(button && isFinance(role));
                  assertThat(
                          runs(mateu, "fill", form, route, state, Map.of("_load", "filled"), role))
                      .as("fill as a load, " + where)
                      .isEqualTo(pressed);
                }
              }
            }
          }
          return null;
        });
    assertThat(let)
        .contains(
            "Returned /buttoned sales", "ReturnedShut /buttoned finance", "BuiltOne /built sales")
        .doesNotContain("ReturnedShut /buttoned sales", "Returned /keyed/1/edit sales");
  }

  private static boolean isFinance(String role) {
    return "finance".equals(role);
  }

  /** Answers with what other pages of the application declare too. */
  @UI("/hub")
  public static class Hub {
    private static <T extends Contract> T one(T one) {
      one.id = "1";
      one.customerId = "C-1";
      return one;
    }

    @io.mateu.uidl.annotations.Button
    public Object returned() {
      return one(new Returned());
    }

    @io.mateu.uidl.annotations.Button
    public Object open() {
      return one(new Open());
    }

    @io.mateu.uidl.annotations.Button
    public Open openSaid() {
      return one(new Open());
    }

    /** Not saved: its list does not have it. */
    @io.mateu.uidl.annotations.Button
    public Object draft() {
      var draft = one(new Open());
      draft.id = null;
      return draft;
    }

    @io.mateu.uidl.annotations.Button
    public Object secret() {
      return one(new Secret());
    }

    @io.mateu.uidl.annotations.Button
    public Object lined() {
      return one(new Lined());
    }

    @io.mateu.uidl.annotations.Button
    public Object openList() {
      return new OpenCrud();
    }

    @io.mateu.uidl.annotations.Button
    public Object hidden() {
      return one(new HiddenEdit());
    }

    @io.mateu.uidl.annotations.Button
    public Object builtList() {
      return new BuiltCrud();
    }
  }

  private static JsonNode answered(TestMateu mateu, RunActionRqDto asked, String role) {
    return JSON.valueToTree(mateu.run(asked, TestIdentities.headersWithRoles(role)));
  }

  /** What a button of the hub drew: the view, or the form of the first record of the list. */
  private static JsonNode drawnBy(
      TestMateu mateu, String action, Class<?> list, Class<?> form, String role) {
    var asked =
        RunActionRqDto.builder()
            .route("/hub")
            .consumedRoute("/hub")
            .serverSideType(Hub.class.getName())
            .actionId(action)
            .initiatorComponentId("page")
            .componentState(Map.of())
            .parameters(Map.of())
            .build();
    var node = first(answered(mateu, asked, role), list == null ? form : list);
    assertThat(node).as(action).isNotNull();
    if (list == null) {
      return node;
    }
    var opened =
        RunActionRqDto.builder()
            .route(node.path("route").asText() + "/1/edit")
            .consumedRoute(node.path("route").asText())
            .serverSideType(list.getName())
            .actionId("")
            .initiatorComponentId("ux_lines")
            .componentState(state(node.path("initialData")))
            .parameters(Map.of())
            .build();
    node = first(answered(mateu, opened, role), form);
    assertThat(node).as("the form of " + action).isNotNull();
    return node;
  }

  private record Walk(String action, Class<?> list, Class<?> form, String role) {}

  /** The view a button answered with, and the form of a list it answered with. */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void whatAButtonAnswersWithLoadsAsItWasDrawn(boolean resolvers) {
    var walks =
        List.of(
            new Walk("returned", null, Returned.class, "sales"),
            new Walk("hidden", null, HiddenEdit.class, "sales"),
            new Walk("builtList", BuiltCrud.class, BuiltOne.class, "sales"),
            new Walk("open", null, Open.class, "sales"),
            new Walk("openSaid", null, Open.class, "sales"),
            new Walk("draft", null, Open.class, "sales"),
            new Walk("openList", OpenCrud.class, Open.class, "sales"),
            new Walk("lined", null, Lined.class, "sales"),
            new Walk("secret", null, Secret.class, "finance"));
    for (var untold : List.of(true, false)) {
      over(
          resolvers,
          untold,
          mateu -> {
            for (var walk : walks) {
              var sent =
                  state(
                      drawnBy(mateu, walk.action(), walk.list(), walk.form(), walk.role())
                          .path("initialData"));
              assertThat(runs(mateu, "press", walk.form(), "/hub", sent, Map.of(), walk.role()))
                  .as(walk.action())
                  .isTrue();
              isLoaded(part(mateu, walk.form(), "/hub", sent, walk.role()), "/customers/C-1");
            }
            // drawn for whoever is not of that list, neither
            var sent = Map.<String, Object>of("id", "1", "customerId", "C-1");
            assertThat(runs(mateu, "press", Secret.class, "/hub", sent, Map.of(), "sales"))
                .isFalse();
            isRefused(part(mateu, Secret.class, "/hub", sent, "sales"));
            return null;
          });
    }
  }

  public static class Recorded extends Pressed {}

  /** Open to everybody but its record 2, in routes.yaml. */
  @UI("/recorded")
  public static class RecordedCrud extends AutoCrud<Recorded> {
    @Override
    public CrudStore<Recorded> store() {
      return storeOf(Recorded::new);
    }
  }

  public static class Shared extends Pressed {}

  @UI("/shared")
  public static class SharedCrud extends AutoCrud<Shared> {
    @Override
    public CrudStore<Shared> store() {
      return storeOf(Shared::new);
    }
  }

  @UI("/shared-shut")
  @EyesOnly(roles = "finance")
  public static class SharedShutCrud extends AutoCrud<Shared> {
    @Override
    public CrudStore<Shared> store() {
      return storeOf(Shared::new);
    }
  }

  public static class Own extends Pressed {}

  /** Opens only the record of whoever asks, by its own code: no role says it. */
  @UI("/own")
  public static class OwnCrud extends AutoCrud<Own> {
    @Override
    public CrudStore<Own> store() {
      return storeOf(Own::new);
    }

    @Override
    public Own edit(String id, HttpRequest httpRequest) {
      if (!"1".equals(id)) {
        throw new io.mateu.core.application.security.MateuForbiddenException("not theirs");
      }
      return super.edit(id, httpRequest);
    }
  }

  /**
   * The form of a list that says it has it, away from the list: part and button have one answer,
   * for a record the list opens, one it does not, and a new one.
   */
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void awayFromItsListAFormIsJudgedAsForAButton(boolean resolvers) {
    var let = new java.util.TreeSet<String>();
    over(
        resolvers,
        mateu -> {
          for (var form :
              List.of(
                  Open.class,
                  Existing.class,
                  Secret.class,
                  Keyed.class,
                  Lined.class,
                  Private.class,
                  Recorded.class,
                  Shared.class,
                  Own.class)) {
            for (var route : List.of("/hub", "/desk", "/nowhere")) {
              for (var role : List.of("sales", "finance")) {
                for (var id : List.of("1", "2", "")) {
                  var state = new java.util.HashMap<String, Object>(Map.of("customerId", "C-99"));
                  if (!id.isEmpty()) {
                    state.put("id", id);
                    state.put("_recordId", id);
                  }
                  var where = form.getSimpleName() + " " + id + " " + route + " " + role;
                  var part = loads(mateu, "customer", form, route, state, role);
                  assertThat(part)
                      .as(where)
                      .isEqualTo(runs(mateu, "press", form, route, state, Map.of(), role));
                  if (part) {
                    let.add(where);
                  }
                }
              }
            }
          }
          return null;
        });
    // by decision, and no guarantee: that its list refuses record 2 to them closes nothing here
    assertThat(let).contains("Open 1 /hub sales", "Open  /hub sales", "Own 2 /hub sales");
    assertThat(let)
        .contains("Secret 1 /hub finance", "Shared 1 /hub sales", "Recorded 1 /hub sales");
    assertThat(let).noneMatch(where -> where.matches("(Secret|Keyed) .* sales"));
    assertThat(let).doesNotContain("Recorded 2 /hub sales");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void atItsListARecordTheListRefusesIsRefused(boolean resolvers) {
    var other = Map.<String, Object>of("id", "2", "customerId", "C-99");
    isRefused(ask(resolvers, Own.class, "/own/2/edit", other, "sales"));
    isLoaded(ask(resolvers, Own.class, "/own/1/edit", RECORD, "sales"), "/customers/C-1");
  }

  private static final java.util.concurrent.atomic.AtomicInteger ASKED =
      new java.util.concurrent.atomic.AtomicInteger();

  /** Its menu is made in code, which may cost a query. */
  @UI("/counted")
  public static class Counted implements io.mateu.uidl.interfaces.MenuSupplier {
    @Override
    public List<io.mateu.uidl.interfaces.Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      return List.of();
    }
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void aPartAsksForTheMenuNoMoreTimesThanAButton(boolean resolvers) {
    over(
        resolvers,
        mateu -> {
          var sent = Map.<String, Object>of("id", "1", "customerId", "C-1");
          for (var form : List.of(Returned.class, Open.class, Secret.class)) {
            for (var route : List.of("/hub", "/open/1/edit", "/counted")) {
              ASKED.set(0);
              runs(mateu, "press", form, route, sent, Map.of(), "finance");
              var button = ASKED.getAndSet(0);
              assertThat(button).as("the menu is asked for").isPositive();
              loads(mateu, "customer", form, route, sent, "finance");
              assertThat(ASKED.get()).as(form + route).isLessThanOrEqualTo(button);
            }
          }
          return null;
        });
  }
}
