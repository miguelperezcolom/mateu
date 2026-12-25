package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import io.mateu.core.application.security.MateuForbiddenException;
import io.mateu.core.infra.JsonSerializer;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.offline.CrudStoreSyncSource;
import io.mateu.core.infra.offline.FreshOffline;
import io.mateu.core.infra.offline.OfflineActions;
import io.mateu.core.testutil.SpecsDir;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Action;
import io.mateu.uidl.annotations.App;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.Menu;
import io.mateu.uidl.annotations.RestAction;
import io.mateu.uidl.annotations.RestData;
import io.mateu.uidl.annotations.RestOptions;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Trigger;
import io.mateu.uidl.annotations.TriggerType;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.AuditEntry;
import io.mateu.uidl.data.AuditFilters;
import io.mateu.uidl.data.ListingData;
import io.mateu.uidl.data.Pageable;
import io.mateu.uidl.interfaces.Auditable;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.Restorable;
import io.mateu.uidl.offline.Offline;
import io.mateu.uidl.offline.OfflineDataset;
import io.mateu.uidl.offline.SyncDirection;
import java.io.File;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * {@code conformance/who-sees-what/ways.json}: who gets what from a list, by what closes it. .NET,
 * Python and TypeScript run the same table.
 */
class WaysSyncTest {

  private static final int PORT = 18931;
  private static final String SOURCE = "http://127.0.0.1:" + PORT;
  static final List<String> DID = Collections.synchronizedList(new ArrayList<>());

  public static class Extra {
    public String note;

    @Button
    public void accept() {
      DID.add("accept");
    }
  }

  @Trigger(type = TriggerType.OnValueChange, actionId = "changed", propertyName = "name")
  public abstract static class Sheet implements Identifiable, Auditable {
    public String id = "7";
    public String name;

    @RestOptions(url = SOURCE + "/countries", proxy = true)
    public String country;

    @RestOptions(url = SOURCE + "/rooms/${state.id}", proxy = true)
    public String room;

    public Extra extra = new Extra();

    @Override
    public String id() {
      return id;
    }

    @Button
    public void ring() {
      DID.add("ring");
    }

    @Action
    public void changed() {
      DID.add("changed");
    }

    @Button
    @RestAction(url = SOURCE + "/call/${state.id}", proxy = true)
    public void call() {}

    @Override
    public ListingData<AuditEntry> history(
        String searchText, AuditFilters filters, Pageable pageable, HttpRequest httpRequest) {
      DID.add("history");
      return ListingData.of(new AuditEntry(null, "a", "b", "name", "SEVEN", "c"));
    }
  }

  static <T extends Sheet> CrudStore<T> only(T record) {
    record.name = "SEVEN";
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return record.id.equals(id) ? Optional.of(record) : Optional.empty();
      }

      @Override
      public String save(T entity) {
        DID.add("save " + entity.id);
        return entity.id;
      }

      @Override
      public List<T> findAll() {
        return List.of(record);
      }

