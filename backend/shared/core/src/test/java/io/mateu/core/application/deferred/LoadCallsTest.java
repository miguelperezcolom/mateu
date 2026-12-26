package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.PageSize;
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
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/**
 * Who may ask for a part or a cell that loads after the page, and what the call is made with. Every
 * refusal has its positive control, and everything runs with the two ways the adapters register
 * their pages.
 */
class LoadCallsTest {

  enum Pages {
    ROUTED_CLASSES,
    ROUTE_RESOLVERS
  }

  record Customer(String id) {}

  record Invoice(
      String id,
      Customer customer,
      @Load(url = "/customers/${row.customer.id}", proxy = true, valuePath = "name") String name,
      @Load(url = "/ratings/${row.customer.id}", proxy = true, valuePath = "name") String rating,
      @EyesOnly(roles = "finance")
          @Load(url = "/debts/${row.customer.id}", proxy = true, valuePath = "name")
          String debt,
      @EyesOnly(roles = "finance") String iban,
      @Load(url = "/banks/${row.iban}", proxy = true, valuePath = "name") String bank,
      @Load(url = "/of/${state.region}/${row.id}", proxy = true, valuePath = "name")
          String regional,
      @Load(
              url = "/customers?ids=${ids}",
              proxy = true,
              batchKey = "id",
              batchRowKey = "customer.id",
              valuePath = "name")
          String batched,
      @EyesOnly(roles = "finance")
          @Load(
              url = "/debts?ids=${ids}",
              proxy = true,
              batchKey = "id",
              batchRowKey = "customer.id",
              valuePath = "name")
          String batchedDebt,
      @Load(url = "/direct/${row.id}", valuePath = "name") String direct) {

    static Invoice of(String id, String customer) {
      return new Invoice(
          id, new Customer(customer), null, null, null, "IBAN-1", null, null, null, null, null);
    }
  }

  @UI("/invoices")
  @PageSize(20)
  static class Invoices implements Listing<Invoice> {
    String region;

