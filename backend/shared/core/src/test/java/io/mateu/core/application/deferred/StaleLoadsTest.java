package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import io.mateu.core.application.runaction.StaleLoads;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.slf4j.LoggerFactory;

/** A developer is told when a page without an id may keep what it loaded for another record. */
class StaleLoadsTest {

  @TempDir Path dir;

  @UI("/moves")
  public static class Moves {
    public String phone;

    @Load(url = "/guests/last", proxy = true, resultPath = "notes")
    public String notes;

    @Button
    void next() {
      phone = "222";
    }

    @Button
    void clear() {
      phone = "222";
      notes = null;
    }

    @Button
    void nothing() {}

    @Button
    void fill() {
      notes = "from the action";
    }
  }

  @UI("/moves-by-action")
  public static class MovesByAction {
    public String phone;

    @Load(action = "fill")
    public String notes;

    @Button
    void fill() {
      notes = "loaded";
    }

    @Button
    void next() {
      phone = "222";
    }
  }

  @UI("/asks-again")
  public static class AsksAgain {
    public String phone;

    @Load(url = "/guests/last", proxy = true, resultPath = "notes", reloadAfter = "next")
    public String notes;

    @Button
    void next() {
      phone = "222";
    }
  }

  @UI("/reads-it")
  public static class ReadsIt {
    public String phone;

    @Load(url = "/guests/${state.phone}", proxy = true, resultPath = "notes")
    public String notes;

    @Button
    void next() {
      phone = "222";
    }
  }

  @UI("/has-an-id")
  public static class HasAnId {
    public String id;
    public String phone;

    @Load(url = "/guests/last", proxy = true, resultPath = "notes")
    public String notes;

    @Button
    void next() {
      phone = "222";
    }
  }

  @UI("/only-shown")
  public static class OnlyShown {
    public String phone;

    @ReadOnly
    @Load(url = "/guests/last", proxy = true, resultPath = "notes")
    public String notes;

    @Button
    void next() {
      phone = "222";
    }
  }

  /** What it loads is said in its file. */
  @UI("/in-a-file")
  public static class InAFile {
    public String phone;
    public String notes;

    @Button
    void next() {
      phone = "222";
    }

    @Button
    void nothing() {}
  }

  private static final Map<String, Object> SENT = Map.of("phone", "111", "notes", "of 111");

  private static List<String> told(Class<?> page, Map<String, Object> state, String... actions) {
    var log = (Logger) LoggerFactory.getLogger(StaleLoads.class);
    var heard = new ListAppender<ILoggingEvent>();
    heard.start();
    log.addAppender(heard);
    try (var mateu =
        TestMateu.withUis(
            Moves.class,
            MovesByAction.class,
            AsksAgain.class,
            ReadsIt.class,
            HasAnId.class,
            OnlyShown.class,
            InAFile.class)) {
      mateu.renderer(TestMateu.LOADS_LATER);
      var route = page.getAnnotation(UI.class).value();
      for (var action : actions) {
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(route)
                .serverSideType(page.getName())
                .actionId(action)
                .initiatorComponentId("page")
                .componentState(new LinkedHashMap<>(state))
                .parameters(Map.of())
                .build());
      }
    } finally {
      log.detachAppender(heard);
    }
    assertThat(heard.list).allMatch(event -> event.getLevel() == Level.WARN);
    return heard.list.stream().map(ILoggingEvent::getFormattedMessage).toList();
  }

  @Test
  void anActionThatMovesThePageAndLeavesWhatWasLoadedIsToldOnce() {
    assertThat(told(Moves.class, SENT, "nothing", "fill", "clear")).isEmpty();
    assertThat(told(Moves.class, Map.of("phone", "111"), "next")).isEmpty();
    assertThat(told(Moves.class, SENT, "next", "next"))
        .containsExactly(
            "load_may_be_stale: 'next' changed Moves, but 'notes' keeps what it loaded before. If"
                + " it moves to another record, add reloadAfter: [next] to the part, or give the"
                + " page an id and return a new object.");
  }

  @Test
  void whatAnActionLoadsIsToldTheSame() {
    assertThat(told(MovesByAction.class, SENT, "fill")).isEmpty();
    assertThat(told(MovesByAction.class, SENT, "next")).hasSize(1);
  }

  @ParameterizedTest
  @CsvSource({"'',1", "'reloadAfter: [next]',0"})
  void whatAFileLoadsIsToldTheSame(String again, int times) {
    SpecsDir.write(
        dir,
        Map.of(
            "in-a-file.yaml",
            """
            viewModel: %s
            layout:
              type: VerticalLayout
              content:
                - {type: FormField, id: phone, dataType: string, label: Phone}
                - {type: FormField, id: notes, dataType: string, label: Notes}
                - type: Card
                  id: guest
                  content: {type: Text, text: guest}
                  load:
                    source: {url: /guests/last, proxy: true}
                    into: [notes]
                    %s
            """
                .formatted(InAFile.class.getName(), again)));
    var heard = SpecsDir.over(dir, cl -> told(InAFile.class, SENT, "nothing", "next"));
    assertThat(heard).hasSize(times);
    assertThat(heard)
        .allMatch(line -> line.startsWith("load_may_be_stale: 'next' changed InAFile"));
  }

  @Test
  void nobodyIsToldWhatIsAskedAgainOrCannotBeStale() {
    for (var page : List.of(AsksAgain.class, ReadsIt.class, HasAnId.class, OnlyShown.class)) {
      assertThat(told(page, SENT, "next")).as(page.getSimpleName()).isEmpty();
    }
  }
}
