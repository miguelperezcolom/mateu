package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.interfaces.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

/** Rows of a class that is not the one their list declares: a save tells them by their own. */
class RowsOfAnotherClassSyncTest {
  public interface Thing {}

  public static class Parent implements Thing {
    public String name;

    public String toString() {
      return "Parent:" + name;
    }
  }

  public static class Free extends Parent {
    public String extra = "none";

    public String toString() {
      return "Free:" + name + "/" + extra;
    }
  }

  public static class FreeId extends Parent {
    public String id;
    public String extra = "none";

    public String toString() {
      return "FreeId:" + id + "/" + name + "/" + extra;
    }
  }

  public static class Ruled extends Parent {
    @EyesOnly(roles = "boss")
    public String pin = "none";

    public String toString() {
      return "Ruled:" + name + "/" + pin;
    }
  }

  static Parent of(String kind, int i) {
    var n = i == 1 ? "Ana" : "Bea";
    Parent p;
    switch (kind) {
      case "free":
        var f = new Free();
        f.extra = "x" + i;
        p = f;
        break;
      case "freeid":
        var g = new FreeId();
        g.extra = "x" + i;
        g.id = "" + i;
        p = g;
        break;
      case "ruled":
        var r = new Ruled();
        r.pin = "p" + i;
        p = r;
        break;
      default:
        p = i == 1 ? new Free() : new Parent();
    }
    p.name = n;
    return p;
  }

  static String kind;

  public static class Rec implements Identifiable {
    public String id;
    public List<Object> objects = new ArrayList<>();
    public List<Parent> parents = new ArrayList<>();
    public List<Thing> things = new ArrayList<>();

    public String id() {
      return id;
    }
  }

  static Rec stored() {
    var r = new Rec();
    r.id = "1";
    for (int i = 1; i <= 2; i++) {
      r.objects.add(of(kind, i));
      r.parents.add(of(kind, i));
      r.things.add(of(kind, i));
    }
    return r;
  }

  static Rec saved;

