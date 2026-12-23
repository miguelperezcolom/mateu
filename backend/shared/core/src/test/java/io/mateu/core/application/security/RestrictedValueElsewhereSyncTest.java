package io.mateu.core.application.security;

import static io.mateu.core.application.security.RestrictedValueNowhereSyncTest.around;
import static io.mateu.core.application.security.RestrictedValueNowhereSyncTest.restrictedIn;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jdk8.Jdk8Module;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.security.RestrictedValueNowhereSyncTest.Everything;
import io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail;
import io.mateu.core.infra.declarative.orchestrators.masterdetail.MasterDetailView;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.DetailPart;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AppNotification;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.State;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import io.mateu.uidl.interfaces.NotificationsSupplier;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * {@link RestrictedValueNowhereSyncTest} for the shapes with a harness of their own: the master and
 * its details, a collection and its detail, a notification's detail, and a page whose YAML layout
 * says who sees each field.
 */
class RestrictedValueElsewhereSyncTest {

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .registerModule(new Jdk8Module())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);

  @UI("/rv-master")
  public static class Master extends MasterDetailView {
    @Section("Summary")
    public Everything summary = new Everything();

    @Section("Own")
    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @DetailPart(label = "OPEN-PART", key = "open", order = 1)
    public Everything part = new Everything();

    @EyesOnly(roles = "boss")
    @DetailPart(label = "HUSH-part", key = "hush", order = 2)
    public Everything hidden = new Everything();

    @Override
    protected void load(HttpRequest httpRequest) {}
  }

  @UI("/rv-collection")
  public static class Collection extends CollectionDetail<Everything> {
    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @Override
    protected List<Everything> rows(String searchText, HttpRequest httpRequest) {
      return List.of(new Everything());
    }

    @Override
    protected String idOf(Everything row) {
      return row.id;
    }

    @Override
    protected String titleOf(Everything row) {
      return row.name;
    }

    @Override
    protected Component detail(Everything row, HttpRequest httpRequest) {
      return new EmbeddedView(row);
    }
  }

  @UI("/rv-shell")
  public static class Shell implements NotificationsSupplier {
    public String name = "OPEN-NAME";

    @Override
    public List<AppNotification> notifications(HttpRequest httpRequest) {
      return List.of(
          AppNotification.builder().id("n1").title("OPEN-NOTICE").hasDetail(true).build());
    }

    @Override
    public void markNotificationsRead(List<String> ids, HttpRequest httpRequest) {}

    @Override
    public Object notificationDetail(String id, HttpRequest httpRequest) {
      return Drawer.builder()
          .headerTitle("OPEN-NOTICE")
          .content(new EmbeddedView(new Everything()))
          .build();
    }
  }

  /** What its methods say, instead of its fields. */
  @UI("/rv-says")
  public static class Says {
    public String open = "OPEN-NAME";

    @EyesOnly(roles = "boss")
    @io.mateu.uidl.annotations.Banner(title = "HUSH-banner")
    public String notice() {
      return "HUSH-notice";
    }
  }

  private static String call(Class<?> type, String route, String action, String role)
      throws Exception {
    try (var mateu = TestMateu.withUis(Says.class, Master.class, Collection.class, Shell.class)) {
      return JSON.writeValueAsString(
          mateu.run(
              RunActionRqDto.builder()
                  .route(route)
                  .consumedRoute(action.isEmpty() ? "_empty" : route)
                  .serverSideType(action.isEmpty() ? null : type.getName())
                  .actionId(action)
                  .componentState(Map.of())
                  .parameters(
                      Map.of(
                          "id",
                          action.startsWith("_notif") ? "n1" : "1",
                          "_clickedRow",
                          Map.of("id", "1", "name", "OPEN-NAME"),
                          "page",
                          0,
                          "size",
                          10))
                  .initiatorComponentId("c1")
                  .build(),
              TestIdentities.headersWithRoles(role)));
    }
  }

  @ParameterizedTest
  @CsvSource({
    "/rv-says,''",
    "/rv-master,''",
    "/rv-master?detail=open,''",
    "/rv-master?detail=hush,''",
    "/rv-master?detail=hush,__md_reload",
    "/rv-master,__md_pick:hush",
    "/rv-collection,''",
    "/rv-collection,search",
    "/rv-collection,view",
    "/rv-shell,_notifications-list",
    "/rv-shell,_notifications-open",
  })
  void noAnswerCarriesThem(String route, String action) throws Exception {
    var type =
        route.startsWith("/rv-master")
            ? Master.class
            : route.startsWith("/rv-says")
                ? Says.class
                : route.startsWith("/rv-shell") ? Shell.class : Collection.class;
    var answer = call(type, route, action, "clerk");
    assertThat(answer).doesNotContain("Something went wrong", "not-found");
    assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
  }

  @Test
  void whoMayReadThemGetsThem() throws Exception {
    assertThat(restrictedIn(call(Says.class, "/rv-says", "", "boss")))
        .contains("HUSH-banner", "HUSH-notice");
    for (var ask :
        List.of(
            List.of(Master.class, "/rv-master", ""),
            List.of(Collection.class, "/rv-collection", "view"),
            List.of(Shell.class, "/rv-shell", "_notifications-open"))) {
      var answer = call((Class<?>) ask.get(0), (String) ask.get(1), (String) ask.get(2), "boss");
      assertThat(restrictedIn(answer)).as(ask + " " + answer).contains("HUSH-text");
    }
  }

  // ── the YAML layout says it ─────────────────────────────────────────────────────────────────

  public static class Pay {
    public String open = "OPEN-PAY";
    public String salary = "HUSH-salary";
  }

  public static class Bound implements LookupLabelSupplier {
    public String open = "OPEN-NAME";
    public String text = "HUSH-text";
    @Lookup public String ref = "HUSH-ref";
    @Lookup public List<String> refs = List.of("HUSH-refs");
    public Pay pay = new Pay();

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return fieldName.startsWith("ref") ? "HUSH-label-of-" + fieldName : "OPEN";
    }

    @Action
    public Object again() {
      return this;
    }

    @Action
    public Object state() {
      return new State(this);
    }

    @Action
    public Object opened() {
      return Drawer.builder().headerTitle("OPEN-DRAWER").content(new EmbeddedView(this)).build();
    }

    @Action
    public reactor.core.publisher.Flux<?> work() {
      return itself(this);
    }

    @Action
    public Object said() {
      return new Message("done");
    }

    @Action
    public Object broken() {
      throw new io.mateu.uidl.UserFacingException("it broke");
    }
  }

  @TempDir Path dir;

  private String bound(String action, String role) {
    var root =
        SpecsDir.write(
            dir,
            Map.of(
                "routes.yaml",
                """
                type: Routes
                routes:
                  - route: rv-bound
                    layout: bound.yaml
                    viewModel: %s
                """
                    .formatted(Bound.class.getName()),
                "bound.yaml",
                """
                layout:
                  type: VerticalLayout
                  content:
                    - {type: FormField, id: open, label: Open, dataType: string}
                    - {type: FormField, id: text, label: Text, dataType: string, eyesOnly: boss}
                    - {type: FormField, id: ref, label: Ref, dataType: string, eyesOnly: boss}
                    - {type: FormField, id: refs, label: Refs, dataType: array, eyesOnly: boss}
                    - {type: FormField, id: pay-salary, label: Pay, dataType: string, eyesOnly: boss}
                    - {type: Text, text: "HUSH-words", eyesOnly: boss}
                    - {type: Button, label: Again, actionId: again}
                    - {type: Button, label: State, actionId: state}
                    - {type: Button, label: Opened, actionId: opened}
                    - {type: Button, label: Work, actionId: work}
                    - {type: Button, label: Said, actionId: said}
                    - {type: Button, label: Broken, actionId: broken}
                """));
    return SpecsDir.over(
        root,
        cl -> {
          try (var mateu = TestMateu.withUisAndBeans(List.of(), Bound.class)) {
            return JSON.writeValueAsString(
                mateu.stream(
                        RunActionRqDto.builder()
                            .route("/rv-bound")
                            .consumedRoute(action.isEmpty() ? "_empty" : "/rv-bound")
                            .serverSideType(action.isEmpty() ? null : Bound.class.getName())
                            .actionId(action)
                            .componentState(Map.of("open", "OPEN-NAME"))
                            .initiatorComponentId("c1")
                            .build(),
                        TestIdentities.headersWithRoles(role))
                    .collectList()
                    .block());
          } catch (Exception e) {
            throw new IllegalStateException(e);
          }
        });
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "again", "state", "opened", "work", "said", "broken"})
  void whatTheLayoutHidesIsInNoAnswerEither(String action) {
    var answer = bound(action, "clerk");
    assertThat(answer).doesNotContain("Forbidden");
    assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
  }

  @Test
  void whoTheLayoutShowsItToGetsIt() {
    assertThat(restrictedIn(bound("", "boss")))
        .contains("HUSH-text", "HUSH-ref", "HUSH-refs", "HUSH-salary", "HUSH-words");
    for (var action : List.of("opened", "work")) {
      assertThat(restrictedIn(bound(action, "boss"))).as(action).contains("HUSH-text");
    }
  }

  // ── every way of writing an access key ──────────────────────────────────────────────────────

  private String definition(String role, String rootKey) {
    var root =
        SpecsDir.write(
            dir,
            Map.of(
                "routes.yaml",
                """
                type: Routes
                routes:
                  - route: rv-forms
                    layout: forms.yaml
                    state: {open: OPEN-NAME, a: HUSH-a, b: HUSH-b, c: HUSH-c, d: HUSH-d, e: HUSH-e}
                """,
                "forms.yaml",
                """
                layout:
                  type: VerticalLayout
                %s
                  content:
                    - {type: FormField, id: open, label: Open, dataType: string}
                    - {type: FormField, id: a, label: A, dataType: string, eyesOnly: [boss, chief]}
                    - {type: FormField, id: b, label: B, dataType: string, access: {roles: boss}}
                    - {type: FormField, id: c, label: C, dataType: string, access: boss}
                    - {type: Card, content: {type: FormField, id: d, label: D, dataType: string, eyesOnly: {roles: [boss]}}}
                    - {type: Card, content: {type: FormField, id: e, label: E, dataType: string, access: boss}}
                    - {type: Text, text: HUSH-words, access: boss}
                """
                    .formatted(rootKey.isEmpty() ? "" : "  " + rootKey)));
    return SpecsDir.over(
        root,
        cl -> {
          try (var mateu = TestMateu.withUisAndBeans(List.of())) {
            return JSON.writeValueAsString(
                mateu.run(
                    RunActionRqDto.builder()
                        .route("/rv-forms")
                        .consumedRoute("_empty")
                        .actionId("")
                        .componentState(Map.of())
                        .initiatorComponentId("c1")
                        .build(),
                    TestIdentities.headersWithRoles(role)));
          } catch (Exception e) {
            return "refused: " + e;
          }
        });
  }

  @Test
  void everyFormOfAnAccessKeyHides() {
    var answer = definition("clerk", "");
    assertThat(answer).contains("OPEN-NAME");
    assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
    assertThat(restrictedIn(definition("boss", "")))
        .contains("HUSH-a", "HUSH-b", "HUSH-c", "HUSH-d", "HUSH-e", "HUSH-words");
  }

  @ParameterizedTest
  @ValueSource(
      strings = {"access: boss", "eyesOnly: boss", "access: {roles: [boss]}", "eyesOnly: [boss]"})
  void aPageWhoseLayoutIsForOthersIsRefused(String key) {
    var answer = definition("clerk", key);
    assertThat(answer).contains("orbidden").doesNotContain("OPEN-NAME");
    assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
    assertThat(definition("boss", key)).contains("HUSH-words");
  }

  // ── one request after another ───────────────────────────────────────────────────────────────

  public static class First
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String email = "OPEN-EMAIL";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";
  }

  public static class Second
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String plan = "OPEN-PLAN";

    @Lookup
    @EyesOnly(roles = "boss")
    public String choice = "HUSH-lookup";
  }

  public static class Third
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String last = "OPEN-LAST";
  }

  public static class Done
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String outcome = "OPEN-DONE";
  }

  @UI("/rv-steps")
  public static class Steps extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    First first = new First();
    Second second = new Second();
    Third third = new Third();
    Done done;

    @io.mateu.uidl.annotations.WizardCompletionAction
    Object finish() {
      return null;
    }
  }

  @UI("/rv-long")
  public static class Long {
    public String name = "OPEN-NAME";

    @Action
    public reactor.core.publisher.Flux<?> work() {
      return io.mateu.uidl.data.LongTask.create("OPEN-WORK")
          .run(
              progress ->
                  reactor.core.publisher.Flux.just(
                      progress.step("OPEN-STEP", 1, 2),
                      new Everything(),
                      new State(new Everything()),
                      Drawer.builder()
                          .headerTitle("OPEN-DRAWER")
                          .content(new EmbeddedView(new Everything()))
                          .build()));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"clerk", "boss"})
  void aWizardCarriesThemNeitherForwardNorBack(String role) throws Exception {
    try (var mateu = TestMateu.withUis(Steps.class)) {
      Map<String, Object> state = Map.of();
      for (var step :
          List.of(
              List.of("", "OPEN-EMAIL"),
              List.of("next", "OPEN-PLAN"),
              List.of("next", "OPEN-LAST"),
              List.of("back", "OPEN-PLAN"),
              List.of("back", "OPEN-EMAIL"))) {
        var answer =
            JSON.writeValueAsString(
                mateu.run(
                    RunActionRqDto.builder()
                        .route("/rv-steps")
                        .consumedRoute(step.get(0).isEmpty() ? "_empty" : "/rv-steps")
                        .serverSideType(step.get(0).isEmpty() ? null : Steps.class.getName())
                        .actionId(step.get(0))
                        .componentState(state)
                        .initiatorComponentId("c1")
                        .build(),
                    TestIdentities.headersWithRoles(role)));
        assertThat(answer).contains(step.get(1));
        if ("clerk".equals(role)) {
          assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
        } else if (step.get(1).equals("OPEN-EMAIL")) {
          assertThat(restrictedIn(answer)).contains("HUSH-own");
        }
        state = stateOf(JSON.readTree(answer));
      }
    }
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> stateOf(com.fasterxml.jackson.databind.JsonNode answer) {
    var fragments = answer.get("fragments");
    var last = fragments.get(fragments.size() - 1);
    var state = last.get("state");
    if (state == null || state.isNull() || state.isEmpty()) {
      state = last.at("/component/initialData");
    }
    return JSON.convertValue(state, Map.class);
  }

  @ParameterizedTest
  @ValueSource(strings = {"clerk", "boss"})
  void whatStreamsCarriesThemNoMoreThanAnAnswer(String role) throws Exception {
    try (var mateu = TestMateu.withUis(Long.class)) {
      var answer =
          JSON.writeValueAsString(
              mateu.stream(
                      RunActionRqDto.builder()
                          .route("/rv-long")
                          .consumedRoute("/rv-long")
                          .serverSideType(Long.class.getName())
                          .actionId("work")
                          .componentState(Map.of())
                          .initiatorComponentId("c1")
                          .build(),
                      TestIdentities.headersWithRoles(role))
                  .collectList()
                  .block());
      assertThat(answer).contains("OPEN-DRAWER");
      if ("clerk".equals(role)) {
        assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
      } else {
        assertThat(restrictedIn(answer)).contains("HUSH-text");
      }
    }
  }

  // ── an editable view a page is given to ─────────────────────────────────────────────────────

  static String askedAbout;

  @UI("/rv-card")
  public static class Card
      extends io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView<Pay> {
    public String about = "";

    @Override
    public Pay load(HttpRequest httpRequest) {
      askedAbout = about;
      var pay = new Pay();
      pay.salary = "OPEN-SALARY";
      return pay;
    }

    @Override
    public void persist(Pay entity, HttpRequest httpRequest) {
      askedAbout = about;
    }
  }

  @UI("/rv-desk")
  public static class Desk {
    public String name = "OPEN-NAME";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @io.mateu.uidl.annotations.Subresource(context = "about=own")
    public Card card;
  }

  @ParameterizedTest
  @org.junit.jupiter.params.provider.CsvSource({
    "clerk,''",
    "clerk,/view",
    "clerk,/edit",
    "clerk,edit",
    "clerk,cancel-edit",
    "clerk,save",
    "boss,/view",
    "boss,/edit",
    "boss,save"
  })
  void aViewWorksWithWhatItsPageGaveItAndDoesNotSayIt(String role, String action) throws Exception {
    try (var mateu = TestMateu.withUis(Desk.class, Card.class)) {
      var drawn =
          JSON.writeValueAsString(
              mateu.run(
                  RunActionRqDto.builder()
                      .route("/rv-desk")
                      .consumedRoute("_empty")
                      .actionId("")
                      .componentState(Map.of())
                      .initiatorComponentId("c1")
                      .build(),
                  TestIdentities.headersWithRoles(role)));
      var card = RestrictedValueNowhereSyncTest.served(drawn, Card.class);
      askedAbout = null;
      var route = card.path("route").asText();
      var base = route.replaceFirst("\\?.*$", "");
      // the pages the view is made of, as the browser asks for them once it has drawn it
      var page = action.startsWith("/");
      var answer =
          JSON.writeValueAsString(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(page ? route.replace(base, base + action) : route)
                      .consumedRoute(action.isEmpty() ? "_empty" : page ? base : route)
                      .serverSideType(Card.class.getName())
                      .actionId(page ? "" : action)
                      .componentState(JSON.convertValue(card.get("initialData"), Map.class))
                      .parameters(Map.of())
                      .initiatorComponentId("c1")
                      .build(),
                  TestIdentities.headersWithRoles(role)));
      if (page || action.equals("save")) {
        assertThat(askedAbout).as(answer).isEqualTo("HUSH-own");
      }
      if ("clerk".equals(role)) {
        assertThat(restrictedIn(drawn)).as(around(drawn)).isEmpty();
        assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
      } else {
        assertThat(restrictedIn(answer)).contains("HUSH-own");
      }
    }
  }

  // ── what a task streams ─────────────────────────────────────────────────────────────────────
  //
  // Every way a view's state leaves this server, and what holds it to the rule:
  // - the answer to a request (a page, an action, a partial answer, a record, a list or a view a
  // page
  //   embeds, a wizard's step): RunActionUseCase → RestrictedValueNowhereSyncTest, and this class;
  // - what an agent reads (MCP): the same → RestrictedValueNowhereSyncTest;
  // - offline (pack, pull, push): the same, and the rows of a data set → OfflineSyncSyncTest;
  // - the exported bundle: the same, for a caller with no role → MateuBundleExporterTest;
  // - what a task streams, and the page it leads to: the same request goes on, and what is known of
  // it
  //   is in it (HttpRequest) → whatStreams…, whatAViewStreams…, thePageATaskLeadsTo…;
  // - live updates, presence, the agent's channel, push and the inbox: messages the application or
  // the
  //   framework writes, no view's state: not covered here.

  /** What a view's task streams of itself: as it is, and inside a drawer. */
  static reactor.core.publisher.Flux<?> itself(Object view) {
    return io.mateu.uidl.data.LongTask.create("OPEN-WORK")
        .run(
            progress ->
                reactor.core.publisher.Flux.just(
                    progress.step("OPEN-STEP", 1, 2),
                    view,
                    Drawer.builder()
                        .headerTitle("OPEN-DRAWER")
                        .content(new EmbeddedView(view))
                        .build()));
  }

  @UI("/rv-live-list")
  public static class LiveList extends RestrictedValueNowhereSyncTest.Crud {
    public String about;

    @io.mateu.uidl.annotations.ListToolbarButton
    public reactor.core.publisher.Flux<?> work() {
      askedAbout = about;
      return itself(this);
    }
  }

  @UI("/rv-live")
  public static class Live {
    public String name = "OPEN-NAME";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @io.mateu.uidl.annotations.Subresource(context = "about=own")
    public LiveList list;
  }

  public static class Outcome
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String said = "OPEN-DONE";

    @EyesOnly(roles = "boss")
    public String outcome = "HUSH-outcome";
  }

  @UI("/rv-ends")
  public static class Ends extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    First first = new First();
    Outcome outcome;

    @io.mateu.uidl.annotations.WizardCompletionAction
    public reactor.core.publisher.Flux<?> finish() {
      return io.mateu.uidl.data.LongTask.create("OPEN-WORK")
          .run(
              progress -> {
                outcome = new Outcome();
                return reactor.core.publisher.Flux.just(progress.step("OPEN-STEP", 1, 1));
              });
    }
  }

  private static String streamed(TestMateu mateu, RunActionRqDto rq, String role) throws Exception {
    return JSON.writeValueAsString(
        mateu.stream(rq, TestIdentities.headersWithRoles(role)).collectList().block());
  }

  @ParameterizedTest
  @ValueSource(strings = {"clerk", "boss"})
  void whatAViewStreamsOfItselfDoesNotSayWhatItsPageGaveIt(String role) throws Exception {
    try (var mateu = TestMateu.withUis(Live.class, LiveList.class)) {
      var drawn =
          streamed(
              mateu,
              RunActionRqDto.builder()
                  .route("/rv-live")
                  .consumedRoute("_empty")
                  .actionId("")
                  .componentState(Map.of())
                  .initiatorComponentId("c1")
                  .build(),
              role);
      var list = RestrictedValueNowhereSyncTest.served(drawn, LiveList.class);
      askedAbout = null;
      var answer =
          streamed(
              mateu,
              RunActionRqDto.builder()
                  .route(list.path("route").asText())
                  .consumedRoute(list.path("route").asText())
                  .serverSideType(LiveList.class.getName())
                  .actionId("action-on-row-work")
                  .componentState(JSON.convertValue(list.get("initialData"), Map.class))
                  .parameters(Map.of())
                  .initiatorComponentId("c1")
                  .build(),
              role);
      assertThat(askedAbout).as(answer).isEqualTo("HUSH-own");
      assertThat(answer).contains("OPEN-DRAWER");
      if ("clerk".equals(role)) {
        assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
      } else {
        assertThat(restrictedIn(answer)).contains("HUSH-own");
      }
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"clerk", "boss"})
  void thePageATaskLeadsToCarriesThemNoMoreThanAnAnswer(String role) throws Exception {
    try (var mateu = TestMateu.withUis(Ends.class)) {
      var first =
          streamed(
              mateu,
              RunActionRqDto.builder()
                  .route("/rv-ends")
                  .consumedRoute("_empty")
                  .actionId("")
                  .componentState(Map.of())
                  .initiatorComponentId("c1")
                  .build(),
              role);
      var answer =
          streamed(
              mateu,
              RunActionRqDto.builder()
                  .route("/rv-ends")
                  .consumedRoute("/rv-ends")
                  .serverSideType(Ends.class.getName())
                  .actionId("finish")
                  .componentState(stateOf(JSON.readTree(first).get(0)))
                  .initiatorComponentId("c1")
                  .build(),
              role);
      assertThat(answer).contains("OPEN-DONE");
      if ("clerk".equals(role)) {
        assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
      } else {
        assertThat(restrictedIn(answer)).contains("HUSH-outcome");
      }
    }
  }
}
