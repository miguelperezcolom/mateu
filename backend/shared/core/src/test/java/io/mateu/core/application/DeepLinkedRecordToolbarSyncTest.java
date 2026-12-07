package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.ActionDto;
import io.mateu.dtos.MessageDto;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.ServerSideComponentDto;
import io.mateu.dtos.UICommandDto;
import io.mateu.dtos.UIFragmentDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * A record page's own {@code @Toolbar} button ({@code action-on-view-<method>}) runs the same way
 * whether the page was opened from a row of its listing or by its URL (a reload, a shared link, a
 * URI another action answered): a fresh load of {@code /orders/1001} answers the crud's mediator
 * (which claims {@code action-on-view-*}) around the record page, and the button — which bubbles —
 * reaches the crud with the record page's values, the record keeps its id and route.
 */
class DeepLinkedRecordToolbarSyncTest {

  @Title("Order")
  public static class OrderPage {
    public String id;
    public String customer;

    public OrderPage() {}

    OrderPage(String id) {
      this.id = id;
      this.customer = "Customer of " + id;
    }

    @Toolbar
    public Message addNote() {
      return Message.success("Note added to order " + id);
    }
  }

  public record OrderRow(String id, String customer) {}

  @UI("/dl-orders")
  @Title("Orders")
  public static class Orders implements Listing<OrderRow>, Navigable<OrderPage, String> {
    @Override
    public ListingData<OrderRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.from(List.of(new OrderRow("1001", "Customer of 1001")));
    }

    @Override
    public OrderPage view(String id, HttpRequest httpRequest) {
      return new OrderPage(id);
    }
  }

  public static class Ticket implements Identifiable {
    public String id;
    public String subject;

    public Ticket() {}

    Ticket(String id) {
      this.id = id;
      this.subject = "Ticket " + id;
    }

    @Override
    public String id() {
      return id;
    }

    @Toolbar
    public Message addNote() {
      return Message.success("Note added to ticket " + id);
    }
  }

  @UI("/dl-tickets")
  @Title("Tickets")
  public static class Tickets extends AutoCrud<Ticket> {
    @Override
    public CrudStore<Ticket> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Ticket> findById(String id) {
          return Optional.of(new Ticket(id));
        }

        @Override
        public String save(Ticket entity) {
          return entity.id;
        }

        @Override
        public List<Ticket> findAll() {
          return List.of(new Ticket("7"));
        }

        @Override
        public void deleteAllById(List<String> selectedIds) {}
      };
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Orders.class, Tickets.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static UIIncrementDto load(String route, String consumedRoute, String serverSideType) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(consumedRoute)
            .serverSideType(serverSideType)
            .actionId("")
            .initiatorComponentId("ux")
            .componentState(Map.of())
            .appState(Map.of())
            .parameters(Map.of())
            .build());
  }

  private static ServerSideComponentDto component(UIIncrementDto increment) {
    return increment.fragments().stream()
        .map(UIFragmentDto::component)
        .filter(ServerSideComponentDto.class::isInstance)
        .map(ServerSideComponentDto.class::cast)
        .findFirst()
        .orElseThrow(() -> new AssertionError("no component in " + increment));
  }

  /** What the browser has on screen after opening a record route by its URL. */
  record Opened(ServerSideComponentDto mediator, ServerSideComponentDto page) {}

  private static Opened openByUrl(String route) {
    var mediator = component(load(route, "_empty", null));
    assertThat(mediator.actions())
        .as("the crud's mediator claims the record page's own buttons")
        .extracting(ActionDto::id)
        .contains("action-on-view-*");
    var page = component(load(route, (String) mediator.route(), mediator.serverSideType()));
    return new Opened(mediator, page);
  }

  /** The record page's button, as the browser sends it: bubbled to the mediator that claims it. */
  @SuppressWarnings("unchecked")
  private static UIIncrementDto press(String route, Opened opened, String actionId) {
    var action = opened.page().actions().stream().filter(a -> a.id().equals(actionId)).findFirst();
    assertThat(action).as(actionId + " on the record page").isPresent();
    assertThat(action.get().bubble()).as(actionId + " bubbles").isTrue();
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(opened.mediator().route())
            .serverSideType(opened.mediator().serverSideType())
            .actionId(actionId)
            .initiatorComponentId(opened.mediator().id())
            .componentState(
                new LinkedHashMap<>((Map<String, Object>) opened.mediator().initialData()))
            .appState(Map.of())
            .parameters(
                Map.of(
                    "initiatorState",
                    new LinkedHashMap<>((Map<String, Object>) opened.page().initialData())))
            .build());
  }

  @Test
  void aNavigableListingsRecordPageOpenedByItsUrlRunsItsToolbarButton() {
    var opened = openByUrl("/dl-orders/1001");
    assertThat(opened.mediator().serverSideType()).isEqualTo(Orders.class.getName());
    var answer = press("/dl-orders/1001", opened, "action-on-view-addNote");
    assertThat(answer.messages())
        .extracting(MessageDto::text)
        .containsExactly("Note added to order 1001");
    assertThat(answer.commands())
        .extracting(UICommandDto::data)
        .doesNotContain("/null", "/dl-orders/null");
  }

  @Test
  void theRecordClassOnItsOwnStillRefusesTheCrudsActionId() {
    // strict action mode is untouched: the id belongs to the crud, not to the record class
    var opened = openByUrl("/dl-orders/1001");
    org.assertj.core.api.Assertions.assertThatThrownBy(
            () ->
                mateu.run(
                    RunActionRqDto.builder()
                        .route("/dl-orders/1001")
                        .consumedRoute("/dl-orders")
                        .serverSideType(OrderPage.class.getName())
                        .actionId("action-on-view-addNote")
                        .initiatorComponentId(opened.page().id())
                        .componentState(Map.of("id", "1001"))
                        .appState(Map.of())
                        .parameters(Map.of())
                        .build()))
        .hasMessageContaining("no such action");
  }

  @Test
  void anAutoCrudsRecordPageOpenedByItsUrlRunsItsToolbarButton() {
    var opened = openByUrl("/dl-tickets/7");
    assertThat(opened.mediator().serverSideType()).isEqualTo(Tickets.class.getName());
    var answer = press("/dl-tickets/7", opened, "action-on-view-addNote");
    assertThat(answer.messages())
        .extracting(MessageDto::text)
        .containsExactly("Note added to ticket 7");
  }
}
