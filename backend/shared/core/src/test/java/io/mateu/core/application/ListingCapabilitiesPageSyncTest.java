package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.dtos.UIIncrementDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.BadgeInHeader;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.OnRowSelected;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.SplitCrud;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Toolbar;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Button;
import io.mateu.uidl.data.ColumnAction;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.data.UICommand;
import io.mateu.uidl.data.VerticalLayout;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.fluent.UserTrigger;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.Navigable;
import io.mateu.uidl.interfaces.ToolbarSupplier;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * What a listing with capabilities declares besides its rows works as on any other page: its own
 * actions and toolbar, and the page of the record it opens.
 */
class ListingCapabilitiesPageSyncTest {

  public record Mail(String id, String subject) {}

  /** A record page made of components. */
  public static class Conversation implements ComponentTreeSupplier {
    public String id;
    public String secret = "raw field";

    @Override
    public Component component(HttpRequest httpRequest) {
      return VerticalLayout.builder()
          .content(
              List.of(
                  Text.builder().text("Dear " + id).build(),
                  Button.builder().label("Reply").actionId("reply").build()))
          .build();
    }

    @Toolbar
    Object forward() {
      return Message.success("forwarded " + id);
    }

    @Action
    Object reply() {
      return Message.success("replied " + id);
    }
  }

  @SplitCrud
  public abstract static class MailBox implements Listing<Mail>, Navigable<Conversation, String> {
    @Override
    public ListingData<Mail> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(List.of(new Mail("m1", "Hello")));
    }

