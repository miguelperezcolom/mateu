package io.mateu.core.application.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jdk8.Jdk8Module;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import io.mateu.core.application.mcp.McpService;
import io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud;
import io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView;
import io.mateu.core.testutil.FakeHttpRequest;
import io.mateu.core.testutil.TestIdentities;
import io.mateu.core.testutil.TestMateu;
import io.mateu.dtos.RunActionRqDto;
import io.mateu.uidl.annotations.Aside;
import io.mateu.uidl.annotations.Avatar;
import io.mateu.uidl.annotations.BadgeInHeader;
import io.mateu.uidl.annotations.Button;
import io.mateu.uidl.annotations.EyesOnly;
import io.mateu.uidl.annotations.FoldoutDetail;
import io.mateu.uidl.annotations.Footer;
import io.mateu.uidl.annotations.Header;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.ListToolbarButton;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.Panel;
import io.mateu.uidl.annotations.Searchable;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.Subresource;
import io.mateu.uidl.annotations.Timestamp;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.data.Amount;
import io.mateu.uidl.data.Dialog;
import io.mateu.uidl.data.Drawer;
import io.mateu.uidl.data.EmbeddedView;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.MetricCard;
import io.mateu.uidl.data.Status;
import io.mateu.uidl.data.StatusType;
import io.mateu.uidl.data.Text;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.CrudStore;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.Identifiable;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeSet;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * A value the caller may not read is in no answer, wherever the object that holds it is drawn. One
 * restricted field of each kind, each with a value of its own: none of them may be anywhere in the
 * raw answer.
 */
class RestrictedValueNowhereSyncTest {

  /** Every restricted value carries one of these. */
  private static final Pattern RESTRICTED = Pattern.compile("HUSH-[a-z-]+|77700\\d|2077-07-0\\d");

  public enum Level {
    LOW,
    HIGH {
      @Override
      public String toString() {
        return "HUSH-enum";
      }
    };
  }

  public static class Inner {
    public String note = "OPEN-INNER";

    @EyesOnly(roles = "boss")
    public String innerSecret = "HUSH-inner";

    @Lookup
    @EyesOnly(roles = "boss")
    public String innerLookup = "HUSH-inner-lookup";
  }

  public static class Line {
    public String note = "OPEN-LINE";

    @EyesOnly(roles = "boss")
    public String lineSecret = "HUSH-line";
  }

  /** One restricted field of each kind. */
  @EyesOnly(roles = "boss")
  @java.lang.annotation.Retention(java.lang.annotation.RetentionPolicy.RUNTIME)
  public @interface BossOnly {}

  /** An annotation that carries one that carries it. */
  @BossOnly
  @java.lang.annotation.Retention(java.lang.annotation.RetentionPolicy.RUNTIME)
  public @interface BossesToo {}

  public static class Everything implements LookupLabelSupplier, Identifiable {
    public String id = "1";
    public String name = "OPEN-NAME";
    @Lookup public String ref = "OPEN-REF";

    @EyesOnly(roles = "boss")
    public String text = "HUSH-text";

    @BossOnly public String composed = "HUSH-composed";

    @Lookup @BossesToo public String composedTwice = "HUSH-composed-twice";

    @EyesOnly(roles = "boss")
    public int number = 777001;

    @EyesOnly(roles = "boss")
    public BigDecimal decimal = new BigDecimal("777002");

    @EyesOnly(roles = "boss")
    public LocalDate day = LocalDate.of(2077, 7, 1);

    @EyesOnly(roles = "boss")
    public Level level = Level.HIGH;

    @EyesOnly(roles = "boss")
    public List<String> tags = List.of("HUSH-tag");

    @EyesOnly(roles = "boss")
    public Map<String, String> map = Map.of("k", "HUSH-map");

    @EyesOnly(roles = "boss")
    public Inner inner = nested("HUSH-whole-inner");

    @EyesOnly(roles = "boss")
    public List<Line> lines = List.of(line("HUSH-whole-line"));

    @EyesOnly(roles = "boss")
    public Amount amount = new Amount("EUR", 777003);

    @EyesOnly(roles = "boss")
    public Status status = new Status(StatusType.WARNING, "HUSH-status");

    @Lookup
    @EyesOnly(roles = "boss")
    public String lookup = "HUSH-lookup";

    @Lookup
    @EyesOnly(roles = "boss")
    public List<String> lookups = List.of("HUSH-lookups");

    @Searchable
    @EyesOnly(roles = "boss")
    public String searchable = "HUSH-searchable";

