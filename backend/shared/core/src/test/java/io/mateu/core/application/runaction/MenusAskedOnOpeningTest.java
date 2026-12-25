package io.mateu.core.application.runaction;

import static org.assertj.core.api.Assertions.assertThat;

import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.FieldLink;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.SearchRequest;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.interfaces.Actionable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Listing;
import io.mateu.uidl.interfaces.MenuSupplier;
import io.mateu.uidl.interfaces.Navigable;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.SneakyThrows;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** How often a menu built in code is asked to open something. */
class MenusAskedOnOpeningTest {
  static final AtomicInteger ASKED = new AtomicInteger();
  static String how = "well";

  @SneakyThrows
  static void behave() {
    switch (how) {
      case "exception" -> throw new IllegalStateException("not now");
      case "checked" -> throw new java.io.IOException("not now");
      case "error" -> throw new StackOverflowError();
      case "slow" -> Thread.sleep(300);
      default -> {}
    }
  }

  public static class Row implements Identifiable {
    public String id = "7";

    @Override
    public String id() {
      return id;
    }
  }

  public static class Rows implements Listing<Row>, Navigable<Row, String> {
    @Override
    public ListingData<Row> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new Row());
    }

    @Override
    public Row view(String id, HttpRequest httpRequest) {
      return new Row();
    }
  }

  public static class Note {
    public String text = "NOTE";

    @Button
    public Message press() {
      return new Message("PRESSED");
    }
  }

  /** What a menu opens need not be of the class of the app. */
  public static class Holder {
    public Rows rows;
    public KeptRows keptRows;
    public Note note;
  }

  @UI("/elsewhere")
  @App(AppVariant.MENU_ON_TOP)
  public static class Elsewhere implements MenuSupplier {
    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      behave();
      return List.of(
          new FieldLink("/rows", "Rows", Holder.class, "rows"),
          new FieldLink("/note", "Note", Holder.class, "note"));
    }
  }

  @UI("/kept-elsewhere")
  @App(AppVariant.MENU_ON_TOP)
  public static class KeptElsewhere implements MenuSupplier {
    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      return List.of(
          new FieldLink("/rows", "Rows", Holder.class, "keptRows"),
          new FieldLink("/note", "Note", Holder.class, "note"));
    }
  }

  public static class KeptRow extends Row {}

  @EyesOnly(roles = "boss")
  public static class KeptRows implements Listing<KeptRow>, Navigable<KeptRow, String> {
    @Override
    public ListingData<KeptRow> search(SearchRequest request, HttpRequest httpRequest) {
      return ListingData.of(new KeptRow());
    }

    @Override
    public KeptRow view(String id, HttpRequest httpRequest) {
      return new KeptRow();
    }
  }

  /** Nothing is closed to anybody. */
  @UI("/free")
  @App(AppVariant.MENU_ON_TOP)
  public static class Free implements MenuSupplier {
    public Rows rows;
    public Note note;

    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      return List.of(
          new FieldLink("/rows", "Rows", Free.class, "rows"),
          new FieldLink("/note", "Note", Free.class, "note"));
    }
  }

  /** One of its lists asks for a role. */
  @UI("/kept")
  @App(AppVariant.MENU_ON_TOP)
  public static class Kept implements MenuSupplier {
    public KeptRows rows;
    public Note note;

    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      return List.of(
          new FieldLink("/rows", "Rows", Kept.class, "rows"),
          new FieldLink("/note", "Note", Kept.class, "note"));
    }
  }

  @Getter
  @Setter
  @NoArgsConstructor
  @AllArgsConstructor
  public static class Book implements Identifiable {
    String id;
    String name;

    @Override
    public String id() {
      return id;
    }
  }

  public static class Books extends AutoCrud<Book> {
    static int saved;

    @Override
    public CrudStore<Book> store() {
      return new CrudStore<>() {
        @Override
        public Optional<Book> findById(String id) {
          return Optional.of(new Book("7", "old"));
        }

        @Override
        public String save(Book book) {
          saved++;
          return book.getId();
        }

        @Override
        public List<Book> findAll() {
          return List.of(new Book("7", "old"));
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  public static class Library {
    public Books books;
  }

  @UI("/saved")
  @App(AppVariant.MENU_ON_TOP)
  public static class Saved implements MenuSupplier {
    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      return List.of(new FieldLink("/books", "Books", Library.class, "books"));
    }
  }

  /** Holds twenty pages, says how often it is created, and may stop letting itself be created. */
  public static class Shelf {
    static final AtomicInteger CREATED = new AtomicInteger();
    static int breaksAfter = Integer.MAX_VALUE;
    static boolean checked;

    public Object rows = new KeptRows();
    public Note n1;
    public Note n2;
    public Note n3;
    public Note n4;
    public Note n5;
    public Note n6;
    public Note n7;
    public Note n8;
    public Note n9;
    public Note n10;
    public Note n11;
    public Note n12;
    public Note n13;
    public Note n14;
    public Note n15;
    public Note n16;
    public Note n17;
    public Note n18;
    public Note n19;

    @SneakyThrows
    public Shelf() {
      if (CREATED.incrementAndGet() > breaksAfter) {
        if (checked) {
          throw new java.io.IOException("not again");
        }
        throw new AssertionError("not again");
      }
    }
  }

  @UI("/shelves")
  @App(AppVariant.MENU_ON_TOP)
  public static class Shelves implements MenuSupplier {
    @Override
    public List<Actionable> menu(HttpRequest httpRequest) {
      ASKED.incrementAndGet();
      var entries = new java.util.ArrayList<Actionable>();
      entries.add(new FieldLink("/rows", "Rows", Shelf.class, "rows"));
      for (var i = 1; i < 20; i++) {
        entries.add(new FieldLink("/n" + i, "Note " + i, Shelf.class, "n" + i));
      }
      return entries;
    }
  }

  public static class Dialog {
    public String text = "DIALOG";
  }

  @UI("/plain")
  public static class Plain {
    public String own = "PLAINVAL";

    @Button
    public Dialog open() {
      return new Dialog();
    }
  }

  /** Somebody opens the app: its menu is drawn. */
  static String draw(TestMateu mateu, String home) {
    return String.valueOf(
        mateu.run(
            RunActionRqDto.builder()
                .route(home)
                .consumedRoute("")
                .serverSideType("")
                .actionId("")
                .initiatorComponentId("x")
                .componentState(Map.of())
                .build(),
            TestIdentities.headersWithRoles("staff")));
  }

  static String open(TestMateu mateu, String at, Class<?> type, String action, String role) {
    try {
      return String.valueOf(
          mateu.run(
              RunActionRqDto.builder()
                  .route(at)
                  .consumedRoute(at)
                  .serverSideType(type == null ? null : type.getName())
                  .actionId(action)
                  .initiatorComponentId("x")
                  .componentState(Map.of())
                  .build(),
              TestIdentities.headersWithRoles(role)));
    } catch (MateuForbiddenException e) {
      return "403";
    }
  }

  @TempDir Path dir;

  /** No file says who sees or runs anything, or one closes the records of a list. */
  private int asks(Class<?> app, boolean closes, java.util.function.Consumer<TestMateu> does) {
    var one = "layout: {type: Text, text: hi}";
    SpecsDir.write(
        dir,
        closes
            ? Map.of(
                "elsewhere/one.yaml",
                one,
                "routes.yaml",
                "type: Routes\nroutes:\n  - {route: 'free/rows/:id', access: {roles: [boss]}}\n")
            : Map.of("elsewhere/one.yaml", one));
    return SpecsDir.over(
        dir,
        cl -> {
          try (var mateu = TestMateu.withUis(app, Plain.class)) {
            ASKED.set(0);
            does.accept(mateu);
            return ASKED.get();
          }
        });
  }

  @Test
  void aPageThatIsNotInTheMenuNeverAsksIt() {
    assertThat(
            asks(
                Kept.class,
                false,
                mateu -> {
                  open(mateu, "/plain", Plain.class, "", "staff");
                  open(mateu, "/plain", Plain.class, "open", "staff");
                }))
        .isZero();
    for (var app : List.of(Free.class, Kept.class)) {
      assertThat(
              asks(
                  app,
                  false,
                  mateu -> {
                    draw(mateu, app == Free.class ? "/free" : "/kept");
                    ASKED.set(0);
                    for (var i = 0; i < 3; i++) {
                      assertThat(open(mateu, "/plain", Plain.class, "", "staff"))
                          .contains("PLAINVAL");
                      assertThat(open(mateu, "/plain", Dialog.class, "", "staff"))
                          .contains("DIALOG");
                      open(mateu, "/plain", Plain.class, "open", "staff");
                    }
                  }))
          .isZero();
    }
  }

  /** Everything a person does on what the menu opens, once somebody has seen the menu. */
  private static void useIt(
      TestMateu mateu, String home, Class<?> rows, Class<?> row, String role) {
    for (var i = 0; i < 2; i++) {
      assertThat(open(mateu, home + "/note", Note.class, "", role)).contains("NOTE");
      assertThat(open(mateu, home + "/note", Note.class, "press", role)).contains("PRESSED");
      for (var action : List.of("", "search", "view")) {
        assertThat(open(mateu, home + "/rows", rows, action, role)).isNotEqualTo("403");
      }
      assertThat(open(mateu, home + "/rows/7", row, "", role)).isNotEqualTo("403");
    }
  }

  @Test
  void whatIsNotOfAClosedListAsksNothingOnceTheMenuIsDrawn() {
    for (var app : List.of(Free.class, Elsewhere.class)) {
      var home = app == Free.class ? "/free" : "/elsewhere";
      assertThat(
              asks(
                  app,
                  false,
                  mateu -> {
                    assertThat(draw(mateu, home)).contains("Rows");
                    assertThat(ASKED.getAndSet(0)).isEqualTo(2); // to draw it
                    useIt(mateu, home, Rows.class, Row.class, "staff");
                    useIt(mateu, home, Rows.class, Row.class, "boss");
                  }))
          .isZero();
    }
  }

  /** An editable crud that the menu opens. */
  @Test
  void savingAsksNothing() {
    asks(
        Saved.class,
        false,
        mateu -> {
          Books.saved = 0;
          draw(mateu, "/saved");
          ASKED.set(0);
          for (var i = 1; i < 3; i++) {
            assertThat(
                    String.valueOf(
                        mateu.run(
                            RunActionRqDto.builder()
                                .route("/saved/books/7/edit")
                                .consumedRoute("/saved/books")
                                .serverSideType(Books.class.getName())
                                .actionId("save")
                                .initiatorComponentId("x")
                                .componentState(Map.of("id", "7", "name", "new", "_editing", true))
                                .build(),
                            TestIdentities.headersWithRoles("staff"))))
                .isNotEmpty();
            assertThat(Books.saved).isEqualTo(i);
          }
          assertThat(ASKED.get()).isZero();
        });
  }

  /** Whoever opens something else must not get the error of a menu, nor wait for it each time. */
  @ParameterizedTest
  @ValueSource(strings = {"exception", "checked", "error", "slow"})
  void aMenuThatFailsOrIsSlowChangesNoAnswer(String what) {
    asks(
        Elsewhere.class,
        false,
        mateu -> {
          how = what;
          useIt(mateu, "/elsewhere", Rows.class, Row.class, "staff");
          assertThat(open(mateu, "/plain", Dialog.class, "", "staff")).contains("DIALOG");
          assertThat(ASKED.get()).isEqualTo(1);
        });
  }

  @AfterEach
  void aMenuThatWorks() {
    how = "well";
    Shelf.breaksAfter = Integer.MAX_VALUE;
  }

  @Test
  void aMenuNobodyHasSeenIsAskedOnce() {
    assertThat(
            asks(
                Elsewhere.class,
                false,
                mateu -> {
                  useIt(mateu, "/elsewhere", Rows.class, Row.class, "staff");
                  useIt(mateu, "/elsewhere", Rows.class, Row.class, "boss");
                }))
        .isEqualTo(1);
  }

  @Test
  void whereAListIsClosedTheMenuIsAskedOnceInARequestForWhatIsOfItAndNotForTheRest() {
    for (var app : List.of(Kept.class, KeptElsewhere.class)) {
      var home = app == Kept.class ? "/kept" : "/kept-elsewhere";
      asks(
          app,
          false,
          mateu -> {
            draw(mateu, home);
            ASKED.set(0);
            assertThat(open(mateu, home + "/note", Note.class, "press", "staff"))
                .contains("PRESSED");
            useIt(mateu, home, KeptRows.class, KeptRow.class, "boss");
            assertThat(ASKED.get()).isZero();
            assertThat(open(mateu, home + "/rows/7", KeptRow.class, "", "staff")).isEqualTo("403");
            assertThat(ASKED.get()).isEqualTo(1);
          });
      // nobody has seen the menu yet
      asks(
          app,
          false,
          mateu -> {
            assertThat(open(mateu, home + "/rows/7", KeptRow.class, "", "staff")).isEqualTo("403");
            assertThat(ASKED.get()).isEqualTo(1);
          });
    }
    assertThat(
            asks(
                Free.class,
                true,
                mateu ->
                    assertThat(open(mateu, "/free/rows/7", Row.class, "", "staff"))
                        .isEqualTo("403")))
        .isLessThanOrEqualTo(1);
  }

  /** As when nothing was noted of the menu: what holds its pages is created for none of it. */
  @Test
  void drawingTheMenuCreatesNothingThatHoldsItsPages() {
    asks(
        Shelves.class,
        false,
        mateu -> {
          Shelf.CREATED.set(0);
          for (var i = 0; i < 2; i++) {
            assertThat(draw(mateu, "/shelves")).contains("Rows", "Note 19");
          }
          assertThat(Shelf.CREATED.get()).isZero();
        });
  }

  /** What its field holds says more than what it declares. */
  @Test
  void whatHoldsThePagesIsCreatedOnceWhenARequestNeedsToKnowThem() {
    asks(
        Shelves.class,
        false,
        mateu -> {
          draw(mateu, "/shelves");
          Shelf.CREATED.set(0);
          ASKED.set(0);
          for (var i = 0; i < 3; i++) {
            assertThat(open(mateu, "/plain", Dialog.class, "", "staff")).contains("DIALOG");
          }
          assertThat(Shelf.CREATED.get()).isEqualTo(1);
          assertThat(ASKED.get()).isZero();
          assertThat(open(mateu, "/shelves/rows/7", KeptRow.class, "", "staff")).isEqualTo("403");
          assertThat(open(mateu, "/shelves/rows/7", KeptRow.class, "", "boss")).isNotEqualTo("403");
        });
  }

  @ParameterizedTest
  @ValueSource(booleans = {true, false})
  void whatHoldsThePagesMayNotLetItselfBeCreated(boolean checked) {
    Shelf.checked = checked;
    for (var times : List.of(1, 0)) { // it is created once, or never
      asks(
          Shelves.class,
          false,
          mateu -> {
            Shelf.CREATED.set(0);
            Shelf.breaksAfter = times;
            for (var i = 0; i < 3; i++) {
              assertThat(draw(mateu, "/shelves")).contains("Rows", "Note 19");
              assertThat(open(mateu, "/plain", Dialog.class, "", "staff")).contains("DIALOG");
            }
            assertThat(Shelf.CREATED.get()).isEqualTo(1);
          });
    }
  }

  /** What is remembered of one caller says nothing of another. */
  @Test
  void whoMayOpenTheListDoesNotOpenItForTheRest() {
    asks(
        Kept.class,
        false,
        mateu -> {
          for (var i = 0; i < 2; i++) {
            assertThat(open(mateu, "/kept/rows/7", KeptRow.class, "", "boss")).isNotEqualTo("403");
            assertThat(open(mateu, "/kept/rows/7", KeptRow.class, "", "staff")).isEqualTo("403");
          }
        });
  }
}
