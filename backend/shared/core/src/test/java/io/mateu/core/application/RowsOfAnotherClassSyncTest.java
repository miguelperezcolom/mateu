package io.mateu.core.application;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.*;
import io.mateu.uidl.interfaces.*;
import java.util.*;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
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
}
