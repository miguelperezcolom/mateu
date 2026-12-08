// Corpus fixtures for the cases closed after v1 (supplier interfaces, page title, app-shell
// extras, wizard layouts, the auditable crud). Same semantics and class names as the Java, .NET
// and Python fixtures.
import * as fl from "../../src/index.js";
import {
  AppHeaderAction,
  AuditEntry,
  Listing,
  ListingData,
  type Auditable,
  AppVariant,
  PageBanner,
  UICommand,
  app,
  cssClasses,
  drawerClosed,
  favicon,
  logo,
  menuItem,
  pageTitle,
  pageWidth,
  style,
  subtitle,
  title,
  ui,
  widget,
  type AppShell,
  type AppSupplier,
  type WidgetSupplier,
} from "../../src/index.js";
import type {
  BannerSupplier,
  ButtonsSupplier,
  ColspanSupplier,
  CommandSupplier,
  DescriptionSupplier,
  DisabledSupplier,
  HeaderBadgesSupplier,
  LabelSupplier,
  PageTitleSupplier,
  PageWidthSupplier,
  ReadOnlySupplier,
  RequiredSupplier,
  StereotypeSupplier,
  StyleSupplier,
  SubtitleSupplier,
  TitleSupplier,
  ToolbarSupplier,
  VisibilitySupplier,
} from "../../src/index.js";

@ui("/conformance/page-suppliers")
@title("Declared title")
@pageTitle("Declared tab title")
@subtitle("Declared subtitle")
class PageSuppliersPage
  implements PageTitleSupplier, TitleSupplier, SubtitleSupplier, BannerSupplier, HeaderBadgesSupplier, ToolbarSupplier, ButtonsSupplier, PageWidthSupplier, CommandSupplier
{
  name = "Ada";

  refresh(): void {}
  save(): void {}

  pageTitle() {
    return "Booking 42 — Hotel";
  }
  title() {
    return "Booking 42";
  }
  subtitle() {
    return "Arrives today";
  }
  banners() {
    return [new PageBanner("WARNING", "Overbooked", "Two rooms short", true, 30)];
  }
  headerBadges() {
    return [new fl.Badge({ text: "VIP" }), new fl.Badge({ text: " " })];
  }
  toolbar() {
    return [new fl.Button({ label: "Refresh", actionId: "refresh", buttonStyle: "primary" })];
  }
  buttons() {
    return [new fl.Button({ label: "Save", actionId: "save" })];
  }
  pageWidth() {
    return "fullWidth" as const;
  }
  commands() {
    return [UICommand.announce("Booking loaded")];
  }
}

@ui("/conformance/page-title")
@pageTitle("Reports — Hotel")
@pageWidth("edgeToEdge")
class PageTitlePage {
  name = "Ada";
}

@ui("/conformance/field-suppliers")
@title("Field suppliers")
class FieldSuppliersForm
  implements LabelSupplier, DescriptionSupplier, StyleSupplier, StereotypeSupplier, ColspanSupplier, DisabledSupplier, RequiredSupplier, ReadOnlySupplier, VisibilitySupplier
{
  name = "Ada";
  notes = "Quiet room";
  code = "X1";
  secret = "s";
  email = "ada@example.com";
  phone = "555";
  city = "Palma";

  labelOf(field: string) {
    return field === "name" ? "Guest name" : null;
  }
  descriptionOf(field: string) {
    return field === "notes" ? "Shown to housekeeping" : null;
  }
  styleOf(field: string) {
    return field === "code" ? "color: red;" : null;
  }
  stereotypeOf(field: string) {
    return field === "notes" ? "textarea" : null;
  }
  colspanOf(field: string) {
    return field === "city" ? 2 : 0;
  }
  isDisabled(member: string) {
    return member === "phone";
  }
  isRequired(field: string) {
    return field === "email";
  }
  isReadOnly(field: string) {
    return field === "code";
  }
  isHidden(field: string) {
    return field === "secret";
  }
}

