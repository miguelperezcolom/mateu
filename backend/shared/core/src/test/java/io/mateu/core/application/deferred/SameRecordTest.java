package io.mateu.core.application.deferred;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.Load;
import io.mateu.uidl.annotations.PrimaryKey;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Card;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * What an action's answer says of the record it is of: a value it emptied was cleared by the user
 * only when it surely is the same one.
 */
class SameRecordTest {

  private static Component person() {
    return Card.builder().id("person").content(new Text("p")).build();
  }

  @UI("/known")
  public static class Known {
    public String title = "Guest";
    public String id;
    public String notes;

    @Load(url = "/guests/${state.id}", proxy = true, into = "notes")
    public Component person = person();

    @Button
    void clear() {
      notes = null;
    }

    @Button
    Object clearAndReturn() {
      notes = null;
      return this;
    }

    @Button
    void next() {
      id = "2";
      notes = null;
    }

    @Button
    Object nextAndReturn() {
      next();
      return this;
    }

    @Button
    Object another() {
      var other = new Known();
      other.id = id;
      return other;
    }

    @Button
    void store() {
      id = "7";
    }

    @Button
    void leave() {
      id = null;
    }
  }

  @UI("/keyed-guest")
  public static class KeyedGuest {
    public String title = "Guest";
    @PrimaryKey public String code;
    public String notes;

    @Load(url = "/guests/${state.code}", proxy = true, into = "notes")
    public Component person = person();

    @Button
    void clear() {
      notes = null;
    }

    @Button
    void next() {
      code = "2";
      notes = null;
    }
  }

  /** Its id is a number: 0 until it is saved. */
  @UI("/numbered")
  public static class Numbered {
    public String title = "Guest";
    public long id;
    public String notes;

    @Load(url = "/guests/${state.id}", proxy = true, into = "notes")
    public Component person = person();

    @Button
    void clear() {
      notes = null;
    }

    @Button
    void store() {
      id = 7;
    }

    @Button
    Object storeAndReturn() {
      id = 7;
      return this;
    }

    @Button
    void next() {
      id = 2;
    }

    /** Of another class, with the same id. */
    @Button
    Object order() {
      var order = new Known();
      order.id = String.valueOf(id);
      return order;
    }

    /** Of another class, with nothing to load. */
    @Button
    Object plain() {
      return new Plain();
    }

    @Button
    Object message() {
      return io.mateu.uidl.data.Message.builder().text("done").build();
    }

    @Button
    Object dialog() {
      return io.mateu.uidl.data.Dialog.builder()
          .id("d")
          .headerTitle("d")
          .content(new Text("d"))
          .build();
    }

    @Button
    Object later() {
      return reactor.core.publisher.Mono.just(new Known());
    }
  }

  /** Nothing says which record it is; its first field is the same in all of them. */
  @UI("/unknown")
  public static class Unknown {
    public String title = "Guest";
    public String phone;
    public String notes;

    @Load(url = "/guests/last", proxy = true, into = "notes")
    public Component person = person();

    @Button
    void next() {
      phone = "222";
      notes = null;
    }

    @Button
    Object nextAndReturn() {
      next();
      return this;
    }
  }

  @UI("/plain")
  public static class Plain {
    public String id;
    public String notes;

    @Button
    void clear() {
      notes = null;
    }

    @Button
    Object clearAndReturn() {
      notes = null;
      return this;
    }
  }

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  /** true, false, or null when the answer does not say. */
  private static Boolean said(Class<?> page, String action, Map<String, Object> state) {
    try (var mateu =
        TestMateu.withUis(
            Known.class, KeyedGuest.class, Numbered.class, Unknown.class, Plain.class)) {
      mateu.renderer(TestMateu.LOADS_LATER);
      var route = page.getAnnotation(UI.class).value();
      JsonNode answer =
          JSON.valueToTree(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(route)
                      .consumedRoute(route)
                      .serverSideType(page.getName())
                      .actionId(action)
                      .initiatorComponentId("page")
                      .componentState(new LinkedHashMap<>(state))
                      .parameters(Map.of())
                      .build()));
      assertThat(answer.path("fragments").size()).as(answer.toString()).isLessThan(2);
      var said = answer.path("fragments").path(0).get("sameRecord");
      // left out, never null or false, when the server cannot be sure
      assertThat(said == null || said.isBoolean()).as(answer.toString()).isTrue();
      return said == null ? null : said.asBoolean();
    }
  }

  private static final Map<String, Object> ONE =
      Map.of("title", "Guest", "id", "1", "notes", "typed");

  @Test
  void theSameObjectWithTheSameIdIsTheSameRecord() {
    assertThat(said(Known.class, "clear", ONE)).isTrue();
    assertThat(said(Known.class, "clearAndReturn", ONE)).isTrue();
    var keyed = Map.<String, Object>of("title", "Guest", "code", "1", "notes", "typed");
    assertThat(said(KeyedGuest.class, "clear", keyed)).isTrue();
  }

  @Test
  void anotherIdOrAnotherObjectIsAnotherRecord() {
    assertThat(said(Known.class, "next", ONE)).isFalse();
    assertThat(said(Known.class, "nextAndReturn", ONE)).isFalse();
    assertThat(said(Known.class, "another", ONE)).isFalse();
    var keyed = Map.<String, Object>of("title", "Guest", "code", "1", "notes", "typed");
    assertThat(said(KeyedGuest.class, "next", keyed)).isFalse();
  }

  @Test
  void aPageWithoutAnIdentityDoesNotSay() {
    var state = Map.<String, Object>of("title", "Guest", "phone", "111", "notes", "typed");
    assertThat(said(Unknown.class, "next", state)).isNull();
    assertThat(said(Unknown.class, "nextAndReturn", state)).isNull();
  }

  @Test
  void anIdThatWasNotThereOrIsGoneDoesNotSay() {
    var unsaved = Map.<String, Object>of("title", "Guest", "notes", "typed");
    assertThat(said(Known.class, "store", unsaved)).isNull();
    assertThat(said(Known.class, "clear", unsaved)).isNull();
    assertThat(said(Known.class, "leave", ONE)).isNull();
  }

  @Test
  void aPageWithNothingThatLoadsAnswersAsBefore() {
    var state = Map.<String, Object>of("id", "1", "notes", "typed");
    assertThat(said(Plain.class, "clear", state)).isNull();
    assertThat(said(Plain.class, "clearAndReturn", state)).isNull();
  }

  @Test
  void aNumberIsNoIdentityWhileItIsZero() {
    var unsaved = Map.<String, Object>of("title", "Guest", "id", 0, "notes", "typed");
    for (var action : List.of("store", "storeAndReturn", "clear")) {
      assertThat(said(Numbered.class, action, unsaved)).as(action).isNull();
    }
    var one = Map.<String, Object>of("title", "Guest", "id", 1, "notes", "typed");
    assertThat(said(Numbered.class, "clear", one)).isTrue();
    assertThat(said(Numbered.class, "next", one)).isFalse();
  }

  @Test
  void aPageOfAnotherClassIsAnotherRecordWhateverItsId() {
    var one = Map.<String, Object>of("title", "Guest", "id", 1, "notes", "typed");
    assertThat(said(Numbered.class, "order", one)).isFalse();
    for (var action : List.of("plain", "message", "dialog", "later")) {
      assertThat(said(Numbered.class, action, one)).as(action).isNull();
    }
  }
}
