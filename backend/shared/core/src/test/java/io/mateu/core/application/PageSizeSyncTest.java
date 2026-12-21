package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.core.testutil.WireWalk;
import io.mateu.dtos.CrudlDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.MainFilter;
import io.mateu.uidl.annotations.PageSize;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Page;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Filterable;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.PageSizeSupplier;
import io.mateu.uidl.interfaces.Searchable;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A listing's DEFAULT page size ({@code @PageSize}, {@link PageSizeSupplier}, YAML {@code
 * pageSize:}) reaches {@code CrudlDto.pageSize}, and a search that asks for no size gets it; a size
 * the user picked (in the request) always wins. Also pins that {@code @MainFilter} reaches {@code
 * FormFieldDto.mainFilter} on the crud and on the capability-listing paths (the quick filters the
 * renderers draw above the grid).
 */
class PageSizeSyncTest {

  public static class Row implements Identifiable {
    String id;
    @MainFilter String name;
    String city;

    public Row() {}

    public Row(String id, String name, String city) {
      this.id = id;
      this.name = name;
      this.city = city;
    }

    @Override
    public String id() {
      return id;
    }
  }

  static volatile Pageable lastCrudPageable;

  static CrudStore<Row> store() {
    return new CrudStore<>() {
      @Override
      public Optional<Row> findById(String id) {
        return Optional.of(new Row(id, "Name " + id, "Oslo"));
      }

      @Override
      public String save(Row entity) {
        return entity.id();
      }

      @Override
      public List<Row> findAll() {
        return List.of(new Row("1", "Ada", "Oslo"), new Row("2", "Grace", "Lisbon"));
      }

      @Override
      public void deleteAllById(List<String> selectedIds) {}

      @Override
      public Page<Row> find(String searchText, Row filters, Pageable pageable) {
        lastCrudPageable = pageable;
        return CrudStore.super.find(searchText, filters, pageable);
      }
    };
  }

  /** A composed annotation that carries {@code @PageSize}. */
  @Retention(RetentionPolicy.RUNTIME)
  @Target({ElementType.TYPE, ElementType.ANNOTATION_TYPE})
  @PageSize(75)
  public @interface LongPages {}

  @UI("/ps-crud")
  @Title("Paged crud")
  @PageSize(40)
  public static class PagedCrud extends AutoCrud<Row> {
    @Override
    public CrudStore<Row> store() {
      return PageSizeSyncTest.store();
    }
  }

  @UI("/ps-plain-crud")
  @Title("Plain crud")
  public static class PlainCrud extends AutoCrud<Row> {
    @Override
    public CrudStore<Row> store() {
      return PageSizeSyncTest.store();
    }
  }

  public record Order(String id, String customer, String city) {}

  public record OrderFilters(
      @MainFilter String customer, String city, @MainFilter(foldsToChip = true) String status) {}