@ui("/conformance/app-in-code-full")
@app("Full app in code")
class AppInCodeFull implements AppSupplier {
  getApp(): AppShell {
    return {
      title: "Full app in code",
      subtitle: "Every member",
      homeRoute: "/a",
      homeBaseUrl: "https://orders.example.com",
      homeServerSideType: "com.example.OrdersHome",
      homeUriPrefix: "/orders",
      homeConsumedRoute: "/orders",
      variant: AppVariant.MENU_ON_LEFT,
      layout: "SPLIT",
      favicon: "/favicon.png",
      logo: "/logo.png",
      drawerClosed: true,
      style: "background: white",
      cssClasses: "branded",
      accentColor: "#00796b",
      themeToggle: true,
      commandCenter: true,
      accessKeys: true,
      mobileQr: true,
      liveUpdates: true,
      idleTimeoutMinutes: 15,
      idleWarningSeconds: 30,
      idleSignOutUrl: "/bye",
      shortcuts: [{ key: "f9", route: "/a", label: "Go to A" }],
      headerValues: [{ id: "businessDate", label: "Business date", value: "2026-12-06" }],
      contextSelectors: [
        {
          fieldName: "hotel",
          label: "Hotel",
          options: [
            { value: "h1", label: "Hotel One" },
            { value: "h2", label: "Hotel Two" },
          ],
        },
      ],
      headerActions: [new AppHeaderAction("refresh", "Refresh", "vaadin:refresh")],
      ai: { sse: "/ai/sse", followLabel: "Follow", followingLabel: "Following" },
      widgets: [new fl.Text({ text: "Hello widget" })],
      menu: [
        { label: "A", route: "/a" },
        { label: "B", route: "/b" },
      ],
    };
  }
}

@ui("/conformance/app-widgets")
@app("Widgets app")
@logo("/logo.png")
@favicon("/favicon.png")
@drawerClosed()
@style("background: white")
@cssClasses("branded")
class WidgetsApp {
  @widget() greeting = new fl.Text({ text: "Hello widget" });

  @menuItem("Home")
  home(): void {}
}

@ui("/conformance/app-widget-supplier")
@app("Supplied widgets app")
class WidgetSupplierApp implements WidgetSupplier {
  widgets() {
    return [new fl.Text({ text: "First widget" }), new fl.Text({ text: "Second widget" })];
  }

  @menuItem("Home")
  home(): void {}
}

@ui("/conformance/page-favicon")
@title("Page with its own icon")
@favicon("/page-icon.png")
class PageFavicon {
  name = "Ada";
}

class PriceRow {
  id = "";
  product = "";
  constructor(id = "", product = "") {
    this.id = id;
    this.product = product;
  }
}

@ui("/conformance/audit-history")
@title("Prices")
class AuditedPrices extends Listing(PriceRow) implements Auditable {
  search() {
    const rows = [new PriceRow("p1", "Coffee")];
    return new ListingData(rows, rows.length, rows.length);
  }

  history() {
    const saved = new Date(2026, 10, 2, 10, 30);
    const rows = [
      new AuditEntry(saved, "ada", "update", "price", "4.5", "5.0"),
      new AuditEntry(saved, "ada", "update", "currency", "USD", "EUR"),
      new AuditEntry(new Date(2026, 9, 1, 9, 0), "bob", "create", "price", null, "4.5"),
    ];
    return new ListingData(rows, rows.length, rows.length);
  }
}

export const gapCases: Record<string, Function> = {
  "audit-history": AuditedPrices,
  "audit-history-dialog": AuditedPrices,
  "audit-history-search": AuditedPrices,
  "app-in-code-full": AppInCodeFull,
  "app-widgets": WidgetsApp,
  "app-widget-supplier": WidgetSupplierApp,
  "page-favicon": PageFavicon,

  "page-suppliers": PageSuppliersPage,
  "page-title": PageTitlePage,
  "field-suppliers": FieldSuppliersForm,
};