  @UI("/poly")
  public static class Recs extends AutoCrud<Rec> {
    public CrudStore<Rec> store() {
      return new CrudStore<>() {
        public Optional<Rec> findById(String id) {
          return Optional.of(stored());
        }

        public String save(Rec e) {
          saved = e;
          return e.id;
        }

        public List<Rec> findAll() {
          return List.of(stored());
        }

        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  static Map<String, Object> row(String field, int i, String name) {
    var out = new HashMap<String, Object>(Map.of("name", name, "_rowNumber", i - 1));
    if (kind.equals("freeid") && !field.equals("parents")) out.put("id", "" + i);
    if (field.equals("objects") && kind.startsWith("free")) out.put("extra", "x" + i);
    return out;
  }

  static Stream<Arguments> cases() {
    var out = new ArrayList<Arguments>();
    for (var kind : List.of("free", "freeid", "ruled")) {
      for (var who : List.of("boss", "staff")) {
        for (var field : List.of("objects", "parents", "things")) {
          for (var how :
              List.of(
                  "untouched",
                  "moved",
                  "edited",
                  "blank added",
                  "added",
                  "edited and added",
                  "first removed",
                  "last removed",
                  "all removed")) {
            out.add(Arguments.of(kind, who, field, how));
          }
        }
      }
    }
    return out.stream();
  }

  @ParameterizedTest(name = "{0} {1} {2} {3}")
  @MethodSource("cases")
  void rowsAreToldByTheClassTheyAreOf(String of, String who, String field, String how) {
    kind = of;
    saved = null;
    var sees = who.equals("boss") && kind.equals("ruled") && !field.equals("parents");
    var first = row(field, 1, "Ana");
    var last = row(field, 2, "Bea");
    if (sees) {
      first.put("pin", "p1");
      last.put("pin", "p2");
    }
    var rows = new ArrayList<Object>(List.of(first, last));
    var ana = "" + of(kind, 1);
    var bea = "" + of(kind, 2);
    var is = new ArrayList<String>(List.of(ana, bea));
    var added = new HashMap<String, Object>(Map.of("_rowNumber", "new-a-b"));
    if (how.startsWith("edited")) {
      first.put("name", "Eve");
      is.set(0, ana.replace("Ana", "Eve"));
    }
    if (how.equals("moved")) {
      java.util.Collections.reverse(rows);
      java.util.Collections.reverse(is);
    }
    if (how.endsWith("added")) {
      var blank = how.startsWith("blank");
      if (!blank) {
        added.put("name", "Cid");
      }
      if (kind.equals("ruled") && who.equals("staff")) {
        added.put("pin", "FORGED");
      }
      rows.add(added);
      Parent made =
          field.equals("parents")
              ? new Parent()
              : kind.equals("free")
                  ? new Free()
                  : kind.equals("freeid") ? new FreeId() : new Ruled();
      made.name = blank ? null : "Cid";
      is.add("" + made);
    }
    if (how.equals("first removed") || how.equals("all removed")) {
      rows.remove(0);
      is.remove(0);
    }
    if (how.equals("last removed") || how.equals("all removed")) {
      rows.remove(rows.size() - 1);
      is.remove(is.size() - 1);
    }
    var state = new HashMap<String, Object>(Map.of("id", "1"));
    for (var one : List.of("objects", "parents", "things")) {
      state.put(one, one.equals(field) ? rows : List.of(row(one, 1, "Ana"), row(one, 2, "Bea")));
    }
    try (var mateu = TestMateu.withUis(Recs.class)) {
      var answer =
          mateu.run(
              RunActionRqDto.builder()
                  .route("/poly/1/edit")
                  .consumedRoute("/poly")
                  .serverSideType(Recs.class.getName())
                  .actionId("save")
                  .initiatorComponentId("x")
                  .componentState(state)
                  .parameters(Map.of())
                  .build(),
              TestIdentities.headersWithRoles(who));
      assertNotNull(saved, () -> "" + answer);
    }
    assertEquals(
        "" + is,
        ""
            + (field.equals("objects")
                ? saved.objects
                : field.equals("parents") ? saved.parents : saved.things));
  }

  // ── rows of several classes ───────────────────────────────────────────────────────────────

  public static class Card implements Thing {
    public String name;

    @EyesOnly(roles = "boss")
    public String pin = "none";

    @ReadOnlyUnless(roles = "boss")
    public String lock = "free";

    public String toString() {
      return "Card:" + name + "/" + pin + "/" + lock;
    }
  }

  public static class Note implements Thing {
    public String name;
    public String note = "none";
    public LocalDate day = LocalDate.of(2026, 1, 2);
    public BigDecimal price = new BigDecimal("10.50");

    public String toString() {
      return "Note:" + name + "/" + note;
    }
  }

  public static class Memo implements Thing { // with the same fields as a note
    public String name;
    public String note = "none";
    public LocalDate day = LocalDate.of(2026, 1, 2);
    public BigDecimal price = new BigDecimal("10.50");

    public String toString() {
      return "Memo:" + name + "/" + note;
    }
  }

  static List<Thing> several(int size) {
    var ana = new Card();
    ana.name = "Ana";
    ana.pin = "HUSH1";
    ana.lock = "L1";
    var bea = new Note();
    bea.name = "Bea";
    bea.note = "n2";
    var cid = new Memo();
    cid.name = "Cid";
    cid.note = "n3";
    return size == 2 ? List.of(ana, bea) : List.of(ana, bea, cid);
  }

  static int size;

  public static class Many implements Identifiable {
    public String id = "1";
    public List<Object> objects = new ArrayList<>();
    public List<Thing> things = new ArrayList<>();

    public String id() {
      return id;
    }
  }

  static Many savedMany;

  @UI("/several")
  public static class Manies extends AutoCrud<Many> {
    public CrudStore<Many> store() {
      return new CrudStore<>() {
        public Optional<Many> findById(String id) {
          var many = new Many();
          many.objects.addAll(several(size));
          many.things.addAll(several(size));
          return Optional.of(many);
        }

        public String save(Many many) {
          savedMany = many;
          return many.id;
        }

        public List<Many> findAll() {
          return List.of();
        }

        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  static Stream<Arguments> severalCases() {
    var out = new ArrayList<Arguments>();
    for (var who : List.of("boss", "staff")) {
      for (var field : List.of("objects", "things")) {
        for (var numbers : List.of("none", "theirs", "new")) {
          for (var how :
              List.of(
                  "2:0 1",
                  "2:0e 1",
                  "2:0 1e",
                  "2:0e 1e",
                  "2:1 0",
                  "2:1e 0",
                  "2:1 0e",
                  "2:0",
                  "2:1",
                  "2:",
                  "3:0 1 2",
                  "3:0e 1 2",
                  "3:0 1e 2",
                  "3:0 1 2e",
                  "3:0e 1e 2",
                  "3:0 2 1",
                  "3:1 0 2",
                  "3:1 2 0",
                  "3:2 0 1",
                  "3:2 0 1e",
                  "3:0 2e 1",
                  "3:0 1")) {
            out.add(Arguments.of(who, field, numbers, how));
          }
        }
      }
    }
    return out.stream();
  }

  /** {@code how}: how many there are, and which ones are sent, an edited one with an e. */
  @ParameterizedTest(name = "{0} {1} numbers: {2} {3}")
  @MethodSource("severalCases")
  void rowsOfSeveralClassesAreNeverMixed(String who, String field, String numbers, String how) {
    size = Integer.parseInt(how.substring(0, 1));
    savedMany = null;
    var there = several(size);
    var rows = new ArrayList<Object>();
    var is = new ArrayList<String>();
    var sent = how.substring(2).isEmpty() ? new String[0] : how.substring(2).split(" ");
    var inPlace = sent.length == size;
    for (int i = 0; i < sent.length; i++) {
      var at = Integer.parseInt(sent[i].substring(0, 1));
      var row = new HashMap<String, Object>();
      var name = sent[i].endsWith("e") ? "Zoe" : at == 0 ? "Ana" : at == 1 ? "Bea" : "Cid";
      row.put("name", name);
      if (at == 0) {
        row.put("lock", "L1");
        if (who.equals("boss")) {
          row.put("pin", "HUSH1");
        }
      } else {
        row.put("note", at == 1 ? "n2" : "n3");
        row.put("day", at == 1 ? "2026-01-02" : List.of(2026, 1, 2));
        row.put("price", at == 1 ? "10.5" : 10.5);
      }
      if (!numbers.equals("none")) {
        row.put("_rowNumber", numbers.equals("new") ? i : at);
      }
      inPlace &= at == i;
      rows.add(row);
      is.add(("" + there.get(at)).replaceAll("Ana|Bea|Cid", name));
    }
    inPlace &= how.chars().filter(one -> one == 'e').count() <= 1;
    var state = new HashMap<String, Object>(Map.of("id", "1", field, rows));
    try (var mateu = TestMateu.withUis(Manies.class)) {
      var answer =
          ""
              + mateu.run(
                  RunActionRqDto.builder()
                      .route("/several/1/edit")
                      .consumedRoute("/several")
                      .serverSideType(Manies.class.getName())
                      .actionId("save")
                      .initiatorComponentId("x")
                      .componentState(state)
                      .parameters(Map.of())
                      .build(),
                  TestIdentities.headersWithRoles(who));
      if (inPlace) {
        assertNotNull(savedMany, answer);
        assertEquals(
            "" + is, "" + (field.equals("objects") ? savedMany.objects : savedMany.things));
      } else {
        assertNull(savedMany, () -> "" + savedMany.objects + savedMany.things);
        assertTrue(answer.contains("can't be told apart"), answer);
      }
    }
  }

  static Many taken;

  @UI("/several-page")
  public static class ManyPage extends Many {
    public ManyPage() {
      objects.addAll(several(2));
      things.addAll(several(2));
    }

    @Button
    public void take() {
      taken = this;
    }
  }

  /** A page's action is not refused: it takes them as they came when they can't be told. */
  @ParameterizedTest(name = "{0} {1} {2}")
  @CsvSource({
    "staff,objects,0 1",
    "staff,objects,1 0",
    "staff,objects,1",
    "staff,objects,0",
    "staff,objects,0 1 +",
    "staff,objects,0 1e",
    "staff,objects,0e 1",
    "boss,objects,0 1",
    "boss,objects,1 0",
    "boss,objects,1",
    "boss,objects,0",
    "boss,objects,0 1 +",
    "boss,objects,0 1e",
    "boss,objects,0e 1",
    "staff,things,0 1",
    "staff,things,1 0",
    "staff,things,1",
    "staff,things,0",
    "staff,things,0 1 +",
    "staff,things,0 1e",
    "staff,things,0e 1",
    "boss,things,1 0",
    "boss,things,1",
    "boss,things,0 1",
  })
  void andInAPage(String who, String field, String how) {
    size = 2;
    taken = null;
    var rows = new ArrayList<Object>();
    for (var one : how.split(" ")) {
      var row = new HashMap<String, Object>();
      if (one.equals("+")) {
        row.put("name", "Cid");
        row.put("_rowNumber", "new-a-b");
      } else if (one.startsWith("0")) {
        row.put("name", one.endsWith("e") ? "Zoe" : "Ana");
        row.put("lock", "L1");
        row.put("pin", who.equals("boss") ? "HUSH1" : "FORGED");
      } else {
        row.put("name", one.endsWith("e") ? "Zoe" : "Bea");
        row.put("note", "n2");
        row.put("day", "2026-01-02");
        row.put("price", 10.5);
      }
      rows.add(row);
    }
    try (var mateu = TestMateu.withUis(ManyPage.class)) {
      mateu.run(
          RunActionRqDto.builder()
              .route("/several-page")
              .consumedRoute("/several-page")
              .serverSideType(ManyPage.class.getName())
              .actionId("take")
              .initiatorComponentId("x")
              .componentState(new HashMap<>(Map.of("id", "1", field, rows)))
              .parameters(Map.of())
              .build(),
          TestIdentities.headersWithRoles(who));
    }
    assertNotNull(taken);
    var got = new ArrayList<Object>(field.equals("objects") ? taken.objects : taken.things);
    var inPlace = how.startsWith("0") && how.split(" ").length == 2;
    if (inPlace) {
      assertEquals(Card.class, got.get(0).getClass());
      assertEquals(Note.class, got.get(1).getClass());
      var edited = how.startsWith("0e");
      assertEquals(
          who.equals("staff") && edited
              ? "Card:Zoe/none/free"
              : "Card:" + (edited ? "Zoe" : "Ana") + "/HUSH1/L1",
          "" + got.get(0));
      assertEquals("Note:" + (how.endsWith("1e") ? "Zoe" : "Bea") + "/n2", "" + got.get(1));
    } else if (field.equals("things")) {
      assertEquals(List.of(), got); // nothing says what to make of them
    } else {
      assertEquals(rows.size(), got.size());
      for (int i = 0; i < got.size(); i++) {
        var is = new HashMap<Object, Object>((Map<?, ?>) rows.get(i));
        if (who.equals("staff")) {
          is.keySet().removeAll(List.of("pin", "lock"));
        }
        assertEquals(is, got.get(i));
      }
    }
  }
}
