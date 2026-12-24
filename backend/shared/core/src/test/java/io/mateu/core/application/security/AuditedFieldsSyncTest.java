package io.mateu.core.application.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Label;
import io.mateu.uidl.annotations.ReadOnlyUnless;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.UISpec;
import io.mateu.uidl.data.AuditEntry;
import io.mateu.uidl.data.AuditFilters;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.Auditable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * An entry of the History about a field its reader may not see is left out whole, whatever they ask
 * for: .NET AuditedFieldsTests, Python test_audited_fields.py, TypeScript auditedFields.test.ts.
 */
class AuditedFieldsSyncTest {

  static final List<String> HIDDEN =
      List.of(
          "own",
          " OWN ",
          "Own",
          "Yearly pay",
          "yearly pay",
          "pay",
          "address.street",
          "address.name",
          "Address.Street",
          "address-street",
          "Address / Street name",
          "street",
          "vault",
          "vault.code",
          "vault[0].code",
          "code",
          "order",
          "order.old",
          "lines[2].price",
          "lines.2.price",
          "/lines/2/price",
          "lines-2-price",
          "lines.P-1.price",
          "lines[*].price",
          "$.lines[2].price",
          "price",
          "$.own",
          "/own",
          "Guest.own",
          "own.open",
          "own[0]",
          "own:",
          "own *",
          "'own'",
          "P-1: own",
          "address['street']",
          "address->street",
          "address:street",
          "Guest/address/street",
          "/vault/0/code");
  static final List<String> SHOWN =
      java.util.Arrays.asList(
          "vaultCode",
          "Vault code",
          "lines",
          "lines[2]",
          "lines.2.qty",
          "lines.P-1.qty",
          "orderId",
          "order_id",
          "order-id",
          "Order id",
          "order-date",
          "Guest.order-id",
          "$.address.city",
          "open",
          "Open",
          "fixed",
          "address.city",
          "address",
          "name",
          "P-1 own",
          "last-own",
          null);
  static final LocalDateTime ANY = LocalDateTime.of(2026, 1, 1, 9, 0);

  static List<AuditEntry> trail = List.of();
  static final List<Pageable> ASKED = Collections.synchronizedList(new ArrayList<>());

  static final List<String> SEARCHES = Collections.synchronizedList(new ArrayList<>());
  static String manner = "well";

  static AuditEntry about(String field, String value, LocalDateTime when) {
    return new AuditEntry(when, "who-" + value, "update", field, "old-" + value, "new-" + value);
  }

  static List<AuditEntry> entries() {
    var out = new ArrayList<AuditEntry>();
    IntStream.range(0, HIDDEN.size()).forEach(i -> out.add(about(HIDDEN.get(i), "HUSH" + i, ANY)));
    IntStream.range(0, SHOWN.size()).forEach(i -> out.add(about(SHOWN.get(i), "SEEN" + i, ANY)));
    return out;
  }

  /** A trail in memory, answered whole. */
  interface Whole extends Auditable {
    @Override
    default ListingData<AuditEntry> history(
        String searchText, AuditFilters filters, Pageable pageable, HttpRequest httpRequest) {
      return ListingData.from(trail);
    }
  }

  public static class Address {
    public String city = "";

    @Label("Street name")
    @EyesOnly(roles = "boss")
    public String street = "";

    @EyesOnly(roles = "boss")
    public String name = "";
  }

  public static class Place {
    public String city = "";
    public String street = "";
  }

  public static class Line {
    public String qty = "";

    @EyesOnly(roles = "boss")
    public String price = "";
  }

  public static class Paid implements Identifiable {
    public String id = "1";
    public String open = "";

    @Label("${i18n.pay}")
    @EyesOnly(roles = "boss")
    public String pay = "";

    @Label("Bonus")
    @EyesOnly(roles = "boss")
    public String extra = "";

    @Label("audited-fields-test")
    @EyesOnly(roles = "boss")
    public String bundled = "";

    @Override
    public String id() {
      return id;
    }
  }

  public static class Vault {
    public String code = "";
  }

  public static class Guest implements Identifiable {
    public String id = "1";
    public String name = "";
    public String open = "";

    @ReadOnlyUnless(roles = "boss")
    public String fixed = "";

    @EyesOnly(roles = "boss")
    public String own = "";

    @Label("Yearly pay")
    @EyesOnly(roles = "boss")
    public String pay = "";

    public Address address = new Address();

