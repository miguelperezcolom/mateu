package io.mateu.core.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import io.mateu.core.infra.declarative.orchestrators.dashboard.Dashboard;
import io.mateu.core.testutil.TestMateu;
import io.mateu.uidl.annotations.AppContext;
import io.mateu.uidl.annotations.AutoLayout;
import io.mateu.uidl.annotations.Banner;
import io.mateu.uidl.annotations.BulletedList;
import io.mateu.uidl.annotations.Compact;
import io.mateu.uidl.annotations.Disabled;
import io.mateu.uidl.annotations.Fab;
import io.mateu.uidl.annotations.Hidden;
import io.mateu.uidl.annotations.KPI;
import io.mateu.uidl.annotations.Lookup;
import io.mateu.uidl.annotations.OnRowSelected;
import io.mateu.uidl.annotations.Overline;
import io.mateu.uidl.annotations.Panel;
import io.mateu.uidl.annotations.PlainText;
import io.mateu.uidl.annotations.Section;
import io.mateu.uidl.annotations.SeparatorBefore;
import io.mateu.uidl.annotations.StaticView;
import io.mateu.uidl.annotations.Stereotype;
import io.mateu.uidl.annotations.Subtitle;
import io.mateu.uidl.annotations.Tab;
import io.mateu.uidl.annotations.Text;
import io.mateu.uidl.annotations.Timestamp;
import io.mateu.uidl.annotations.Title;
import io.mateu.uidl.annotations.Toc;
import io.mateu.uidl.annotations.TreeSelect;
import io.mateu.uidl.annotations.UI;
import io.mateu.uidl.annotations.Zone;
import io.mateu.uidl.annotations.Zones;
import io.mateu.uidl.data.AppHeaderAction;
import io.mateu.uidl.data.BannerTheme;
import io.mateu.uidl.data.FieldStereotype;
import io.mateu.uidl.data.Menu;
import io.mateu.uidl.data.Message;
import io.mateu.uidl.data.MetricCard;
import io.mateu.uidl.data.MetricTrend;
import io.mateu.uidl.data.Notice;
import io.mateu.uidl.data.Option;
import io.mateu.uidl.data.RouteLink;
import io.mateu.uidl.data.StatusItem;
import io.mateu.uidl.data.StatusList;
import io.mateu.uidl.data.TextSize;
import io.mateu.uidl.fluent.AppShell;
import io.mateu.uidl.fluent.AppSupplier;
import io.mateu.uidl.fluent.AppVariant;
import io.mateu.uidl.fluent.Component;
import io.mateu.uidl.interfaces.AppActionsSupplier;
import io.mateu.uidl.interfaces.ComponentTreeSupplier;
import io.mateu.uidl.interfaces.HttpRequest;
import io.mateu.uidl.interfaces.LookupLabelSupplier;
import io.mateu.uidl.interfaces.OptionsSupplier;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * The Java half of the shared wire conformance corpus (see {@code conformance/README.md}).
 *
 * <p>Java is the reference: this test GENERATES the goldens (with {@code -Dconformance.write=true})
 * and then verifies against them like any other server. The point is not that Java passes — it
 * will, it wrote them — but that the expectation now lives in a file the other two servers read,
 * instead of inside three separate test suites that only their own authors run.
 */
class WireConformanceTest {

  // ── The fixtures. Each must be mirrored, with the same semantics, by every server. ───────────

  /** Field kinds, a section, and the labels/dataTypes they imply. */
  @SuppressWarnings("unused")
  @UI("/conformance/simple-form")
  @Title("Simple form")
  @Subtitle("Every basic field kind")
  public static class SimpleForm {
    @Section("Identity")
    public String name = "Ada";

    public int age = 36;
    public boolean active = true;
    public LocalDate birthDate = LocalDate.of(1815, 12, 10);
    public Colour colour = Colour.green;

    public enum Colour {
      red,
      green,
      blue
    }
  }

  /**
   * The inferred column count: SEVEN visible fields lay out in TWO columns (up to six: one — every
   * other form case pins that side), counted over the fields that render as form fields.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/form-columns")
  @Title("Form columns")
  public static class FormColumnsForm {
    public String firstName = "Ada";
    public String lastName = "Lovelace";
    public String email = "ada@example.com";
    public String phone = "555-0100";
    public String city = "London";
    public String country = "UK";
    public String notes = "Analyst";
  }

  /** The canonical page header: the elements a renderer hoists out of the body. */
  @SuppressWarnings("unused")
  @UI("/conformance/page-header")
  @Title("Requisition 4471")
  @Subtitle("Pending approval")
  @Overline("Requisitions")
  public static class PageHeader {
    @KPI public String amount = "1,240 €";

    @Timestamp("Last updated")
    public String updatedAt = "2026-07-20 12:00";

    public String notes = "";
  }

  /**
   * The Redwood welcome banner: a centered HeroSection (id "welcome-banner") prepended to the page
   * content, its title falling back to the page title when the banner declares none.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/welcome-banner")
  @Title("Onboarding")
  @io.mateu.uidl.annotations.WelcomeBanner(subtitle = "Three steps and you are done")
  public static class WelcomeBannerPage {
    public String name = "";
  }

  /** Consecutive fields under the same @Tab label group into one tab of a TabLayout strip. */
  @SuppressWarnings("unused")
  @UI("/conformance/tabs")
  @Title("Tabs")
  public static class Tabs {
    @Tab("General")
    public String name = "Ada";

    @Tab("General")
    public String email = "ada@example.com";

    @Tab("Details")
    public String role = "Analyst";

    @Tab("Details")
    public String city = "London";
  }

  /** Zoned layout: sections distributed into side-by-side columns with flex-basis widths. */
  @SuppressWarnings("unused")
  @UI("/conformance/zones")
  @Title("Zoned form")
  @Zones({@Zone(name = "left", width = "64%"), @Zone(name = "right", width = "36%")})
  public static class ZonedForm {
    @Section(value = "Main", zone = "left")
    public String name = "Ada";

    @Section(value = "Side", zone = "right")
    public String notes = "Quiet";
  }

  /**
   * Zoned layout with full-width bands: a section with no zone is a band stacked in declaration
   * order, and the run of zoned sections between the bands collapses into one row of columns.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/zones-band")
  @Title("Zoned form with bands")
  @Zones({@Zone(name = "left", width = "62%"), @Zone(name = "right")})
  public static class ZonedBandForm {
    @Section("Contact")
    public String name = "Ada";

    @Section(value = "Account", zone = "left")
    public String account = "ACC-1";

    @Section(value = "Customer", zone = "right")
    public String customer = "Lovelace";

    @Section("Notes")
    public String notes = "Quiet";
  }

  /**
   * Money intent on the wire: an editable money field keeps the numeric dataType and carries the
   * intent as the stereotype; a plain-text money field keeps the dense plainText stereotype and the
   * intent moves to dataType money.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/money-field")
  @Title("Money field")
  public static class MoneyField {
    @Stereotype(FieldStereotype.money)
    public BigDecimal price = new BigDecimal("1250.5");

    @PlainText
    @Stereotype(FieldStereotype.money)
    public BigDecimal total = new BigDecimal("99.5");
  }

  /** A page-level themed banner: @Banner on a method, the String return as description. */
  @SuppressWarnings("unused")
  @UI("/conformance/banner")
  @Title("Banner page")
  public static class BannerPage {
    public String name = "Ada";

    @Banner(theme = BannerTheme.INFO, title = "Heads up")
    public String info() {
      return "Something to note";
    }
  }

  /** A floating action button: a {@code @Fab} method becomes an entry in the page's fabs. */
  @SuppressWarnings("unused")
  @UI("/conformance/fab")
  @Title("Fab page")
  public static class FabPage {
    public String name = "Ada";

    // NOTE: the label attribute is ignored on this path — the wire label comes from the
    // capitalised method name (or @Label), so the method is named to yield "Add".
    @Fab(icon = "vaadin:plus", label = "Add")
    public void add() {}
  }

  /** Section decorations: property-list rows, a separator above a field, a sized text. */
  @SuppressWarnings("unused")
  @UI("/conformance/separator-text")
  @Title("Guest file")
  public static class SeparatorText {
    @Section(value = "Documento", propertyList = true)
    public String documento = "12345678X";

    public String nombre = "María";

    @Section("Contacto")
    public String telefono = "+34 600 000 000";

    @SeparatorBefore public String email = "maria@example.com";

    @Text(size = TextSize.xl)
    public String titular = "Bienvenida";
  }

  /** Client-side rules: @Disabled and @Hidden(expr) travel as SetDataValue rules. */
  @SuppressWarnings("unused")
  @UI("/conformance/client-rules")
  @Title("Client rules")
  public static class ClientRules {
    // Declared before the @Hidden field on purpose: Java emits all disabled rules before the
    // hidden ones, the ports emit per field in declaration order — this order makes them agree.
    @Disabled public String code = "X-1";

    public boolean special = false;

    @Hidden("!state.special")
    public String nickname = "";
  }

  /**
   * The {@code @StaticView} promise: the full response — structure and data — is a
   * session-cacheable constant, and the wire component must say so ({@code staticView=true}).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/static-view")
  @Title("About")
  @StaticView
  public static class StaticAbout {
    public String heading = "This page never changes";
  }

  /**
   * Small-enum inference: under {@code @AutoLayout} an enum with <= 4 constants renders as radio
   * buttons (stereotype "radio"), not a dropdown — with its options on the wire.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/small-enum-radio")
  @Title("Small enum radio")
  @AutoLayout
  public static class SmallEnumRadio {
    public Size size = Size.MEDIUM;

    public enum Size {
      SMALL,
      MEDIUM,
      LARGE
    }
  }

  /** The Dashboard archetype: MetricCards group into a Scoreboard band, @Panel tiles the grid. */
  @SuppressWarnings("unused")
  @UI("/conformance/dashboard")
  @Title("Ops dashboard")
  public static class DashboardPage extends Dashboard {
    public MetricCard revenue =
        MetricCard.builder()
            .title("Revenue")
            .value("1.2")
            .unit("M€")
            .trend(MetricTrend.up)
            .trendLabel("+8%")
            .build();

    public MetricCard occupancy = MetricCard.builder().title("Occupancy").value("87%").build();

    /** Better when it falls: the trend swaps its color ({@code lowerIsBetter}). */
    public MetricCard overdue =
        MetricCard.builder()
            .title("Overdue")
            .value("12")
            .trend(MetricTrend.down)
            .lowerIsBetter(true)
            .build();

    @Panel(title = "Notes", subtitle = "Today")
    public io.mateu.uidl.data.Text notes = new io.mateu.uidl.data.Text("All systems nominal");
  }

  /**
   * The CollectionDetail archetype over a FLAT dataset: the collection is the one listing (wire
   * Crud, id "collection") in its list layout, its rows in the fragment's data — title, caption and
   * the badges joined — next to the empty detail.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/collection-detail")
  @Title("Hotels")
  public static class HotelCollection
      extends io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail<
          HotelCollection.Hotel> {

    public record Hotel(String id, String name, String city, int rooms) {}

    static final List<Hotel> HOTELS =
        List.of(
            new Hotel("h1", "Mirador Palace", "Palma", 350),
            new Hotel("h2", "Mirador Plaza", "Madrid", 500),
            new Hotel("h3", "Mirador Playa", "Cancún", 420));

    @Override
    protected List<Hotel> rows(String searchText, io.mateu.uidl.interfaces.HttpRequest rq) {
      return HOTELS;
    }

    @Override
    protected String idOf(Hotel row) {
      return row.id();
    }

    @Override
    protected String titleOf(Hotel row) {
      return row.name();
    }

    @Override
    protected String captionOf(Hotel row) {
      return row.city();
    }

    @Override
    protected List<io.mateu.uidl.data.Chip> badgesOf(Hotel row) {
      return List.of(new io.mateu.uidl.data.Chip(row.rooms() + " rooms", "normal"));
    }

    @Override
    protected io.mateu.uidl.fluent.Component detail(
        Hotel row, io.mateu.uidl.interfaces.HttpRequest rq) {
      return new io.mateu.uidl.data.Text(row.name());
    }
  }

  /**
   * The CollectionDetail archetype over a HIERARCHY: the same listing in its tree layout, each row
   * carrying its children; group nodes are not viewable; a caption on a nested node alone still
   * adds the caption column.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/collection-detail-tree")
  @Title("Catalogue")
  public static class CatalogueTree
      extends io.mateu.core.infra.declarative.orchestrators.collectiondetail.CollectionDetail<
          CatalogueTree.Node> {

    public record Node(String id, String name, String note, List<Node> children) {
      Node(String id, String name) {
        this(id, name, null, List.of());
      }
    }

    static final List<Node> CATALOGUE =
        List.of(
            new Node(
                "rooms",
                "Rooms",
                null,
                List.of(
                    new Node("double", "Double room"),
                    new Node(
                        "suites",
                        "Suites",
                        null,
                        List.of(
                            new Node("junior", "Junior suite"),
                            new Node("royal", "Royal suite", "Sea view", List.of()))))),
            new Node("spa", "Spa", null, List.of(new Node("massage", "Massage"))));

    @Override
    protected List<Node> rows(String searchText, io.mateu.uidl.interfaces.HttpRequest rq) {
      return CATALOGUE;
    }

    @Override
    protected List<Node> childrenOf(Node node) {
      return node.children();
    }

    @Override
    protected boolean selectable(Node node) {
      return node.children().isEmpty();
    }

    @Override
    protected String idOf(Node node) {
      return node.id();
    }

    @Override
    protected String titleOf(Node node) {
      return node.name();
    }

    @Override
    protected String captionOf(Node node) {
      return node.note();
    }

    @Override
    protected io.mateu.uidl.fluent.Component detail(
        Node node, io.mateu.uidl.interfaces.HttpRequest rq) {
      return new io.mateu.uidl.data.Text(node.name());
    }
  }

  /**
   * A card menu authored in code: a group that opens as a panel of CARDS (display "cards"), each
   * entry a card with its description, its own entries the card's actions.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/card-menu")
  @Title("Card menu")
  public static class CardMenuApp implements AppSupplier {

    @Override
    public AppShell getApp(HttpRequest httpRequest) {
      var reservations =
          new RouteLink(
              "/b/r",
              "/b/r",
              "Reservations",
              null,
              false,
              null,
              null,
              false,
              false,
              null,
              null,
              null,
              "Search and modify reservations",
              null,
              false);
      return AppShell.builder()
          .title("Card menu")
          .homeRoute("/plain")
          .variant(AppVariant.HAMBURGER_MENU)
          .menu(
              List.of(
                  new Menu(
                      "/b",
                      "Bookings",
                      List.of(reservations),
                      false,
                      null,
                      null,
                      false,
                      false,
                      null,
                      null,
                      false,
                      io.mateu.uidl.data.MenuPresentation.cards()),
                  new RouteLink("/plain", "Plain")))
          .build();
    }
  }

  /**
   * The app-level shell extras as flags on the app metadata: the command center (an always-present
   * palette FAB), the notification bell (an app implementing NotificationsSupplier) and the global
   * entity search (GlobalSearchSupplier).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/app-extras")
  @Title("Extras app")
  @io.mateu.uidl.annotations.App(commandCenter = true)
  public static class ExtrasApp
      implements io.mateu.uidl.interfaces.NotificationsSupplier,
          io.mateu.uidl.interfaces.GlobalSearchSupplier {

    @io.mateu.uidl.annotations.Menu public String home = "/home";

    @Override
    public List<io.mateu.uidl.data.AppNotification> notifications(HttpRequest httpRequest) {
      return List.of();
    }

    @Override
    public void markNotificationsRead(List<String> ids, HttpRequest httpRequest) {}

    @Override
    public List<io.mateu.uidl.data.GlobalSearchResult> globalSearch(
        String searchText, HttpRequest httpRequest) {
      return List.of();
    }
  }

  /** An app whose shell and its whole menu are composed IN CODE via {@link AppSupplier}. */
  @SuppressWarnings("unused")
  @UI("/conformance/app-in-code")
  @Title("App in code")
  public static class AppInCode implements AppSupplier {

    @Override
    public AppShell getApp(HttpRequest httpRequest) {
      return AppShell.builder()
          .title("App in code")
          .homeRoute("/a")
          .variant(AppVariant.HAMBURGER_MENU)
          .menu(
              List.of(
                  new RouteLink("/a", "A"),
                  new Menu("/g", "G", List.of(new RouteLink("/g/x", "X")))))
          .build();
    }
  }

  /**
   * An app shell composed IN CODE with every presentation and header member a code shell can carry
   * (the twin of a YAML {@code type: AppShell}): chrome, switches, header extras, widgets, the AI
   * chat and an explicit home (base url, server-side type, uri prefix, consumed route).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/app-in-code-full")
  @Title("Full app in code")
  public static class AppInCodeFull implements AppSupplier {

    @Override
    public AppShell getApp(HttpRequest httpRequest) {
      return AppShell.builder()
          .title("Full app in code")
          .subtitle("Every member")
          .homeRoute("/a")
          .homeBaseUrl("https://orders.example.com")
          .homeServerSideType("com.example.OrdersHome")
          .homeUriPrefix("/orders")
          .homeConsumedRoute("/orders")
          .variant(AppVariant.MENU_ON_LEFT)
          .layout(io.mateu.uidl.fluent.AppLayout.SPLIT)
          .favicon("/favicon.png")
          .logo("/logo.png")
          .drawerClosed(true)
          .style("background: white")
          .cssClasses("branded")
          .accentColor("#00796b")
          .themeToggle(true)
          .commandCenter(true)
          .accessKeys(true)
          .mobileQr(true)
          .liveUpdates(true)
          .idleTimeoutMinutes(15)
          .idleWarningSeconds(30)
          .idleSignOutUrl("/bye")
          .shortcut(io.mateu.uidl.data.AppShortcutEntry.route("f9", "/a", "Go to A"))
          .headerValue(
              new io.mateu.uidl.data.HeaderValue("businessDate", "Business date", "2026-12-06"))
          .contextSelector(
              new io.mateu.uidl.data.AppContextSelector(
                  "hotel",
                  "Hotel",
                  List.of(new Option("h1", "Hotel One"), new Option("h2", "Hotel Two")),
                  null))
          .headerAction(new AppHeaderAction("refresh", "Refresh", "vaadin:refresh"))
          .ai(new io.mateu.uidl.data.AppAiChat("/ai/sse", null, null, "Follow", "Following", null))
          .widget(new io.mateu.uidl.data.Text("Hello widget"))
          .menu(List.of(new RouteLink("/a", "A"), new RouteLink("/b", "B")))
          .build();
    }
  }

  /**
   * An {@code @App} class's header widgets ({@code @Widget} fields) and its presentation from class
   * declarations: logo, favicon, a closed drawer, the shell's style and CSS classes.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/app-widgets")
  @Title("Widgets app")
  @io.mateu.uidl.annotations.Logo("/logo.png")
  @io.mateu.uidl.annotations.FavIcon("/favicon.png")
  @io.mateu.uidl.annotations.DrawerClosed
  @io.mateu.uidl.annotations.Style("background: white")
  @io.mateu.uidl.annotations.CssClasses("branded")
  public static class WidgetsApp {
    @io.mateu.uidl.annotations.Menu public String home = "/home";

    @io.mateu.uidl.annotations.Widget
    public io.mateu.uidl.data.Text greeting = new io.mateu.uidl.data.Text("Hello widget");
  }

  /** An app whose header widgets are computed per request ({@code WidgetSupplier}). */
  @SuppressWarnings("unused")
  @UI("/conformance/app-widget-supplier")
  @Title("Supplied widgets app")
  public static class WidgetSupplierApp implements io.mateu.uidl.interfaces.WidgetSupplier {
    @io.mateu.uidl.annotations.Menu public String home = "/home";

    @Override
    public List<Component> widgets(HttpRequest httpRequest) {
      return List.of(
          new io.mateu.uidl.data.Text("First widget"),
          new io.mateu.uidl.data.Text("Second widget"));
    }
  }

  /** A page that names the browser tab's icon ({@code @FavIcon} → {@code PageDto.favicon}). */
  @SuppressWarnings("unused")
  @UI("/conformance/page-favicon")
  @Title("Page with its own icon")
  @io.mateu.uidl.annotations.FavIcon("/page-icon.png")
  public static class PageFavicon {
    public String name = "Ada";
  }

  /**
   * Bean-validation constraints on the wire: {@code @NotEmpty}/{@code @NotNull} set the field's
   * {@code required} flag, and all four constraints also travel as component-level {@code
   * validations} entries carrying the client-side condition and message.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/validation")
  @Title("Validated form")
  public static class ValidatedForm {
    @NotEmpty public String name = "Ada";

    @NotNull public String email = "ada@example.com";

    @Min(18)
    @Max(99)
    public int age = 36;
  }

  /**
   * Text constraints on the wire: {@code @Size} (min and/or max, each bound its own entry, an open
   * max printed as Integer.MAX_VALUE in the message) and {@code @Pattern} (the regexp verbatim
   * inside a JS literal), default and custom messages, after a required check — and a
   * {@code @Hidden("expression")} field whose constraint is relaxed while it is hidden.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/validation-text")
  @Title("Validated text")
  public static class ValidatedTextForm {
    @NotEmpty
    @Size(min = 3, max = 8)
    @Pattern(regexp = "^[A-Z]+$")
    public String code = "ABC";

    @Size(min = 2)
    public String nickname = "";

    @Size(max = 140)
    public String bio = "";

    @Size(max = 10, message = "Too long")
    public String tag = "";

    @Pattern(regexp = "^[0-9]{5}$", message = "Five digits")
    @Hidden("state['code'] === ''")
    public String zip = "";
  }

  /**
   * Constraints on fields the user cannot type into: a {@code @ReadOnly} and a {@code @PlainText}
   * field next to an editable one.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/validation-locked")
  @Title("Locked fields")
  public static class LockedFieldsForm {
    @NotEmpty public String name = "Ada";

    @NotEmpty @io.mateu.uidl.annotations.ReadOnly public String code = "A-1";

    @Size(min = 3)
    @io.mateu.uidl.annotations.PlainText
    public String caption = "Hello";
  }

  /**
   * Constraints on a field locked by permission: a {@code @ReadOnlyUnless(roles = "manager")}
   * field, for an anonymous caller, and a class-level one locking the rest of the view.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/validation-unless")
  @Title("Locked by permission")
  public static class LockedByPermissionForm {
    @NotEmpty public String name = "Ada";

    @NotEmpty
    @io.mateu.uidl.annotations.ReadOnlyUnless(roles = "manager")
    public String notes = "n/a";
  }

  /** Constraints on a class-level {@code @ReadOnly} view. */
  @SuppressWarnings("unused")
  @UI("/conformance/validation-read-only-view")
  @Title("Read-only view")
  @io.mateu.uidl.annotations.ReadOnly
  public static class ReadOnlyValidatedView {
    @NotEmpty public String name = "Ada";

