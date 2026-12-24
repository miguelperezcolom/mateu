package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.HiddenInCreate;
import io.mateu.uidl.annotations.HiddenInEditor;
import io.mateu.uidl.annotations.ReadOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.Identifiable;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * What a form gives nobody to edit of an object of the record, or of a row of it, is not written
 * from what the browser sends: it is as stored, and in a new one as its class makes it.
 */
class WhatNobodyEditsSyncTest {

  private static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

  /** What every one below has. */
  public abstract static class Kept {
    public String open = "";

    @Hidden public String batch = "b-new";
    @ReadOnly public String lot = "l-new";
    @HiddenInEditor public String shelf = "s-new";
    @HiddenInCreate public String origin = "o-new";

    abstract String key();

    <T extends Kept> T of(String n) {
      open = "x" + n;
      batch = "b" + n;
      lot = "l" + n;
      shelf = "s" + n;
      origin = "o" + n;
      @SuppressWarnings("unchecked")
      var self = (T) this;
      return self;
    }

    @Override
    public String toString() {
      return String.join("/", key(), open, batch, lot, shelf, origin);
    }
  }

  public static class Plain extends Kept {
    @Override
    String key() {
      return "-";
    }
  }

  public static class ById extends Kept {
    public String id;

    @Override
    String key() {
      return id;
    }
  }

  public static class ByHiddenId extends Kept {
    @Hidden public String id;

    @Override
    String key() {
      return id;
    }
  }

  public static class ByReadOnlyId extends Kept {
    @ReadOnly public String id;

    @Override
    String key() {
      return id;
    }
  }

  /** The database says its id, and no form asks for it. */
  public static class ByGeneratedId extends Kept {
    @jakarta.persistence.GeneratedValue public Long id;

    @Override
    String key() {
      return String.valueOf(id);
    }
  }

  public static class Order implements Identifiable {
    public String id = "9";
    public List<Plain> plain = new ArrayList<>();
    public List<ById> byId = new ArrayList<>();
    public List<ByHiddenId> byHiddenId = new ArrayList<>();
    public List<ByReadOnlyId> byReadOnlyId = new ArrayList<>();
    public List<ByGeneratedId> byGeneratedId = new ArrayList<>();
    public Plain one = new Plain();
    public Plain none;
    public Optional<Plain> maybe = Optional.of(new Plain());

    static Order stored() {
      var order = new Order();
      order.id = "1";
      for (var n : List.of("1", "2", "3")) {
        order.plain.add(new Plain().of(n));
        ById a = new ById().of(n);
        a.id = n;
        order.byId.add(a);
        ByHiddenId b = new ByHiddenId().of(n);
        b.id = n;
        order.byHiddenId.add(b);
        ByReadOnlyId c = new ByReadOnlyId().of(n);
        c.id = n;
        order.byReadOnlyId.add(c);
        ByGeneratedId d = new ByGeneratedId().of(n);
        d.id = Long.valueOf(n);
        order.byGeneratedId.add(d);
      }
      order.one = new Plain().of("7");
      order.maybe = Optional.of(new Plain().of("8"));
      return order;
    }

    @Override
    public String id() {
      return id;
    }

    String said(String field) {
      return switch (field) {
        case "plain" -> plain.toString();
        case "byId" -> byId.toString();
        case "byHiddenId" -> byHiddenId.toString();
        case "byReadOnlyId" -> byReadOnlyId.toString();
        case "byGeneratedId" -> byGeneratedId.toString();
        case "one" -> one.toString();
        case "none" -> String.valueOf(none);
        default -> maybe.map(Object::toString).orElse("none");
      };
    }
  }

  static Order saved;

  @UI("/nobody")
  public static class Orders extends AutoCrud<Order> {
    @Override
    public CrudStore<Order> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Order> findById(String id) {
          return "1".equals(id) ? Optional.of(Order.stored()) : Optional.empty();
        }

        @Override
        public String save(Order entity) {
          saved = entity;
          return entity.id;
        }

        @Override
        public List<Order> findAll() {
          return List.of(Order.stored());
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @BeforeEach
  void nothingSaved() {
    saved = null;
  }

  private static JsonNode ask(TestMateu mateu, String route, String action, Object state) {
    return JSON.valueToTree(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute("/nobody")
                .serverSideType(Orders.class.getName())
                .actionId(action)
                .initiatorComponentId("x")
                .componentState(Map.of())
                .parameters(state == null ? Map.of() : Map.of("initiatorState", state))
                .build(),
            TestIdentities.headersWithRoles("staff")));
  }

  private static ObjectNode form(TestMateu mateu, String route) {
    for (var one : ask(mateu, route, "", null).findValues("initialData")) {
      if (one.has("byId")) {
        return (ObjectNode) one.deepCopy();
      }
    }
    throw new AssertionError("no form");
  }

  private static Order save(TestMateu mateu, String route, String action, ObjectNode state) {
    var answer = ask(mateu, route, action, JSON.convertValue(state, Map.class));
    if (saved == null) {
      throw new AssertionError("not saved: " + answer);
    }
    return saved;
  }

  private static void forge(JsonNode one) {
    ((ObjectNode) one)
        .put("open", "changed")
        .put("batch", "F")
        .put("lot", "F")
        .put("shelf", "F")
        .put("origin", "o9");
  }

  private static String key(String field, String n) {
    return field.equals("plain") ? "-" : n;
  }

  private static String row(String field, String n) {
    return key(field, n) + "/x" + n + "/b" + n + "/l" + n + "/s" + n + "/o" + n;
  }