    @Searchable
    @EyesOnly(roles = "boss")
    public List<String> searchables = List.of("HUSH-searchables");

    @KPI
    @EyesOnly(roles = "boss")
    public String kpi = "HUSH-kpi";

    @BadgeInHeader
    @EyesOnly(roles = "boss")
    public String badge = "HUSH-badge";

    @Timestamp("At")
    @EyesOnly(roles = "boss")
    public String at = "HUSH-timestamp";

    @EyesOnly(roles = "boss")
    @Size(max = 3, message = "broken by ${validatedValue}")
    public String constrained = "HUSH-constrained";

    @EyesOnly(roles = "boss")
    public Component component = new Text("HUSH-component");

    @Aside
    @EyesOnly(roles = "boss")
    public Component aside = new Text("HUSH-aside");

    @Header
    @EyesOnly(roles = "boss")
    public Component header = new Text("HUSH-header");

    @Footer
    @EyesOnly(roles = "boss")
    public Component footer = new Text("HUSH-footer");

    @Avatar
    @EyesOnly(roles = "boss")
    public Component avatar = new io.mateu.uidl.data.Avatar("HUSH-avatar");

    /** Open themselves; one field in each is not. */
    @io.mateu.uidl.annotations.ReadOnly public Inner open = new Inner();