    @Override
    public Conversation view(String id, HttpRequest httpRequest) {
      var conversation = new Conversation();
      conversation.id = id;
      return conversation;
    }
  }

  @UI("/inbox")
  public static class Inbox extends MailBox {
    static final List<String> DONE = new ArrayList<>();

    @ListToolbarButton
    @Action(shortcut = "e")
    Object archive(List<Mail> mails) {
      return Message.undoable("1 archived", "undoLast", Map.of());
    }

    @Action
    void undoLast() {
      DONE.add("undone");
    }

    @Action
    public Object again() {
      return UICommand.runAction("search");
    }

    @Toolbar
    @Action(shortcut = "c")
    Object compose() {
      return Message.success("composing");
    }

    @Action
    Object offer() {
      return Message.undoable("offered", "helper", Map.of());
    }

    /** Not an action: nothing declares it. */
    public Object helper() {
      DONE.add("helped");
      return null;
    }
  }

  public enum Step {
    NEW,
    DONE
  }

  public record Task(String id, String name, ColumnAction tick) {}

  static final Map<String, Step> STATES = new HashMap<>();

  public static class Order implements ToolbarSupplier {
    public String id;

    @BadgeInHeader public String state;

    @KPI public int open = 7;

    @ReadOnly
    @Stereotype(FieldStereotype.grid)
    @OnRowSelected("chosen")
    public List<Task> tasks = List.of(new Task("t1", "Oil", new ColumnAction("tick", "Tick")));

    public List<Task> tasks_selected_items;

    @Override
    public Collection<UserTrigger> toolbar() {
      return List.of(Button.builder().label("Finish it").actionId("finish").build());
    }

    @Action
    Object finish() {
      STATES.put(id, Step.DONE);
      return List.of(order(id), Message.success("now done"));
    }

    @Action
    Object tick(Task task) {
      STATES.put(id, Step.DONE);
      return Message.success("ticked " + task.name());
    }

    @Action
    Object tickAndShow(Task task) {
      STATES.put(id, Step.DONE);
      return List.of(order(id), Message.success("ticked " + task.name()));
    }

    @Action
    void tickInPlace(Task task) {
      STATES.put(id, Step.DONE);
      state = "DONE";
    }

    @Action
    Object chosen() {
      return Message.success("chosen");
    }
  }

  static Order order(String id) {
    var order = new Order();
    order.id = id;
    order.state = STATES.getOrDefault(id, Step.NEW).name();
    return order;
  }

  @UI("/orders")
  public static class Orders implements Listing<Mail>, Navigable<Order, String> {
    @Override
    public ListingData<Mail> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(List.of(new Mail("o1", "First")));
    }

    @Override
    public Order view(String id, HttpRequest httpRequest) {
      return order(id);
    }
  }

  static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu = TestMateu.withUis(Inbox.class, Orders.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  @BeforeEach
  void clean() {
    STATES.clear();
    Inbox.DONE.clear();
  }

  static UIIncrementDto run(
      String type, String route, String action, Map<String, Object> state, Map<String, Object> ps) {
    return mateu.run(
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(route.substring(0, (route + "/").indexOf('/', 1)))
            .actionId(action)
            .componentState(state)
            .parameters(ps)
            .serverSideType(type)
            .initiatorComponentId("x")
            .build());
  }

  static UIIncrementDto inbox(String route, String action, Map<String, Object> state) {
    return run(Inbox.class.getName(), route, action, state, Map.of());
  }

  static UIIncrementDto orders(String route, String action, Map<String, Object> state) {
    return run(Orders.class.getName(), route, action, state, Map.of());
  }

  @SuppressWarnings("unchecked")
  static Map<String, Object> stateOf(UIIncrementDto page) {
    return new HashMap<>(
        (Map<String, Object>)
            ((io.mateu.dtos.ServerSideComponentDto) page.fragments().get(0).component())
                .initialData());
  }

  @Test
  void aRecordMadeOfComponentsShowsThem() {
    var page = inbox("/inbox/m1", "", Map.of());
    assertThat(page.toString()).contains("Dear m1").doesNotContain("fieldId=secret");
    assertThat(page.toString()).contains("actionId=action-on-view-forward");
  }

  @Test
  void itsButtonRuns() {
    var page = inbox("/inbox/m1", "", Map.of());
    var type =
        ((io.mateu.dtos.ServerSideComponentDto) page.fragments().get(0).component())
            .serverSideType();
    var answer = run(type, "/inbox/m1", "reply", stateOf(page), Map.of());
    assertThat(answer.toString()).contains("replied m1");
  }

  @Test
  void anActionOfTheListingRuns() {
    var undone = inbox("/inbox", "undoLast", Map.of());
    assertThat(Inbox.DONE).containsExactly("undone");
    assertThat(undone.toString()).contains("mateu-crud:listing-changed");
  }

  @Test
  void anUnmarkedMethodIsRefusedUntilAnAnswerOffersIt() {
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> inbox("/inbox", "helper", Map.of()))
        .satisfies(
            e ->
                assertThat(io.mateu.core.application.security.MateuForbiddenException.find(e))
                    .isNotNull());
    inbox("/inbox", "offer", Map.of());
    inbox("/inbox", "helper", Map.of());
    assertThat(Inbox.DONE).containsExactly("helped");
  }

  @Test
  void itsActionsAreSentFromItsListToIt() {
    var list = inbox("/inbox", "", Map.of("_componentRoute", "/inbox"));
    assertThat(
            ((io.mateu.dtos.ServerSideComponentDto) list.fragments().get(0).component()).actions())
        .anyMatch(action -> "undoLast".equals(action.id()) && action.bubble())
        .anyMatch(action -> "action-on-row-compose".equals(action.id()) && action.bubble());
    assertThat(mateu.sync("/inbox").toString()).contains("ActionDto[id=undoLast,");
  }

  @Test
  void toolbarMethodsAreButtons() {
    var list = inbox("/inbox", "", Map.of("_componentRoute", "/inbox"));
    assertThat(list.toString()).contains("label=Compose").contains("label=Archive");
    // the list of shortcuts says each key with its button's label
    assertThat(list.toString())
        .contains("actionId=action-on-row-archive, parameters=null, shortcut=e")
        .contains("actionId=action-on-row-compose, parameters=null, shortcut=c");
  }

  @Test
  void splitIsInherited() {
    assertThat(mateu.sync("/inbox").toString()).contains("layout=SPLIT");
  }

  @Test
  void runningTheSearchRefreshesTheList() {
    var again = inbox("/inbox", "again", Map.of());
    assertThat(again.toString()).contains("mateu-crud:listing-changed");
  }

  @Test
  void aRecordSuppliesItsToolbarAndShowsItsBadges() {
    var page = orders("/orders/o1", "", Map.of());
    assertThat(page.toString())
        .contains("Finish it")
        .contains("actionId=action-on-view-finish")
        .contains("state.state");
  }

  @Test
  void theRecordAToolbarButtonAnswersIsShownWithItsNewValues() {
    var page = orders("/orders/o1", "", Map.of());
    var answer = orders("/orders/o1", "action-on-view-finish", stateOf(page));
    assertThat(answer.toString())
        .contains("now done")
        .contains("state=DONE")
        .doesNotContain("state=NEW");
  }

  @Test
  void aRowsButtonThatOnlySaysSomethingShowsTheRecordAgain() {
    var page = orders("/orders/o1", "", Map.of());
    var component = (io.mateu.dtos.ServerSideComponentDto) page.fragments().get(0).component();
    var answer =
        run(
            component.serverSideType(),
            "/orders/o1",
            "action-on-row-tick",
            stateOf(page),
            Map.of("_clickedRow", Map.of("id", "t1", "name", "Oil")));
    assertThat(answer.toString())
        .contains("ticked Oil")
        .contains("label=Back to list")
        .contains("state=DONE");
  }

  @Test
  void theRecordARowsButtonAnswersIsShownOnItsPage() {
    var page = orders("/orders/o1", "", Map.of());
    for (var m : List.of("tickAndShow", "tickInPlace")) {
      STATES.clear();
      var answer =
          run(
              Order.class.getName(),
              "/orders/o1",
              "action-on-row-" + m,
              stateOf(page),
              Map.of("_clickedRow", Map.of("id", "t1", "name", "Oil")));
      assertThat(answer.toString())
          .contains("targetComponentId=x_view")
          .contains("label=Back to list")
          .contains("actionId=action-on-view-finish")
          .contains("state=DONE");
    }
  }

  @Test
  void aRowSelectedRunsTheRecordsMethod() {
    var page = orders("/orders/o1", "", Map.of());
    var component = (io.mateu.dtos.ServerSideComponentDto) page.fragments().get(0).component();
    var answer = run(component.serverSideType(), "/orders/o1", "chosen", stateOf(page), Map.of());
    assertThat(answer.toString()).contains("chosen");
  }
}