  /** A capability listing: annotation + filters with a main filter. */
  @UI("/ps-orders")
  @Title("Orders")
  @PageSize(25)
  public static class Orders implements Listing<Order>, Searchable, Filterable<OrderFilters> {
    static volatile Pageable last;

    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      last = request.pageable();
      return ListingData.from(List.of(new Order("o1", "Acme", "Oslo")));
    }
  }

  /** The supplier wins over the annotation. */
  @UI("/ps-supplied")
  @Title("Supplied")
  @PageSize(25)
  public static class Supplied implements Listing<Order>, PageSizeSupplier {
    static volatile Pageable last;

    @Override
    public int pageSize() {
      return 15;
    }

    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      last = request.pageable();
      return ListingData.from(List.of());
    }
  }

  /** A supplier with no opinion (0) defers to the annotation. */
  @UI("/ps-no-opinion")
  @Title("No opinion")
  @PageSize(35)
  public static class NoOpinion implements Listing<Order>, PageSizeSupplier {
    @Override
    public int pageSize() {
      return 0;
    }

    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of());
    }
  }

  @UI("/ps-composed")
  @Title("Composed")
  @LongPages
  public static class Composed implements Listing<Order> {
    @Override
    public ListingData<Order> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of());
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(
            PagedCrud.class,
            PlainCrud.class,
            Orders.class,
            Supplied.class,
            NoOpinion.class,
            Composed.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto run(
      String route, Class<?> type, String actionId, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route)
            .serverSideType(type.getName())
            .actionId(actionId)
            .initiatorComponentId("ps_app")
            .componentState(state)
            .build());
  }

  private static CrudlDto listing(String route, Class<?> type) {
    return WireWalk.first(run(route, type, "", Map.of()), CrudlDto.class);
  }

  private static Map<String, Object> state(Object size) {
    var state = new HashMap<String, Object>();
    state.put("page", 0);
    state.put("searchText", "");
    if (size != null) {
      state.put("size", size);
    }
    return state;
  }

  // ── the wire: CrudlDto.pageSize ───────────────────────────────────────────────

  @Test
  void aCrudsAnnotationReachesTheWire() {
    assertThat(listing("/ps-crud", PagedCrud.class).pageSize()).isEqualTo(40);
  }

  @Test
  void aCrudWithoutOneKeepsTheRenderersDefault() {
    // the wire's own default (CrudlDto: 0 → 10), as before the declaration existed
    assertThat(listing("/ps-plain-crud", PlainCrud.class).pageSize()).isEqualTo(10);
  }

  @Test
  void aCapabilityListingsAnnotationReachesTheWire() {
    assertThat(listing("/ps-orders", Orders.class).pageSize()).isEqualTo(25);
  }

  @Test
  void theSupplierWinsOverTheAnnotation() {
    assertThat(listing("/ps-supplied", Supplied.class).pageSize()).isEqualTo(15);
  }

  @Test
  void aSupplierWithNoOpinionDefersToTheAnnotation() {
    assertThat(listing("/ps-no-opinion", NoOpinion.class).pageSize()).isEqualTo(35);
  }

  @Test
  void aComposedAnnotationCarriesIt() {
    assertThat(listing("/ps-composed", Composed.class).pageSize()).isEqualTo(75);
    assertThat(PageSizeSupplier.of(new Composed())).isEqualTo(75);
  }

  @Test
  void aYamlListingsPageSizeReachesTheWire() {
    var thread = Thread.currentThread();
    var previous = thread.getContextClassLoader();
    thread.setContextClassLoader(
        new MountHomeSyncTest.SpecsOverlay("dark-shell", PageSizeSyncTest.class.getClassLoader()));
    try (var yaml = TestMateu.withUis()) {
      var increment =
          yaml.run(
              RunActionRqDto.builder()
                  .route("/orders")
                  .consumedRoute("")
                  .actionId("")
                  .initiatorComponentId("ps_app")
                  .build());
      var crud = WireWalk.first(increment, CrudlDto.class);
      assertThat(crud).as("the YAML listing renders").isNotNull();
      assertThat(crud.pageSize()).isEqualTo(30);
    } finally {
      thread.setContextClassLoader(previous);
    }
  }

  // ── the search: no size asked → the declared default; a picked size wins ──────

  @Test
  void aCrudSearchWithoutASizeUsesTheDeclaredDefault() {
    run("/ps-crud", PagedCrud.class, "search", state(null));
    assertThat(lastCrudPageable.size()).isEqualTo(40);
  }

  @Test
  void aCrudSearchWithoutASizeOrADeclarationKeeps20() {
    run("/ps-plain-crud", PlainCrud.class, "search", state(null));
    assertThat(lastCrudPageable.size()).isEqualTo(20);
  }

  @Test
  void aCrudSearchWithASizeKeepsIt() {
    run("/ps-crud", PagedCrud.class, "search", state(5));
    assertThat(lastCrudPageable.size()).isEqualTo(5);
  }

  @Test
  void aListingSearchWithoutASizeUsesTheDeclaredDefault() {
    run("/ps-orders", Orders.class, "search", state(null));
    assertThat(Orders.last.size()).isEqualTo(25);
    run("/ps-supplied", Supplied.class, "search", state(null));
    assertThat(Supplied.last.size()).isEqualTo(15);
  }

  @Test
  void aListingSearchWithASizeKeepsIt() {
    run("/ps-orders", Orders.class, "search", state(100));
    assertThat(Orders.last.size()).isEqualTo(100);
  }

  // ── @MainFilter → FormFieldDto.mainFilter (the quick filters) ─────────────────

  private static Map<String, Boolean> mainFilters(CrudlDto crud) {
    var flags = new HashMap<String, Boolean>();
    for (FormFieldDto filter : crud.filters()) {
      flags.put(filter.fieldId(), filter.mainFilter());
    }
    return flags;
  }

  @Test
  void aCrudsMainFilterReachesTheWire() {
    var flags = mainFilters(listing("/ps-crud", PagedCrud.class));
    assertThat(flags).containsEntry("name", true);
    assertThat(flags.get("city")).isNotEqualTo(Boolean.TRUE);
  }

  @Test
  void aCapabilityListingsMainFilterReachesTheWire() {
    var flags = mainFilters(listing("/ps-orders", Orders.class));
    assertThat(flags).containsEntry("customer", true).containsEntry("city", false);
  }

  @Test
  void onlyAFilterDeclaredToFoldBecomesAChipAfterASearch() {
    var folding =
        listing("/ps-orders", Orders.class).filters().stream()
            .filter(FormFieldDto::foldsToChip)
            .map(FormFieldDto::fieldId)
            .toList();
    assertThat(folding).containsExactly("status");
  }
}