  @ParameterizedTest(name = "{0}, numbered: {1}")
  @CsvSource({
    "plain,false",
    "plain,true",
    "byId,false",
    "byId,true",
    "byHiddenId,false",
    "byReadOnlyId,false",
    "byGeneratedId,false",
    "byGeneratedId,true",
  })
  void aRowKeepsWhatNobodyEdits(String field, boolean numbered) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      var untouched = form(mateu, "/nobody/1/edit");
      assertEquals(
          "[" + row(field, "1") + ", " + row(field, "2") + ", " + row(field, "3") + "]",
          save(mateu, "/nobody/1/edit", "save", untouched).said(field));

      var state = form(mateu, "/nobody/1/edit");
      var rows = (ArrayNode) state.get(field);
      for (int i = 0; numbered && i < 3; i++) {
        ((ObjectNode) rows.get(i)).put("_rowNumber", i);
      }
      forge(rows.get(1));
      var changed = key(field, "2") + "/changed/b2/l2/s2/o9";
      assertEquals(
          "[" + row(field, "1") + ", " + changed + ", " + row(field, "3") + "]",
          save(mateu, "/nobody/1/edit", "save", state).said(field));

      // numbered again after the first was taken away, as "+" does
      state = form(mateu, "/nobody/1/edit");
      rows = (ArrayNode) state.get(field);
      rows.remove(0);
      for (int i = 0; i < 2; i++) {
        ((ObjectNode) rows.get(i)).put("_rowNumber", i);
      }
      ((ObjectNode) rows.get(1)).put("open", "changed");
      assertEquals(
          "[" + row(field, "2") + ", " + row(field, "3").replace("/x3", "/changed") + "]",
          save(mateu, "/nobody/1/edit", "save", state).said(field));

      // the first one is taken away, and another is changed without forging
      state = form(mateu, "/nobody/1/edit");
      rows = (ArrayNode) state.get(field);
      for (int i = 0; numbered && i < 3; i++) {
        ((ObjectNode) rows.get(i)).put("_rowNumber", i);
      }
      rows.remove(0);
      ((ObjectNode) rows.get(1)).put("open", "changed");
      assertEquals(
          "[" + row(field, "2") + ", " + row(field, "3").replace("/x3", "/changed") + "]",
          save(mateu, "/nobody/1/edit", "save", state).said(field));
    }
  }

  /** One that says the id of another record's row is not that row. */
  @ParameterizedTest(name = "{0}: {1}")
  @CsvSource({
    "byId,21",
    "byHiddenId,null",
    "byReadOnlyId,null",
    "byGeneratedId,null",
  })
  void aRowOfAnotherRecordIsANewOne(String field, String id) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      var state = form(mateu, "/nobody/1/edit");
      var added = ((ArrayNode) state.get(field)).get(0).deepCopy();
      forge(added);
      ((ObjectNode) added).put("id", 21);
      ((ArrayNode) state.get(field)).add(added);
      assertEquals(
          "["
              + row(field, "1")
              + ", "
              + row(field, "2")
              + ", "
              + row(field, "3")
              + ", "
              + id
              + "/changed/b-new/l-new/F/o-new]",
          save(mateu, "/nobody/1/edit", "save", state).said(field));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"object", "flattened"})
  void anObjectKeepsWhatNobodyEdits(String way) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      var state = form(mateu, "/nobody/1/edit");
      if (way.equals("object")) {
        forge(state.get("one"));
        for (var name : List.of("open", "batch", "lot", "shelf", "origin")) {
          state.remove("one-" + name);
        }
      } else {
        state.put("one-open", "changed").put("one-batch", "F").put("one-lot", "F");
        state.put("one-shelf", "F").put("one-origin", "o9");
      }
      forge(state.get("maybe"));
      var order = save(mateu, "/nobody/1/edit", "save", state);
      assertEquals("-/changed/b7/l7/s7/o9", order.said("one"));
      assertEquals("-/changed/b8/l8/s8/o9", order.said("maybe"));
    }
  }

  /** Its form is one to edit, as the record's: it draws what is hidden only when creating. */
  @org.junit.jupiter.api.Test
  void anObjectTheRecordHadNotKeepsWhatItsFormDraws() {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      var state = form(mateu, "/nobody/1/edit");
      state.put("none-open", "changed").put("none-batch", "F").put("none-lot", "F");
      state.put("none-shelf", "F").put("none-origin", "typed");
      assertEquals(
          "-/changed/b-new/l-new/s-new/typed",
          save(mateu, "/nobody/1/edit", "save", state).said("none"));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"plain", "byHiddenId", "byGeneratedId"})
  void aNewRecordHasThemAsTheirClassMakesThem(String field) {
    try (var mateu = TestMateu.withUis(Orders.class)) {
      var state = form(mateu, "/nobody/new");
      var row = JSON.createObjectNode().put("id", 21);
      forge(row);
      ((ArrayNode) state.withArray(field)).add(row);
      forge(state.get("one"));
      for (var name : List.of("open", "batch", "lot", "shelf", "origin")) {
        state.remove("one-" + name);
      }
      var order = save(mateu, "/nobody/new", "create", state);
      assertEquals(
          "[" + (field.equals("plain") ? "-" : "null") + "/changed/b-new/l-new/F/o-new]",
          order.said(field));
      assertEquals("-/changed/b-new/l-new/F/o-new", order.said("one"));
    }
  }
}