    public List<Line> openLines = List.of(new Line());

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return name;
    }

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "LABEL-" + id;
    }

    private static Inner nested(String value) {
      var inner = new Inner();
      inner.note = value;
      return inner;
    }

    private static Line line(String value) {
      var line = new Line();
      line.note = value;
      return line;
    }
  }

  @UI("/rv-page")
  public static class Page extends Everything {
    @Button
    public Object again() {
      return this;
    }

    @Button
    public void nothing() {}

    @Button
    public Object message() {
      return new Message("done");
    }

    @Button
    public Object other() {
      return new Everything();
    }

    @Button
    public Object dialog() {
      return Dialog.builder().content(new EmbeddedView(new Everything())).build();
    }

    @Button
    public Object drawer() {
      return Drawer.builder().content(new EmbeddedView(new Everything())).build();
    }

    @Button
    public Object several() {
      return List.of(new Message("done"), this);
    }
  }

  @UI("/rv-blocks")
  public static class Blocks {
    public Component one = new EmbeddedView(new Everything());

    @EyesOnly(roles = "boss")
    public Component two = new Text("HUSH-block");

    @EyesOnly(roles = "boss")
    @io.mateu.uidl.annotations.Label("HUSH-label")
    public Component three = new Text("HUSH-labelled-block");
  }

  /** A list a page holds is about what the page says: here, something its reader may not read. */
  @UI("/rv-held")
  public static class Held extends Crud {
    public String open = "OPEN-SCOPE";

    @EyesOnly(roles = "boss")
    public String own;

    static String asked;

    @Override
    public String toString() {
      return "Held";
    }

    @Override
    public io.mateu.uidl.data.ListingData<Everything> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      asked = open + "/" + own;
      return super.search(request, httpRequest);
    }

    @ListToolbarButton
    public Object again() {
      asked = open + "/" + own;
      return this;
    }

    @ListToolbarButton
    public Object broken() {
      asked = open + "/" + own;
      throw new IllegalStateException("it broke");
    }
  }

  /** Its own field is anybody's; what the page takes it from is not. */
  @UI("/rv-under")
  public static class Under extends Crud {
    public String open = "OPEN-SCOPE";
    public String about;

    @Override
    public String toString() {
      return "Under";
    }

    @Override
    public io.mateu.uidl.data.ListingData<Everything> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      Held.asked = open + "/" + about;
      return super.search(request, httpRequest);
    }

    @ListToolbarButton
    public Object again() {
      Held.asked = open + "/" + about;
      return this;
    }

    @ListToolbarButton
    public Object broken() {
      Held.asked = open + "/" + about;
      throw new IllegalStateException("it broke");
    }
  }

  @UI("/rv-over")
  public static class Over {
    public String name = "OPEN-NAME";

    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @Subresource(context = "about=own")
    public Under list;
  }

  @UI("/rv-holder")
  public static class Holder {
    public String name = "OPEN-NAME";
    public Held list = about("HUSH-own");

    static Held about(String own) {
      var held = new Held();
      held.own = own;
      return held;
    }
  }

  @UI("/rv-dashboard")
  public static class Board
      extends io.mateu.core.infra.declarative.orchestrators.dashboard.Dashboard {
    public MetricCard open = MetricCard.builder().title("OPEN-CARD").value("1").build();

    @EyesOnly(roles = "boss")
    public MetricCard card = MetricCard.builder().title("HUSH-card").value("777004").build();

    @EyesOnly(roles = "boss")
    @Panel(title = "HUSH-panel")
    public Component tile = new Text("HUSH-tile");
  }

  @UI("/rv-plain-dashboard")
  @io.mateu.uidl.annotations.AutoPage
  public static class PlainBoard {
    public MetricCard open = MetricCard.builder().title("OPEN-CARD").value("1").build();
    public MetricCard other = MetricCard.builder().title("OPEN-OTHER").value("1").build();

    @EyesOnly(roles = "boss")
    public MetricCard card = MetricCard.builder().title("HUSH-card").value("777004").build();

    @EyesOnly(roles = "boss")
    public String text = "HUSH-text";
  }

  @UI("/rv-welcome")
  public static class Hello extends io.mateu.core.infra.declarative.orchestrators.welcome.Welcome {
    @Panel(title = "OPEN-PANEL")
    public Component open = new Text("OPEN-TILE");

    @EyesOnly(roles = "boss")
    @Panel(title = "HUSH-panel")
    public Component tile = new Text("HUSH-tile");
  }

  @UI("/rv-item")
  public static class Item
      extends io.mateu.core.infra.declarative.orchestrators.itemoverview.ItemOverview {
    @EyesOnly(roles = "boss")
    public Component key = new Text("HUSH-key");

    @Panel(title = "OPEN-PANEL")
    public Component open = new Text("OPEN-TILE");

    @EyesOnly(roles = "boss")
    @Panel(title = "HUSH-panel")
    public Component tile = new Text("HUSH-tile");
  }

  @UI("/rv-panels")
  public static class Panels extends io.mateu.core.infra.declarative.orchestrators.foldout.Foldout {
    public Component overview = new Text("OPEN-OVERVIEW");

    @EyesOnly(roles = "boss")
    public List<io.mateu.uidl.data.Badge> badges =
        List.of(io.mateu.uidl.data.Badge.builder().text("HUSH-chip").build());

    @EyesOnly(roles = "boss")
    @Panel(title = "HUSH-panel")
    public Component tile = new Text("HUSH-tile");
  }

  @UI("/rv-foldout")
  @FoldoutDetail
  @io.mateu.uidl.annotations.ReadOnly
  public static class Foldout extends Everything {
    @Section("More")
    @EyesOnly(roles = "boss")
    public String more = "HUSH-more";

    public String openMore = "OPEN-MORE";
  }

  @UI("/rv-editable")
  public static class Editable extends AutoEditableView<Everything> {
    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @Override
    public Everything load(HttpRequest httpRequest) {
      return new Everything();
    }

    @Override
    public void persist(Everything entity, HttpRequest httpRequest) {}
  }

  static class Store implements CrudStore<Everything> {
    @Override
    public Optional<Everything> findById(String id) {
      return Optional.of(new Everything());
    }

    @Override
    public String save(Everything entity) {
      if ("fail".equals(entity.name)) {
        throw new io.mateu.uidl.UserFacingException("not saved");
      }
      return entity.id;
    }

    @Override
    public List<Everything> findAll() {
      return List.of(new Everything());
    }

    @Override
    public void deleteAllById(List<String> ids) {}
  }

  @UI("/rv-crud")
  public static class Crud extends AutoCrud<Everything> {
    @Override
    public boolean csvExportable() {
      return true;
    }

    @Override
    public CrudStore<Everything> store() {
      return new Store();
    }
  }

  /** A record whose own name its reader may not read. */
  public record Titled(String id, @EyesOnly(roles = "boss") String name)
      implements Identifiable, io.mateu.uidl.interfaces.Named {}

  /** A record that does not say its name: its toString is Lombok's, every field in it. */
  @lombok.Data
  @lombok.NoArgsConstructor
  @lombok.AllArgsConstructor
  public static class Dumped implements Identifiable {
    String id;

    @EyesOnly(roles = "boss")
    String text;

    @Override
    public String id() {
      return id;
    }
  }

  static <T extends Identifiable> CrudStore<T> holding(T record) {
    return new CrudStore<>() {
      @Override
      public Optional<T> findById(String id) {
        return Optional.of(record);
      }

      @Override
      public String save(T entity) {
        return entity.id();
      }

      @Override
      public List<T> findAll() {
        return List.of(record);
      }

      @Override
      public void deleteAllById(List<String> selectedIds) {}
    };
  }

  @UI("/rv-titled")
  public static class TitledCrud extends AutoCrud<Titled> {
    @Override
    public CrudStore<Titled> store() {
      return holding(new Titled("1", "HUSH-name"));
    }
  }

  @UI("/rv-dumped")
  public static class DumpedCrud extends AutoCrud<Dumped> {
    @Override
    public CrudStore<Dumped> store() {
      return holding(new Dumped("1", "HUSH-text"));
    }
  }

  @UI("/rv-drawer")
  public static class InDrawer extends Crud {
    @EyesOnly(roles = "boss")
    public String own = "HUSH-own";

    @Override
    public boolean editInDrawer() {
      return true;
    }
  }

  private static final ObjectMapper JSON =
      new ObjectMapper()
          .registerModule(new JavaTimeModule())
          .registerModule(new Jdk8Module())
          .disable(SerializationFeature.FAIL_ON_EMPTY_BEANS);
  private static TestMateu mateu;

  @BeforeAll
  static void boot() {
    mateu =
        TestMateu.withUis(
            Page.class,
            Holder.class,
            TitledCrud.class,
            DumpedCrud.class,
            Held.class,
            Under.class,
            Over.class,
            Blocks.class,
            Foldout.class,
            Board.class,
            PlainBoard.class,
            Hello.class,
            Item.class,
            Panels.class,
            Editable.class,
            Crud.class,
            InDrawer.class);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  private static final Map<String, Class<?>> VIEWS =
      Map.ofEntries(
          Map.entry("/rv-page", Page.class),
          Map.entry("/rv-holder", Holder.class),
          Map.entry("/rv-over", Over.class),
          Map.entry("/rv-blocks", Blocks.class),
          Map.entry("/rv-foldout", Foldout.class),
          Map.entry("/rv-editable", Editable.class),
          Map.entry("/rv-crud", Crud.class),
          Map.entry("/rv-drawer", InDrawer.class));

  private static String call(String route, String action, boolean inside, String role)
      throws Exception {
    var root = "/" + route.split("/")[1];
    var state = new java.util.LinkedHashMap<String, Object>();
    if (inside) {
      state.put("_componentRoute", root);
      state.put("id", "1");
      state.put("name", action.startsWith("fail:") ? "fail" : "OPEN-NAME");
    }
    var row = Map.<String, Object>of("id", "1", "name", "OPEN-NAME");
    var rq =
        RunActionRqDto.builder()
            .route(route)
            .consumedRoute(inside ? root : "_empty")
            .actionId(action.replace("fail:", ""))
            .componentState(state)
            .parameters(
                Map.of(
                    "_clickedRow", row, "id", "1", "page", 0, "size", 10, "initiatorState", state))
            .initiatorComponentId("c1");
    if (inside) {
      rq.serverSideType(VIEWS.get(root).getName());
    }
    return JSON.writeValueAsString(mateu.run(rq.build(), TestIdentities.headersWithRoles(role)));
  }

  /** What of the restricted values an answer carries, in the open or inside a file or a token. */
  static TreeSet<String> restrictedIn(String answer) {
    var found = new TreeSet<String>();
    lookInto(answer, "", 0, found);
    return found;
  }

  private static void lookInto(String text, String where, int depth, TreeSet<String> found) {
    var matcher = RESTRICTED.matcher(text);
    while (matcher.find()) {
      found.add(where + matcher.group());
    }
    if (depth == 4) {
      return;
    }
    var encoded = Pattern.compile("[A-Za-z0-9+/_-]{12,}={0,2}").matcher(text);
    while (encoded.find()) {
      try {
        var plain = encoded.group().replace('-', '+').replace('_', '/').replace("=", "");
        var decoded = new String(java.util.Base64.getDecoder().decode(plain));
        lookInto(decoded, "encoded:", depth + 1, found);
      } catch (IllegalArgumentException notEncoded) {
        // plain text
      }
    }
  }

  @ParameterizedTest
  @CsvSource({
    "/rv-holder,'',true",
    "/rv-titled/1,'',false",
    "/rv-titled/1/edit,'',false",
    "/rv-titled,search,false",
    "/rv-dumped/1,'',false",
    "/rv-dumped/1/edit,'',false",
    "/rv-dumped,search,false",
    "/rv-page,'',false",
    "/rv-page,'',true",
    "/rv-page,again,true",
    "/rv-page,nothing,true",
    "/rv-page,message,true",
    "/rv-page,other,true",
    "/rv-page,dialog,true",
    "/rv-page,drawer,true",
    "/rv-page,several,true",
    "/rv-blocks,'',false",
    "/rv-foldout,'',false",
    "/rv-dashboard,'',false",
    "/rv-plain-dashboard,'',false",
    "/rv-welcome,'',false",
    "/rv-item,'',false",
    "/rv-panels,'',false",
    "/rv-editable,'',false",
    "/rv-editable,'',true",
    "/rv-editable,edit,true",
    "/rv-editable,save,true",
    "/rv-editable,cancel-edit,true",
    "/rv-crud,'',false",
    "/rv-crud,search,true",
    "/rv-crud,export-csv,true",
    "/rv-crud/1,'',true",
    "/rv-crud/1/edit,'',true",
    "/rv-crud/new,'',true",
    "/rv-crud/1/edit,save,true",
    "/rv-crud/1/edit,fail:save,true",
    "/rv-crud/new,create,true",
    "/rv-crud,delete,true",
    "/rv-drawer,search,true",
    "/rv-drawer,new,true",
    "/rv-drawer,view,true",
    "/rv-drawer,edit,true",
    "/rv-drawer,save,true",
    "/rv-drawer,fail:save,true",
    "/rv-drawer/1,'',true",
  })
  void noAnswerCarriesAValueTheCallerMayNotRead(String route, String action, boolean inside)
      throws Exception {
    var answer = call(route, action, inside, "clerk");
    assertThat(answer).doesNotContain("Something went wrong", "not-found");
    assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
  }

  /** Where each one is, for whoever reads a failure. */
  static String around(String answer) {
    var out = new StringBuilder();
    var matcher = RESTRICTED.matcher(answer);
    while (matcher.find() && out.length() < 6000) {
      out.append("\n  …")
          .append(
              answer,
              Math.max(0, matcher.start() - 110),
              Math.min(answer.length(), matcher.end() + 10));
    }
    return out.toString();
  }

  /** The test above says something only if the values are there for who may read them. */
  @Test
  void whoMayReadThemGetsThem() throws Exception {
    assertThat(restrictedIn(call("/rv-page", "", false, "boss")))
        .contains(
            "HUSH-text",
            "777001",
            "777002",
            "2077-07-01",
            "HUSH-tag",
            "HUSH-map",
            "HUSH-whole-inner",
            "HUSH-whole-line",
            "777003",
            "HUSH-status",
            "HUSH-lookup",
            "HUSH-lookups",
            "HUSH-searchable",
            "HUSH-searchables",
            "HUSH-kpi",
            "HUSH-badge",
            "HUSH-timestamp",
            "HUSH-component",
            "HUSH-aside",
            "HUSH-header",
            "HUSH-footer",
            "HUSH-avatar",
            "HUSH-inner",
            "HUSH-inner-lookup",
            "HUSH-line");
    for (var route :
        List.of("/rv-dashboard", "/rv-plain-dashboard", "/rv-welcome", "/rv-item", "/rv-panels")) {
      assertThat(restrictedIn(call(route, "", false, "boss"))).as(route).isNotEmpty();
    }
    assertThat(restrictedIn(call("/rv-crud", "search", true, "boss"))).contains("HUSH-text");
    assertThat(restrictedIn(call("/rv-crud", "export-csv", true, "boss")))
        .contains("encoded:HUSH-text");
    assertThat(restrictedIn(call("/rv-drawer", "edit", true, "boss"))).contains("HUSH-text");
    assertThat(restrictedIn(call("/rv-crud/1/edit", "", true, "boss"))).contains("HUSH-text");
  }

  @Test
  void anAgentIsToldNoneOfThemEither() {
    var mcp = new McpService(mateu.service(), new ObjectMapper());
    McpService.HttpRequestFactory requests =
        rq -> {
          var request = new FakeHttpRequest(rq).withAttribute("baseUrl", "");
          TestIdentities.headersWithRoles("clerk").forEach(request::withHeader);
          return request;
        };
    var said = new ArrayList<String>();
    for (var route : List.of("rv-page", "rv-foldout", "rv-crud", "rv-crud/1", "rv-crud/1/edit")) {
      said.add(String.valueOf(mcp.describeScreen(route, "", requests)));
    }
    said.add(String.valueOf(mcp.search("rv-crud", "", null, "", requests)));
    said.add(String.valueOf(mcp.runAction("rv-page", "again", Map.of(), "", requests)));
    said.add(
        String.valueOf(mcp.runAction("rv-crud/1/edit", "save", Map.of("name", "x"), "", requests)));
    assertThat(said).allSatisfy(answer -> assertThat(restrictedIn(answer)).isEmpty());
    assertThat(said.get(0)).contains("OPEN-NAME");
  }

  static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> ofHeld() {
    var out = new ArrayList<org.junit.jupiter.params.provider.Arguments>();
    for (var page : List.of("/rv-holder", "/rv-over")) {
      for (var role : List.of("clerk", "boss")) {
        for (var action :
            List.of(
                "",
                "new",
                "view",
                "fail:create",
                "fail:save",
                "search",
                "action-on-row-again",
                "action-on-row-broken")) {
          if (role.equals("boss") && action.equals("view")) {
            continue; // the record page draws its nested objects as inputs: nothing to do with this
          }
          out.add(org.junit.jupiter.params.provider.Arguments.of(page, role, action));
        }
      }
    }
    return out.stream();
  }

  static com.fasterxml.jackson.databind.JsonNode served(String answer, Class<?> type)
      throws Exception {
    return JSON.readTree(answer).findParents("serverSideType").stream()
        .filter(c -> c.path("serverSideType").asText().equals(type.getName()))
        .filter(c -> c.path("initialData").isObject())
        .findFirst()
        .orElse(null);
  }

  @SuppressWarnings("unchecked")
  private static String ask(
      com.fasterxml.jackson.databind.JsonNode list, Class<?> type, String action, String role)
      throws Exception {
    var state = new java.util.LinkedHashMap<String, Object>();
    state.putAll(JSON.convertValue(list.get("initialData"), Map.class));
    var route = list.path("route").asText();
    if (action.startsWith("fail:")) {
      state.put("name", "fail");
      state.put("id", "1");
      route = route.replaceFirst("(\\?|$)", action.endsWith("create") ? "/new$1" : "/1/edit$1");
    }
    var row = Map.<String, Object>of("id", "1", "name", "OPEN-NAME");
    return JSON.writeValueAsString(
        mateu.run(
            RunActionRqDto.builder()
                .route(route)
                .consumedRoute(action.isEmpty() ? "_empty" : route)
                .actionId(action.replace("fail:", ""))
                .serverSideType(type.getName())
                .componentState(state)
                .parameters(
                    Map.of(
                        "page",
                        0,
                        "size",
                        10,
                        "crud_selected_items",
                        List.of(row),
                        "_clickedRow",
                        row,
                        "id",
                        "1"))
                .initiatorComponentId("c1")
                .build(),
            TestIdentities.headersWithRoles(role)));
  }

  /** The list's next request is rebuilt from what its page sent: it is still about the same. */
  @ParameterizedTest
  @MethodSource("ofHeld")
  void aListAPageHoldsIsStillAboutWhatThePageSaid(String page, String role, String action)
      throws Exception {
    var type = page.equals("/rv-over") ? Under.class : Held.class;
    var drawn = call(page, "", true, role);
    var log = (ch.qos.logback.classic.Logger) org.slf4j.LoggerFactory.getLogger("ROOT");
    var logged =
        new ch.qos.logback.core.read.ListAppender<ch.qos.logback.classic.spi.ILoggingEvent>();
    logged.start();
    log.addAppender(logged);
    String answer;
    try {
      Held.asked = null;
      answer = ask(served(drawn, type), type, action, role);
    } finally {
      log.detachAppender(logged);
    }
    if (action.equals("search") || action.contains("row")) {
      assertThat(Held.asked).as(answer).isEqualTo("OPEN-SCOPE/HUSH-own");
    }
    if (role.equals("clerk")) {
      assertThat(restrictedIn(drawn)).as(around(drawn)).isEmpty();
      assertThat(restrictedIn(answer)).as(around(answer)).isEmpty();
      for (var event : List.copyOf(logged.list)) {
        assertThat(event.getFormattedMessage()).doesNotContain("HUSH");
      }
    }
    // and what it answered is enough for the request after it
    var again = served(answer, type);
    if (action.isEmpty()) {
      assertThat(again).as("the list itself").isNotNull();
    }
    if (again != null) {
      Held.asked = null;
      ask(again, type, "search", role);
      assertThat(Held.asked).isEqualTo("OPEN-SCOPE/HUSH-own");
    }
  }
}