    @EyesOnly(roles = "boss")
    public List<Vault> vault = new ArrayList<>();

    @EyesOnly(roles = "boss")
    public String order = "";

    public String orderId = "";
    public String orderDate = "";
    public String vaultCode = "";
    public List<Line> lines = new ArrayList<>();

    @Override
    public String id() {
      return id;
    }
  }

  @UISpec("specs/ui/file.yaml")
  public static class FileGuest implements Identifiable {
    public String id = "1";
    public String open = "";
    public String own = "";
    public Place place = new Place();

    @Override
    public String id() {
      return id;
    }
  }

  static <T extends Identifiable> CrudStore<T> empty() {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.empty();
      }

      @Override
      public String save(T entity) {
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return List.of();
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  @UI("/af-crud")
  public static class AfCrud extends AutoCrud<Guest> implements Whole {
    @Override
    public CrudStore<Guest> store() {
      return empty();
    }
  }

  @UI("/af-paid")
  public static class AfPaid extends AutoCrud<Paid> implements Whole {
    @Override
    public CrudStore<Paid> store() {
      return empty();
    }
  }

  /** A trail in a database: found, counted and paged by the application. */
  @UI("/af-paged")
  public static class AfPaged extends AutoCrud<Guest> implements Auditable {
    @Override
    public CrudStore<Guest> store() {
      return empty();
    }

    @Override
    public ListingData<AuditEntry> history(
        String searchText, AuditFilters filters, Pageable pageable, HttpRequest httpRequest) {
      ASKED.add(pageable);
      SEARCHES.add(searchText + "|" + filters.action() + "|" + pageable.sort());
      var found =
          trail.stream()
              .filter(e -> e.toString().contains(searchText))
              .filter(e -> blank(filters.field()) || filters.field().equals(e.field()))
              .filter(e -> blank(filters.value()) || filters.value().equals(e.newValue()))
              .toList();
      if (manner.startsWith("ignores the page")) {
        var said = manner.endsWith("wrong total") ? 99_999 : found.size();
        return new ListingData<>(new Page<>("", found.size(), 0, said, found));
      }
      var size =
          switch (manner) {
            case "answers fewer than asked" -> Math.min(pageable.size(), 7);
            case "caps the page" -> Math.min(pageable.size(), 9);
            default -> pageable.size();
          };
      var step = manner.equals("caps the page") ? pageable.size() : size;
      var total =
          switch (manner) {
            case "says too few" -> 1;
            case "says too many" -> 99_999;
            default -> found.size();
          };
      var from = Math.min(pageable.page() * step, found.size());
      var to = Math.min(from + size, found.size());
      return new ListingData<>(
          new Page<>("", size, pageable.page(), total, found.subList(from, to)));
    }

    private static boolean blank(String text) {
      return text == null || text.isBlank();
    }
  }

  @UI("/af-listing")
  public static class AfListing implements Listing<Guest>, Whole {
    @Override
    public ListingData<Guest> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of());
    }
  }

  @UI("/af-view")
  public static class AfView extends Guest implements Whole {}

  @UI("/af-edit")
  public static class AfEdit extends AutoEditableView<Guest> implements Whole {
    @Override
    public Guest load(HttpRequest httpRequest) {
      return new Guest();
    }

    @Override
    public void persist(Guest entity, HttpRequest httpRequest) {}
  }

  @UI("/af-file")
  public static class AfFile extends AutoCrud<FileGuest> implements Whole {
    @Override
    public CrudStore<FileGuest> store() {
      return empty();
    }
  }

  @UI("/af-file-view")
  @UISpec("specs/ui/file.yaml")
  public static class AfFileView implements Whole {
    public String open = "";
    public String own = "";
    public Place place = new Place();
  }

  static final Map<String, Class<?>> VIEWS =
      Map.of(
          "/af-crud", AfCrud.class,
          "/af-paid", AfPaid.class,
          "/af-paged", AfPaged.class,
          "/af-listing", AfListing.class,
          "/af-view", AfView.class,
          "/af-edit", AfEdit.class,
          "/af-file", AfFile.class,
          "/af-file-view", AfFileView.class);

  static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  record Answer(String said, long total, List<String> fields, List<String> values, int groups) {}

  @TempDir Path dir;

  private Answer ask(String role, String route, Map<String, Object> state) {
    return ask(role, route, state, "search");
  }

  private Answer ask(String role, String route, Map<String, Object> state, String action) {
    SpecsDir.write(
        dir,
        Map.of(
            "translations/en.yaml",
            "messages: {pay: Yearly wage}",
            "translations/es.yaml",
            "messages: {pay: Sueldo anual, Bonus: Prima}",
            "file.yaml",
            """
            layout:
              type: VerticalLayout
              content:
                - {type: FormField, id: open, dataType: string}
                - {type: FormField, id: own, dataType: string, eyesOnly: {roles: [boss]}}
                - {type: FormField, id: place-street, dataType: string, eyesOnly: {roles: [boss]}}
            """));
    var asked = new HashMap<String, Object>(Map.of("size", 100, "_mateuAuditHistory", true));
    asked.putAll(state);
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .serverSideType(VIEWS.get(route).getName())
            .actionId(action)
            .initiatorComponentId("x")
            .componentState(asked)
            .parameters(Map.of())
            .build();
    JsonNode answer =
        SpecsDir.over(
            dir,
            cl -> {
              try (var mateu = TestMateu.withUis(VIEWS.values().toArray(Class<?>[]::new))) {
                return JSON.valueToTree(mateu.run(rq, headers(role)));
              }
            });
    var crud = answer.path("fragments").path(0).path("data").path("crud");
    var fields = new ArrayList<String>();
    var values = new ArrayList<String>();
    for (var row : crud.path("page").path("content")) {
      fields.add(row.path("field").isTextual() ? row.path("field").asText() : null);
      values.add(row.path("newValue").asText());
    }
    return new Answer(
        answer.toString(),
        crud.path("page").path("totalElements").asLong(-1),
        fields,
        values,
        crud.path("groups").size());
  }

  @ParameterizedTest
  @ValueSource(strings = {"/af-crud", "/af-paged", "/af-listing", "/af-view", "/af-edit"})
  void itLeavesOutWhatIsAboutAFieldTheCallerMayNotSee(String route) {
    trail = entries();
    var staff = ask("staff", route, Map.of());
    assertThat(staff.said()).doesNotContain("HUSH");
    assertThat(staff.fields()).isEqualTo(SHOWN);
    assertThat(staff.total()).isEqualTo(SHOWN.size());
    var boss = ask("boss", route, Map.of());
    assertThat(boss.said()).contains("new-HUSH0");
    assertThat(boss.fields()).hasSize(HIDDEN.size() + SHOWN.size());
    assertThat(boss.total()).isEqualTo(HIDDEN.size() + SHOWN.size());
  }

  private String language;

  private Map<String, String> headers(String role) {
    var headers = new HashMap<>(TestIdentities.headersWithRoles(role));
    if (language != null) {
      headers.put("Accept-Language", language);
    }
    return headers;
  }

  @ParameterizedTest
  @ValueSource(strings = {"en", "es", "fr", ""})
  void whateverTheLanguageOfTheLabelAndOfTheReader(String of) {
    language = of.isEmpty() ? null : of;
    var labels =
        List.of(
            "Yearly wage",
            "Sueldo anual",
            "${i18n.pay}",
            "i18n.pay",
            "Bonus",
            "Prima",
            "Deutsche Zulage");
    var all = new ArrayList<AuditEntry>();
    labels.forEach(label -> all.add(about(label, "HUSH", ANY)));
    all.add(about("open", "SEEN", ANY));
    trail = all;
    var staff = ask("staff", "/af-paid", Map.of());
    assertThat(staff.fields()).containsExactly("open");
    assertThat(staff.said()).doesNotContain("HUSH");
    assertThat(ask("boss", "/af-paid", Map.of()).total()).isEqualTo(labels.size() + 1);
  }

  @ParameterizedTest
  @ValueSource(strings = {"/af-file", "/af-file-view"})
  void andTheLayoutFileSaysSo(String route) {
    trail =
        List.of(
            about("own", "HUSH", ANY),
            about("place.street", "HUSH", ANY),
            about("place.city", "SEEN", ANY),
            about("open", "SEEN", ANY));
    var staff = ask("staff", route, Map.of());
    assertThat(staff.fields()).containsExactly("place.city", "open");
    assertThat(staff.said()).doesNotContain("HUSH");
    assertThat(ask("boss", route, Map.of()).said()).contains("new-HUSH");
  }

  @Test
  void aVersionWithNothingForThemIsNoGroup() {
    trail = List.of(about("own", "HUSH", ANY.plusDays(9)), about("open", "SEEN", ANY));
    assertThat(ask("staff", "/af-paged", Map.of()).groups()).isEqualTo(1);
    assertThat(ask("boss", "/af-paged", Map.of()).groups()).isEqualTo(2);
  }

  @Test
  void ofATrailTheApplicationPagesEveryPageAndTheTotalAreOfWhatTheyMaySee() {
    trail =
        IntStream.range(0, 1300)
            .mapToObj(
                i -> i % 2 == 1 ? about("own", "HUSH" + i, ANY) : about("open", "SEEN" + i, ANY))
            .toList();
    var third = Map.<String, Object>of("page", 2, "size", 10);
    var staff = ask("staff", "/af-paged", third);
    assertThat(staff.total()).isEqualTo(650);
    assertThat(staff.values())
        .isEqualTo(IntStream.range(0, 10).mapToObj(i -> "new-SEEN" + (40 + i * 2)).toList());
    ASKED.clear();
    assertThat(ask("boss", "/af-paged", third).total()).isEqualTo(1300);
    assertThat(ASKED)
        .singleElement()
        .satisfies(
            p -> {
              assertThat(p.page()).isEqualTo(2);
              assertThat(p.size()).isEqualTo(10);
            });
  }

  @Test
  void askingForItSaysNoMoreThanAskingForNothing() {
    trail = entries();
    for (var state :
        List.<Map<String, Object>>of(
            Map.of("searchText", "new-HUSH0"),
            Map.of("value", "new-HUSH0"),
            Map.of("field", "own"),
            Map.of("searchText", "new-HUSH0", "size", 1, "page", 7),
            Map.of(
                "searchText",
                "new-HUSH0",
                "sort",
                List.of(Map.of("fieldId", "newValue", "direction", "descending"))))) {
      var staff = ask("staff", "/af-paged", state);
      assertThat(staff.total()).as("%s", state).isZero();
      assertThat(staff.fields()).as("%s", state).isEmpty();
      assertThat(staff.groups()).as("%s", state).isZero();
      assertThat(ask("boss", "/af-paged", state).total()).as("%s", state).isEqualTo(1);
    }
  }

  static List<AuditEntry> alternating(int many) {
    return IntStream.range(0, many)
        .mapToObj(i -> i % 2 == 1 ? about("own", "HUSH" + i, ANY) : about("open", "SEEN" + i, ANY))
        .toList();
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "ignores the page",
        "ignores the page, wrong total",
        "answers fewer than asked",
        "caps the page",
        "says too few",
        "says too many"
      })
  void ofATrailPagedBadlyEachEntryOnce(String how) {
    manner = how;
    try {
      for (var many : new int[] {20, 900}) {
        trail = alternating(many);
        ASKED.clear();
        var staff = ask("staff", "/af-paged", Map.of("size", 5000));
        assertThat(staff.values())
            .isEqualTo(IntStream.range(0, many / 2).mapToObj(i -> "new-SEEN" + i * 2).toList());
        assertThat(staff.total()).isEqualTo(many / 2);
        assertThat(ASKED).hasSizeLessThan(200);
      }
      assertThat(ask("boss", "/af-paged", Map.of("size", 5000)).said()).contains("new-HUSH1");
    } finally {
      manner = "well";
    }
  }

  @Test
  void itIsReadUpToALimit() {
    trail = alternating(10_400);
    assertThat(ask("staff", "/af-paged", Map.of("size", 10)).total()).isEqualTo(5000);
    assertThat(ask("boss", "/af-paged", Map.of("size", 10)).total()).isEqualTo(10_400);
  }

  @Test
  void everyCallAsksWhatTheCallerAsked() {
    trail = IntStream.range(0, 1300).mapToObj(i -> about("open", "SEEN" + i, ANY)).toList();
    SEARCHES.clear();
    ask(
        "staff",
        "/af-paged",
        Map.of(
            "searchText",
            "SEEN",
            "action",
            "update",
            "sort",
            List.of(Map.of("fieldId", "who", "direction", "descending"))));
    assertThat(SEARCHES).hasSize(3);
    assertThat(SEARCHES.stream().distinct())
        .singleElement()
        .asString()
        .startsWith("SEEN|update|[Sort");
  }

  @Test
  void theDialogItselfBringsNone() {
    trail = entries();
    assertThat(ask("staff", "/af-crud", Map.of(), "history").said()).doesNotContain("HUSH");
  }
}