    @Size(min = 3)
    public String code = "ABC";
  }

  /** The stereotype vocabulary: slider/stars on ints, password/textarea on strings. */
  @SuppressWarnings("unused")
  @UI("/conformance/stereotypes")
  @Title("Stereotypes")
  public static class Stereotypes {
    @Stereotype(FieldStereotype.slider)
    public int volume = 50;

    @Stereotype(FieldStereotype.stars)
    public int rating = 4;

    @Stereotype(FieldStereotype.password)
    public String secret = "hunter2";

    @Stereotype(FieldStereotype.textarea)
    public String notes = "Some longer text";
  }

  /**
   * {@code @Multiline} on an editable string: the multiline flag AND the textarea stereotype (a
   * renderer that drew it as a one-line text field dropped the line breaks).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/multiline-field")
  @Title("Multiline field")
  public static class MultilineFieldForm {
    public String name = "Ada";

    @io.mateu.uidl.annotations.Multiline public String notes = "line 1\nline 2";
  }

  /**
   * A remote reference field: {@code @Lookup} renders a combobox whose options come from the
   * field's {@code search-<fieldId>} action (stereotype combobox + remoteCoordinates on the wire);
   * the pre-set value's display label rides in the fragment data as {@code <fieldId>-label},
   * resolved through the view's own {@link LookupLabelSupplier}.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/lookup")
  @Title("Lookup")
  public static class LookupForm implements LookupLabelSupplier {
    @Lookup public String supplier = "a2";

    @Override
    public String label(String fieldName, Object id, HttpRequest httpRequest) {
      return "a2".equals(id) ? "Acme" : null;
    }
  }

  /**
   * A @TreeSelect field: stereotype treeSelect, the leavesOnly flag as treeLeavesOnly, and a
   * hierarchical option set — the options carry their CHILDREN on the wire.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/tree-select")
  @Title("Tree select")
  public static class TreeSelectForm implements OptionsSupplier {

    @TreeSelect(leavesOnly = true)
    public String zone = "";

    @Override
    public List<Option> options(String fieldName, HttpRequest httpRequest) {
      return List.of(
          new Option(
              "es", "Spain", List.of(new Option("mca", "Mallorca"), new Option("men", "Menorca"))),
          new Option("pt", "Portugal"));
    }
  }

  /**
   * The fluent Notice: a compact themed inline banner (text + theme tint + right-aligned action +
   * slim flag), composed as a component tree — the one shape all three servers share (the
   * declarative {@code @Notice} String-field marker is Java-only).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/notice")
  @Title("Notice")
  public static class NoticePage implements ComponentTreeSupplier {

    @Override
    public String style() {
      // no container styling: the ports' tree suppliers declare none, and the Java default
      // ("max-width:900px;margin: auto;") is a Java-only envelope member the case is not about
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return Notice.builder()
          .text("2 complaints pending")
          .theme("warning")
          .actionLabel("Review")
          .actionId("review")
          .slim(true)
          .build();
    }
  }

  /**
   * The generic fluent building blocks ported to .NET and Python in 3.0-alpha.426 (M-A5):
   * Breadcrumbs, Icon, Notification, Element, Tooltip, Details, SplitLayout and ConfirmDialog in
   * one component tree. Pins their member names and where their parts travel (Tooltip/Details wrap
   * components IN the metadata; SplitLayout and ConfirmDialog carry theirs as children).
   */
  /**
   * Button groups, fluent: a SPLIT button (a ButtonGroup with a primary — on the wire the primary
   * with {@code split} and the rest as children) and a dropdown (no action of its own), in a page
   * toolbar and in content. Fluent, not {@code @Toolbar(group)}: the JVM does not promise the order
   * of a class's methods, so a declared group's advertised actions could swap places between runs.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/button-groups")
  public static class ButtonGroupsPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return io.mateu.uidl.fluent.Form.builder()
          .title("Button groups")
          .toolbar(
              List.of(
                  io.mateu.uidl.data.ButtonGroup.split(
                      io.mateu.uidl.data.Button.builder()
                          .label("Publish")
                          .actionId("publish")
                          .buttonStyle(io.mateu.uidl.data.ButtonStyle.primary)
                          .build(),
                      new io.mateu.uidl.data.Button("Schedule", "schedule")),
                  io.mateu.uidl.data.ButtonGroup.of(
                      "More",
                      new io.mateu.uidl.data.Button("Print", "print"),
                      new io.mateu.uidl.data.Button("Duplicate", "duplicate"))))
          .content(
              List.of(
                  io.mateu.uidl.data.ButtonGroup.split(
                      new io.mateu.uidl.data.Button("Save", "save"),
                      new io.mateu.uidl.data.Button("Save as draft", "saveDraft")),
                  io.mateu.uidl.data.ButtonGroup.of(
                      "Export",
                      new io.mateu.uidl.data.Button("CSV", "exportCsv"),
                      new io.mateu.uidl.data.Button("PDF", "exportPdf"))))
          .build();
    }
  }

  /**
   * A master–detail record (design/backoffice-components.md §4): a DENSE read-only header (four
   * property cells per row, label above value) over a read-only grid of lines whose
   * {@code @Button(forGrid)} methods form its bulk bar — plain, one asking for confirmation, and a
   * menu with a ONE-row action. A bulk action is not validated and receives the grid's selected
   * rows.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/dense-header-bulk-bar")
  @Title("Order A-1001")
  public static class DenseHeaderOrder {
    @Section(value = "Order", dense = true)
    public String number = "A-1001";

    public String customer = "Northwind";
    public String status = "OPEN";
    public String currency = "EUR";
    public String warehouse = "Madrid";

    @io.mateu.uidl.annotations.Label("Sales rep")
    public String salesRep = "Ana";

    @Section("Lines")
    @io.mateu.uidl.annotations.ReadOnly
    public List<OrderLine> lines =
        new ArrayList<>(
            List.of(
                new OrderLine("L1", "Desk", 2),
                new OrderLine("L2", "Chair", 4),
                new OrderLine("L3", "Lamp", 1)));

    @io.mateu.uidl.annotations.Button(
        forGrid = "lines",
        order = 1,
        selection = io.mateu.uidl.annotations.ActionSelection.MANY)
    public Message confirmLines(List<OrderLine> picked) {
      return Message.success(
          "Confirmed " + String.join(", ", picked.stream().map(l -> l.sku).toList()));
    }

    @io.mateu.uidl.annotations.Button(
        forGrid = "lines",
        order = 2,
        selection = io.mateu.uidl.annotations.ActionSelection.MANY,
        confirm = "Cancel ${selectionCount} lines?")
    public Message cancelLines(List<OrderLine> picked) {
      return Message.success("Cancelled " + picked.size() + " lines");
    }

    @io.mateu.uidl.annotations.Button(
        forGrid = "lines",
        group = "More",
        order = 3,
        selection = io.mateu.uidl.annotations.ActionSelection.ONE)
    public Message splitLine(List<OrderLine> picked) {
      return Message.success("Split " + picked.get(0).sku);
    }

    @io.mateu.uidl.annotations.Button(forGrid = "lines", group = "More", order = 4)
    public Message duplicateLines(List<OrderLine> picked) {
      return Message.success("Duplicated " + picked.size() + " lines");
    }

    public static class OrderLine {
      public String sku = "";
      public String product = "";
      public int quantity = 0;

      public OrderLine() {}

      public OrderLine(String sku, String product, int quantity) {
        this.sku = sku;
        this.product = product;
        this.quantity = quantity;
      }
    }
  }

  /**
   * Hierarchical actions (design/backoffice-components.md §B): a group nesting a submenu, a named
   * section, a separator, enablement with a reason, visibility, confirmation and a split button
   * whose secondary item carries a section. Fluent, for the same ordering reason as {@link
   * ButtonGroupsPage}.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/action-tree")
  public static class ActionTreePage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return io.mateu.uidl.fluent.Form.builder()
          .title("Orders")
          .toolbar(
              List.of(
                  io.mateu.uidl.data.ButtonGroup.menu(
                      "Documents",
                      io.mateu.uidl.data.Button.builder()
                          .label("Invoice")
                          .actionId("invoice")
                          .enabledWhen("state.status == 'OPEN'")
                          .disabledReason("Only open orders can be invoiced")
                          .build(),
                      io.mateu.uidl.data.ButtonGroup.menu(
                          "Print",
                          new io.mateu.uidl.data.Button("Labels", "printLabels"),
                          new io.mateu.uidl.data.Button("Delivery note", "printNote")),
                      io.mateu.uidl.data.ActionSection.of(
                          "Export",
                          new io.mateu.uidl.data.Button("CSV", "exportCsv"),
                          io.mateu.uidl.data.Button.builder()
                              .label("PDF")
                              .actionId("exportPdf")
                              .confirm("Export ${state.code} as PDF?")
                              .build()),
                      new io.mateu.uidl.data.MenuSeparator(),
                      io.mateu.uidl.data.Button.builder()
                          .label("Archive")
                          .actionId("archive")
                          .visibleWhen("appState.role === 'admin'")
                          .build()),
                  io.mateu.uidl.data.Button.builder()
                      .label("Delete")
                      .actionId("delete")
                      .enabledWhen("selectionCount >= 1")
                      .disabledReason("Select at least one row")
                      .confirm("Delete ${selectionCount} rows?")
                      .build()))
          .content(
              List.of(
                  io.mateu.uidl.data.ButtonGroup.split(
                      new io.mateu.uidl.data.Button("Save", "save"),
                      io.mateu.uidl.data.Button.builder()
                          .label("Save and close")
                          .actionId("saveAndClose")
                          .section("Close")
                          .build())))
          .build();
    }

    public Message invoice() {
      return Message.success("invoice");
    }

    public Message printLabels() {
      return Message.success("printLabels");
    }

    public Message printNote() {
      return Message.success("printNote");
    }

    public Message exportCsv() {
      return Message.success("exportCsv");
    }

    public Message exportPdf() {
      return Message.success("exportPdf");
    }

    public Message archive() {
      return Message.success("archive");
    }

    public Message delete() {
      return Message.success("delete");
    }

    public Message save() {
      return Message.success("save");
    }

    public Message saveAndClose() {
      return Message.success("saveAndClose");
    }
  }

  @SuppressWarnings("unused")
  @UI("/conformance/generic-components")
  @Title("Components")
  public static class GenericComponentsPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return new io.mateu.uidl.data.VerticalLayout(
          new io.mateu.uidl.data.Breadcrumbs(
              "Order 42",
              List.of(
                  new io.mateu.uidl.data.Breadcrumb("Home", "/"),
                  new io.mateu.uidl.data.Breadcrumb("Orders", "/orders")),
              null,
              null),
          new io.mateu.uidl.data.Icon(io.mateu.uidl.interfaces.IconKey.PlusCircle, null, null),
          new io.mateu.uidl.data.Notification("Saved", "The order was saved", null, null),
          io.mateu.uidl.data.Element.builder()
              .name("order-chart")
              .attributes(java.util.Map.of("id", "chart", "kind", "bar"))
              .on(java.util.Map.of("click", "drill"))
              .content("loading")
              .build(),
          new io.mateu.uidl.data.Tooltip(
              "Total including taxes", new io.mateu.uidl.data.Text("1250 EUR"), null, null),
          io.mateu.uidl.data.Details.builder()
              .summary(new io.mateu.uidl.data.Text("More"))
              .content(new io.mateu.uidl.data.Text("Delivery notes"))
              .opened(true)
              .build(),
          io.mateu.uidl.data.SplitLayout.builder()
              .master(new io.mateu.uidl.data.Text("Master"))
              .detail(new io.mateu.uidl.data.Text("Detail"))
              .orientation(io.mateu.uidl.data.Orientation.vertical)
              .variant(io.mateu.uidl.data.SplitLayoutVariant.small)
              .build(),
          io.mateu.uidl.data.ConfirmDialog.builder()
              .header("Delete order?")
              .content(new io.mateu.uidl.data.Text("This cannot be undone"))
              .canCancel(true)
              .confirmText("Delete")
              .confirmActionId("deleteOrder")
              .cancelActionId("keepOrder")
              .build());
    }
  }

  public static class Profile {
    @NotEmpty public String name = "Ada";
    public String city = "London";
  }

  /**
   * An editable view: a read page with an Edit button that flips to the editor and back. Java's
   * first load is a mediator, so the cases pin its two content loads (view and edit).
   */
  @UI("/conformance/editable-view")
  @Title("Profile")
  public static class ProfileView
      extends io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView<Profile> {
    @Override
    public Profile load(HttpRequest httpRequest) {
      return new Profile();
    }

    @Override
    public void persist(Profile entity, HttpRequest httpRequest) {}
  }

  /** A CRUD whose record view page leads its toolbar with a method of the crud. */
  @UI("/conformance/view-toolbar-button")
  @Title("Products")
  public static class ProductsWithViewButton
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Product> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Product> store() {
      return productStore();
    }

