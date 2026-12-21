package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ButtonDto;
import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.FormFieldDto;
import io.mateu.dtos.GridColumnDto;
import io.mateu.dtos.PageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Aggregate;
import io.mateu.uidl.annotations.IconFor;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.ToneWhen;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AggregateFunction;
import io.mateu.uidl.data.Badge;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.RouteEntry;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HeaderBadgesSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.RouteEntrySupplier;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The record pattern — header, actions, tabs with lists — written the usual way: a record opened
 * from a {@code Navigable} listing keeps the header it has when routed on its own, its grids read
 * like listings, and its sub-lists run their bulk actions.
 */
class RecordPatternSyncTest {

  public static class Line {
    public String concept;

    @IconFor(value = "CLOSED", icon = "vaadin:lock", tone = "danger")
    public String state;

    public LocalDate date;

    @Aggregate(AggregateFunction.sum)
    @ToneWhen(expr = "row.amount < 0", tone = "danger")
    public BigDecimal amount;

    public int pax;
  }

  @Title("A booking")
  public static class Record implements HeaderBadgesSupplier {
    @ReadOnly public String locator = "L1";

    @ReadOnly public List<Line> lines = new ArrayList<>(List.of(new Line()));

    @Override
    public List<Badge> headerBadges() {
      return List.of(new Badge("2 to confirm"));
    }

    @Toolbar(order = 3, group = "More")
    public void invoice() {}

    @Toolbar(order = 2)
    public void pay() {}

    @Toolbar(order = 4, group = "More")
    public void duplicate() {}

    @Toolbar(order = 1)
    public void add() {}
  }

  public record Row(String id, String guest) implements Identifiable {}