    @Override
    public ListingData<Invoice> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(Invoice.of("I-1", "C-1"), Invoice.of("I-2", "C-2")));
    }
  }

  @UI("/archive")
  static class Archive implements Listing<Invoice> {
    @Override
    public ListingData<Invoice> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(Invoice.of("I-1", "C-1")));
    }
  }

  public record Debtor(
      String id,
      String country,
      @Load(url = "/countries/${row.country}", proxy = true, valuePath = "name") String countryName)
      implements io.mateu.uidl.interfaces.Identifiable {}

  private static final io.mateu.uidl.interfaces.CrudStore<Debtor> DEBTORS =
      new io.mateu.uidl.interfaces.CrudStore<>() {
        private final Debtor only = new Debtor("D-1", "C-1", null);

        @Override
        public java.util.Optional<Debtor> findById(String id) {
          return java.util.Optional.of(only);
        }

        @Override
        public String save(Debtor debtor) {
          return debtor.id();
        }

        @Override
        public List<Debtor> findAll() {
          return List.of(only);
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };

  /** A crud: a view that draws itself, with a store of its own. */
  @UI("/debtors")
  static class Debtors extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Debtor> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Debtor> store() {
      return DEBTORS;
    }
  }

  @UI("/overview")
  static class Overview {
    @Load(url = "/open", proxy = true, resultPath = "total")
    Component open = card("open");

    @EyesOnly(roles = "finance")
    @Load(url = "/overdue", proxy = true, resultPath = "total")
    Component overdue = card("overdue");

    @Load(url = "/denied/C-403", proxy = true)
    Component denied = card("denied");

    @Load(url = "/direct")
    Component direct = card("direct");

    private static Card card(String id) {
      return Card.builder().id(id).content(new Text(id)).build();
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();
  private static final List<String> CALLED = new CopyOnWriteArrayList<>();
  private static HttpServer upstream;

  private TestMateu mateu;

  @BeforeAll
  static void serve() throws Exception {
    upstream = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    upstream.createContext(
        "/",
        exchange -> {
          var uri = exchange.getRequestURI().toString();
          CALLED.add(uri);
          var name = uri.substring(uri.lastIndexOf('/') + 1);
          var body =
              uri.contains("?ids=")
                  ? "[{\"id\":\"C-1\",\"name\":\"n1\",\"salary\":1},{\"id\":\"C-2\",\"name\":\"n2\"},"
                      + "{\"id\":\"C-99\",\"name\":\"not asked for\"}]"
                  : "{\"name\":\"" + name + "\",\"salary\":90000,\"total\":5}";
          var denied = uri.endsWith("/C-403");
          if (denied) {
            body = "{\"message\":\"Ask your manager\",\"reason\":\"stale\"}";
          }
          var bytes = body.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(denied ? 403 : 200, bytes.length);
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

  @AfterEach
  void close() {
    if (mateu != null) {
      mateu.close();
    }
  }

  private void boot(Pages pages) {
    Class<?>[] uis = {Invoices.class, Archive.class, Overview.class, Debtors.class};
    mateu =
        pages == Pages.ROUTED_CLASSES
            ? TestMateu.withUis(uis)
            : TestMateu.withCompiledRouteResolvers(uis);
    mateu.renderer(TestMateu.LOADS_LATER);
  }

  // ── the requests ──────────────────────────────────────────────────────────────────────────

  private JsonNode run(
      Class<?> page, String action, Map<String, Object> parameters, String... roles) {
    return run(page, action, Map.of(), parameters, roles);
  }

  private JsonNode run(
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

  private JsonNode rows(Class<?> page, String... roles) {
    return run(page, "search", Map.of(), roles).findPath("content");
  }

  private String seal(Class<?> page, String column, String... roles) {
    var seal = rows(page, roles).path(0).path("_seals").path(column).asText();
    assertThat(seal).as("the seal of " + column).isNotEmpty();
    return seal;
  }

  private static Map<String, Object> cell(String column, String seal) {
    var parameters = new HashMap<String, Object>();
    parameters.put("_sourceKind", "cell");
    parameters.put("_sourceId", "crud." + column);
    parameters.put("_row", Map.of("customer.id", "C-1"));
    if (seal != null) {
      parameters.put("_seal", seal);
    }
    return parameters;
  }

  private static Map<String, Object> batch(String column, List<?> seals) {
    var rows = new ArrayList<Map<String, Object>>();
    for (var seal : seals) {
      var row = new LinkedHashMap<String, Object>();
      row.put("customer.id", "C-1");
      row.put("_seal", seal);
      rows.add(row);
    }
    return Map.of("_sourceKind", "cellBatch", "_sourceId", "crud." + column, "_rows", rows);
  }

  private JsonNode ask(Class<?> page, Map<String, Object> parameters, String... roles) {
    return run(page, "__restfetch__", parameters, roles).path("appData");
  }

  private static void isValue(JsonNode answer, String value) {
    assertThat(answer.toString())
        .isEqualTo("{\"_restfetch\":{\"found\":true,\"value\":" + value + "}}");
  }

  private static void isStale(JsonNode answer) {
    assertThat(answer.toString())
        .isEqualTo(
            "{\"_restfetchError\":{\"status\":409,\"reason\":\"stale\",\"message\":"
                + "\"This page is out of date. Reload it.\"}}");
    assertThat(CALLED).as("calls made for a stale request").isEmpty();
  }

  private static void isRefused(JsonNode answer) {
    assertThat(answer.toString())
        .isEqualTo(
            "{\"_restfetchError\":{\"status\":403,\"reason\":\"refused\",\"message\":"
                + "\"Not available.\"}}");
    assertThat(CALLED).as("calls made for a refused request").isEmpty();
  }

  private static void isInvalid(JsonNode answer) {
    assertThat(answer.path("_restfetchError").path("status").asInt()).isEqualTo(400);
    assertThat(answer.path("_restfetchError").path("reason").asText()).isEqualTo("invalid");
    assertThat(CALLED).as("calls made for an invalid request").isEmpty();
  }

  // ── the seal ──────────────────────────────────────────────────────────────────────────────

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aGoodSealGetsTheColumnsValueAndNothingElseOfTheAnswer(Pages pages) {
    boot(pages);
    isValue(ask(Invoices.class, cell("name", seal(Invoices.class, "name"))), "\"C-1\"");
    assertThat(CALLED).containsExactly("/customers/C-1");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aCrudsRowsAreSealedToo(Pages pages) {
    boot(pages);
    var good = seal(Debtors.class, "countryName");
    isStale(ask(Debtors.class, cell("countryName", null)));
    isValue(ask(Debtors.class, cell("countryName", good)), "\"C-1\"");
    assertThat(CALLED).containsExactly("/countries/C-1");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aMissingOrAlteredSealIsStale(Pages pages) {
    boot(pages);
    var good = seal(Invoices.class, "name");
    isStale(ask(Invoices.class, cell("name", null)));
    isStale(ask(Invoices.class, cell("name", "")));
    isStale(ask(Invoices.class, cell("name", good.substring(1))));
    isStale(ask(Invoices.class, cell("name", good + "x")));
    isValue(ask(Invoices.class, cell("name", good)), "\"C-1\"");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void anotherPagesSealIsStale(Pages pages) {
    boot(pages);
    var others = seal(Archive.class, "name");
    isStale(ask(Invoices.class, cell("name", others)));
    isValue(ask(Archive.class, cell("name", others)), "\"C-1\"");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void anotherColumnsSealIsStale(Pages pages) {
    boot(pages);
    var others = seal(Invoices.class, "rating");
    isStale(ask(Invoices.class, cell("name", others)));
    isValue(ask(Invoices.class, cell("rating", others)), "\"C-1\"");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void anotherCallersSealIsStale(Pages pages) {
    boot(pages);
    var others = seal(Invoices.class, "name", "finance");
    isStale(ask(Invoices.class, cell("name", others), "sales"));
    isValue(ask(Invoices.class, cell("name", others), "finance"), "\"C-1\"");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void anExpiredSealIsStale(Pages pages) throws Exception {
    boot(pages);
    var good = seal(Invoices.class, "name");
    var clock =
        Class.forName("io.mateu.core.infra.uploads.UploadTickets").getDeclaredField("clock");
    clock.setAccessible(true);
    var now = (Clock) clock.get(null);
    try {
      clock.set(null, Clock.offset(now, Duration.ofHours(7)));
      isValue(ask(Invoices.class, cell("name", good)), "\"C-1\"");
      CALLED.clear();
      clock.set(null, Clock.offset(now, Duration.ofHours(9)));
      isStale(ask(Invoices.class, cell("name", good)));
    } finally {
      clock.set(null, now);
    }
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void whatTheRequestSaysOfTheRowIsIgnored(Pages pages) {
    boot(pages);
    var forged = cell("name", seal(Invoices.class, "name"));
    forged.put("_row", Map.of("customer.id", "C-2", "customer", Map.of("id", "C-2")));
    forged.put("row", Map.of("customer", Map.of("id", "C-2")));
    forged.put("row.customer.id", "C-2");
    var state = new HashMap<String, Object>();
    state.put("row", Map.of("customer", Map.of("id", "C-2")));
    state.put("row.customer.id", "C-2");
    isValue(run(Invoices.class, "__restfetch__", state, forged).path("appData"), "\"C-1\"");
    assertThat(CALLED).containsExactly("/customers/C-1");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void theStateIsReadBesideTheRow(Pages pages) {
    boot(pages);
    var good = cell("regional", seal(Invoices.class, "regional"));
    isValue(
        run(Invoices.class, "__restfetch__", Map.of("region", "north"), good).path("appData"),
        "\"I-1\"");
    assertThat(CALLED).containsExactly("/of/north/I-1");
  }

  // ── access, judged when it is asked ───────────────────────────────────────────────────────

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aColumnIsRefusedOnceTheRoleIsGone(Pages pages) {
    boot(pages);
    var held = seal(Invoices.class, "debt", "finance");
    isRefused(ask(Invoices.class, cell("debt", held), "sales"));
    isRefused(ask(Invoices.class, cell("debt", held)));
    isValue(ask(Invoices.class, cell("debt", held), "finance"), "\"C-1\"");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aBatchedColumnIsRefusedToWhoIsNotDrawnIt(Pages pages) {
    boot(pages);
    var held = seal(Invoices.class, "batchedDebt", "finance");
    isRefused(ask(Invoices.class, batch("batchedDebt", List.of(held)), "sales"));
    isValue(
        ask(Invoices.class, batch("batchedDebt", List.of(held)), "finance"), "{\"C-1\":\"n1\"}");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aPartIsRefusedToWhoIsNotDrawnIt(Pages pages) {
    boot(pages);
    Map<String, Object> part = Map.of("_sourceKind", "part", "_sourceId", "overdue");
    isRefused(ask(Overview.class, part));
    isRefused(ask(Overview.class, part, "sales"));
    isValue(ask(Overview.class, part, "finance"), "5");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aColumnThatReadsWhatTheCallerMayNotIsCut(Pages pages) {
    boot(pages);
    assertThat(rows(Invoices.class, "sales").path(0).path("_seals").has("bank")).isFalse();
    isRefused(ask(Invoices.class, cell("bank", null), "sales"));
    isValue(
        ask(Invoices.class, cell("bank", seal(Invoices.class, "bank", "finance")), "finance"),
        "\"IBAN-1\"");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void whatIsNotInThePageIsRefused(Pages pages) {
    boot(pages);
    isRefused(ask(Overview.class, Map.of("_sourceKind", "part", "_sourceId", "nothing")));
    isRefused(ask(Invoices.class, cell("nothing", null)));
    isRefused(ask(Invoices.class, cell("batched", null)));
    isRefused(ask(Invoices.class, batch("name", List.of("x"))));
    isValue(ask(Overview.class, Map.of("_sourceKind", "part", "_sourceId", "open")), "5");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void theServerDoesNotMakeTheBrowsersCalls(Pages pages) {
    boot(pages);
    isRefused(ask(Overview.class, Map.of("_sourceKind", "part", "_sourceId", "direct")));
    isRefused(ask(Invoices.class, cell("direct", null)));
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void anUnknownKindIsInvalid(Pages pages) {
    boot(pages);
    isInvalid(ask(Overview.class, Map.of("_sourceKind", "parts", "_sourceId", "open")));
    isInvalid(ask(Overview.class, Map.of("_sourceId", "open")));
  }

  // ── a batch ───────────────────────────────────────────────────────────────────────────────

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aBatchAsksWithTheSealsIdsAndAnswersThoseAlone(Pages pages) {
    boot(pages);
    var rows = rows(Invoices.class);
    var seals =
        List.of(
            rows.path(0).path("_seals").path("batched").asText(),
            rows.path(1).path("_seals").path("batched").asText());
    isValue(ask(Invoices.class, batch("batched", seals)), "{\"C-1\":\"n1\",\"C-2\":\"n2\"}");
    assertThat(CALLED).containsExactly("/customers?ids=C-1,C-2");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void oneBadSealMakesTheBatchStale(Pages pages) {
    boot(pages);
    var good = seal(Invoices.class, "batched");
    isStale(ask(Invoices.class, batch("batched", List.of(good, good + "x"))));
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void aBatchIsAsLongAsASearchMayBe(Pages pages) {
    boot(pages);
    var good = seal(Invoices.class, "batched");
    var most = batch("batched", IntStream.range(0, 500).mapToObj(i -> good).toList());
    isValue(ask(Invoices.class, most), "{\"C-1\":\"n1\"}");
    CALLED.clear();
    // refused before any seal is opened: these are not seals
    isInvalid(
        ask(
            Invoices.class,
            batch("batched", IntStream.range(0, 501).mapToObj(i -> "no seal").toList())));
  }

  // ── what the service says ─────────────────────────────────────────────────────────────────

  @ParameterizedTest
  @EnumSource(Pages.class)
  void theServicesRefusalIsNotOurs(Pages pages) {
    boot(pages);
    var answer = ask(Overview.class, Map.of("_sourceKind", "part", "_sourceId", "denied"));
    assertThat(answer.toString())
        .isEqualTo(
            "{\"_restfetchError\":{\"status\":403,\"message\":\"Request failed (HTTP 403)\","
                + "\"detail\":\"Ask your manager\"}}");
  }

  @ParameterizedTest
  @EnumSource(Pages.class)
  void theStateCannotChooseAnotherPath(Pages pages) {
    boot(pages);
    var good = cell("regional", seal(Invoices.class, "regional"));
    run(Invoices.class, "__restfetch__", Map.of("region", "x/../y?z"), good);
    assertThat(CALLED).containsExactly("/of/x%2F..%2Fy%3Fz/I-1");
  }
}