      @Override
      public void deleteAllById(List<String> ids) {
        DID.add("delete " + ids);
      }
    };
  }

  public abstract static class Sheets<T extends Sheet> extends AutoCrud<T>
      implements Restorable<String> {
    @Override
    public void restoreAllById(List<String> ids, HttpRequest httpRequest) {
      DID.add("restore " + ids);
    }

    @Override
    public boolean csvExportable() {
      return true;
    }
  }

  // open

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class OpenSheet extends Sheet {}

  @UI("/ways-open")
  @Offline(dataset = "ways-open")
  public static class OpenSheets extends Sheets<OpenSheet> {
    @Override
    public CrudStore<OpenSheet> store() {
      return only(new OpenSheet());
    }
  }

  @OfflineDataset(name = "ways-open", direction = SyncDirection.BOTH)
  public static class OpenSync extends CrudStoreSyncSource<OpenSheet> {
    public OpenSync() {
      super(OpenSheet.class, only(new OpenSheet()));
    }
  }

  // address

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class ByAddressSheet extends Sheet {}

  @UI("/ways-byaddress")
  @Offline(dataset = "ways-byaddress")
  public static class ByAddressSheets extends Sheets<ByAddressSheet> {
    @Override
    public CrudStore<ByAddressSheet> store() {
      return only(new ByAddressSheet());
    }
  }

  @OfflineDataset(name = "ways-byaddress", direction = SyncDirection.BOTH)
  public static class ByAddressSync extends CrudStoreSyncSource<ByAddressSheet> {
    public ByAddressSync() {
      super(ByAddressSheet.class, only(new ByAddressSheet()));
    }
  }

  // record address

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class ByRecordSheet extends Sheet {}

  @UI("/ways-byrecord")
  @Offline(dataset = "ways-byrecord")
  public static class ByRecordSheets extends Sheets<ByRecordSheet> {
    @Override
    public CrudStore<ByRecordSheet> store() {
      return only(new ByRecordSheet());
    }
  }

  @OfflineDataset(name = "ways-byrecord", direction = SyncDirection.BOTH)
  public static class ByRecordSync extends CrudStoreSyncSource<ByRecordSheet> {
    public ByRecordSync() {
      super(ByRecordSheet.class, only(new ByRecordSheet()));
    }
  }

  // address for a new one

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class ForNewSheet extends Sheet {}

  @UI("/ways-fornew")
  @Offline(dataset = "ways-fornew")
  public static class ForNewSheets extends Sheets<ForNewSheet> {
    @Override
    public CrudStore<ForNewSheet> store() {
      return only(new ForNewSheet());
    }
  }

  @OfflineDataset(name = "ways-fornew", direction = SyncDirection.BOTH)
  public static class ForNewSync extends CrudStoreSyncSource<ForNewSheet> {
    public ForNewSync() {
      super(ForNewSheet.class, only(new ForNewSheet()));
    }
  }

  // role

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class ByRoleSheet extends Sheet {}

  @UI("/ways-byrole")
  @EyesOnly(roles = "boss")
  @Offline(dataset = "ways-byrole")
  public static class ByRoleSheets extends Sheets<ByRoleSheet> {
    @Override
    public CrudStore<ByRoleSheet> store() {
      return only(new ByRoleSheet());
    }
  }

  @OfflineDataset(name = "ways-byrole", direction = SyncDirection.BOTH)
  public static class ByRoleSync extends CrudStoreSyncSource<ByRoleSheet> {
    public ByRoleSync() {
      super(ByRoleSheet.class, only(new ByRoleSheet()));
    }
  }

  // role, and a button of an open page answers its record

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class AnsweredSheet extends Sheet {}

  @UI("/ways-answered")
  @EyesOnly(roles = "boss")
  @Offline(dataset = "ways-answered")
  public static class AnsweredSheets extends Sheets<AnsweredSheet> {
    @Override
    public CrudStore<AnsweredSheet> store() {
      return only(new AnsweredSheet());
    }
  }

  @OfflineDataset(name = "ways-answered", direction = SyncDirection.BOTH)
  public static class AnsweredSync extends CrudStoreSyncSource<AnsweredSheet> {
    public AnsweredSync() {
      super(AnsweredSheet.class, only(new AnsweredSheet()));
    }
  }

  // role, and a button for that role answers its record

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class ForTheRoleSheet extends Sheet {}

  @UI("/ways-fortherole")
  @EyesOnly(roles = "boss")
  @Offline(dataset = "ways-fortherole")
  public static class ForTheRoleSheets extends Sheets<ForTheRoleSheet> {
    @Override
    public CrudStore<ForTheRoleSheet> store() {
      return only(new ForTheRoleSheet());
    }
  }

  @OfflineDataset(name = "ways-fortherole", direction = SyncDirection.BOTH)
  public static class ForTheRoleSync extends CrudStoreSyncSource<ForTheRoleSheet> {
    public ForTheRoleSync() {
      super(ForTheRoleSheet.class, only(new ForTheRoleSheet()));
    }
  }

  // role, and a button of a page for that role answers its record

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class OnAClosedPageSheet extends Sheet {}

  @UI("/ways-onaclosedpage")
  @EyesOnly(roles = "boss")
  @Offline(dataset = "ways-onaclosedpage")
  public static class OnAClosedPageSheets extends Sheets<OnAClosedPageSheet> {
    @Override
    public CrudStore<OnAClosedPageSheet> store() {
      return only(new OnAClosedPageSheet());
    }
  }

  @OfflineDataset(name = "ways-onaclosedpage", direction = SyncDirection.BOTH)
  public static class OnAClosedPageSync extends CrudStoreSyncSource<OnAClosedPageSheet> {
    public OnAClosedPageSync() {
      super(OnAClosedPageSheet.class, only(new OnAClosedPageSheet()));
    }
  }

  // role, and a method that is no button answers its record

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class NoButtonSheet extends Sheet {}

  @UI("/ways-nobutton")
  @EyesOnly(roles = "boss")
  @Offline(dataset = "ways-nobutton")
  public static class NoButtonSheets extends Sheets<NoButtonSheet> {
    @Override
    public CrudStore<NoButtonSheet> store() {
      return only(new NoButtonSheet());
    }
  }

  @OfflineDataset(name = "ways-nobutton", direction = SyncDirection.BOTH)
  public static class NoButtonSync extends CrudStoreSyncSource<NoButtonSheet> {
    public NoButtonSync() {
      super(NoButtonSheet.class, only(new NoButtonSheet()));
    }
  }

  // role of the page

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class InPageSheet extends Sheet {}

  @Offline(dataset = "ways-inpage")
  public static class InPageSheets extends Sheets<InPageSheet> {
    @Override
    public CrudStore<InPageSheet> store() {
      return only(new InPageSheet());
    }
  }

  @OfflineDataset(name = "ways-inpage", direction = SyncDirection.BOTH)
  public static class InPageSync extends CrudStoreSyncSource<InPageSheet> {
    public InPageSync() {
      super(InPageSheet.class, only(new InPageSheet()));
    }
  }

  @UI("/ways-inpage")
  @EyesOnly(roles = "boss")
  public static class InPage {
    public String name = "Page";

    @Subresource public InPageSheets sheets;
  }

  // address of the page

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class AtPageSheet extends Sheet {}

  @Offline(dataset = "ways-atpage")
  public static class AtPageSheets extends Sheets<AtPageSheet> {
    @Override
    public CrudStore<AtPageSheet> store() {
      return only(new AtPageSheet());
    }
  }

  @OfflineDataset(name = "ways-atpage", direction = SyncDirection.BOTH)
  public static class AtPageSync extends CrudStoreSyncSource<AtPageSheet> {
    public AtPageSync() {
      super(AtPageSheet.class, only(new AtPageSheet()));
    }
  }

  @UI("/ways-atpage")
  public static class AtPage {
    public String name = "Page";

    @Subresource public AtPageSheets sheets;
  }

  // address of the page, and one of its own for the list

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class OwnTooSheet extends Sheet {}

  @Offline(dataset = "ways-owntoo")
  public static class OwnTooSheets extends Sheets<OwnTooSheet> {
    @Override
    public CrudStore<OwnTooSheet> store() {
      return only(new OwnTooSheet());
    }
  }

  @OfflineDataset(name = "ways-owntoo", direction = SyncDirection.BOTH)
  public static class OwnTooSync extends CrudStoreSyncSource<OwnTooSheet> {
    public OwnTooSync() {
      super(OwnTooSheet.class, only(new OwnTooSheet()));
    }
  }

  @UI("/ways-owntoo")
  public static class OwnToo {
    public String name = "Page";

    @Subresource public OwnTooSheets sheets;
  }

  // role of the field

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class InFieldSheet extends Sheet {}

  @Offline(dataset = "ways-infield")
  public static class InFieldSheets extends Sheets<InFieldSheet> {
    @Override
    public CrudStore<InFieldSheet> store() {
      return only(new InFieldSheet());
    }
  }

  @OfflineDataset(name = "ways-infield", direction = SyncDirection.BOTH)
  public static class InFieldSync extends CrudStoreSyncSource<InFieldSheet> {
    public InFieldSync() {
      super(InFieldSheet.class, only(new InFieldSheet()));
    }
  }

  @UI("/ways-infield")
  public static class InField {
    public String name = "Page";

    @Subresource
    @EyesOnly(roles = "boss")
    public InFieldSheets sheets;
  }

  // role of the app

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class InAppSheet extends Sheet {}

  @Offline(dataset = "ways-inapp")
  public static class InAppSheets extends Sheets<InAppSheet> {
    @Override
    public CrudStore<InAppSheet> store() {
      return only(new InAppSheet());
    }
  }

  @OfflineDataset(name = "ways-inapp", direction = SyncDirection.BOTH)
  public static class InAppSync extends CrudStoreSyncSource<InAppSheet> {
    public InAppSync() {
      super(InAppSheet.class, only(new InAppSheet()));
    }
  }

  @UI("/ways-inapp")
  @App
  @EyesOnly(roles = "boss")
  public static class InApp {
    @Menu String home = "/";

    @Menu InAppSheets sheets;
  }

  // address of the app

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class AtAppSheet extends Sheet {}

  @Offline(dataset = "ways-atapp")
  public static class AtAppSheets extends Sheets<AtAppSheet> {
    @Override
    public CrudStore<AtAppSheet> store() {
      return only(new AtAppSheet());
    }
  }

  @OfflineDataset(name = "ways-atapp", direction = SyncDirection.BOTH)
  public static class AtAppSync extends CrudStoreSyncSource<AtAppSheet> {
    public AtAppSync() {
      super(AtAppSheet.class, only(new AtAppSheet()));
    }
  }

  @UI("/ways-atapp")
  @App
  public static class AtApp {
    @Menu String home = "/";

    @Menu AtAppSheets sheets;
  }

  // role of the menu entry

  @RestData(url = SOURCE + "/data/${state.id}", proxy = true)
  public static class InMenuSheet extends Sheet {}

  @Offline(dataset = "ways-inmenu")
  public static class InMenuSheets extends Sheets<InMenuSheet> {
    @Override
    public CrudStore<InMenuSheet> store() {
      return only(new InMenuSheet());
    }
  }

  @OfflineDataset(name = "ways-inmenu", direction = SyncDirection.BOTH)
  public static class InMenuSync extends CrudStoreSyncSource<InMenuSheet> {
    public InMenuSync() {
      super(InMenuSheet.class, only(new InMenuSheet()));
    }
  }

  @UI("/ways-inmenu")
  @App
  public static class InMenu {
    @Menu String home = "/";

    @Menu
    @EyesOnly(roles = "boss")
    InMenuSheets sheets;
  }

  @UI("/ways-mine")
  public static class Mine {
    @Button
    public AnsweredSheet mine() {
      return new AnsweredSheet();
    }

    @Button
    @EyesOnly(roles = "boss")
    public ForTheRoleSheet theirs() {
      return new ForTheRoleSheet();
    }

    public NoButtonSheet helper() {
      return new NoButtonSheet();
    }
  }

  @UI("/ways-theirs")
  @EyesOnly(roles = "boss")
  public static class Theirs {
    @Button
    public OnAClosedPageSheet theirs() {
      return new OnAClosedPageSheet();
    }
  }

  @UI("/ways-anyone")
  public static class Anyone {
    public String name = "Anyone";
  }

  @UI("/ways-other")
  @App
  public static class Other {
    @Menu String home = "/";
  }

  /** What closes a list: its class, the one of its record, and what the application serves. */
  record Way(Class<?> list, Class<?> record, Class<?> served, Object dataset) {}

  static final Map<String, Way> WAYS = new LinkedHashMap<>();

  static {
    WAYS.put("open", new Way(OpenSheets.class, OpenSheet.class, OpenSheets.class, new OpenSync()));
    WAYS.put(
        "address",
        new Way(
            ByAddressSheets.class,
            ByAddressSheet.class,
            ByAddressSheets.class,
            new ByAddressSync()));
    WAYS.put(
        "record address",
        new Way(
            ByRecordSheets.class, ByRecordSheet.class, ByRecordSheets.class, new ByRecordSync()));
    WAYS.put(
        "address for a new one",
        new Way(ForNewSheets.class, ForNewSheet.class, ForNewSheets.class, new ForNewSync()));
    WAYS.put(
        "role",
        new Way(ByRoleSheets.class, ByRoleSheet.class, ByRoleSheets.class, new ByRoleSync()));
    WAYS.put(
        "role, and a button of an open page answers its record",
        new Way(
            AnsweredSheets.class, AnsweredSheet.class, AnsweredSheets.class, new AnsweredSync()));
    WAYS.put(
        "role, and a button for that role answers its record",
        new Way(
            ForTheRoleSheets.class,
            ForTheRoleSheet.class,
            ForTheRoleSheets.class,
            new ForTheRoleSync()));
    WAYS.put(
        "role, and a button of a page for that role answers its record",
        new Way(
            OnAClosedPageSheets.class,
            OnAClosedPageSheet.class,
            OnAClosedPageSheets.class,
            new OnAClosedPageSync()));
    WAYS.put(
        "role, and a method that is no button answers its record",
        new Way(
            NoButtonSheets.class, NoButtonSheet.class, NoButtonSheets.class, new NoButtonSync()));
    WAYS.put(
        "role of the page",
        new Way(InPageSheets.class, InPageSheet.class, InPage.class, new InPageSync()));
    WAYS.put(
        "address of the page",
        new Way(AtPageSheets.class, AtPageSheet.class, AtPage.class, new AtPageSync()));
    WAYS.put(
        "address of the page, and one of its own for the list",
        new Way(OwnTooSheets.class, OwnTooSheet.class, OwnToo.class, new OwnTooSync()));
    WAYS.put(
        "role of the field",
        new Way(InFieldSheets.class, InFieldSheet.class, InField.class, new InFieldSync()));
    WAYS.put(
        "role of the app",
        new Way(InAppSheets.class, InAppSheet.class, InApp.class, new InAppSync()));
    WAYS.put(
        "address of the app",
        new Way(AtAppSheets.class, AtAppSheet.class, AtApp.class, new AtAppSync()));
    WAYS.put(
        "role of the menu entry",
        new Way(InMenuSheets.class, InMenuSheet.class, InMenu.class, new InMenuSync()));
  }

  private static final Map<String, Object> RECORD = Map.of("id", "7", "name", "X");

  /** A request: of the record's class, of the list's, or to an app. */
  record Asked(String of, String action, Map<String, Object> state, Map<String, Object> says) {}

  static Asked source(String kind, String id) {
    return new Asked(
        "record", "__restfetch__", RECORD, Map.of("_sourceKind", kind, "_sourceId", id));
  }

  static final Map<String, Asked> ASKED = new LinkedHashMap<>();

  static {
    ASKED.put("button", new Asked("record", "ring", RECORD, Map.of()));
    ASKED.put(
        "nested button", new Asked("record", "nested-form-action-extra-accept", RECORD, Map.of()));
    ASKED.put("field", new Asked("record", "changed", RECORD, Map.of()));
    ASKED.put(
        "history",
        new Asked("record", "search", Map.of("id", "7", "_mateuAuditHistory", true), Map.of()));
    ASKED.put("options", source("options", "country"));
    ASKED.put("options by record", source("options", "room"));
    ASKED.put("data", source("data", ""));
    ASKED.put("call", source("action", "call"));
    ASKED.put("rows", new Asked("list", "search", Map.of(), Map.of()));
    ASKED.put("export", new Asked("list", "export-csv", Map.of(), Map.of()));
    ASKED.put(
        "save",
        new Asked("list", "save", Map.of("id", "7", "name", "X", "_recordId", "7"), Map.of()));
    ASKED.put(
        "delete",
        new Asked("list", "delete", Map.of("crud_selected_items", List.of(RECORD)), Map.of()));
    ASKED.put(
        "undo",
        new Asked("list", "restore-deleted", Map.of(), Map.of("_restoreIds", List.of("7"))));
    ASKED.put("download", new Asked("app", OfflineActions.PULL, Map.of(), Map.of()));
    ASKED.put("offer", new Asked("app", OfflineActions.MANIFEST, Map.of(), Map.of()));
    ASKED.put("again", new Asked("app", OfflineActions.PULL, Map.of(), Map.of("cursor", "1")));
    ASKED.put("send", new Asked("app", OfflineActions.PUSH, Map.of(), Map.of("op", "update")));
    ASKED.put("send new", new Asked("app", OfflineActions.PUSH, Map.of(), Map.of("op", "create")));
    ASKED.put(
        "send deleted", new Asked("app", OfflineActions.PUSH, Map.of(), Map.of("op", "delete")));
  }

  private static HttpServer source;

  @BeforeAll
  static void start() throws IOException {
    source = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
    source.createContext(
        "/",
        exchange -> {
          DID.add("called " + exchange.getRequestURI());
          var answer = "[{\"value\": \"SEVEN\", \"label\": \"SEVEN\"}]".getBytes();
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, answer.length);
          exchange.getResponseBody().write(answer);
          exchange.close();
        });
    source.start();
  }

  @AfterAll
  static void stop() {
    source.stop(0);
    FreshOffline.forget();
  }

  static Stream<String> ways() {
    return WAYS.keySet().stream();
  }

  @ParameterizedTest
  @MethodSource("ways")
  void whoGetsWhatFromAList(String name, @TempDir Path specs) throws IOException {
    JsonNode says =
        new ObjectMapper()
            .readTree(new File("../../../conformance/who-sees-what/ways.json"))
            .get("java")
            .get(name);
    var way = WAYS.get(name);
    FreshOffline.forget();
    SpecsDir.write(
        specs,
        Map.of(
            "routes.yaml",
            "type: Routes\nroutes:\n"
                + Stream.of(
                        "ways-byaddress",
                        "ways-byrecord/:id",
                        "ways-fornew/new",
                        "ways-atpage",
                        "ways-owntoo",
                        "ways-atapp")
                    .map(at -> "  - {route: '" + at + "', access: {roles: [boss]}}\n")
                    .reduce("", String::concat)
                + "  - {route: ways-owntoo-list, viewModel: '"
                + OwnTooSheets.class.getName()
                + "', access: {roles: [boss]}}\n"));
    SpecsDir.over(
        specs,
        cl -> {
          try (var mateu =
              TestMateu.withUisAndBeans(
                  List.of(way.dataset()),
                  way.served(),
                  Mine.class,
                  Theirs.class,
                  Anyone.class,
                  Other.class)) {
            var expected = new LinkedHashMap<String, String>();
            var given = new LinkedHashMap<String, String>();
            ASKED.forEach(
                (request, asked) -> {
                  var boss = ask(mateu, way, asked, name, "boss");
                  assertThat(boss).as("%s, with the role", request).isNotEqualTo("nothing");
                  var line = says.path(request).asText(says.get("rest").asText());
                  expected.put(request, line.equals("the same") ? boss : line);
                  given.put(request, ask(mateu, way, asked, name, "staff"));
                });
            // nobody has signed in: a device keeps what it has, and what it could not send waits
            if (!given.get("offer").equals("nothing")) {
              given.forEach(
                  (request, staff) -> {
                    if (staff.equals("nothing") && request.startsWith("send")) {
                      assertThat(ask(mateu, way, ASKED.get(request), name, ""))
                          .as(request)
                          .isEqualTo("sign in");
                    }
                  });
              if (given.get("again").equals("nothing") && given.get("send new").equals("nothing")) {
                assertThat(ask(mateu, way, ASKED.get("again"), name, "")).isEqualTo("kept");
              }
            }
            assertThat(given).as("without the role").isEqualTo(expected);
          }
          return null;
        });
  }

  private static String ask(TestMateu mateu, Way way, Asked asked, String name, String role) {
    DID.clear();
    var app = asked.of().equals("app");
    var dataset = way.list().getAnnotation(Offline.class).dataset();
    var says = new LinkedHashMap<>(asked.says());
    if (app) {
      says.put("dataset", dataset);
      var op = String.valueOf(says.remove("op"));
      var key = op.equals("create") ? "9" : "7";
      says.put(
          "change",
          Map.of(
              "key",
              key,
              "op",
              op,
              "record",
              Map.of("id", key, "name", "X"),
              "changedFields",
              op.equals("create") ? Map.of("id", key, "name", "X") : Map.of("name", "X"),
              "changeId",
              name + role + op));
    }
    String answer;
    try {
      answer =
          JsonSerializer.toJson(
              mateu.run(
                  RunActionRqDto.builder()
                      .route(app ? "" : "/ways-anyone")
                      .consumedRoute(app ? "" : "_empty")
                      .serverSideType(
                          (app
                                  ? Other.class
                                  : asked.of().equals("list") ? way.list() : way.record())
                              .getName())
                      .actionId(asked.action())
                      .initiatorComponentId("x")
                      .componentState(asked.state())
                      .parameters(says)
                      .build(),
                  role.isEmpty() ? Map.of() : TestIdentities.headersWithRoles(role)));
    } catch (MateuForbiddenException refused) {
      if (refused.status() == 401) {
        return "sign in";
      }
      answer = "";
    }
    if (role.isEmpty() && answer.replace(" ", "").contains("\"nextCursor\":\"1\"")) {
      return "kept";
    }
    var file = asked.action().startsWith("export-") && !answer.isEmpty();
    var gives =
        answer.contains("SEVEN")
            || (asked.action().equals(OfflineActions.MANIFEST)
                && answer.contains("\"" + dataset + "\""));
    return DID.isEmpty() && !gives && !file
        ? "nothing"
        : DID + (gives ? " SEVEN" : "") + (file ? " a file" : "");
  }
}