  @UI("/_record/bookings")
  public static class Bookings implements Listing<Row>, Navigable<Record, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row("1", "Ann"));
    }

    @Override
    public Record view(String id, HttpRequest httpRequest) {
      return new Record();
    }
  }

  public static class Service implements Identifiable {
    public String id;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Services extends AutoCrud<Service> {
    @ListToolbarButton
    public void confirm(List<Service> selection) {}

    @Override
    public CrudStore<Service> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Service> findById(String id) {
          return Optional.empty();
        }

        @Override
        public String save(Service entity) {
          return entity.id;
        }

        @Override
        public List<Service> findAll() {
          return List.of();
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  @Title("Messages")
  public static class Messages implements Listing<Row> {
    public String bookingId;

    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row("m1", "for " + bookingId));
    }
  }

  public static class Host {
    @ReadOnly public String bookingId = "7";

    @Subresource(tab = "services")
    public Services services;

    @Subresource(tab = "messages", load = Subresource.Load.EAGER)
    public Messages messages;
  }

  public static class NotAList {
    public String name;
  }

  public static class WrongHost {
    @Subresource public NotAList nothing;
  }

  public static class Routes implements RouteEntrySupplier {
    @Override
    public List<RouteEntry> routes() {
      return List.of(
          RouteEntry.of("_record/host", Host.class.getName()),
          RouteEntry.of("_record/alone", Record.class.getName()),
          RouteEntry.of("_record/wrong", WrongHost.class.getName()));
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUisAndBeans(List.of(new Routes()), Bookings.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static <T> List<T> all(Object node, Class<T> type) {
    var out = new ArrayList<T>();
    walk(
        node,
        n -> {
          if (type.isInstance(n)) out.add(type.cast(n));
        },
        new IdentityHashMap<>());
    return out;
  }

  private static void walk(
      Object node, Consumer<Object> visitor, IdentityHashMap<Object, Boolean> seen) {
    if (node == null || seen.put(node, true) != null) {
      return;
    }
    visitor.accept(node);
    if (node instanceof Iterable<?> it) {
      it.forEach(child -> walk(child, visitor, seen));
    } else if (node instanceof Map<?, ?> map) {
      map.values().forEach(child -> walk(child, visitor, seen));
    } else if (node.getClass().isRecord()) {
      for (var component : node.getClass().getRecordComponents()) {
        try {
          walk(component.getAccessor().invoke(node), visitor, seen);
        } catch (Exception ignored) {
          // skip
        }
      }
    }
  }

  private static PageDto page(UIIncrementDto increment) {
    return all(increment, PageDto.class).get(0);
  }

  private static UIIncrementDto openedFromTheList() {
    return load("/_record/bookings/1", Bookings.class, Map.of());
  }

  /** What a mediator's island asks for: a route, of the type it was given. */
  private static UIIncrementDto load(String route, Class<?> type, Map<String, Object> state) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute("/_record/bookings")
            .actionId("")
            .serverSideType(type.getName())
            .componentState(state)
            .build());
  }

  /** Each toolbar entry as its label, a group with its members' in brackets. */
  private static List<String> toolbar(PageDto page) {
    return page.toolbar().stream()
        .map(
            button ->
                button.children() == null || button.children().isEmpty()
                    ? button.label()
                    : button.label() + button.children().stream().map(ButtonDto::label).toList())
        .toList();
  }

  @Test
  void aRecordOpenedFromAListKeepsItsBadges() {
    assertThat(page(openedFromTheList()).badges())
        .extracting(b -> b.text())
        .containsExactly("2 to confirm");
  }

  @Test
  void aRecordOpenedFromAListKeepsTheOrderAndTheGroupsOfItsButtons() {
    var alone = toolbar(page(mateu.sync("/_record/alone")));
    assertThat(alone).containsExactly("Add", "Pay", "More[Invoice, Duplicate]");
    assertThat(toolbar(page(openedFromTheList()))).startsWith(alone.toArray(String[]::new));
  }

  @Test
  void aGridInsideARecordReadsLikeAListing() {
    var grid =
        all(mateu.sync("/_record/alone"), FormFieldDto.class).stream()
            .filter(f -> "lines".equals(f.fieldId()))
            .findFirst()
            .orElseThrow();
    var columns = new java.util.HashMap<String, GridColumnDto>();
    for (var component : grid.columns()) {
      if (component instanceof ClientSideComponentDto c
          && c.metadata() instanceof GridColumnDto column) {
        columns.put(c.id(), column);
      }
    }
    assertThat(columns.get("state").icons()).containsKey("CLOSED");
    assertThat(columns.get("amount").toneWhen()).hasSize(1);
    assertThat(columns.get("amount").aggregate()).isEqualToIgnoringCase("sum");
    assertThat(columns.get("amount").dataType()).isEqualTo("number");
    assertThat(columns.get("pax").dataType()).isEqualTo("integer");
    assertThat(columns.get("date").dataType()).isEqualTo("date");
  }

  private static ServerSideComponentDto island(UIIncrementDto increment, Class<?> type) {
    return all(increment, ServerSideComponentDto.class).stream()
        .filter(c -> type.getName().equals(c.serverSideType()))
        .findFirst()
        .orElseThrow();
  }

  @Test
  void theWrapperOfASubresourceClaimsItsBulkActions() {
    assertThat(island(mateu.sync("/_record/host"), Services.class).actions())
        .extracting(a -> a.id())
        .contains("action-on-row-*", "delete", "new", "action-on-view-*");
  }

  @Test
  @SuppressWarnings("unchecked")
  void aPlainListingIsASubresource() {
    var island = island(mateu.sync("/_record/host"), Messages.class);
    assertThat(((Map<?, ?>) island.initialData()).get("bookingId")).isEqualTo("7");
    var loaded = load(island.route(), Messages.class, (Map<String, Object>) island.initialData());
    assertThat(all(loaded, GridColumnDto.class)).isNotEmpty();
    // its tab already says "Messages"
    assertThat(page(loaded).title()).isNull();
  }

  @Test
  void aSubresourceThatIsNoListingFailsNamingTheField() {
    System.setProperty(io.mateu.core.application.runaction.ErrorBoundary.DETAILED, "true");
    try {
      assertThat(mateu.sync("/_record/wrong").messages().get(0).text())
          .contains("WrongHost.nothing")
          .contains("implements Listing");
    } finally {
      System.clearProperty(io.mateu.core.application.runaction.ErrorBoundary.DETAILED);
    }
  }
}