    @io.mateu.uidl.annotations.ViewToolbarButton(confirmationRequired = true)
    public Message discontinue(Product product) {
      return Message.success("Discontinued");
    }
  }

  /**
   * A CRUD whose listing toolbar carries two BULK buttons: one dressed by {@code @Toolbar} (style,
   * colour, size, order) and confirmed with the {@code @Action} texts, one that needs no selection
   * — declared in the reverse of their {@code order}.
   */
  @UI("/conformance/bulk-actions")
  @Title("Products")
  public static class BulkProductsCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Product> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Product> store() {
      return productStore();
    }

    @io.mateu.uidl.annotations.ListToolbarButton(confirmationRequired = true)
    @io.mateu.uidl.annotations.Toolbar(
        buttonStyle = io.mateu.uidl.data.ButtonStyle.secondary,
        buttonColor = io.mateu.uidl.data.ButtonColor.error,
        buttonSize = io.mateu.uidl.data.ButtonSize.small,
        order = 10)
    @io.mateu.uidl.annotations.Action(
        confirmationTitle = "Discontinue products",
        confirmationMessage = "The selected products leave the catalogue.",
        confirmationText = "Discontinue them",
        confirmationDenialText = "Keep them")
    @io.mateu.uidl.annotations.Label("Discontinue")
    public Message discontinue(List<Product> selection) {
      return Message.success(selection.size() + " discontinued");
    }

    @io.mateu.uidl.annotations.ListToolbarButton(rowsSelectedRequired = false)
    @io.mateu.uidl.annotations.Toolbar(order = 1)
    @io.mateu.uidl.annotations.Label("Refresh prices")
    public Message refreshPrices() {
      return Message.success("Prices refreshed");
    }
  }

  /**
   * The {@code @Action} knobs the ports gained for 3.0 GA: a streamed background action, a
   * confirmation with its texts, a link, a client script and a custom event — each on the page's
   * {@code actions}.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/action-extras")
  @Title("Action extras")
  public static class ActionExtrasPage {
    public String name = "Ada";

    // ONE action carrying every knob: Java lists @Action methods in Class.getDeclaredMethods()
    // order, which the JVM does not specify (it changed between two runs), so a fixture with
    // several actions would pin an order no server controls
    @io.mateu.uidl.annotations.Action(
        sse = true,
        background = true,
        confirmationRequired = true,
        confirmationTitle = "Delete?",
        confirmationMessage = "It cannot be undone",
        confirmationText = "Delete",
        confirmationDenialText = "Keep",
        href = "https://mateu.io",
        js = "console.log('hi')",
        customEventName = "order-picked",
        busyLabel = "Working…")
    public Message act() {
      return Message.success("Done");
    }
  }

  /**
   * {@code @FoldoutDetail} on a read-only view: an overview (the sections it names, as property
   * lists) plus one foldout panel per remaining section with content; empty fields and the sections
   * they leave empty are left out; panel widths from {@code @Section(panelWidth)} or the content.
   */
  @SuppressWarnings("unused")
  @io.mateu.uidl.annotations.FoldoutDetail(
      overview = {"Booking", "Amounts"},
      folded = {"Tracking"})
  public static class FoldoutBooking {
    @Section("Booking")
    public String locator = "QN29HB";

    public String hotel = "MRU01";

    public String partner = "";

    @Section("Holder")
    public String holder = "Giulia Keller";

    public String phone = null;

    @Section("Payments")
    public String payment = " ";

    @Section("Amounts")
    public String total = "306.00 EUR";

    @Section("Stay")
    public String arrival = "2026-12-01";

    public String departure = "2026-12-05";

    public String room = "101";

    public String board = "BB";

    public String rate = "FLEX";

    @Section(value = "Tracking", panelWidth = io.mateu.uidl.annotations.PanelWidth.WIDE)
    public String version = "2";
  }

  /** The record of {@link FoldoutBooking} shown read-only: an editable view's view page. */
  @UI("/conformance/foldout-detail")
  @Title("Booking")
  public static class FoldoutDetailView
      extends io.mateu.core.infra.declarative.orchestrators.editableview.AutoEditableView<
          FoldoutBooking> {
    @Override
    public FoldoutBooking load(HttpRequest httpRequest) {
      return new FoldoutBooking();
    }

    @Override
    public void persist(FoldoutBooking entity, HttpRequest httpRequest) {}
  }

  /** An app shell's presentation knobs: a split content area, an accent, the Ask button's brand. */
  @SuppressWarnings("unused")
  @UI("/conformance/app-branding")
  @Title("Branded app")
  @io.mateu.uidl.annotations.App(
      layout = io.mateu.uidl.fluent.AppLayout.SPLIT,
      accentColor = "#00796b",
      askLabel = "Ask Mateu",
      askIcon = "vaadin:question",
      defaultColorScheme = io.mateu.uidl.fluent.ColorScheme.dark)
  public static class BrandedApp {
    @io.mateu.uidl.annotations.Menu public String home = "/home";
  }

  /**
   * A record master's way back up (the OCI-console style): {@code @App(backLink = PARENT)} draws a
   * single "← Records" link to the nearest route above that resolves to a screen — labelled with
   * that screen's title, resolved server-side — and no breadcrumb trail.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/app-back-link")
  @Title("Record")
  @io.mateu.uidl.annotations.App(backLink = io.mateu.uidl.annotations.BackLink.PARENT)
  public static class BackLinkApp {
    @io.mateu.uidl.annotations.Menu public String overview = "/overview";
  }

  /** A page that turns the automatic breadcrumb trail off (PageDto.noBreadcrumbs). */
  @SuppressWarnings("unused")
  @UI("/conformance/page-no-breadcrumbs")
  @Title("Welcome")
  @io.mateu.uidl.annotations.NoBreadcrumbs
  public static class PageNoBreadcrumbs {
    public String name;
  }

  /** A page that declares its own breadcrumb trail (PageDto.breadcrumbs). */
  @SuppressWarnings("unused")
  @UI("/conformance/page-breadcrumbs")
  @Title("Order 7")
  @io.mateu.uidl.annotations.Breadcrumbs({
    @io.mateu.uidl.annotations.Breadcrumb(label = "Home", url = "/"),
    @io.mateu.uidl.annotations.Breadcrumb(label = "Orders", url = "/orders")
  })
  public static class PageBreadcrumbs {
    public String name;
  }

  /**
   * A record master offering "← Parent" ({@code @App(backLink = PARENT)}), bound in code to {@code
   * /conformance/bl-chain/:customerId} with a child {@code orders} route: the pages under it carry
   * no breadcrumb trail of their own.
   */
  @SuppressWarnings("unused")
  @io.mateu.uidl.annotations.App(backLink = io.mateu.uidl.annotations.BackLink.PARENT)
  public static class BackLinkChainMaster {
    public String customerId;
  }

  /**
   * The master's {@code orders} tab: its page says noBreadcrumbs (the master's link replaces it).
   */
  @SuppressWarnings("unused")
  public static class BackLinkChainTab {
    public String note = "orders";
  }

  /**
   * The master's {@code delivery} tab: a plain nested object drawn as a sub-form in a card — its
   * page sits in the card's METADATA, and it says noBreadcrumbs too (every page mapped under the
   * back-link app does).
   */
  @SuppressWarnings("unused")
  public static class BackLinkChainDeliveryTab {
    public String note = "delivery";
    // not named like the tab: a page titled as its tab's label is deduped (RouteChains.dedupeTitle)
    public DeliveryInfo shipping = new DeliveryInfo();
  }

  /**
   * A master whose "← Parent" link is declared by its CODE shell ({@code AppSupplier}), with no
   * {@code @App(backLink)}: {@code RouteChains.insideBackLinkApp} reads the class's {@code @App}
   * only, so the pages under it keep their trail.
   */
  @SuppressWarnings("unused")
  public static class BackLinkShellMaster implements AppSupplier {
    public String customerId;

    @Override
    public AppShell getApp(HttpRequest httpRequest) {
      return AppShell.builder()
          .title("Back link shell master")
          .backLink(io.mateu.uidl.annotations.BackLink.PARENT)
          .build();
    }
  }

  /** The routes.yaml-equivalent chain of the back-link cases, authored in code. */
  public static class ConformanceRoutes implements io.mateu.uidl.interfaces.RouteEntrySupplier {
    @Override
    public List<io.mateu.uidl.data.RouteEntry> routes() {
      return List.of(
          new io.mateu.uidl.data.RouteEntry(
              "conformance/bl-chain/:customerId",
              null,
              BackLinkChainMaster.class.getName(),
              null,
              null,
              null,
              List.of(
                  io.mateu.uidl.data.RouteEntry.of("orders", BackLinkChainTab.class.getName()),
                  io.mateu.uidl.data.RouteEntry.of(
                      "delivery", BackLinkChainDeliveryTab.class.getName()))),
          new io.mateu.uidl.data.RouteEntry(
              "conformance/bl-shell/:customerId",
              null,
              BackLinkShellMaster.class.getName(),
              null,
              null,
              null,
              List.of(
                  io.mateu.uidl.data.RouteEntry.of("orders", BackLinkChainTab.class.getName()))));
    }
  }

  // ── Routed tabs: a record master whose registry children are its tabs (routed-tabs-*) ─────────

  /**
   * A record master: an {@code App(TABS)} with NO menu of its own, bound in code to {@code
   * /conformance/rt/customers/:customerId} — its registry children are its tabs, each a page with
   * its own URL.
   */
  @SuppressWarnings("unused")
  @io.mateu.uidl.annotations.App(io.mateu.uidl.fluent.AppVariant.TABS)
  @Title("Customer")
  public static class RtCustomerMaster {
    public String customerId;
  }

  /**
   * The master's {@code orders} tab: labelled by its {@code @Title}, which its page does not
   * repeat.
   */
  @SuppressWarnings("unused")
  @Title("Orders")
  public static class RtOrdersTab {
    public String customerId;
    public String note = "orders";
  }

  /** The master's {@code notes} tab: no {@code @Title}, so labelled by its route segment. */
  @SuppressWarnings("unused")
  public static class RtNotesTab {
    public String customerId;
    public String text = "notes";
  }

  /** A master naming its default tab ({@code defaultChild: notes}). */
  @SuppressWarnings("unused")
  @io.mateu.uidl.annotations.App(io.mateu.uidl.fluent.AppVariant.TABS)
  @Title("Supplier")
  public static class RtSupplierMaster {
    public String supplierId;
  }

  /**
   * In-page tabs that are URLs ({@code @Tab(key)}): {@code /conformance/rt/vcn/7/gateways} opens
   * Gateways; a tab whose flag is off ({@code show}) is not offered.
   */
  @SuppressWarnings("unused")
  @Title("Network")
  public static class RtVcnPage {
    public String id;

    @Tab(value = "Subnets", key = "subnets")
    public String subnetsNote = "subnets";

    @Tab(value = "Gateways", key = "gateways")
    public String gatewaysNote = "gateways";

    @Tab(value = "Simulator", key = "simulator", show = "simulator")
    public String simulatorNote = "simulator";
  }

  /**
   * Deep nesting (nested-tab-keys, nested-form-action-deep): a record whose tab holds sub-tabs
   * whose level has its own action bar and a grid. {@code
   * /conformance/nested/hotel/42/conditions/prices} opens Conditions AND Prices; the level's action
   * runs on it with its own grid's selection.
   */
  @SuppressWarnings("unused")
  @Title("Hotel")
  public static class NtHotel {
    public String id;

    @Tab(value = "General", key = "general")
    public String name = "Hotel 42";

    @Tab(value = "Conditions", key = "conditions")
    public NtConditions conditions = new NtConditions();
  }

  @SuppressWarnings("unused")
  public static class NtConditions {
    @Tab(value = "Prices", key = "prices")
    public NtPrices prices = new NtPrices();

    @Tab(value = "Offers", key = "offers")
    public String offers = "none";
  }

  @SuppressWarnings("unused")
  public static class NtPrices {
    public String season = "High";

    @io.mateu.uidl.annotations.Stereotype(io.mateu.uidl.data.FieldStereotype.grid)
    public List<NtRate> rates = new java.util.ArrayList<>(List.of(new NtRate("BAR", 120)));

    @io.mateu.uidl.annotations.Toolbar
    public io.mateu.uidl.data.Message applyRate(io.mateu.uidl.interfaces.HttpRequest rq) {
      var picked = rq.getSelectedRows("rates", NtRate.class).stream().map(r -> r.code).toList();
      return new io.mateu.uidl.data.Message("Applied " + picked + " in " + season);
    }
  }

  @SuppressWarnings("unused")
  public static class NtRate {
    public String code;
    public int price;

    public NtRate() {}

    NtRate(String code, int price) {
      this.code = code;
      this.price = price;
    }
  }

  /**
   * Wave 1 record editing (lazy-tab, bound-dialog): a record whose Allotment tab is built on open
   * (its level an island loaded when shown, part of the host's save) and whose Prices level opens a
   * dialog BOUND to its own state (Apply writes it back into the host's).
   */
  @SuppressWarnings("unused")
  @Title("Hotel")
  public static class W1Hotel {
    public String id;

    @Tab(value = "Prices", key = "prices")
    public W1Prices prices = new W1Prices();

    @Tab(value = "Allotment", key = "allotment", load = Tab.Load.ON_OPEN)
    public W1Allotment allotment = new W1Allotment();
  }

  @SuppressWarnings("unused")
  public static class W1Prices {
    public String season = "High";

    public W1RoomRates roomRates = new W1RoomRates();

    @io.mateu.uidl.annotations.Toolbar
    public io.mateu.uidl.data.Dialog editRates() {
      return io.mateu.uidl.data.Dialog.builder()
          .headerTitle("Edit rates")
          .bind("roomRates")
          .content(new io.mateu.uidl.data.ModelViewComponent(roomRates))
          .build();
    }
  }

  @SuppressWarnings("unused")
  public static class W1RoomRates {
    public int doubleRoom = 120;
    public int singleRoom = 90;
  }

  @SuppressWarnings("unused")
  public static class W1Allotment {
    public int released = 0;
  }

  /** The plain CRUD whose record page is its edit form (record-edit-in-place). */
  @UI("/conformance/crud-in-place")
  @Title("Products")
  @io.mateu.uidl.annotations.RecordPage(editInPlace = true)
  public static class InPlaceProductsCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Product> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Product> store() {
      return productStore();
    }
  }

  /** A master whose tab is a CRUD of the customer's orders (routed-tabs-crud-*). */
  @SuppressWarnings("unused")
  @io.mateu.uidl.annotations.App(io.mateu.uidl.fluent.AppVariant.TABS)
  @Title("Account")
  public static class RtAccountMaster {
    public String customerId;
  }

  /** An order of one customer: its {@code customerId} is the master's path parameter. */
  @SuppressWarnings("unused")
  public static class RtOrder implements io.mateu.uidl.interfaces.Identifiable {
    public String id;
    public String customerId;
    public String status;

    public RtOrder() {}

    RtOrder(String id, String customerId, String status) {
      this.id = id;
      this.customerId = customerId;
      this.status = status;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return id == null ? "New order" : "Order " + id;
    }
  }

  static final List<RtOrder> RT_ORDERS =
      List.of(
          new RtOrder("7-1", "7", "OPEN"),
          new RtOrder("7-2", "7", "SHIPPED"),
          new RtOrder("8-1", "8", "OPEN"));

  /**
   * The master's tab: the orders of ONE customer, the one the route names — its {@code customerId}
   * comes from the chain's path parameter, its listing filter of that name is read-only (the route
   * fixes it) and a new order starts with it filled in.
   */
  @Title("Orders")
  public static class RtAccountOrders
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<RtOrder> {
    public String customerId;

    @Override
    public io.mateu.uidl.interfaces.CrudStore<RtOrder> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        @Override
        public java.util.Optional<RtOrder> findById(String id) {
          return RT_ORDERS.stream().filter(o -> o.id.equals(id)).findFirst();
        }

        @Override
        public String save(RtOrder entity) {
          return entity.id;
        }

        @Override
        public List<RtOrder> findAll() {
          return RT_ORDERS.stream()
              .filter(o -> customerId == null || o.customerId.equals(customerId))
              .toList();
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  // ── @Subresource: a record's sub-listings stacked in its tabs (subresource-*) ─────────────────

  /** A network item: its {@code vcnId} is the parent the listing is scoped to. */
  @SuppressWarnings("unused")
  public static class RtNetItem implements io.mateu.uidl.interfaces.Identifiable {
    public String id;
    public String vcnId;

    public RtNetItem() {}

    RtNetItem(String id, String vcnId) {
      this.id = id;
      this.vcnId = vcnId;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return id == null ? "New item" : id;
    }
  }

  /** The listings of one VCN: the one its {@code vcnId} names. */
  public abstract static class RtItemsOfVcn
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<RtNetItem> {
    public String vcnId;

    public abstract List<RtNetItem> all();

    @Override
    public io.mateu.uidl.interfaces.CrudStore<RtNetItem> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        @Override
        public java.util.Optional<RtNetItem> findById(String id) {
          return all().stream().filter(i -> i.id.equals(id)).findFirst();
        }

        @Override
        public String save(RtNetItem entity) {
          return entity.id;
        }

        @Override
        public List<RtNetItem> findAll() {
          return all().stream().filter(i -> i.vcnId.equals(vcnId)).toList();
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  @Title("Internet gateways")
  public static class RtInternetGateways extends RtItemsOfVcn {
    @Override
    public List<RtNetItem> all() {
      return List.of(new RtNetItem("ig1", "7"));
    }
  }

  @Title("NAT gateways")
  public static class RtNatGateways extends RtItemsOfVcn {
    @Override
    public List<RtNetItem> all() {
      return List.of(new RtNetItem("nat1", "7"), new RtNetItem("nat2", "8"));
    }
  }

  @Title("Subnets")
  public static class RtSubnets extends RtItemsOfVcn {
    @Override
    public List<RtNetItem> all() {
      return List.of(
          new RtNetItem("s1", "7"),
          new RtNetItem("s2", "7"),
          new RtNetItem("s3", "7"),
          new RtNetItem("s4", "8"));
    }
  }

  /**
   * A VCN's detail: Details, then Gateways (two listings stacked in their {@code order}, lazy, with
   * a help line) and Subnets (eager: its row count on the tab, alone in its tab so untitled).
   */
  @SuppressWarnings("unused")
  @Title("VCN")
  public static class RtVcnDetail {
    @io.mateu.uidl.annotations.ReadOnly public String id;

    @Tab(value = "Details", key = "details")
    public String cidr = "10.0.0.0/16";

    @io.mateu.uidl.annotations.Subresource(tab = "gateways", order = 2, context = "vcnId=id")
    public RtNatGateways nat;

    @io.mateu.uidl.annotations.Subresource(
        tab = "gateways",
        order = 1,
        help = "Gateways to the internet",
        context = "vcnId=id")
    public RtInternetGateways internet;

    @io.mateu.uidl.annotations.Subresource(
        tab = "subnets",
        load = io.mateu.uidl.annotations.Subresource.Load.EAGER,
        context = "vcnId=id")
    public RtSubnets subnets;
  }

  /** Nothing editable but a sub-resource: it is still a form, and renders its island. */
  @SuppressWarnings("unused")
  @Title("Only subnets")
  public static class RtOnlySubnets {
    @io.mateu.uidl.annotations.ReadOnly public String id;

    @io.mateu.uidl.annotations.Subresource public RtSubnets subnets;
  }

  /** The trap: an @Inline orchestrator with no route of its own fails where the cause is. */
  @SuppressWarnings("unused")
  @Title("Trap")
  public static class RtInlineTrap {
    public String name;

    @io.mateu.uidl.annotations.Inline public RtNatGateways nat;
  }

  /** The routed-tabs chains, authored in code (the routes.yaml {@code children:} twin). */
  public static class RoutedTabsRoutes implements io.mateu.uidl.interfaces.RouteEntrySupplier {
    @Override
    public List<io.mateu.uidl.data.RouteEntry> routes() {
      return List.of(
          new io.mateu.uidl.data.RouteEntry(
              "conformance/rt/customers/:customerId",
              null,
              RtCustomerMaster.class.getName(),
              null,
              null,
              null,
              List.of(
                  io.mateu.uidl.data.RouteEntry.of("orders", RtOrdersTab.class.getName()),
                  io.mateu.uidl.data.RouteEntry.of("notes", RtNotesTab.class.getName()),
                  new io.mateu.uidl.data.RouteEntry(
                      "audit",
                      null,
                      RtNotesTab.class.getName(),
                      null,
                      null,
                      null,
                      null,
                      null,
                      null,
                      null,
                      null,
                      null,
                      "audit"))),
          new io.mateu.uidl.data.RouteEntry(
              "conformance/rt/suppliers/:supplierId",
              null,
              RtSupplierMaster.class.getName(),
              null,
              null,
              null,
              List.of(
                  io.mateu.uidl.data.RouteEntry.of("orders", RtOrdersTab.class.getName()),
                  io.mateu.uidl.data.RouteEntry.of("notes", RtNotesTab.class.getName())),
              null,
              null,
              null,
              null,
              "notes"),
          io.mateu.uidl.data.RouteEntry.of("conformance/rt/vcn/:id", RtVcnPage.class.getName()),
          io.mateu.uidl.data.RouteEntry.of("conformance/nested/hotel/:id", NtHotel.class.getName()),
          io.mateu.uidl.data.RouteEntry.of("conformance/w1/hotel/:id", W1Hotel.class.getName()),
          new io.mateu.uidl.data.RouteEntry(
              "conformance/rt/accounts/:customerId",
              null,
              RtAccountMaster.class.getName(),
              null,
              null,
              null,
              List.of(io.mateu.uidl.data.RouteEntry.of("orders", RtAccountOrders.class.getName()))),
          io.mateu.uidl.data.RouteEntry.of("conformance/rt/net/:id", RtVcnDetail.class.getName()),
          io.mateu.uidl.data.RouteEntry.of(
              "conformance/rt/only/:id", RtOnlySubnets.class.getName()),
          io.mateu.uidl.data.RouteEntry.of("conformance/rt/trap", RtInlineTrap.class.getName()));
    }
  }

  /** The deployment's flags: {@code audit} and {@code simulator} are off, the rest unknown (on). */
  public static class ConformanceFlags implements io.mateu.uidl.interfaces.FeatureFlags {
    @Override
    public Boolean isEnabled(String flag, HttpRequest httpRequest) {
      return "audit".equals(flag) || "simulator".equals(flag) ? Boolean.FALSE : null;
    }
  }

  /** The screen above the back-link app: its title labels the app's "← Parent" link. */
  @SuppressWarnings("unused")
  @UI("/conformance")
  @Title("Records")
  public static class BackLinkParent {
    public String name;
  }

  /**
   * Section options: the first section pinned while the page scrolls, the second forced to one
   * column (the form infers two from its eight fields) with a style on its content.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/section-options")
  @Title("Section options")
  public static class SectionOptionsForm {
    @io.mateu.uidl.annotations.Section(value = "Guests", sticky = true)
    public String lead;

    public String second;
    public String third;
    public String fourth;

    @io.mateu.uidl.annotations.Section(value = "Notes", columns = 1, style = "gap: 0;")
    public String first;

    public String other;
    public String more;
    public String last;
  }

  public record Employee(
      String id,
      @io.mateu.uidl.annotations.MainFilter String name,
      @io.mateu.uidl.annotations.HiddenInList String notes,
      @io.mateu.uidl.annotations.HiddenInView String salaryBand,
      @io.mateu.uidl.annotations.HiddenInEditor String createdBy,
      @io.mateu.uidl.annotations.HiddenInCreate String code)
      implements io.mateu.uidl.interfaces.Identifiable {
    @Override
    public String toString() {
      return name != null && !name.isBlank() ? name : "New employee";
    }
  }

  static final List<Employee> EMPLOYEES =
      List.of(
          new Employee("E-1", "Ada", "Likes tea", "B2", "admin", "ADA"),
          new Employee("E-2", "Grace", "Navy", "B3", "admin", "GRC"));

  /**
   * A crud whose entity hides fields per surface ({@code @HiddenInList/View/Editor/Create}) and
   * names its main filter: the listing, and the edit and new forms.
   */
  @UI("/conformance/crud-hidden-in")
  @Title("Employees")
  public static class EmployeesCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Employee> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Employee> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        @Override
        public java.util.Optional<Employee> findById(String id) {
          return EMPLOYEES.stream().filter(e -> e.id().equals(id)).findFirst();
        }

        @Override
        public String save(Employee entity) {
          return entity.id();
        }

        @Override
        public List<Employee> findAll() {
          return EMPLOYEES;
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  public record Seat(
      String id,
      String name,
      @io.mateu.uidl.annotations.HiddenInCreate @Min(100) @Max(999) Integer code,
      @io.mateu.uidl.annotations.HiddenInEditor @Min(1) @Max(9) Integer quota)
      implements io.mateu.uidl.interfaces.Identifiable {
    @Override
    public String toString() {
      return name != null && !name.isBlank() ? name : "New seat";
    }
  }

  static final List<Seat> SEATS = List.of(new Seat("S-1", "Front", 101, 2));

  /**
   * A crud whose hidden-in fields carry constraints: a form that does not render a field sends no
   * validation for it (and the server does not check it there) — {@code @HiddenInCreate code}'s
   * bounds are on the edit form only, {@code @HiddenInEditor quota}'s bounds on the create form
   * only.
   */
  @UI("/conformance/crud-hidden-constraints")
  @Title("Seats")
  public static class SeatsCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Seat> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Seat> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        @Override
        public java.util.Optional<Seat> findById(String id) {
          return SEATS.stream().filter(e -> e.id().equals(id)).findFirst();
        }

        @Override
        public String save(Seat entity) {
          return entity.id();
        }

        @Override
        public List<Seat> findAll() {
          return SEATS;
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  /**
   * A hero search page over a declarative listing with its own filters type: the centered hero over
   * the listing, the filters type's fields as the facet bar, results as cards, starting empty.
   */
  @UI("/conformance/hero-search-filters")
  @Title("Books")
  public static class HeroBooks
      extends io.mateu.core.infra.declarative.orchestrators.herosearch.HeroSearch<
          BookFilters, Book> {
    @Override
    protected String heroTitle() {
      return "Find a book";
    }

    @Override
    protected String heroSubtitle() {
      return "Search the catalogue";
    }

    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }
  }

  /**
   * An action that opens a placed dialog: draggable, resizable, at a given top/left, with its size
   * — the members the ports never set before 3.0 GA.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/dialog-placement")
  @Title("Dialog placement")
  public static class DialogPlacementPage {
    public String name = "Ada";

    @io.mateu.uidl.annotations.Action
    public Object openNotes() {
      return io.mateu.uidl.data.Dialog.builder()
          .headerTitle("Notes")
          .content(new io.mateu.uidl.data.Text("Free text"))
          .top("4rem")
          .left("2rem")
          .draggable(true)
          .resizable(true)
          .width("30rem")
          .height("20rem")
          .modeless(true)
          .closeButtonOnHeader(true)
          .build();
    }
  }

  /**
   * A class-level {@code @AutoSave}: every change runs the named action after the debounce — an
   * {@code AutoSave} trigger with its action id and debounce, and the action advertised (the client
   * only sends what the component advertises).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/auto-save")
  @Title("Settings")
  @io.mateu.uidl.annotations.AutoSave(debounceMillis = 500, action = "persist")
  public static class AutoSaveForm {
    public String nickname = "ada";
    public boolean newsletter;

    @io.mateu.uidl.annotations.Action
    public Message persist() {
      return Message.success("Saved");
    }
  }

  /**
   * The calendar's year and rolling views (3.4): a calendar on the {@code rolling} view (seven days
   * from a fixed anchor, a 14-day {@code past} window, the views it may switch to and the action a
   * drill-down dispatches) and a bare one on the {@code year} view. Dates are fixed: nothing here
   * depends on today.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/calendar-views")
  @Title("Restrictions")
  public static class CalendarViewsPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      var rolling =
          io.mateu.uidl.data.Calendar.builder()
              .month(java.time.LocalDate.of(2027, 3, 10))
              .view(io.mateu.uidl.data.CalendarView.rolling)
              .views(
                  List.of(
                      io.mateu.uidl.data.CalendarView.rolling,
                      io.mateu.uidl.data.CalendarView.past,
                      io.mateu.uidl.data.CalendarView.year,
                      io.mateu.uidl.data.CalendarView.month))
              .events(
                  List.of(
                      io.mateu.uidl.data.CalendarEvent.builder()
                          .id("min-stay")
                          .title("Min stay 2")
                          .date(java.time.LocalDate.of(2027, 3, 12))
                          .actionId("openRestriction")
                          .build()))
              .days(
                  List.of(
                      new io.mateu.uidl.data.CalendarDay(
                          java.time.LocalDate.of(2027, 3, 12), "Min 2", "warning")))
              .dayActionId("openDay")
              .rollingDays(7)
              .pastDays(14)
              .viewActionId("switchCalendarView")
              .build();
      var year =
          io.mateu.uidl.data.Calendar.builder()
              .month(java.time.LocalDate.of(2027, 1, 1))
              .view(io.mateu.uidl.data.CalendarView.year)
              .build();
      return io.mateu.uidl.fluent.Form.builder()
          .title("Restrictions")
          .content(List.of(rolling, year))
          .build();
    }
  }

  /**
   * The last wire component types the ports lacked (3.0 GA parity): layouts (BoardLayout,
   * CarouselLayout, Container, FullWidth, Scroller, FormItem, FormSubSection, MasterDetailLayout),
   * navigation (ContextMenu, Directory, MenuBar), the fluent Grid with a column group, the chat and
   * message pieces, a not-found page, a virtual list, the cookie banner and the two editors. Pins
   * their member names and where their parts travel.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/more-components")
  @Title("More components")
  public static class MoreComponentsPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      var t = (java.util.function.Function<String, Component>) io.mateu.uidl.data.Text::new;
      return new io.mateu.uidl.data.VerticalLayout(
          new io.mateu.uidl.data.BoardLayout(
              "board",
              List.of(
                  new io.mateu.uidl.data.BoardLayoutRow(
                      List.of(
                          new io.mateu.uidl.data.BoardLayoutItem(t.apply("Sales"), null, null, 2),
                          new io.mateu.uidl.data.BoardLayoutItem(t.apply("Stock"), null, null, 1)),
                      null,
                      null)),
              null,
              null),
          io.mateu.uidl.data.CarouselLayout.builder()
              .id("carousel")
              .content(List.of(t.apply("Slide 1"), t.apply("Slide 2")))
              .auto(true)
              .duration(4000)
              .dots(true)
              .loop(true)
              .build(),
          new io.mateu.uidl.data.Container(t.apply("Contained"), null, null),
          new io.mateu.uidl.data.FullWidth(t.apply("Wide"), null, null),
          new io.mateu.uidl.data.Scroller(t.apply("Scrolled"), "height: 10rem", null),
          new io.mateu.uidl.data.FormItem("item", List.of(t.apply("Field")), null, null),
          new io.mateu.uidl.data.FormSubSection("Address", List.of(t.apply("Street")), null, null),
          new io.mateu.uidl.data.MasterDetailLayout(
              "md",
              t.apply("Master"),
              t.apply("Detail"),
              io.mateu.uidl.data.Orientation.horizontal,
              null,
              null,
              null),
          io.mateu.uidl.data.ContextMenu.builder()
              .menu(List.of(new io.mateu.uidl.data.RouteLink("/orders", "Orders")))
              .wrapped(t.apply("Right click me"))
              .activateOnLeftClick(true)
              .build(),
          new io.mateu.uidl.data.Directory(
              List.of(
                  new io.mateu.uidl.data.Menu(
                      "/sales",
                      "Sales",
                      List.of(new io.mateu.uidl.data.RouteLink("/sales/orders", "Orders")))),
              null,
              null),
          io.mateu.uidl.fluent.MenuBar.builder()
              .option(new io.mateu.uidl.data.RouteLink("/home", "Home"))
              .option(new io.mateu.uidl.data.RouteLink("/help", "Help"))
              .build(),
          io.mateu.uidl.data.Grid.builder()
              .id("grid")
              .content(
                  List.of(
                      io.mateu.uidl.data.GridColumn.builder()
                          .id("name")
                          .label("Name")
                          .dataType(io.mateu.uidl.data.FieldDataType.string)
                          .build(),
                      new io.mateu.uidl.data.GridGroupColumn(
                          "occupancy",
                          "Occupancy",
                          null,
                          null,
                          List.of(
                              io.mateu.uidl.data.GridColumn.builder()
                                  .id("adults")
                                  .label("Adults")
                                  .dataType(io.mateu.uidl.data.FieldDataType.integer)
                                  .build(),
                              io.mateu.uidl.data.GridColumn.builder()
                                  .id("children")
                                  .label("Children")
                                  .dataType(io.mateu.uidl.data.FieldDataType.integer)
                                  .build()))))
              .page(
                  new io.mateu.uidl.data.Page<>(
                      "",
                      10,
                      0,
                      1,
                      List.of(java.util.Map.of("name", "Ada", "adults", 2, "children", 1))))
              .rowStripes(true)
              .tree(true)
              .expanded(true)
              .build(),
          new io.mateu.uidl.data.Chat("/chat/sse", null, null, null),
          new io.mateu.uidl.data.MessageList(
              "messages",
              List.of(new io.mateu.uidl.data.MessageListItem("Hello", "Ada")),
              null,
              null),
          new io.mateu.uidl.data.MessageInput("input", "send", null, null),
          io.mateu.uidl.data.NotFound.builder()
              .title("Not here")
              .message("That page does not exist")
              .backRoute("/")
              .backLabel("Home")
              .build(),
          new io.mateu.uidl.data.VirtualList(
              new io.mateu.uidl.data.Page<>(
                  "", 10, 0, 2, List.of(t.apply("Row 1"), t.apply("Row 2"))),
              null,
              null),
          io.mateu.uidl.data.CookieConsent.builder()
              .message("We use cookies")
              .dismiss("OK")
              .position(io.mateu.uidl.data.CookieConsentPosition.Bottom)
              .build(),
          new io.mateu.uidl.data.FormEditor("{}", null, null),
          new io.mateu.uidl.data.Workflow("<bpmn/>", null, null));
    }
  }

  /**
   * Every trigger kind a view can declare, ported to .NET ({@code [Trigger]}) and Python
   * ({@code @trigger}) in 3.0-alpha.426 (M-A5): a periodic OnLoad refresh, OnSuccess/OnError of
   * another action (chained actions), OnValueChange of one field, and a {@code @SubscribeTo} on the
   * global bus. The actions they name are advertised (the client only sends what the component
   * advertises).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/triggers")
  @Title("Triggers")
  @io.mateu.uidl.annotations.Trigger(
      type = io.mateu.uidl.annotations.TriggerType.OnLoad,
      actionId = "refresh",
      timeoutMillis = 5000,
      times = 0,
      background = true)
  @io.mateu.uidl.annotations.Trigger(
      type = io.mateu.uidl.annotations.TriggerType.OnSuccess,
      actionId = "reload",
      calledActionId = "save")
  @io.mateu.uidl.annotations.Trigger(
      type = io.mateu.uidl.annotations.TriggerType.OnError,
      actionId = "notifyFailure",
      calledActionId = "save")
  @io.mateu.uidl.annotations.Trigger(
      type = io.mateu.uidl.annotations.TriggerType.OnValueChange,
      actionId = "recalculate",
      propertyName = "quantity")
  @io.mateu.uidl.annotations.SubscribeTo(event = "order-saved", action = "reload")
  public static class TriggersForm {
    public int quantity = 1;

    public void refresh() {}

    public void reload() {}

    public void save() {}

    public void notifyFailure() {}

    public void recalculate() {}
  }

  /**
   * Field help text and slider bounds on a reflected form, ported to .NET ({@code [Help]}, {@code
   * [SliderMin]}, {@code [SliderMax]}) and Python ({@code Help()}, {@code SliderMin()}, {@code
   * SliderMax()}) in 3.0-alpha.426 (M-A5): {@code @Help} travels as the field's {@code
   * description}.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/field-help")
  @Title("Field help")
  public static class FieldHelpForm {
    @io.mateu.uidl.annotations.Help("We never share it")
    public String email = "";

    @io.mateu.uidl.annotations.SliderMin(10)
    @io.mateu.uidl.annotations.SliderMax(50)
    public int volume = 20;
  }

  /**
   * The input hints of a fluent FormField, ported with it to .NET and Python (M-A5): placeholder,
   * description (help text), autofocus, step and the slider bounds.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/field-hints")
  @Title("Field hints")
  public static class FieldHintsPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return io.mateu.uidl.data.FormField.builder()
          .id("amount")
          .label("Amount")
          .dataType(io.mateu.uidl.data.FieldDataType.number)
          .placeholder("0.00")
          .description("Including taxes")
          .autofocus(true)
          .step(0.5)
          .sliderMin(10)
          .sliderMax(50)
          .colspan(1)
          .optionsColumns(1)
          .build();
    }
  }

  /**
   * A page toolbar action, ported to .NET ({@code [Toolbar]}) and Python ({@code @toolbar}) in
   * 3.0-alpha.426 (M-A5): a {@code @Toolbar} method is a header toolbar button (its label from
   * {@code @Label}, else the humanized method name; its style from the annotation) and an
   * advertised action. One method only: the JVM does not promise the order of a class's declared
   * methods, so two actions could swap places between runs.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/page-toolbar")
  @Title("Page toolbar")
  public static class PageToolbarForm {
    public String name = "Ada";

    @io.mateu.uidl.annotations.Toolbar(buttonStyle = io.mateu.uidl.data.ButtonStyle.primary)
    @io.mateu.uidl.annotations.Label("Publish now")
    public void publish() {}
  }

  /**
   * A @BulletedList collection field renders as a plain read-only &lt;ul&gt; (stereotype
   * bulletedList).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/bulleted-list")
  @Title("Bulleted list")
  public static class BulletedListPage {
    @BulletedList
    public List<String> preferences = List.of("Extra pillow", "High floor", "Sea view");
  }

  /**
   * An {@code @AppContext} enum field on the app class becomes a header context selector
   * (AppDto.contextSelectors): fieldName from the field, label from the annotation, options from
   * the enum constants (value = constant name, label = humanized). The {@code @Menu} leaf makes the
   * class an APP so the sync answers the App fragment; its annotation is fully qualified because
   * this file already imports the fluent {@code io.mateu.uidl.data.Menu}.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/app-context")
  @Title("Context app")
  public static class ContextApp {

    @io.mateu.uidl.annotations.Menu public String home = "/home";

    @AppContext(label = "Hotel")
    public Hotel hotel;

    public enum Hotel {
      palma,
      madrid
    }
  }

  /**
   * App header actions: the app class implements {@link AppActionsSupplier} and its actions travel
   * on the app metadata as contextActions — a plain button (actionId + label + icon) and a dropdown
   * (null actionId, children) whose children are the only dispatching leaves.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/app-header-actions")
  @Title("Header actions")
  public static class HeaderActionsApp implements AppActionsSupplier {

    // FQN on purpose: the runner already imports io.mateu.uidl.data.Menu (AppInCode), which would
    // clash with the annotation. A @Menu member is what classifies the class as an app.
    @io.mateu.uidl.annotations.Menu String home = "/";

    @Override
    public List<AppHeaderAction> appActions(HttpRequest httpRequest) {
      return List.of(
          new AppHeaderAction("sync", "Sync now", "vaadin:refresh"),
          AppHeaderAction.menu(
              "Export",
              "vaadin:download",
              List.of(
                  new AppHeaderAction("exportPdf", "As PDF"),
                  new AppHeaderAction("exportExcel", "As Excel"))));
    }

    public Message sync() {
      return new Message("Synced");
    }
  }

  /** {@code @Toc} forces the sticky sections index: the page carries {@code toc=true}. */
  @SuppressWarnings("unused")
  @UI("/conformance/toc")
  @Title("Long document")
  @Toc
  public static class TocPage {
    @Section("Overview")
    public String summary = "All good";

    @Section("Details")
    public String detail = "Everything";

    @Section("Contact")
    public String phone = "+34 600 000 000";

    @Section("History")
    public String history = "Created 2026";

    @Section("Notes")
    public String notes = "None";
  }

  /** A list of nested rows becomes a grid: columns from the row type, @OnRowSelected the click. */
  @SuppressWarnings("unused")
  @UI("/conformance/grid-field")
  @Title("Guest grid")
  public static class GridField {
    @OnRowSelected("onSel")
    public List<GuestRow> guests =
        new ArrayList<>(List.of(new GuestRow("Alice", 34), new GuestRow("Bob", 29)));

    public void onSel(GuestRow row) {}

    public static class GuestRow {
      public String name = "";
      public int age = 0;

      public GuestRow() {}

      public GuestRow(String name, int age) {
        this.name = name;
        this.age = age;
      }
    }
  }

  /**
   * A grid field whose row type has a @Details field (the content that opens under a row, behind a
   * button) and whose row editor is customised: @DetailFormCustomisation (position, columns, style,
   * theme) + @MasterDetail (the grid's min height while the editor shows).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/grid-field-detail")
  @Title("Order lines")
  public static class GridFieldDetail {
    @io.mateu.uidl.annotations.DetailFormCustomisation(
        position = io.mateu.uidl.data.FormPosition.bottom,
        columns = 1,
        style = "padding: 1rem;",
        theme = "compact")
    @io.mateu.uidl.annotations.MasterDetail(minHeightWhenDetailVisible = "20rem")
    public List<LineRow> lines = new ArrayList<>(List.of(new LineRow("Desk", "Oak")));

    public static class LineRow {
      public String product = "";

      @io.mateu.uidl.annotations.Details public String notes = "";

      public LineRow() {}

      public LineRow(String product, String notes) {
        this.product = product;
        this.notes = notes;
      }
    }
  }

  /**
   * Where a list's rows are edited when nothing is declared (RowEditing): in the grid when the row
   * has at most five fields to fill in, all plain; in the row's own form otherwise.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/grid-field-in-place")
  @Title("Invoice lines")
  public static class GridFieldInPlace {
    public List<InvoiceLine> lines = new ArrayList<>(List.of(new InvoiceLine()));

    public List<InvoiceParty> parties = new ArrayList<>(List.of(new InvoiceParty()));

    public enum LineKind {
      ROOM,
      MINIBAR
    }

    public static class InvoiceLine {
      @Hidden public String id = "l1";

      @NotEmpty public String concept = "Double room";

      public LineKind kind = LineKind.ROOM;

      @Min(1)
      public int quantity = 2;

      public boolean invoiced = true;

      @io.mateu.uidl.annotations.ReadOnly public String total = "240";
    }

    public static class InvoiceParty {
      @NotEmpty public String name = "Ada";
      public String taxId = "X1";
      public String street = "Mayor 1";
      public String city = "Palma";
      public String postcode = "07001";
      public String country = "ES";
    }
  }

  /**
   * Every option of the fluent listing (Java's fluent {@code Listing}, the ports' {@code
   * ListingComponent}) that the ports did not carry before 3.0 GA: page size and first page,
   * header/footer/pre-search components, the toolbar and group actions, the row detail path and its
   * button, lazy column rendering, lazy loading, infinite scrolling, the grid cell colours, the
   * row-selection action, the content height, the listing type, the search switches, grouping, row
   * tones, drag type and row selection.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/fluent-crudl-options")
  @Title("Fluent listing options")
  public static class FluentCrudlOptionsPage implements ComponentTreeSupplier {

    @Override
    public String style() {
      return null;
    }

    @Override
    public Component component(HttpRequest httpRequest) {
      return io.mateu.uidl.fluent.Listing.builder()
          .id("orders")
          .title("Orders")
          .listingType(io.mateu.uidl.fluent.ListingType.card)
          .column(
              io.mateu.uidl.data.GridColumn.builder()
                  .id("customer")
                  .label("Customer")
                  .dataType(io.mateu.uidl.data.FieldDataType.string)
                  .build())
          .toolbarItem(new io.mateu.uidl.data.Button("Export", "export"))
          .size(3)
          .initialPage(2)
          .headerItem(new io.mateu.uidl.data.Text("Head"))
          .footerItem(new io.mateu.uidl.data.Text("Foot"))
          .preSearchItem(new io.mateu.uidl.data.Text("Search to start"))
          .detailPath("notes")
          .useButtonForDetail(true)
          .lazyColumnRendering(true)
          .lazyLoading(true)
          .infiniteScrolling(true)
          .vaadinGridCellBackground("#fafafa")
          .vaadinGridCellPadding("4px")
          .onRowSelectionChangedActionId("rowsChanged")
          .contentHeight("20rem")
          .searchOnEnter(false)
          .autoFocusOnSearchText(false)
          .groupBy("status")
          .groupAction(new io.mateu.uidl.data.Button("Close group", "closeGroup"))
          .rowStatusField("status")
          .dragType("order")
          .rowsSelectionEnabled(true)
          .build();
    }
  }

  /**
   * The action panel drawn IN a record page: an inline link cloud — four columns, an optional
   * heading, the show-all toggle, a count (which implies populated), a populated item, an empty one
   * and a disabled one with parameters. The shortcut is dropped: inline, nothing opens.
   */
  @UI("/conformance/action-panel-inline")
  @Title("Customer")
  public static class LinkCloudPage implements ComponentTreeSupplier {

    @Override
    public Component component(HttpRequest httpRequest) {
      return io.mateu.uidl.data.ActionPanel.builder()
          .id("related")
          .label("Related")
          .shortcut("ctrl+i")
          .inline(true)
          .columns(4)
          .hideUnpopulatedToggle(true)
          .categories(
              List.of(
                  new io.mateu.uidl.data.ActionPanelCategory(
                      "Activity",
                      List.of(
                          io.mateu.uidl.data.ActionPanelItem.builder()
                              .label("Notes")
                              .actionId("notes")
                              .count(3)
                              .build(),
                          new io.mateu.uidl.data.ActionPanelItem("Changes", "changes"))),
                  new io.mateu.uidl.data.ActionPanelCategory(
                      "Billing",
                      List.of(
                          io.mateu.uidl.data.ActionPanelItem.builder()
                              .label("Payments")
                              .actionId("payments")
                              .populated(true)
                              .build(),
                          io.mateu.uidl.data.ActionPanelItem.builder()
                              .label("Refunds")
                              .actionId("open")
                              .parameters(java.util.Map.of("what", "refunds"))
                              .disabled(true)
                              .build()))))
          .build();
    }
  }

  /** The StatusList front-office component: labelled status rows — a chip row and an action row. */
  @UI("/conformance/status-list")
  @Title("Status list")
  public static class StatusListPage implements ComponentTreeSupplier {

    @Override
    public Component component(HttpRequest httpRequest) {
      return StatusList.builder()
          .id("statusList")
          .items(
              List.of(
                  StatusItem.builder()
                      .id("ses")
                      .icon("✓")
                      .title("Traveller report")
                      .description("Sent automatically on check-in")
                      .status("Automatic")
                      .statusColor("success")
                      .build(),
                  StatusItem.builder()
                      .id("key")
                      .icon("🔑")
                      .title("Encode key card")
                      .description("Digital key add-on")
                      .actionLabel("Encode")
                      .actionId("encodeKey")
                      .build()))
          .build();
    }
  }

  /**
   * {@code @Compact}: the high-density preset lands on the page style (marker {@code
   * --mateu-compact:1}).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/compact")
  @Title("Compact page")
  @Compact
  public static class CompactPage {
    public String name = "Ada";
    public String email = "ada@example.com";
  }

  /**
   * The PAGE suppliers — each the code twin of an annotation, and each winning over it: the tab
   * title ({@code PageTitleSupplier} over {@code @PageTitle}), the heading ({@code TitleSupplier}
   * over {@code @Title}), the subtitle, the banners, the header badges (a blank one skipped), the
   * toolbar and the buttons (over {@code @Toolbar}/{@code @Button} methods), the page width and the
   * commands answered with the page.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/page-suppliers")
  @Title("Declared title")
  @io.mateu.uidl.annotations.PageTitle("Declared tab title")
  @Subtitle("Declared subtitle")
  public static class PageSuppliersPage
      implements io.mateu.uidl.interfaces.PageTitleSupplier,
          io.mateu.uidl.interfaces.TitleSupplier,
          io.mateu.uidl.interfaces.SubtitleSupplier,
          io.mateu.uidl.interfaces.BannerSupplier,
          io.mateu.uidl.interfaces.HeaderBadgesSupplier,
          io.mateu.uidl.interfaces.ToolbarSupplier,
          io.mateu.uidl.interfaces.ButtonsSupplier,
          io.mateu.uidl.interfaces.PageWidthSupplier,
          io.mateu.uidl.interfaces.CommandSupplier {
    public String name = "Ada";

    public void refresh() {}

    public void save() {}

    @Override
    public String pageTitle() {
      return "Booking 42 — Hotel";
    }

    @Override
    public String title() {
      return "Booking 42";
    }

    @Override
    public String subtitle() {
      return "Arrives today";
    }

    @Override
    public java.util.List<io.mateu.uidl.data.PageBanner> banners() {
      return java.util.List.of(
          new io.mateu.uidl.data.PageBanner(
              BannerTheme.WARNING, "Overbooked", "Two rooms short", true, 30));
    }

    @Override
    public java.util.List<io.mateu.uidl.data.Badge> headerBadges() {
      return java.util.List.of(
          new io.mateu.uidl.data.Badge("VIP"), new io.mateu.uidl.data.Badge(" "));
    }

    @Override
    public java.util.Collection<io.mateu.uidl.fluent.UserTrigger> toolbar() {
      return java.util.List.of(
          io.mateu.uidl.data.Button.builder()
              .label("Refresh")
              .actionId("refresh")
              .buttonStyle(io.mateu.uidl.data.ButtonStyle.primary)
              .build());
    }

    @Override
    public java.util.Collection<io.mateu.uidl.fluent.UserTrigger> buttons() {
      return java.util.List.of(
          io.mateu.uidl.data.Button.builder().label("Save").actionId("save").build());
    }

    @Override
    public io.mateu.uidl.annotations.PageWidthStyle pageWidth() {
      return io.mateu.uidl.annotations.PageWidthStyle.FULL_WIDTH;
    }

    @Override
    public java.util.List<io.mateu.uidl.data.UICommand> commands(HttpRequest httpRequest) {
      return java.util.List.of(io.mateu.uidl.data.UICommand.announce("Booking loaded"));
    }
  }

  /** {@code @PageTitle} and {@code @PageWidth}, the annotations the page suppliers override. */
  @SuppressWarnings("unused")
  @UI("/conformance/page-title")
  @io.mateu.uidl.annotations.PageTitle("Reports — Hotel")
  @io.mateu.uidl.annotations.PageWidth(io.mateu.uidl.annotations.PageWidthStyle.EDGE_TO_EDGE)
  public static class PageTitlePage {
    public String name = "Ada";
  }

  /**
   * The FIELD suppliers: label, description (help), style, stereotype and colspan computed per
   * field, a field disabled (a client rule), required, read-only or hidden by its form at runtime —
   * each winning over (or adding to) the field's annotations.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/field-suppliers")
  @Title("Field suppliers")
  public static class FieldSuppliersForm
      implements io.mateu.uidl.interfaces.LabelSupplier,
          io.mateu.uidl.interfaces.DescriptionSupplier,
          io.mateu.uidl.interfaces.StyleSupplier,
          io.mateu.uidl.interfaces.StereotypeSupplier,
          io.mateu.uidl.interfaces.ColspanSupplier,
          io.mateu.uidl.interfaces.DisabledSupplier,
          io.mateu.uidl.interfaces.RequiredSupplier,
          io.mateu.uidl.interfaces.ReadOnlySupplier,
          io.mateu.uidl.interfaces.VisibilitySupplier {
    public String name = "Ada";
    public String notes = "Quiet room";
    public String code = "X1";
    public String secret = "s";
    public String email = "ada@example.com";
    public String phone = "555";
    public String city = "Palma";

    @Override
    public String label(String memberName, HttpRequest httpRequest) {
      return "name".equals(memberName) ? "Guest name" : null;
    }

    @Override
    public String description(String memberName, HttpRequest httpRequest) {
      return "notes".equals(memberName) ? "Shown to housekeeping" : null;
    }

    @Override
    public String style(String memberName, HttpRequest httpRequest) {
      return "code".equals(memberName) ? "color: red;" : null;
    }

    @Override
    public FieldStereotype stereotype(String memberName, HttpRequest httpRequest) {
      return "notes".equals(memberName) ? FieldStereotype.textarea : null;
    }

    @Override
    public int colspan(String memberName, HttpRequest httpRequest) {
      return "city".equals(memberName) ? 2 : 0;
    }

    @Override
    public boolean isDisabled(String memberName, HttpRequest httpRequest) {
      return "phone".equals(memberName);
    }

    @Override
    public boolean isRequired(String memberName, HttpRequest httpRequest) {
      return "email".equals(memberName);
    }

    @Override
    public boolean isReadOnly(String memberName, HttpRequest httpRequest) {
      return "code".equals(memberName);
    }

    @Override
    public boolean isHidden(String memberName, HttpRequest httpRequest) {
      return "secret".equals(memberName);
    }
  }

  /**
   * The access annotations as an ANONYMOUS caller sees them: the {@code @EyesOnly} field is not on
   * the wire at all, the {@code @ReadOnlyUnless} one is read-only and the {@code @DisabledUnless}
   * button disabled. The security half of the wire, pinned across the three servers.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/access-annotations")
  @Title("Access annotations")
  public static class AccessAnnotations {
    public String name = "Ada";

    @io.mateu.uidl.annotations.EyesOnly(roles = "hr")
    public String salary = "100k";

    @io.mateu.uidl.annotations.ReadOnlyUnless(roles = "manager")
    public String notes = "n/a";

    @io.mateu.uidl.annotations.Button
    @io.mateu.uidl.annotations.DisabledUnless(roles = "manager")
    public void approve() {}
  }

  // ── Listings and CRUDs ───────────────────────────────────────────────────────────────────────

  public enum ProductStatus {
    Available,
    OutOfStock,
    Discontinued
  }

  /**
   * The starters' Product: an id, a text, a number and an enum — and, like the starters', a {@code
   * toString()} that names the record, so its record pages are titled after it in every port.
   */
  @io.mateu.uidl.annotations.ConfirmOnNavigationIfDirty
  public record Product(String id, String name, double price, ProductStatus status)
      implements io.mateu.uidl.interfaces.Identifiable {
    @Override
    public String toString() {
      return name != null && !name.isBlank() ? name : "New product";
    }
  }

  static final List<Product> PRODUCTS =
      List.of(
          new Product("P-001", "Espresso machine", 249.0, ProductStatus.Available),
          new Product("P-002", "Coffee grinder", 89.5, ProductStatus.Available),
          new Product("P-003", "Milk frother", 39.9, ProductStatus.OutOfStock));

  static io.mateu.uidl.interfaces.CrudStore<Product> productStore() {
    return new io.mateu.uidl.interfaces.CrudStore<>() {
      @Override
      public java.util.Optional<Product> findById(String id) {
        return PRODUCTS.stream().filter(p -> p.id().equals(id)).findFirst();
      }

      @Override
      public String save(Product entity) {
        return entity.id();
      }

      @Override
      public List<Product> findAll() {
        return PRODUCTS;
      }

      @Override
      public void deleteAllById(List<String> ids) {}
    };
  }

  /**
   * The plain CRUD the starters ship: listing with search + derived filters, New/Delete, the id
   * column a link to the record. What every port must answer when the user opens it.
   */
  @UI("/conformance/crud")
  @Title("Products")
  public static class ProductsCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Product> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Product> store() {
      return productStore();
    }
  }

  public record Book(String id, String title, int pages) {}

  public record BookFilters(String title, boolean classic) {}

  static io.mateu.uidl.data.ListingData<Book> books() {
    return io.mateu.uidl.data.ListingData.from(
        List.of(new Book("b1", "El Quijote", 863), new Book("b2", "Rayuela", 600)));
  }

  /** A read-only listing that declares a search box and a filters type — nothing else. */
  @UI("/conformance/listing-filters")
  @Title("Books")
  @io.mateu.uidl.annotations.PageSize(50)
  public static class FilteredBooks
      implements io.mateu.uidl.interfaces.Listing<Book>,
          io.mateu.uidl.interfaces.Searchable,
          io.mateu.uidl.interfaces.Filterable<BookFilters> {
    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }
  }

  /**
   * A read-only listing (no interaction capability) with the dressed and confirmed bulk button —
   * only one: a listing advertises its actions in the JVM's method order, which is unspecified.
   */
  @UI("/conformance/bulk-actions-listing")
  @Title("Books")
  public static class BulkBooks implements io.mateu.uidl.interfaces.Listing<Book> {
    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }

    @io.mateu.uidl.annotations.ListToolbarButton(confirmationRequired = true)
    @io.mateu.uidl.annotations.Toolbar(
        buttonStyle = io.mateu.uidl.data.ButtonStyle.secondary,
        buttonColor = io.mateu.uidl.data.ButtonColor.error,
        buttonSize = io.mateu.uidl.data.ButtonSize.small,
        order = 10)
    @io.mateu.uidl.annotations.Action(
        confirmationTitle = "Withdraw books",
        confirmationMessage = "The selected books leave the shelves.",
        confirmationText = "Withdraw them",
        confirmationDenialText = "Keep them")
    @io.mateu.uidl.annotations.Label("Withdraw")
    public Message withdraw(List<Book> selection) {
      return Message.success(selection.size() + " withdrawn");
    }
  }

  /**
   * A listing that asks for a BULK BAR (design/backoffice-components.md §4): its toolbar actions
   * that need a selection are drawn above the rows while some are selected, not in the toolbar. One
   * action only, for the method-order reason of {@link BulkBooks}.
   */
  @UI("/conformance/bulk-bar-listing")
  @Title("Books")
  public static class BulkBarBooks implements io.mateu.uidl.interfaces.Listing<Book> {
    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }

    @Override
    public boolean bulkBar() {
      return true;
    }

    @io.mateu.uidl.annotations.ListToolbarButton(
        selection = io.mateu.uidl.annotations.ActionSelection.MANY)
    public Message archive(List<Book> selection) {
      return Message.success(selection.size() + " archived");
    }
  }

  /** A tree that declares nothing but its title: the title is not dropped. */
  @UI("/conformance/tree-title")
  @Title("Stock room")
  public static class TreeTitlePage implements ComponentTreeSupplier {
    @Override
    public Component component(HttpRequest httpRequest) {
      return new io.mateu.uidl.data.Text("note", "Counted on Monday.");
    }
  }

  /** Code as it is written, and the difference between two versions of it. */
  @UI("/conformance/code")
  @Title("Code")
  public static class CodePage {
    Component file =
        io.mateu.uidl.data.Code.builder()
            .id("file")
            .fileName("src/rates.json")
            .code("{\n  \"hotel\": \"${state.hotel} <b>\"\n}\n")
            .lineNumbers(true)
            .firstLine(41)
            .lineActionId("comment")
            .build();

    Component change =
        io.mateu.uidl.data.Code.builder()
            .id("change")
            .language("yaml")
            .before("rooms: 120\n")
            .code("rooms: 125\n")
            .wrapLines(true)
            .build();

    @io.mateu.uidl.annotations.Action
    public Message comment() {
      return Message.success("ok");
    }
  }

  /**
   * A change under review: side by side, with a discussion and a form under the lines they are of.
   */
  @UI("/conformance/code-review")
  @Title("Code review")
  public static class CodeReviewPage implements io.mateu.uidl.interfaces.ComponentTreeSupplier {
    public String comment = "Why?";

    @Override
    public Component component(io.mateu.uidl.interfaces.HttpRequest httpRequest) {
      return io.mateu.uidl.data.Code.builder()
          .id("change")
          .before("rooms: 120\nbar: true\n")
          .code("rooms: 125\nbar: true\nspa: true\n")
          .sideBySide(true)
          .lineActionId("note")
          .notes(
              List.of(
                  io.mateu.uidl.data.CodeNote.builder()
                      .line(2)
                      .endLine(3)
                      .side("after")
                      .content(
                          io.mateu.uidl.data.CommentThread.builder()
                              .id("thread")
                              .comments(
                                  List.of(
                                      io.mateu.uidl.data.Comment.builder()
                                          .author("Ana")
                                          .text("Since when?")
                                          .build()))
                              .build())
                      .build(),
                  io.mateu.uidl.data.CodeNote.builder()
                      .line(1)
                      .endLine(1)
                      .side("before")
                      .content(
                          io.mateu.uidl.data.VerticalLayout.builder()
                              .id("draft")
                              .content(
                                  List.of(
                                      io.mateu.uidl.data.FormField.builder()
                                          .id("comment")
                                          .label("Comment")
                                          .dataType(io.mateu.uidl.data.FieldDataType.string)
                                          .stereotype(io.mateu.uidl.data.FieldStereotype.textarea)
                                          .build(),
                                      new io.mateu.uidl.data.Button("Add", "add")))
                              .build())
                      .build(),
                  io.mateu.uidl.data.CodeNote.builder().line(1).build()))
          .build();
    }

    @io.mateu.uidl.annotations.Action
    public Object note() {
      return this;
    }

    @io.mateu.uidl.annotations.Action
    public Object add() {
      return this;
    }
  }

  /** A chart that answers: its action is told the point that was pressed. */
  @UI("/conformance/chart")
  @Title("Chart")
  public static class ChartPage {
    Component byAge =
        io.mateu.uidl.data.Chart.builder()
            .chartType(io.mateu.uidl.data.ChartType.bar)
            .chartData(
                io.mateu.uidl.data.ChartData.builder()
                    .labels(List.of("Not due", "Late"))
                    .datasets(
                        List.of(
                            io.mateu.uidl.data.ChartDataset.builder()
                                .label("Owed")
                                .data(List.of(1400.0, 300.5))
                                .build()))
                    .build())
            .actionId("open")
            .build();

    @io.mateu.uidl.annotations.Action
    public Message open() {
      return Message.success("ok");
    }
  }

  /** A planning board by hours: what is assigned to each vehicle, against the clock of a day. */
  @UI("/conformance/planning-hours")
  @Title("Planning by hours")
  public static class PlanningHoursPage {
    Component board =
        io.mateu.uidl.data.PlanningBoard.builder()
            .id("board")
            .from(LocalDate.of(2027, 1, 4))
            .slotMinutes(30)
            .dayStart(java.time.LocalTime.of(6, 0))
            .dayEnd(java.time.LocalTime.of(22, 0))
            .resources(List.of(new io.mateu.uidl.data.PlanningResource("v1", "Van 1", "Vans")))
            .blocks(
                List.of(
                    io.mateu.uidl.data.PlanningBlock.builder()
                        .id("t1")
                        .resourceId("v1")
                        .start(LocalDate.of(2027, 1, 4))
                        .startTime(java.time.LocalTime.of(8, 10))
                        .endTime(java.time.LocalTime.of(8, 55))
                        .label("Transfer")
                        .build()))
            .moveActionId("move")
            .build();

    @io.mateu.uidl.annotations.Action
    public void move() {}
  }

  /** A side panel beside a page: its width, and the name that folds it where there is no room. */
  @UI("/conformance/side-panel")
  @Title("Side panel")
  public static class SidePanelPage {
    Component split =
        io.mateu.uidl.data.SplitLayout.builder()
            .id("split")
            .masterWidth("18rem")
            .masterLabel("Conversations")
            .master(new io.mateu.uidl.data.Text("Trip to Rome"))
            .detail(
                io.mateu.uidl.data.MessageInput.builder()
                    .id("box")
                    .actionId("ask")
                    .text("Where is it?")
                    .build())
            .build();

    @io.mateu.uidl.annotations.Action
    public void ask() {}
  }

  /** A conversation: whose each message is, what it holds, and the box to write the next one. */
  @UI("/conformance/conversation")
  @Title("Conversation")
  public static class ConversationPage {
    Component talk =
        io.mateu.uidl.data.MessageList.builder()
            .id("talk")
            .emptyText("Ask me")
            .items(
                List.of(
                    io.mateu.uidl.data.MessageListItem.builder()
                        .id("q1")
                        .text("Plan my week")
                        .userName("You")
                        .mine(true)
                        .actions(List.of(new io.mateu.uidl.data.Button("Edit", "edit")))
                        .build(),
                    io.mateu.uidl.data.MessageListItem.builder()
                        .text("${state.answer}")
                        .userName("Assistant")
                        .content(List.of(new io.mateu.uidl.data.Text("A chart")))
                        .writing(true)
                        .build()))
            .input(
                io.mateu.uidl.data.MessageInput.builder()
                    .actionId("send")
                    .placeholder("Ask")
                    .attachments(true)
                    .busy(true)
                    .stopActionId("stop")
                    .build())
            .build();

    @io.mateu.uidl.annotations.Action
    public Message send() {
      return Message.success("ok");
    }

    @io.mateu.uidl.annotations.Action
    public Message stop() {
      return Message.success("ok");
    }

    @io.mateu.uidl.annotations.Action
    public Message edit() {
      return Message.success("ok");
    }
  }

  /** The option an application context selector starts with. */
  @UI("/conformance/app-context-default")
  @Title("Context default")
  public static class ContextDefaultApp {
    public enum City {
      palma,
      madrid
    }

    @io.mateu.uidl.annotations.AppContext(defaultValue = "madrid")
    City city;

    @io.mateu.uidl.annotations.Menu String home = "/";
  }

  /** A board whose column says how many cards it should hold. */
  @UI("/conformance/kanban-column-limit")
  @Title("Board")
  public static class LimitedBoard {
    Component board =
        io.mateu.uidl.data.Kanban.builder()
            .id("board")
            .columns(
                List.of(
                    io.mateu.uidl.data.KanbanColumn.builder()
                        .id("doing")
                        .title("Doing")
                        .limit(1)
                        .cards(List.of())
                        .build(),
                    io.mateu.uidl.data.KanbanColumn.builder()
                        .id("done")
                        .title("Done")
                        .cards(List.of())
                        .build()))
            .build();
  }

  /**
   * A plain listing whose bulk method declares no {@code @Label}: Java labels the button with the
   * bare method name (not humanised), in the listing's toolbar and in the page header's.
   */
  @UI("/conformance/bulk-actions-unlabeled")
  @Title("Books")
  public static class UnlabeledBulkBooks implements io.mateu.uidl.interfaces.Listing<Book> {
    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }

    @io.mateu.uidl.annotations.ListToolbarButton
    public Message markRead(List<Book> selection) {
      return Message.success(selection.size() + " marked");
    }
  }

  /** A listing that is navigable: the id column becomes the link to the record. */
  @UI("/conformance/listing-navigable")
  @Title("Books")
  public static class NavigableBooks
      implements io.mateu.uidl.interfaces.Listing<Book>,
          io.mateu.uidl.interfaces.Navigable<Book, String> {
    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }

    @Override
    public Book view(String id, HttpRequest httpRequest) {
      return books().page().content().get(0);
    }
  }

  /** A result step that says it is read only (the ports draw every result step so). */
  public static class ReadOnlyDoneStep
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @io.mateu.uidl.annotations.ReadOnly public String reference;
  }

  /** A listing with capabilities that has a figure and a button of its own. */
  @UI("/conformance/listing-own-actions")
  @Title("Books")
  public static class OwnActionBooks extends NavigableBooks {
    @io.mateu.uidl.annotations.KPI public int onLoan = 2;

    @io.mateu.uidl.annotations.Toolbar
    public Message stocktake() {
      return Message.success("Counted");
    }
  }

  /** A wizard whose completion says two things: it is done all the same. */
  @UI("/conformance/wizard-completed")
  @Title("Sign up")
  public static class CompletedSignUpWizard
      extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public AccountStep account;
    public PlanStep plan;
    public ReadOnlyDoneStep done;

    @io.mateu.uidl.annotations.WizardCompletionAction
    public List<Message> signUp() {
      return List.of(Message.success("Welcome"), Message.warning("Confirm your email"));
    }
  }

  /** An action that sends the user to a field. */
  @UI("/conformance/focus-command")
  @Title("Till")
  public static class FocusTill {
    public String product = "Coffee";
    public int amount = 1;

    @io.mateu.uidl.annotations.Action
    public Object addLine() {
      return java.util.List.of(
          Message.success("Line added"), io.mateu.uidl.data.UICommand.focus("amount"));
    }
  }

  /** Comboboxes whose options are suggestions: what is typed is a value too. */
  @UI("/conformance/allow-custom-value")
  @Title("Mail")
  public static class Mail {
    @io.mateu.uidl.annotations.Stereotype(io.mateu.uidl.data.FieldStereotype.combobox)
    @io.mateu.uidl.annotations.AllowCustomValue
    public String subject = "Hello";

    @io.mateu.uidl.annotations.Stereotype(io.mateu.uidl.data.FieldStereotype.combobox)
    public String closed = "Hello";
  }

  /** A guest of a stay. */
  public record Lodger(String name) {}

  /** A list field whose rows are all there are, beside one that takes more. */
  @UI("/conformance/fixed-rows-field")
  @Title("Stay")
  public static class FixedRows {
    @io.mateu.uidl.annotations.NotCreatable @io.mateu.uidl.annotations.NotDeletable
    public java.util.List<Lodger> guests = java.util.List.of(new Lodger("Ann"));

    public java.util.List<Lodger> visitors = java.util.List.of(new Lodger("Bob"));
  }

  /** A record with a banner and buttons of its own, and no edit form. */
  public static class OverdueStay implements io.mateu.uidl.interfaces.BannerSupplier {
    public String id = "1";
    public String guest = "Ann";

    @Override
    public java.util.List<io.mateu.uidl.data.PageBanner> banners() {
      return java.util.List.of(
          new io.mateu.uidl.data.PageBanner(
              io.mateu.uidl.data.BannerTheme.WARNING, "Overdue", "Since May"));
    }

    @io.mateu.uidl.annotations.Button
    public Message pay() {
      return Message.success("paid " + guest);
    }

    @io.mateu.uidl.annotations.Toolbar
    public Message send() {
      return Message.success("sent " + guest);
    }

    @Override
    public String toString() {
      return "Stay " + id;
    }
  }

  @UI("/conformance/record-page-banner-buttons")
  @Title("Stays")
  public static class OverdueStays
      implements io.mateu.uidl.interfaces.Listing<Book>,
          io.mateu.uidl.interfaces.Navigable<OverdueStay, String> {
    @Override
    public io.mateu.uidl.data.ListingData<Book> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return books();
    }

    @Override
    public OverdueStay view(String id, HttpRequest httpRequest) {
      return new OverdueStay();
    }
  }

  /** A record opened beside its list: its page offers no way back to it. */
  @UI("/conformance/split-listing")
  @Title("Books")
  @io.mateu.uidl.annotations.SplitCrud
  public static class SplitBooks extends NavigableBooks {}

  /** What a listing says over its rows is said when it is navigable too: subtitle and banner. */
  @UI("/conformance/listing-navigable-header")
  @Title("Books")
  public static class NavigableBooksWithHeader extends NavigableBooks
      implements io.mateu.uidl.interfaces.SubtitleSupplier,
          io.mateu.uidl.interfaces.BannerSupplier {
    @Override
    public String subtitle() {
      return "Two on loan";
    }

    @Override
    public java.util.List<io.mateu.uidl.data.PageBanner> banners() {
      return java.util.List.of(
          new io.mateu.uidl.data.PageBanner(
              io.mateu.uidl.data.BannerTheme.INFO, "Stocktaking", "On Friday"));
    }
  }

  /** A charge with a button of its own. */
  public record Charge(String id, String concept, io.mateu.uidl.data.ColumnAction move) {}

  /** A form whose own list has a button per row: it runs the form's method with the row. */
  @UI("/conformance/form-grid-row-action")
  @Title("Account")
  public static class AccountForm {
    @io.mateu.uidl.annotations.ReadOnly
    @io.mateu.uidl.annotations.Stereotype(io.mateu.uidl.data.FieldStereotype.grid)
    java.util.List<Charge> charges =
        java.util.List.of(
            new Charge("1", "Bar", new io.mateu.uidl.data.ColumnAction("move", "Move")));

    @io.mateu.uidl.annotations.Action
    public io.mateu.uidl.data.Message move(Charge charge) {
      return new io.mateu.uidl.data.Message("moved " + charge.concept());
    }
  }

  /** A sale: grouped by region, totals over amount and a count over invoice. */
  public static class Sale implements io.mateu.uidl.interfaces.Identifiable {
    public String id;
    @io.mateu.uidl.annotations.GroupBy public String region;

    @io.mateu.uidl.annotations.Aggregate(io.mateu.uidl.data.AggregateFunction.sum)
    public double amount;

    @io.mateu.uidl.annotations.Aggregate(io.mateu.uidl.data.AggregateFunction.count)
    public String invoice;

    public Sale() {}

    public Sale(String id, String region, double amount, String invoice) {
      this.id = id;
      this.region = region;
      this.amount = amount;
      this.invoice = invoice;
    }

    @Override
    public String id() {
      return id;
    }
  }

  /** A CRUD whose columns carry aggregates and whose rows group by a column. */
  @UI("/conformance/crud-grouped")
  @Title("Sales")
  public static class SalesCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<Sale> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<Sale> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        final List<Sale> sales =
            List.of(
                new Sale("1", "North", 100.0, "F-1"),
                new Sale("2", "South", 50.0, "F-2"),
                new Sale("3", "North", 25.0, "F-3"));

        @Override
        public java.util.Optional<Sale> findById(String id) {
          return sales.stream().filter(s -> s.id.equals(id)).findFirst();
        }

        @Override
        public String save(Sale entity) {
          return entity.id;
        }

        @Override
        public List<Sale> findAll() {
          return sales;
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  public enum Tone {
    calm,
    loud
  }

  /** One column per basic type: what each becomes on a listing. */
  public record Measurement(
      String label,
      int count,
      double amount,
      boolean active,
      LocalDate day,
      java.time.LocalDateTime at,
      Tone tone) {}

  /** A bare listing whose row carries every basic type: the column mapping, pinned. */
  @UI("/conformance/listing-columns")
  @Title("Measurements")
  public static class MeasurementsListing implements io.mateu.uidl.interfaces.Listing<Measurement> {
    @Override
    public io.mateu.uidl.data.ListingData<Measurement> search(
        io.mateu.uidl.data.SearchRequest request, HttpRequest httpRequest) {
      return io.mateu.uidl.data.ListingData.from(List.of());
    }
  }

  /** The canonical header's previous/next record links (PageDto.peerNav). */
  @UI("/conformance/peer-nav")
  @Title("Record 2")
  public static class PeerNavPage implements io.mateu.uidl.interfaces.PeerNavigationSupplier {
    public String name = "Two";

    @Override
    public io.mateu.uidl.data.PeerNav peers(HttpRequest httpRequest) {
      return new io.mateu.uidl.data.PeerNav("Record 1", "/records/1", "Record 3", "/records/3");
    }
  }

  /**
   * The content slot of an app that declares only menu items: the shell's home is the
   * "_no_home_route" sentinel and the browser loads it against the app type (request.json).
   */
  /**
   * The screen NoHomeApp's menu leads to (a typed @Menu leaf: no value rides in the app's state).
   */
  @UI("/conformance/app-no-home/orders")
  public static class NoHomeOrders {
    public String note = "orders";
  }

  @UI("/conformance/app-no-home")
  public static class NoHomeApp {
    @io.mateu.uidl.annotations.Menu NoHomeOrders orders;
  }

  /** The account step of the sign-up wizard: one required text. */
  public static class AccountStep
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    @jakarta.validation.constraints.NotEmpty public String email;
  }

  /** The plan step: a number with a default. */
  public static class PlanStep
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public int seats = 1;
  }

  /** The read-only result step, shown after the completion action. */
  public static class DoneStep
      implements io.mateu.core.infra.declarative.orchestrators.wizard.WizardStep {
    public String reference;
  }

  /**
   * A three-step wizard: two data steps and the result screen. The case pins the FIRST step — the
   * progress indicator, the step form, the Next button and no Back.
   */
  @UI("/conformance/wizard")
  @Title("Sign up")
  public static class SignUpWizard
      extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public AccountStep account;
    public PlanStep plan;
    public DoneStep done;

    @io.mateu.uidl.annotations.WizardCompletionAction
    public void signUp() {}
  }

  /**
   * The sign-up wizard laid out as an ACCORDION: one panel per step, the current one open and
   * editable, completed ones collapsed and read-only, upcoming ones disabled (no form).
   */
  @UI("/conformance/wizard-accordion")
  @Title("Sign up")
  @io.mateu.uidl.annotations.WizardLayout(io.mateu.uidl.annotations.WizardLayoutMode.ACCORDION)
  public static class AccordionSignUpWizard
      extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public AccountStep account;
    public PlanStep plan;
    public DoneStep done;

    @io.mateu.uidl.annotations.WizardCompletionAction
    public void signUp() {}
  }

  /**
   * The sign-up wizard laid out ACCUMULATIVE: a "Previous answers" recap of the completed steps
   * above the current (editable) one.
   */
  @UI("/conformance/wizard-accumulative")
  @Title("Sign up")
  @io.mateu.uidl.annotations.WizardLayout(io.mateu.uidl.annotations.WizardLayoutMode.ACCUMULATIVE)
  public static class AccumulativeSignUpWizard
      extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public AccountStep account;
    public PlanStep plan;
    public DoneStep done;

    @io.mateu.uidl.annotations.WizardCompletionAction
    public void signUp() {}
  }

  /**
   * A wizard whose completion answers an error {@code Message}: the completion did not happen, so
   * the wizard stays on its step and the answer is the message alone (no result step).
   */
  @UI("/conformance/wizard-completion-error")
  @Title("Sign up")
  public static class RefusedSignUpWizard
      extends io.mateu.core.infra.declarative.orchestrators.wizard.Wizard {
    public AccountStep account;
    public PlanStep plan;
    public DoneStep done;

    @io.mateu.uidl.annotations.WizardCompletionAction
    public Message signUp() {
      return Message.error("No seats left on that plan.");
    }
  }

  /**
   * Options fetched from a REST endpoint: one field declares the request inline, the other names a
   * catalogue source by {@code ref} (the wire carries the name; the catalogue travels apart).
   */
  @UI("/conformance/rest-source")
  @Title("Shipping")
  public static class RestSourceForm {
    @io.mateu.uidl.annotations.RestOptions(
        url = "https://api.example.com/countries?q=${state.country}",
        itemsPath = "items",
        valuePath = "code",
        labelPath = "name")
    public String country;

    @io.mateu.uidl.annotations.RestOptions(source = "currencies")
    public String currency;
  }

  // ── Second requests: what an ACTION answers, not what a first load draws ────────────────────

  /**
   * An action's effects on the envelope: two messages (a success toast with an explicit duration,
   * and an error, which every backend makes sticky — duration 0) and a navigation command.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/action-effects")
  @Title("Action effects")
  public static class ActionEffectsPage {
    public String name = "Ada";

    @io.mateu.uidl.annotations.Action
    public Object confirm() {
      return List.of(
          Message.builder()
              .variant(io.mateu.uidl.data.NotificationVariant.success)
              .position(io.mateu.uidl.data.NotificationPosition.middle)
              .title("Done")
              .text("Saved")
              .duration(4000)
              .build(),
          Message.builder()
              .variant(io.mateu.uidl.data.NotificationVariant.error)
              .position(io.mateu.uidl.data.NotificationPosition.middle)
              .title("Warehouse")
              .text("Could not notify the warehouse")
              .duration(4000)
              .build(),
          io.mateu.uidl.data.UICommand.navigateTo("/conformance/simple-form"));
    }
  }

  /**
   * A multilingual field ({@code @Multilingual}): one field holding a text per language, with its
   * languages (the main one first), how it is drawn, and a required MAIN language.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/multilingual-field")
  @Title("Multilingual field")
  public static class MultilingualFieldForm {
    @io.mateu.uidl.annotations.Multilingual(
        languages = {"es", "en", "de"},
        multiline = true)
    @jakarta.validation.constraints.NotEmpty
    public java.util.Map<String, String> description =
        new java.util.LinkedHashMap<>(java.util.Map.of("es", "Mesa"));

    @io.mateu.uidl.annotations.Multilingual(
        languages = {"en", "fr"},
        translatable = false,
        autoTranslate = true)
    public java.util.Map<String, String> slogan = new java.util.LinkedHashMap<>();
  }

  /**
   * A field's own actions ({@code @FieldAction}): the buttons travel on the field ({@code
   * fieldActions}) and the view advertises their ids; the method is told the field, the value the
   * browser held, the language on screen and where the action came from.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/field-actions")
  @Title("Field actions")
  public static class FieldActionsForm {
    @io.mateu.uidl.annotations.FieldAction(method = "review", label = "Review", icon = "vaadin:eye")
    @io.mateu.uidl.annotations.FieldAction(method = "cleanUp")
    public String description = "Draft";

    public String note = "";

    public Object review(io.mateu.uidl.data.FieldActionEvent event) {
      return Message.builder()
          .variant(io.mateu.uidl.data.NotificationVariant.success)
          .position(io.mateu.uidl.data.NotificationPosition.middle)
          .title("Review")
          .text(
              event.fieldId()
                  + " | "
                  + event.value()
                  + " | "
                  + event.language()
                  + " | "
                  + event.origin().trigger())
          .duration(4000)
          .build();
    }

    public void cleanUp() {
      description = "";
    }
  }

  /** An action that opens a drawer: an ADD fragment carrying the Drawer and its content. */
  @SuppressWarnings("unused")
  @UI("/conformance/drawer")
  @Title("Drawer")
  public static class DrawerPage {
    public String name = "Ada";

    @io.mateu.uidl.annotations.Action
    public Object openDetails() {
      return io.mateu.uidl.data.Drawer.builder()
          .headerTitle("Details")
          .subtitle("Read only")
          .content(new io.mateu.uidl.data.Text("Nothing to edit here"))
          .position(io.mateu.uidl.data.DrawerPosition.end)
          .build();
    }
  }

  /**
   * An action answered with an ActionPanel (a record's "Actions…"): an ADD fragment carrying the
   * panel with {@code overlay} set, its defaults filled and a count implying populated.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/action-panel-overlay")
  @Title("Order")
  public static class ActionPanelOverlayPage {
    public String code = "O-1001";

    @io.mateu.uidl.annotations.Action
    public Object actions() {
      return io.mateu.uidl.data.ActionPanel.builder()
          .label("Order O-1001")
          .hideUnpopulatedToggle(true)
          .categories(
              java.util.List.of(
                  new io.mateu.uidl.data.ActionPanelCategory(
                      "View",
                      java.util.List.of(
                          io.mateu.uidl.data.ActionPanelItem.builder()
                              .label("Notes")
                              .actionId("notes")
                              .count(3)
                              .build(),
                          new io.mateu.uidl.data.ActionPanelItem("Payments", "payments"))),
                  new io.mateu.uidl.data.ActionPanelCategory(
                      "Go to",
                      java.util.List.of(
                          new io.mateu.uidl.data.ActionPanelItem("Customer", "customer")))))
          .build();
    }
  }

  /**
   * A save the server refuses: the button is advertised validationRequired, the state leaves the
   * required field empty, and the server re-checks it instead of trusting the client.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/rejected-save")
  @Title("Rejected save")
  public static class RejectedSaveForm {
    @NotEmpty public String name;

    @io.mateu.uidl.annotations.Button
    public Object save() {
      return Message.success("Saved");
    }
  }

  /** A rule only the server knows: the message names the fields that are wrong. */
  @SuppressWarnings("unused")
  @UI("/conformance/field-errors")
  @Title("Field errors")
  public static class FieldErrorsPage {
    public String email = "ada@example.com";
    public String code = "X1";

    @io.mateu.uidl.annotations.Action
    public Object create() {
      return io.mateu.uidl.data.Message.invalid("email", "That email is already used")
          .withFieldError("code", "Unknown code");
    }
  }

  /**
   * An action that fails unexpectedly: the error boundary answers "Something went wrong" with a
   * reference id (normalised away, it is per request) and never the exception.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/error-boundary")
  @Title("Error boundary")
  public static class FailingActionPage {
    public String name = "Ada";

    @io.mateu.uidl.annotations.Action
    public Object explode() {
      throw new IllegalStateException("database is down at db-01");
    }
  }

  /**
   * A nested data object: inline into its section ({@code @Inline} — fields {@code supplier-name}…,
   * the nested class's {@code @Toolbar} on the section title row, its {@code @Button} below the
   * content, both dispatched as {@code nested-form-action-supplier-<method>}, an
   * {@code @Action(shortcut)} collected as a component action) and, without {@code @Inline}, a
   * sub-form in an outlined card.
   */
  @SuppressWarnings("unused")
  public static class SupplierInfo {
    public String name = "Acme";
    public String email = "sales@acme.test";

    @io.mateu.uidl.annotations.Toolbar
    @io.mateu.uidl.annotations.Action(shortcut = "ctrl+alt+v")
    public Object verify() {
      return Message.success("Verified " + name);
    }

    @io.mateu.uidl.annotations.Button
    public Object contact() {
      return Message.success("Contacting " + email);
    }
  }

  @SuppressWarnings("unused")
  public static class DeliveryInfo {
    public String city = "Palma";
    public int days = 3;
  }

  /** A nested data object with a lookup, held by {@link StockSupplier}. */
  @SuppressWarnings("unused")
  public static class StockAddress {
    public String street = "Main st";
    @Lookup public String town = "PMI";
  }

  /** A nested data object with a lookup and another object with one. */
  @SuppressWarnings("unused")
  public static class StockSupplier {
    public String name = "Acme";
    @Lookup public String city = "PMI";
    public StockAddress address = new StockAddress();
  }

  /**
   * Lookups in nested forms (nested-lookup): the page declares the search of each under its whole
   * id ({@code search-supplier-address-town}).
   */
  @SuppressWarnings("unused")
  @UI("/conformance/nested-lookup")
  @Title("Nested lookup")
  public static class NestedLookupForm {
    public String reference = "ST-1";
    public StockSupplier supplier = new StockSupplier();
  }

  /** An {@code @Inline} nested object whose fields carry client-rule annotations. */
  @SuppressWarnings("unused")
  public static class ContactInfo {
    @io.mateu.uidl.annotations.Hidden("state.reference == 'internal'")
    public String phone = "600 000 000";

    @io.mateu.uidl.annotations.Disabled public String email = "buyer@acme.test";
  }

  /**
   * Client rules ({@code @Hidden(expr)}, {@code @Disabled}) are the VIEW's own fields' only: the
   * page's {@code @Disabled reference} gets its rule, the {@code @Inline} nested object's fields
   * (drawn as {@code contact-phone}, {@code contact-email}) get none — {@code RuleMapper} reads the
   * view class's fields, not its nested objects'.
   */
  @SuppressWarnings("unused")
  @UI("/conformance/inline-form-rules")
  @Title("Inline form rules")
  public static class InlineFormRules {
    @io.mateu.uidl.annotations.Disabled public String reference = "PO-1";

    @io.mateu.uidl.annotations.Inline public ContactInfo contact = new ContactInfo();
  }

  @SuppressWarnings("unused")
  @UI("/conformance/inline-form")
  @Title("Inline form")
  public static class InlineForm {
    @Section("Order")
    public String reference = "PO-1";

    @Section("Supplier")
    @io.mateu.uidl.annotations.Inline
    public SupplierInfo supplier = new SupplierInfo();

    @Section("Delivery")
    public DeliveryInfo delivery = new DeliveryInfo();
  }

  /**
   * A crud entity holding a plain nested data object ({@link SupplierInfo}, no {@code @Inline}):
   * its record form draws the object as a sub-form whose {@code @Toolbar}/{@code @Button} methods
   * are dispatched as {@code nested-form-action-supplier-<method>}. The form is the ENTITY's
   * server-side component: it advertises those actions and runs them on the nested object hydrated
   * from the flattened state.
   */
  @SuppressWarnings("unused")
  public static class PurchaseOrder implements io.mateu.uidl.interfaces.Identifiable {
    public String id;
    public String reference;
    public SupplierInfo supplier = new SupplierInfo();

    public PurchaseOrder() {}

    PurchaseOrder(String id, String reference) {
      this.id = id;
      this.reference = reference;
    }

    @Override
    public String id() {
      return id;
    }

    @Override
    public String toString() {
      return reference;
    }
  }

  static final List<PurchaseOrder> PURCHASE_ORDERS =
      List.of(new PurchaseOrder("PO-1", "Q3 restock"));

  @UI("/conformance/crud-nested")
  @Title("Purchase orders")
  public static class PurchaseOrdersCrud
      extends io.mateu.core.infra.declarative.orchestrators.crud.AutoCrud<PurchaseOrder> {
    @Override
    public io.mateu.uidl.interfaces.CrudStore<PurchaseOrder> store() {
      return new io.mateu.uidl.interfaces.CrudStore<>() {
        @Override
        public java.util.Optional<PurchaseOrder> findById(String id) {
          return PURCHASE_ORDERS.stream().filter(e -> e.id().equals(id)).findFirst();
        }

        @Override
        public String save(PurchaseOrder entity) {
          return entity.id();
        }

        @Override
        public List<PurchaseOrder> findAll() {
          return PURCHASE_ORDERS;
        }

        @Override
        public void deleteAllById(List<String> ids) {}
      };
    }
  }

  /**
   * Cases pinned on a SECOND request — a case directory with a {@code request.json} ({@code route},
   * {@code consumedRoute}, {@code actionId}, {@code componentState}) is rendered by sending that
   * request to the case's fixture type instead of the first load. Identical in the three runners.
   */
  private static final java.util.Map<String, Class<?>> REQUESTED =
      java.util.Map.ofEntries(
          java.util.Map.entry("app-no-home-content", NoHomeApp.class),
          java.util.Map.entry("crud-search", ProductsCrud.class),
          java.util.Map.entry("action-effects", ActionEffectsPage.class),
          java.util.Map.entry("action-tree-refused", ActionTreePage.class),
          java.util.Map.entry("dense-header-bulk-bar-action", DenseHeaderOrder.class),
          java.util.Map.entry("dense-header-bulk-bar-refused", DenseHeaderOrder.class),
          java.util.Map.entry("collection-detail-tree-view", CatalogueTree.class),
          java.util.Map.entry("drawer", DrawerPage.class),
          java.util.Map.entry("action-panel-overlay", ActionPanelOverlayPage.class),
          java.util.Map.entry(
              "matrix-selection-action", MatrixConformanceFixtures.InventoryStripPage.class),
          java.util.Map.entry(
              "matrix-selection-action-parameters",
              MatrixConformanceFixtures.InventoryStripPage.class),
          java.util.Map.entry("matrix-editor-save", MatrixConformanceFixtures.AllotmentPage.class),
          java.util.Map.entry(
              "matrix-layers-save", MatrixConformanceFixtures.StockLayersPage.class),
          java.util.Map.entry(
              "matrix-layers-window", MatrixConformanceFixtures.StockLayersPage.class),
          java.util.Map.entry("dialog-placement", DialogPlacementPage.class),
          java.util.Map.entry("crud-hidden-in-edit", EmployeesCrud.class),
          java.util.Map.entry("crud-hidden-in-new", EmployeesCrud.class),
          java.util.Map.entry("crud-hidden-constraints-edit", SeatsCrud.class),
          java.util.Map.entry("crud-hidden-constraints-new", SeatsCrud.class),
          java.util.Map.entry("editable-view", ProfileView.class),
          java.util.Map.entry("editable-view-edit", ProfileView.class),
          java.util.Map.entry("foldout-detail", FoldoutDetailView.class),
          java.util.Map.entry("view-toolbar-button", ProductsWithViewButton.class),
          java.util.Map.entry("rejected-save", RejectedSaveForm.class),
          java.util.Map.entry("error-boundary", FailingActionPage.class),
          java.util.Map.entry("field-errors", FieldErrorsPage.class),
          java.util.Map.entry("wizard-step-2", SignUpWizard.class),
          java.util.Map.entry("wizard-accordion", AccordionSignUpWizard.class),
          java.util.Map.entry("wizard-accumulative", AccumulativeSignUpWizard.class),
          java.util.Map.entry("crud-new", ProductsCrud.class),
          java.util.Map.entry("crud-edit", ProductsCrud.class),
          java.util.Map.entry("crud-view", ProductsCrud.class),
          java.util.Map.entry("focus-command", FocusTill.class),
          java.util.Map.entry("record-page-banner-buttons", OverdueStays.class),
          java.util.Map.entry("split-listing", SplitBooks.class),
          java.util.Map.entry("page-back-link-chain", BackLinkChainTab.class),
          java.util.Map.entry("page-back-link-chain-nested", BackLinkChainDeliveryTab.class),
          java.util.Map.entry("page-back-link-code-shell", BackLinkChainTab.class),
          java.util.Map.entry("inline-form-action", InlineForm.class),
          java.util.Map.entry("nested-lookup", NestedLookupForm.class),
          java.util.Map.entry("field-action-run", FieldActionsForm.class),
          java.util.Map.entry("crud-nested-form", PurchaseOrdersCrud.class),
          // the record form's own component: its serverSideType is the ENTITY
          java.util.Map.entry("crud-nested-form-action", PurchaseOrder.class),
          java.util.Map.entry(
              "audit-history-dialog", ParityConformanceFixtures.AuditedPrices.class),
          java.util.Map.entry(
              "audit-history-search", ParityConformanceFixtures.AuditedPrices.class),
          java.util.Map.entry("wizard-completion-error", RefusedSignUpWizard.class),
          java.util.Map.entry("wizard-completed", CompletedSignUpWizard.class),
          java.util.Map.entry("routed-tabs-master", RtCustomerMaster.class),
          java.util.Map.entry("routed-tabs-master-on-tab", RtCustomerMaster.class),
          java.util.Map.entry("routed-tabs-hidden-tab", RtCustomerMaster.class),
          java.util.Map.entry("routed-tabs-default-child", RtSupplierMaster.class),
          java.util.Map.entry("routed-tabs-tab", RtOrdersTab.class),
          java.util.Map.entry("routed-tabs-segment-tab", RtNotesTab.class),
          java.util.Map.entry("routed-tabs-keys", RtVcnPage.class),
          java.util.Map.entry("routed-tabs-key-in-url", RtVcnPage.class),
          java.util.Map.entry("nested-tab-keys", NtHotel.class),
          java.util.Map.entry("nested-form-action-deep", NtHotel.class),
          java.util.Map.entry("lazy-tab", W1Hotel.class),
          java.util.Map.entry("bound-dialog", W1Hotel.class),
          java.util.Map.entry("record-edit-in-place", InPlaceProductsCrud.class),
          java.util.Map.entry("routed-tabs-deep-link", RtCustomerMaster.class),
          java.util.Map.entry("routed-tabs-crud-listing", RtAccountOrders.class),
          java.util.Map.entry("routed-tabs-crud-search", RtAccountOrders.class),
          java.util.Map.entry("routed-tabs-crud-new", RtAccountOrders.class),
          java.util.Map.entry("subresource-page", RtVcnDetail.class),
          java.util.Map.entry("subresource-only", RtOnlySubnets.class),
          java.util.Map.entry("subresource-inline-trap", RtInlineTrap.class),
          java.util.Map.entry("subresource-listing", RtSubnets.class),
          java.util.Map.entry("subresource-search", RtSubnets.class),
          java.util.Map.entry("crud-generated-new", ParityConformanceFixtures.CasesCrud.class),
          java.util.Map.entry("crud-generated-edit", ParityConformanceFixtures.CasesCrud.class),
          java.util.Map.entry("wizard-labels", ParityConformanceFixtures.LabelledWizard.class),
          java.util.Map.entry("wizard-rules-next", ParityConformanceFixtures.RulesWizard.class),
          java.util.Map.entry("wizard-rules-veto", ParityConformanceFixtures.RulesWizard.class),
          java.util.Map.entry("wizard-step-button", ParityConformanceFixtures.RulesWizard.class),
          java.util.Map.entry("wizard-toolbar-run", ParityConformanceFixtures.RulesWizard.class),
          java.util.Map.entry(
              "listing-mapped-values", ParityConformanceFixtures.TicketsListing.class),
          java.util.Map.entry(
              "cell-icons-tones", BackofficeConformanceFixtures.ShipmentsListing.class),
          java.util.Map.entry("group-span", BackofficeConformanceFixtures.OrderItemsListing.class),
          java.util.Map.entry("summary-band", BackofficeConformanceFixtures.PaymentsListing.class),
          java.util.Map.entry(
              "status-field", BackofficeConformanceFixtures.ShipmentStatusForm.class),
          java.util.Map.entry("lookup-column", BackofficeConformanceFixtures.MembersListing.class),
          java.util.Map.entry(
              "lookup-column-search", BackofficeConformanceFixtures.MembersListing.class),
          java.util.Map.entry("bar-cells", BackofficeConformanceFixtures.TraceListing.class),
          java.util.Map.entry("bar-cells-search", BackofficeConformanceFixtures.TraceListing.class),
          java.util.Map.entry(
              "listing-frozen-columns", BackofficeConformanceFixtures.WideOrdersListing.class),
          java.util.Map.entry(
              "grid-layouts", BackofficeConformanceFixtures.SwitchableProductsListing.class));

  /** The cases of several requests in a row ({@link WireSteps}). */
  private static final Set<String> STEPS =
      Set.of(
          "deferred-column", "deferred-column-batch", "deferred-column-stale", "deferred-hidden");

  /** The fixture a step's route opens. */
  private static Class<?> fixtureOf(String path) {
    for (var type : DeferredConformanceFixtures.class.getDeclaredClasses()) {
      var ui = type.getAnnotation(io.mateu.uidl.annotations.UI.class);
      if (ui != null && ui.value().equals(path)) {
        return type;
      }
    }
    throw new IllegalStateException("no fixture for " + path);
  }

  private static final List<String> CASES =
      List.of(
          "focus-command",
          "allow-custom-value",
          "fixed-rows-field",
          "record-page-banner-buttons",
          "split-listing",
          "simple-form",
          "page-header",
          "tabs",
          "zones",
          "zones-band",
          "money-field",
          "banner",
          "fab",
          "separator-text",
          "client-rules",
          "static-view",
          "small-enum-radio",
          "dashboard",
          "collection-detail",
          "collection-detail-tree",
          "collection-detail-tree-view",
          "app-in-code",
          "app-in-code-full",
          "app-widgets",
          "app-widget-supplier",
          "page-favicon",
          "validation",
          "validation-text",
          "validation-locked",
          "validation-unless",
          "validation-read-only-view",
          "foldout-detail",
          "stereotypes",
          "multiline-field",
          "lookup",
          "tree-select",
          "notice",
          "bulleted-list",
          "app-context",
          "app-header-actions",
          "toc",
          "grid-field",
          "status-list",
          "action-panel-inline",
          "compact",
          "page-suppliers",
          "page-title",
          "field-suppliers",
          "access-annotations",
          "crud",
          "listing-filters",
          "listing-navigable",
          "listing-navigable-header",
          "form-grid-row-action",
          "crud-grouped",
          "listing-columns",
          "peer-nav",
          "app-no-home-content",
          "card-menu",
          "app-extras",
          "welcome-banner",
          "crud-search",
          "wizard",
          "rest-source",
          "action-effects",
          "drawer",
          "action-panel-overlay",
          "rejected-save",
          "error-boundary",
          "field-errors",
          "wizard-step-2",
          "wizard-accordion",
          "wizard-accumulative",
          "crud-new",
          "crud-edit",
          "crud-view",
          "generic-components",
          "button-groups",
          "matrix-selection",
          "matrix-selection-action",
          "matrix-selection-action-parameters",
          "matrix-editor",
          "matrix-editor-save",
          "matrix-spreadsheet",
          "matrix-layers",
          "matrix-layers-save",
          "matrix-layers-window",
          "action-tree",
          "action-tree-refused",
          "dense-header-bulk-bar",
          "dense-header-bulk-bar-action",
          "dense-header-bulk-bar-refused",
          "bulk-bar-listing",
          "code",
          "code-review",
          "conversation",
          "tree-title",
          "side-panel",
          "planning-hours",
          "chart",
          "app-context-default",
          "kanban-column-limit",
          "triggers",
          "field-help",
          "field-hints",
          "page-toolbar",
          "form-columns",
          "more-components",
          "calendar-views",
          "auto-save",
          "dialog-placement",
          "action-extras",
          "app-branding",
          "app-back-link",
          "section-options",
          "crud-hidden-in",
          "crud-hidden-in-edit",
          "crud-hidden-in-new",
          "crud-hidden-constraints-edit",
          "crud-hidden-constraints-new",
          "editable-view",
          "editable-view-edit",
          "view-toolbar-button",
          "grid-field-detail",
          "grid-field-in-place",
          "fluent-crudl-options",
          "hero-search-filters",
          "page-no-breadcrumbs",
          "page-breadcrumbs",
          "page-back-link-chain",
          "definition-actions",
          "definition-triggers",
          "definition-proxied-listing",
          "definition-proxied-bulk",
          "app-source-proxied",
          "app-source-no-such-role",
          "app-page-width",
          "density-app",
          "cell-icons-tones",
          "group-span",
          "summary-band",
          "status-field",
          "lookup-column",
          "lookup-column-search",
          "bar-cells",
          "bar-cells-search",
          "listing-frozen-columns",
          "grid-layouts",
          "definition-path-params",
          "definition-path-params-seeded",
          "inline-form",
          "inline-form-action",
          "nested-lookup",
          "field-actions",
          "field-action-run",
          "multilingual-field",
          "bulk-actions",
          "bulk-actions-listing",
          "audit-history",
          "audit-history-dialog",
          "audit-history-search",
          "bulk-actions-unlabeled",
          "wizard-completion-error",
          "wizard-completed",
          "listing-own-actions",
          "wizard-rules",
          "wizard-rules-next",
          "wizard-rules-veto",
          "wizard-step-button",
          "wizard-toolbar-run",
          "crud-nested-form",
          "crud-nested-form-action",
          "inline-form-rules",
          "page-back-link-chain-nested",
          "page-back-link-code-shell",
          "routed-tabs-master",
          "routed-tabs-master-on-tab",
          "routed-tabs-hidden-tab",
          "routed-tabs-default-child",
          "routed-tabs-tab",
          "routed-tabs-segment-tab",
          "routed-tabs-keys",
          "routed-tabs-key-in-url",
          "nested-tab-keys",
          "nested-form-action-deep",
          "lazy-tab",
          "bound-dialog",
          "record-edit-in-place",
          "routed-tabs-deep-link",
          "trail-deep-path",
          "routed-tabs-crud-listing",
          "routed-tabs-crud-search",
          "routed-tabs-crud-new",
          "subresource-page",
          "subresource-only",
          "subresource-inline-trap",
          "subresource-listing",
          "subresource-search",
          // the parity cases of 3.0 GA (ParityConformanceFixtures)
          "page-decorations",
          "page-decorations-supplied",
          "tab-shortcuts",
          "tones",
          "key-figures",
          "tabs-in-sections",
          "listing-column-options",
          "listing-mapped-values",
          "crud-generated-new",
          "crud-generated-edit",
          "wizard-labels",
          "island-data",
          "app-fabs",
          "fab-style",
          "field-decorations",
          "class-rules",
          "banner-options",
          "yaml-partial",
          "yaml-component-ref",
          "yaml-field-types",
          "yaml-template",
          "yaml-eyes-only",
          "yaml-environment",
          // definition-only pages: the ports' YAML parity (the conformance matrix's wire diff)
          "yaml-layout-attributes",
          "yaml-display-components",
          "yaml-form-field-attributes",
          "yaml-menus-buttons",
          "yaml-slot-layouts",
          "deferred-card",
          "deferred-column",
          "deferred-column-batch",
          "deferred-column-stale",
          "deferred-hidden",
          "deferred-yaml-page");

  static TestMateu mateu;

  /**
   * Who asks: a renderer that loads parts after the page. Each {@code deferred-*} case has a {@code
   * fallback.json} too, what one gets that does not say it does.
   */
  private static String renderer = TestMateu.LOADS_LATER;

  @BeforeAll
  static void boot() {
    // The YAML cases first, each on a Mateu of its own: booting (and closing) one re-points the
    // core's process-wide statics, so the shared instance below has to be the last one booted.
    for (var name : CASES) {
      if (Files.isDirectory(corpus().resolve(name).resolve("specs"))) {
        var answer = actualYaml(name, null);
        YAML_ANSWERS.put(name, new Object[] {answer, lastRawBytes});
        for (var also : alsoOf(name).entrySet()) {
          ALSO.put(name + "/" + also.getKey(), actualYaml(name, also.getValue()));
        }
        if (name.startsWith("deferred-")) {
          renderer = null;
          ALSO.put(name + "/fallback", actualYaml(name, null));
          for (var also : alsoOf(name).entrySet()) {
            ALSO.put(name + "/" + also.getKey() + "-fallback", actualYaml(name, also.getValue()));
          }
          renderer = TestMateu.LOADS_LATER;
        }
      }
    }
    mateu =
        TestMateu.withUisAndBeans(
            List.of(
                new ConformanceRoutes(),
                new RoutedTabsRoutes(),
                new ConformanceFlags(),
                new ParityConformanceFixtures.TicketNumbers()),
            FocusTill.class,
            Mail.class,
            FixedRows.class,
            OverdueStays.class,
            SplitBooks.class,
            SimpleForm.class,
            PageHeader.class,
            Tabs.class,
            ZonedForm.class,
            ZonedBandForm.class,
            MoneyField.class,
            BannerPage.class,
            FabPage.class,
            SeparatorText.class,
            ClientRules.class,
            StaticAbout.class,
            SmallEnumRadio.class,
            DashboardPage.class,
            HotelCollection.class,
            CatalogueTree.class,
            AppInCode.class,
            AppInCodeFull.class,
            WidgetsApp.class,
            WidgetSupplierApp.class,
            PageFavicon.class,
            ValidatedForm.class,
            ValidatedTextForm.class,
            LockedFieldsForm.class,
            LockedByPermissionForm.class,
            ReadOnlyValidatedView.class,
            FoldoutDetailView.class,
            Stereotypes.class,
            MultilineFieldForm.class,
            LookupForm.class,
            TreeSelectForm.class,
            NoticePage.class,
            BulletedListPage.class,
            ContextApp.class,
            HeaderActionsApp.class,
            TocPage.class,
            GridField.class,
            StatusListPage.class,
            LinkCloudPage.class,
            CompactPage.class,
            PageSuppliersPage.class,
            PageTitlePage.class,
            FieldSuppliersForm.class,
            AccessAnnotations.class,
            ProductsCrud.class,
            InPlaceProductsCrud.class,
            FilteredBooks.class,
            NavigableBooks.class,
            NavigableBooksWithHeader.class,
            AccountForm.class,
            SalesCrud.class,
            MeasurementsListing.class,
            PeerNavPage.class,
            NoHomeApp.class,
            CardMenuApp.class,
            ExtrasApp.class,
            WelcomeBannerPage.class,
            SignUpWizard.class,
            RestSourceForm.class,
            ActionEffectsPage.class,
            DrawerPage.class,
            RejectedSaveForm.class,
            FailingActionPage.class,
            FieldErrorsPage.class,
            GenericComponentsPage.class,
            ButtonGroupsPage.class,
            MatrixConformanceFixtures.InventoryStripPage.class,
            MatrixConformanceFixtures.AllotmentPage.class,
            MatrixConformanceFixtures.RatesSheetPage.class,
            MatrixConformanceFixtures.StockLayersPage.class,
            ActionTreePage.class,
            DenseHeaderOrder.class,
            BulkBarBooks.class,
            CodePage.class,
            CodeReviewPage.class,
            TreeTitlePage.class,
            ConversationPage.class,
            SidePanelPage.class,
            PlanningHoursPage.class,
            ChartPage.class,
            ContextDefaultApp.class,
            LimitedBoard.class,
            TriggersForm.class,
            FieldHelpForm.class,
            FieldActionsForm.class,
            MultilingualFieldForm.class,
            FieldHintsPage.class,
            PageToolbarForm.class,
            FormColumnsForm.class,
            MoreComponentsPage.class,
            CalendarViewsPage.class,
            AutoSaveForm.class,
            DialogPlacementPage.class,
            ActionExtrasPage.class,
            BrandedApp.class,
            BackLinkApp.class,
            BackLinkParent.class,
            SectionOptionsForm.class,
            EmployeesCrud.class,
            ProfileView.class,
            ProductsWithViewButton.class,
            GridFieldDetail.class,
            GridFieldInPlace.class,
            FluentCrudlOptionsPage.class,
            SeatsCrud.class,
            HeroBooks.class,
            PageNoBreadcrumbs.class,
            PageBreadcrumbs.class,
            InlineForm.class,
            NestedLookupForm.class,
            BulkProductsCrud.class,
            BulkBooks.class,
            UnlabeledBulkBooks.class,
            RefusedSignUpWizard.class,
            CompletedSignUpWizard.class,
            OwnActionBooks.class,
            InlineFormRules.class,
            PurchaseOrdersCrud.class,
            ParityConformanceFixtures.PageDecorationsPage.class,
            ParityConformanceFixtures.SuppliedDecorationsPage.class,
            ParityConformanceFixtures.TabShortcuts.class,
            ParityConformanceFixtures.Tones.class,
            ParityConformanceFixtures.KeyFiguresPage.class,
            ParityConformanceFixtures.TabsInSections.class,
            ParityConformanceFixtures.ShipmentsListing.class,
            ParityConformanceFixtures.TicketsListing.class,
            ParityConformanceFixtures.CasesCrud.class,
            ParityConformanceFixtures.LabelledWizard.class,
            ParityConformanceFixtures.RulesWizard.class,
            ParityConformanceFixtures.IslandDataPage.class,
            ParityConformanceFixtures.FabApp.class,
            ParityConformanceFixtures.StyledFabPage.class,
            ParityConformanceFixtures.FieldDecorations.class,
            ParityConformanceFixtures.ClassRulesForm.class,
            ParityConformanceFixtures.BannerOptionsPage.class,
            ParityConformanceFixtures.AuditedPrices.class,
            BackofficeConformanceFixtures.ShipmentsListing.class,
            BackofficeConformanceFixtures.OrderItemsListing.class,
            BackofficeConformanceFixtures.PaymentsListing.class,
            BackofficeConformanceFixtures.ShipmentStatusForm.class,
            BackofficeConformanceFixtures.MembersListing.class,
            BackofficeConformanceFixtures.TraceListing.class,
            BackofficeConformanceFixtures.WideOrdersListing.class,
            BackofficeConformanceFixtures.SwitchableProductsListing.class,
            DeferredConformanceFixtures.DeferredCardPage.class,
            DeferredConformanceFixtures.OrdersListing.class,
            DeferredConformanceFixtures.BatchOrdersListing.class,
            DeferredConformanceFixtures.DeferredHiddenPage.class,
            DeferredConformanceFixtures.EmployeesListing.class);
    // Like the other backends' runners, no view of the local socket: a relative proxied url fails
    // before any call, whatever listens on this machine's port 8080 (definition-proxied-bulk).
    mateu.withoutSelfBaseUrl();
    // The core test classpath carries a specs/ui/sources.yaml for the catalogue suites; no case
    // declares a source, so it must not leak restSources into the app goldens (the ports run with
    // no catalogue at all).
    try {
      var registry =
          mateu.context().getBean(io.mateu.core.application.runaction.RestSourceRegistry.class);
      var field = registry.getClass().getDeclaredField("catalog");
      field.setAccessible(true);
      field.set(registry, io.mateu.uidl.data.RestSourceCatalog.empty());
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException(e);
    }
  }

  @BeforeEach
  void whoAsks() {
    mateu.renderer(renderer);
  }

  @AfterAll
  static void shutdown() {
    mateu.close();
  }

  // ── The corpus ───────────────────────────────────────────────────────────────────────────────

  /**
   * The wire mapper, configured as the adapters configure theirs — dates as ISO strings rather than
   * numeric tuples, which is what actually travels and what the other servers emit.
   */
  private static final ObjectMapper MAPPER =
      new ObjectMapper()
          .registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule())
          .disable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

  static Path corpus() {
    return Path.of(System.getProperty("user.dir"))
        .resolve("../../../conformance/cases")
        .normalize();
  }

  /**
   * Values that legitimately differ between servers or between runs. Comparing them would make the
   * corpus report noise, and a check that reports noise gets ignored — so they are dropped on both
   * sides rather than argued about.
   *
   * <p>{@code targetComponentId} is NOT one of them: it is the request's initiator ECHOED, the same
   * in every server — dropping it let the ports answer a page load at "ux_main" (a slot only the
   * web client knows) and the Redwood renderer painted the shell with no content.
   */
  private static final Set<String> VOLATILE =
      Set.of("id", "structureHash", "generatedAt", "serverSideType", "homeServerSideType");

  /** Drops volatile members and empty ones, and sorts keys, so two servers can be compared. */
  static JsonNode normalise(JsonNode node) {
    return normalise(node, false);
  }

  /**
   * An ACTION's id is not volatile: it is the name the client sends, so a missing or renamed action
   * is a contract break. Dropped with every generated id, the ports' CRUD forms shipped with dead
   * Save/Edit buttons that no case noticed. Nor is the id of what loads after the page: it is what
   * the client asks for it with.
   */
  static JsonNode normalise(JsonNode node, boolean inActions) {
    if (node.isObject()) {
      var out = MAPPER.createObjectNode();
      var names = new java.util.TreeSet<String>();
      node.fieldNames().forEachRemaining(names::add);
      for (var name : names) {
        if (VOLATILE.contains(name)
            && !(name.equals("id")
                && (inActions || loadsLater(node) || Boolean.getBoolean("conformance.keepIds")))) {
          continue;
        }
        if (name.equals("_pageSeal")) {
          continue; // a token of this server's own: its tests say when a page carries one
        }
        // a row's seals (one per column the server loads): which columns have one is pinned
        if (name.equals("_seals") && node.get(name).isObject()) {
          var masked = out.putObject(name);
          var columns = new java.util.TreeSet<String>();
          node.get(name).fieldNames().forEachRemaining(columns::add);
          columns.forEach(column -> masked.put(column, SEAL_PLACEHOLDER));
          continue;
        }
        // a page's seal (ScopeSeals): a per-run secret and an expiry, so its value is masked
        if (name.equals(SEAL_KEY) && node.get(name).isTextual()) {
          out.put(name, SEAL_PLACEHOLDER);
          continue;
        }
        var value = normalise(node.get(name), name.equals("actions"));
        if (isDefault(value) && !(MEANINGFUL_ZERO.contains(name) && isZero(value))) {
          continue; // absent and default mean the same thing to a renderer
        }
        out.set(name, value);
      }
      return out;
    }
    if (node.isArray()) {
      ArrayNode out = MAPPER.createArrayNode();
      node.forEach(child -> out.add(normalise(child, inActions)));
      return out;
    }
    if (node.isTextual() && REFERENCE.matcher(node.asText()).find()) {
      return MAPPER
          .getNodeFactory()
          .textNode(REFERENCE.matcher(node.asText()).replaceAll("Reference: <ref>"));
    }
    if (node.isTextual() && node.asText().contains(SEAL_KEY + "=")) {
      return MAPPER
          .getNodeFactory()
          .textNode(SEAL.matcher(node.asText()).replaceAll(SEAL_KEY + "=" + SEAL_PLACEHOLDER));
    }
    return node;
  }

  static final String SEAL_KEY = "_seal";
  static final String SEAL_PLACEHOLDER = "<seal>";
  static final java.util.regex.Pattern SEAL = java.util.regex.Pattern.compile("_seal=[^&\"]+");

  /**
   * A request naming {@code <seal>} gets a real one: what the island's page would have sealed — the
   * {@code _subresource/<Host>/<field>} it names, with the state's values of the names its {@code
   * _scope} lists.
   */
  static String withSeal(String route, Class<?> type, java.util.Map<String, Object> state) {
    if (!route.contains(SEAL_PLACEHOLDER)) {
      return route;
    }
    var path = route.split("\\?", 2)[0].replaceAll("^/+", "").split("/");
    var scope = new java.util.LinkedHashMap<String, Object>();
    for (var pair : route.split("\\?", 2)[1].split("&")) {
      var kv = pair.split("=", 2);
      if (kv[0].equals("_scope") && kv.length == 2) {
        for (var n : kv[1].split(",")) {
          if (!n.isBlank()) {
            scope.put(n, state.get(n));
          }
        }
      }
    }
    var seal =
        io.mateu.core.infra.uploads.UploadTickets.issueSeal(
            type.getName(), path[1] + "." + path[2], scope, null);
    return route.replace(
        SEAL_PLACEHOLDER,
        java.net.URLEncoder.encode(seal, java.nio.charset.StandardCharsets.UTF_8));
  }

  /**
   * The error boundary's per-request reference id ("… Reference: 5e7a29f0ad71"): a server's log
   * key, different on every run and in every server, so it is masked — the text around it is not.
   */
  static final java.util.regex.Pattern REFERENCE =
      java.util.regex.Pattern.compile("Reference: [A-Za-z0-9-]+");

  /**
   * Members whose zero value is NOT their absent value: a renderer reads an absent one as a
   * non-zero default, so {@code false}/{@code 0} must be sent explicitly and is kept here — the
   * "absent == default" rule would otherwise hide a producer that omits it. {@code duration} 0 is a
   * sticky toast (absent = the renderer's default timeout); the booleans default to TRUE when
   * absent ({@code visible}, {@code opened}, {@code open}, {@code searchable}, {@code centered},
   * {@code asideSticky}); {@code debounceMillis} 0 is "no debounce" (absent = 800). Identical in
   * the three runners and listed in {@code reference/wire-specification.md}.
   */
  static final Set<String> MEANINGFUL_ZERO =
      Set.of(
          "duration",
          "visible",
          "opened",
          "open",
          "searchable",
          "centered",
          "asideSticky",
          "debounceMillis");

  private static boolean isZero(JsonNode value) {
    return value.isBoolean() || value.isNumber();
  }

  /**
   * Whether a value carries no information. Servers legitimately differ on whether they SEND a
   * member at its default or omit it — Java emits {@code false}/{@code 0}/{@code ""}, the ports
   * omit them — and a renderer cannot tell the two apart. Comparing them would make the corpus
   * report dozens of differences that mean nothing, and a corpus that reports noise gets ignored.
   */
  private static boolean loadsLater(JsonNode node) {
    return node.path("load").isObject() && !node.path("load").isEmpty();
  }

  private static boolean isDefault(JsonNode value) {
    return value.isNull()
        || (value.isArray() && value.isEmpty())
        || (value.isObject() && value.isEmpty())
        || (value.isBoolean() && !value.asBoolean())
        || (value.isNumber() && value.asDouble() == 0d)
        || (value.isTextual() && value.asText().isEmpty());
  }

  /**
   * Cases whose first load answers a MEDIATOR shell (a CRUD, or a listing promoted to one): the
   * browser then loads the content through it with the route consumed. The ports answer that
   * content directly, so the corpus pins the content load — the screen the user actually sees.
   *
   * <p>What it does NOT pin is the mediator PROTOCOL around it, which is structural: Java's listing
   * advertises only its own actions and lets New/View/Delete bubble to the mediator, and carries
   * the mediator's private routing state ({@code _route}, {@code idFieldForRow}); the ports have no
   * mediator and answer every action in place. So for these cases the content component's {@code
   * actions} and the fragment's {@code initialData}/{@code state} are left out on every side (see
   * {@link #withoutMediatorProtocol}); everything the renderer draws is pinned.
   */
  private static final java.util.Map<String, Class<?>> MEDIATED =
      java.util.Map.of(
          "crud", ProductsCrud.class,
          "crud-grouped", SalesCrud.class,
          "listing-navigable", NavigableBooks.class,
          "listing-navigable-header", NavigableBooksWithHeader.class,
          "listing-own-actions", OwnActionBooks.class,
          "crud-hidden-in", EmployeesCrud.class,
          "bulk-actions", BulkProductsCrud.class);

  /**
   * Cases loaded by a plain sync whose component is a mediator all the same: the wizard advertises
   * a {@code *} catch-all and keeps its position in its own state, while the ports list
   * next/back/skip/the completion and keep {@code __step}. Their actions and state stay out on
   * every side, exactly as for {@link #MEDIATED}; everything the wizard draws is pinned.
   */
  private static final Set<String> MEDIATOR_PROTOCOL_ONLY =
      Set.of(
          "wizard",
          "wizard-step-2",
          "wizard-accordion",
          "wizard-accumulative",
          "wizard-labels",
          "wizard-rules",
          "wizard-rules-next",
          "wizard-rules-veto",
          "wizard-step-button",
          "wizard-toolbar-run",
          "wizard-completed",
          "crud-generated-new",
          "crud-generated-edit",
          "crud-new",
          "subresource-listing",
          "routed-tabs-crud-new",
          "routed-tabs-crud-listing",
          "crud-edit",
          "crud-view",
          "record-page-banner-buttons",
          "split-listing",
          "record-edit-in-place",
          "crud-hidden-in-edit",
          "crud-hidden-in-new",
          "crud-hidden-constraints-edit",
          "crud-hidden-constraints-new",
          "crud-nested-form",
          "editable-view",
          "editable-view-edit",
          "foldout-detail",
          "view-toolbar-button");

  /**
   * A YAML case: its {@code specs/ui/} directory is served as the classpath's {@code specs/ui/**}
   * (everything else from the test classpath) to a Mateu booted for it alone, and its {@code
   * request.json} route is loaded — the ports point their specs directory at the same files.
   */
  private static JsonNode actualYaml(String name, String otherRoute) {
    try {
      var request =
          MAPPER.readTree(Files.readString(corpus().resolve(name).resolve("request.json")));
      var root = corpus().resolve(name).toUri().toURL();
      var thread = Thread.currentThread();
      var previous = thread.getContextClassLoader();
      var overlay = new SpecsOverlay(root, WireConformanceTest.class.getClassLoader());
      thread.setContextClassLoader(overlay);
      // a case may name the deployment's environment (specs/ui/environments/<name>.yaml): set for
      // the Mateu booted for it alone, as the deployment would (-Dmateu.environment)
      var environment = request.path("environment").asText(null);
      if (environment != null) System.setProperty("mateu.environment", environment);
      try (var yaml = TestMateu.withUis().withoutSelfBaseUrl().renderer(renderer)) {
        return roundTrip(
            yaml.run(
                io.mateu.dtos.RunActionRqDto.builder()
                    .route(otherRoute != null ? otherRoute : request.path("route").asText(""))
                    .consumedRoute(
                        request.has("consumedRoute") ? request.get("consumedRoute").asText() : null)
                    .actionId(request.path("actionId").asText(""))
                    .componentState(mapOf(request.get("componentState")))
                    .parameters(mapOf(request.get("parameters")))
                    .build()));
      } finally {
        thread.setContextClassLoader(previous);
        if (environment != null) System.clearProperty("mateu.environment");
      }
    } catch (IOException e) {
      throw new RuntimeException(e);
    }
  }

  /** The other pages of a YAML case ({@code also} in its request.json): golden name → route. */
  private static java.util.Map<String, String> alsoOf(String name) {
    var out = new java.util.LinkedHashMap<String, String>();
    try {
      MAPPER
          .readTree(Files.readString(corpus().resolve(name).resolve("request.json")))
          .path("also")
          .fields()
          .forEachRemaining(one -> out.put(one.getKey(), one.getValue().asText()));
    } catch (IOException e) {
      throw new RuntimeException(e);
    }
    return out;
  }

  /** What each of them answered, by {@code case/golden}. */
  private static final java.util.Map<String, JsonNode> ALSO = new java.util.TreeMap<>();

  /** A request.json object as a plain map (empty when the file does not carry it). */
  @SuppressWarnings("unchecked")
  private static java.util.Map<String, Object> mapOf(JsonNode node) {
    return node == null ? java.util.Map.of() : MAPPER.convertValue(node, java.util.Map.class);
  }

  /** Serves {@code specs/ui/**} from one case directory; everything else from the parent. */
  static final class SpecsOverlay extends ClassLoader {
    private final java.net.URLClassLoader specs;

    SpecsOverlay(java.net.URL root, ClassLoader parent) {
      super(parent);
      this.specs = new java.net.URLClassLoader(new java.net.URL[] {root}, null);
    }

    private static boolean isSpec(String name) {
      return name.startsWith("specs/ui") || name.startsWith("/specs/ui");
    }

    @Override
    public java.net.URL getResource(String name) {
      return isSpec(name) ? specs.getResource(name) : super.getResource(name);
    }

    @Override
    public java.util.Enumeration<java.net.URL> getResources(String name) throws IOException {
      return isSpec(name) ? specs.getResources(name) : super.getResources(name);
    }
  }

  /** The YAML cases' answers (and raw sizes), rendered in {@link #boot()}. */
  private static final java.util.Map<String, Object[]> YAML_ANSWERS = new java.util.HashMap<>();

  private static JsonNode actual(String route) {
    return withoutEmbeddedMediatorActions(answered(route));
  }

  private static JsonNode answered(String route) {
    if (YAML_ANSWERS.get(route) instanceof Object[] answer) {
      lastRawBytes = (Integer) answer[1];
      return ((JsonNode) answer[0]).deepCopy();
    }
    var requested = REQUESTED.get(route);
    var requestFile = corpus().resolve(route).resolve("request.json");
    if (STEPS.contains(route)) {
      try {
        var sizes = new int[1];
        var answers =
            WireSteps.run(
                mateu,
                MAPPER,
                MAPPER.readTree(Files.readString(requestFile)),
                "/conformance/" + route,
                WireConformanceTest::fixtureOf,
                MAPPER::valueToTree,
                increment -> {
                  var answer = roundTrip(increment);
                  sizes[0] += lastRawBytes;
                  return answer;
                });
        lastRawBytes = sizes[0];
        return answers;
      } catch (IOException e) {
        throw new RuntimeException(e);
      }
    }
    if (requested != null && Files.exists(requestFile)) {
      try {
        var request = MAPPER.readTree(Files.readString(requestFile));
        @SuppressWarnings("unchecked")
        java.util.Map<String, Object> state =
            request.has("componentState")
                ? MAPPER.convertValue(request.get("componentState"), java.util.Map.class)
                : java.util.Map.of();
        var answer =
            roundTrip(
                mateu.run(
                    io.mateu.dtos.RunActionRqDto.builder()
                        .route(withSeal(request.path("route").asText(""), requested, state))
                        .consumedRoute(
                            request.has("consumedRoute")
                                ? request.get("consumedRoute").asText()
                                : null)
                        .actionId(request.path("actionId").asText(""))
                        // a request.json naming "serverSideType": null is a FRESH load (no type
                        // yet)
                        .serverSideType(
                            request.has("serverSideType")
                                ? (request.get("serverSideType").isNull()
                                    ? null
                                    : request.get("serverSideType").asText())
                                : requested.getName())
                        .componentState(state)
                        .parameters(
                            request.has("parameters")
                                ? MAPPER.convertValue(
                                    request.get("parameters"), java.util.Map.class)
                                : null)
                        .origin(
                            request.has("origin")
                                ? new io.mateu.dtos.ActionOriginDto(
                                    request.get("origin").path("kind").asText(null),
                                    request.get("origin").path("controlId").asText(null),
                                    request.get("origin").path("fieldId").asText(null))
                                : null)
                        .build()));
        if (MEDIATED_FORMS.contains(route)) {
          answer = withoutMediatedRoute(answer);
        }
        if (ACTIONS_UNPINNED.contains(route)) {
          answer = withoutPageActions(answer);
        }
        return MEDIATOR_PROTOCOL_ONLY.contains(route)
            ? withoutMediatorProtocol(answer, FORM_STATE_PINNED.contains(route))
            : answer;
      } catch (IOException e) {
        throw new RuntimeException(e);
      }
    }
    var path = "/conformance/" + route;
    var mediated = MEDIATED.get(route);
    var increment =
        mediated == null
            ? mateu.sync(path)
            : mateu.run(
                io.mateu.dtos.RunActionRqDto.builder()
                    .route(path)
                    .consumedRoute(path)
                    .serverSideType(mediated.getName())
                    .actionId("")
                    .initiatorComponentId("c1_app")
                    .componentState(java.util.Map.of())
                    .build());
    if (mediated != null || MEDIATOR_PROTOCOL_ONLY.contains(route)) {
      return withoutMediatorProtocol(
          mediated != null ? withoutEchoOf("c1_app", roundTrip(increment)) : roundTrip(increment));
    }
    if (ACTIONS_UNPINNED.contains(route)) {
      return withoutPageActions(roundTrip(increment));
    }
    return roundTrip(increment);
  }

  /**
   * Drops the actions an embedded crud's wrapper claims ({@code _embeddedMediator}): it is the same
   * mediator protocol the mediated cases leave out — the ports have no mediator, and answer the
   * embedded listing's actions in place. {@code RecordPatternSyncTest} pins that it claims them.
   */
  private static JsonNode withoutEmbeddedMediatorActions(JsonNode node) {
    if (node instanceof com.fasterxml.jackson.databind.node.ObjectNode object
        && object.path("initialData").has("_embeddedMediator")
        && object.path("actions").findValuesAsText("id").contains("action-on-row-*")) {
      object.remove("actions");
    }
    node.forEach(WireConformanceTest::withoutEmbeddedMediatorActions);
    return node;
  }

  /**
   * Cases whose page advertises several bare {@code @Action} methods side by side — the
   * CollectionDetail archetype's {@code search}, {@code view}, {@code selectCollectionItem} and
   * {@code filterCollection}. Java advertises them in the JVM's method order, which is unspecified,
   * so the page's {@code actions} stay out on every side (as for the wizard); each server's own
   * tests assert the four ids as a set. Everything else — the listing, the rows, the state ({@code
   * _selectedId}) — is pinned. Identical in the three runners.
   */
  static final Set<String> ACTIONS_UNPINNED =
      Set.of("collection-detail", "collection-detail-tree", "collection-detail-tree-view");

  /** Drops the {@code actions} of every fragment's component (see {@link #ACTIONS_UNPINNED}). */
  static JsonNode withoutPageActions(JsonNode increment) {
    for (var fragment : increment.path("fragments")) {
      if (fragment.get("component") instanceof com.fasterxml.jackson.databind.node.ObjectNode c) {
        c.remove("actions");
      }
    }
    return increment;
  }

  /**
   * The answer without the targets that echo {@code initiator}: the mediated cases are loaded the
   * way the CRUD mediator loads them (from its {@code c1_app} App), which the ports — no mediator —
   * never do, so that echo is mediator protocol. Every other target is pinned: an answer to a
   * request with no initiator echoes an EMPTY one in the three servers.
   */
  private static JsonNode withoutEchoOf(String initiator, JsonNode increment) {
    for (var key : List.of("fragments", "commands")) {
      for (var item : increment.path(key)) {
        if (item instanceof com.fasterxml.jackson.databind.node.ObjectNode o
            && initiator.equals(o.path("targetComponentId").asText(null))) {
          o.remove("targetComponentId");
        }
      }
    }
    return increment;
  }

  /**
   * The CRUD's record forms (new / edit / view): Java's mediator answers them on the CRUD's own
   * route (the mediator's, the one every later action is sent back to), the ports — which have no
   * mediator — on the record's route ({@code /new}, {@code /P-001/edit}). Which route a component
   * answers on is the mediator protocol; everything the form draws is pinned. Identical in the
   * three runners.
   */
  static final Set<String> MEDIATED_FORMS =
      Set.of(
          "record-page-banner-buttons",
          "split-listing",
          "crud-generated-new",
          "crud-generated-edit",
          "crud-new",
          "subresource-listing",
          "routed-tabs-crud-new",
          "routed-tabs-crud-listing",
          "crud-edit",
          "crud-view",
          "record-edit-in-place",
          "crud-hidden-in-edit",
          "crud-hidden-in-new",
          "crud-hidden-constraints-edit",
          "crud-hidden-constraints-new",
          "crud-nested-form",
          "editable-view",
          "editable-view-edit",
          "foldout-detail",
          "view-toolbar-button");

  static JsonNode withoutMediatedRoute(JsonNode increment) {
    for (var fragment : increment.path("fragments")) {
      if (fragment.get("component") instanceof com.fasterxml.jackson.databind.node.ObjectNode c) {
        c.remove("route");
      }
    }
    return increment;
  }

  /** Drops the mediator protocol of a mediated case — identical in the three runners. */
  /**
   * Mediated record forms whose FORM state is pinned all the same: the record's field values (what
   * a new child under a record master starts with — its {@code customerId}) are the form's, only
   * the mediator's private {@code _}-prefixed routing keys are protocol. Identical in the three
   * runners.
   */
  static final Set<String> FORM_STATE_PINNED =
      Set.of("routed-tabs-crud-new", "crud-generated-new", "crud-generated-edit");

  static JsonNode withoutMediatorProtocol(JsonNode increment) {
    return withoutMediatorProtocol(increment, false);
  }

  static JsonNode withoutMediatorProtocol(JsonNode increment, boolean keepFormState) {
    for (var fragment : increment.path("fragments")) {
      if (keepFormState) {
        withoutPrivateKeys(fragment.get("state"));
        if (fragment.get("component") != null)
          withoutPrivateKeys(fragment.get("component").get("initialData"));
      } else {
        ((com.fasterxml.jackson.databind.node.ObjectNode) fragment).remove("state");
      }
      if (fragment.get("component") instanceof com.fasterxml.jackson.databind.node.ObjectNode c) {
        // the mediator's own actions (create/save, their bubbling) are protocol; a nested data
        // object's actions are the FORM's — the record form advertises what its sub-forms dispatch
        if (c.get("actions") instanceof com.fasterxml.jackson.databind.node.ArrayNode actions) {
          for (int i = actions.size() - 1; i >= 0; i--) {
            if (!actions.get(i).path("id").asText("").startsWith("nested-form-action-")) {
              actions.remove(i);
            }
          }
          if (actions.isEmpty()) c.remove("actions");
        }
        if (!keepFormState) c.remove("initialData");
        // the mediator's own refresh subscriptions ("mateu-crud:*" events — a delete or a drawer
        // save tells the listing to search again); the ports re-render the listing in place
        if (c.get("triggers") instanceof com.fasterxml.jackson.databind.node.ArrayNode triggers) {
          for (int i = triggers.size() - 1; i >= 0; i--) {
            if (triggers.get(i).path("eventName").asText("").startsWith("mateu-crud:")) {
              triggers.remove(i);
            }
          }
        }
      }
    }
    return increment;
  }

  private static void withoutPrivateKeys(JsonNode state) {
    if (state instanceof com.fasterxml.jackson.databind.node.ObjectNode o) {
      var names = new java.util.ArrayList<String>();
      o.fieldNames().forEachRemaining(names::add);
      names.stream().filter(n -> n.startsWith("_")).forEach(o::remove);
    }
  }

  /** The size of the last increment {@link #roundTrip} serialised, as it travels (UTF-8 bytes). */
  private static int lastRawBytes;

  private static JsonNode roundTrip(Object increment) {
    // Round-trip through text so a BigDecimal (DecimalNode) and the same value read back from the
    // golden (DoubleNode) compare equal: they serialise to the identical "1250.5", and it is that
    // serialised form the corpus pins — not Jackson's in-memory numeric node type.
    try {
      var json = MAPPER.writeValueAsString(increment);
      lastRawBytes = json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
      return normalise(MAPPER.readTree(json));
    } catch (IOException e) {
      throw new RuntimeException(e);
    }
  }

  @Test
  void everyCaseMatchesTheCorpus() throws IOException {
    var write = Boolean.getBoolean("conformance.write");
    for (var name : CASES) {
      var actual = actual(name);
      var file = corpus().resolve(name).resolve("expected.json");
      if (write) {
        Files.createDirectories(file.getParent());
        Files.writeString(
            file, MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(actual) + "\n");
        continue;
      }
      assertThat(Files.exists(file))
          .as("golden for '%s' (generate it with -Dconformance.write=true)", name)
          .isTrue();
      assertThat(actual)
          .as("case '%s' — the reference no longer produces what the corpus pins", name)
          .isEqualTo(MAPPER.readTree(Files.readString(file)));
    }
  }

  @Test
  void aRendererThatDoesNotLoadLaterGetsTheFallback() throws IOException {
    mateu.renderer(null);
    var cases =
        CASES.stream()
            .filter(name -> name.startsWith("deferred-") && !YAML_ANSWERS.containsKey(name))
            .toList();
    assertThat(cases).isNotEmpty();
    for (var name : cases) {
      var actual = actual(name);
      var file = corpus().resolve(name).resolve("fallback.json");
      if (Boolean.getBoolean("conformance.write")) {
        Files.writeString(
            file, MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(actual) + "\n");
        continue;
      }
      assertThat(actual)
          .as("the fallback of '%s'", name)
          .isEqualTo(MAPPER.readTree(Files.readString(file)));
    }
  }

  @Test
  void theOtherPagesOfACaseMatchTheirGoldens() throws IOException {
    assertThat(ALSO).isNotEmpty();
    for (var one : ALSO.entrySet()) {
      var file = corpus().resolve(one.getKey() + ".json");
      if (Boolean.getBoolean("conformance.write")) {
        Files.writeString(
            file,
            MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(one.getValue()) + "\n");
        continue;
      }
      assertThat(one.getValue())
          .as("golden '%s'", one.getKey())
          .isEqualTo(MAPPER.readTree(Files.readString(file)));
    }
  }

  /**
   * The response-size budget: the RAW wire JSON (before normalisation — what the browser downloads)
   * of every corpus screen stays under the ceiling pinned in {@code
   * src/test/resources/perf/response-size-budget.json} (measured + 10%). Sizes are deterministic,
   * so this gates where a latency check could not: a mapper that starts emitting a duplicated
   * subtree, empty husks or a whole catalogue per screen fails here instead of slowing every app.
   *
   * <p>Re-baseline (a reviewed change, saying why in the file's {@code reason}) with {@code
   * -Dresponse.size.write=true}.
   */
  @Test
  void everyCaseStaysWithinItsResponseSizeBudget() throws IOException {
    var file =
        Path.of(System.getProperty("user.dir"))
            .resolve("src/test/resources/perf/response-size-budget.json");
    var measured = new java.util.TreeMap<String, Integer>();
    for (var name : CASES) {
      actual(name);
      measured.put(name, lastRawBytes);
    }
    if (Boolean.getBoolean("response.size.write")) {
      var out = MAPPER.createObjectNode();
      out.put(
          "note",
          "Ceiling per corpus screen = raw wire JSON bytes measured + 10%. Raise one only as a"
              + " reviewed change, saying why in 'reason'. Regenerate with"
              + " -Dresponse.size.write=true.");
      out.put("reason", System.getProperty("response.size.reason", "baseline 2026-11"));
      var ceilings = out.putObject("ceilings");
      var raw = out.putObject("measured");
      measured.forEach(
          (name, bytes) -> {
            ceilings.put(name, (int) Math.ceil(bytes * 1.10));
            raw.put(name, bytes);
          });
      Files.createDirectories(file.getParent());
      Files.writeString(
          file, MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(out) + "\n");
      return;
    }
    assertThat(Files.exists(file))
        .as("response-size budget (generate it with -Dresponse.size.write=true)")
        .isTrue();
    var ceilings = MAPPER.readTree(Files.readString(file)).path("ceilings");
    var over = new ArrayList<String>();
    measured.forEach(
        (name, bytes) -> {
          var ceiling = ceilings.path(name);
          if (ceiling.isMissingNode()) {
            over.add(name + ": no ceiling (re-baseline with -Dresponse.size.write=true)");
          } else if (bytes > ceiling.asInt()) {
            over.add(name + ": " + bytes + " bytes > ceiling " + ceiling.asInt());
          }
        });
    assertThat(over).as("corpus screens over their response-size budget").isEmpty();
  }

  /**
   * Every case of the corpus is rendered here: a case directory without a Java fixture would be a
   * spec no reference produces, checked (or silently skipped) by the ports alone.
   */
  @Test
  void everyCaseOfTheCorpusHasAFixture() throws IOException {
    try (var dirs = Files.list(corpus())) {
      assertThat(dirs.filter(Files::isDirectory).map(d -> d.getFileName().toString()))
          .containsExactlyInAnyOrderElementsOf(CASES);
    }
  }

  @Test
  void normalisationDropsWhatServersMayLegitimatelyDisagreeOn() throws IOException {
    var raw =
        MAPPER.readTree(
            "{\"id\":\"generated-7\",\"type\":\"Page\",\"badges\":[],\"subtitle\":null,\"title\":\"X\"}");
    assertThat(normalise(raw).toString()).isEqualTo("{\"title\":\"X\",\"type\":\"Page\"}");
  }

  @Test
  void normalisationIsStableRegardlessOfKeyOrder() throws IOException {
    var one = MAPPER.readTree("{\"b\":1,\"a\":2}");
    var other = MAPPER.readTree("{\"a\":2,\"b\":1}");
    assertThat(normalise(one)).isEqualTo(normalise(other));
  }
}
