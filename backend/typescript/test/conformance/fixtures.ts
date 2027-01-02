// The corpus fixtures: one class per case with the SAME semantics as the Java, .NET and Python
// fixtures (same routes, fields, declarations). Class names match the other ports' (the page's
// `pageTitle` is the class name humanized).
import {
  confirmOnNavigationIfDirty,
  multiline,
  banner,
  Chart,
  date,
  disabled,
  enumOf,
  fab,
  hidden,
  kpi,
  Message,
  money,
  overline,
  plainText,
  section,
  separatorBefore,
  staticView,
  subtitle,
  tab,
  textField,
  timestamp,
  title,
  type,
  ui,
  zones,
  autoLayout,
  required,
  min,
  max,
  length,
  pattern,
  readOnly,
  readOnlyUnless,
  stereotype,
  password,
  app,
  appContext,
  Code,
  MessageInput,
  PlanningBoard,
  MessageList,
  Kanban,
  menuItem,
  AppHeaderAction,
  AppVariant,
  type AppShell,
  type AppSupplier,
  type AppActionsSupplier,
  treeSelect,
  Notice,
  FormField,
  CommentThread,
  autoSave,
  bool,
  trigger,
  subscribeTo,
  help,
  sliderMin,
  sliderMax,
  toolbar,
  bulletedList,
  type ComponentTreeSupplier,
  toc,
  listOf,
  label,
  onRowSelected,
  StatusList,
  ActionPanel,
  compact,
  eyesOnly,
  button,
  disabledUnless,
  decimal,
  dateTime,
  text,
  Crud,
  Listing,
  viewToolbarButton,
  listToolbarButton,
  actionOptions,
  groupBy,
  aggregate,
  action,
  Drawer,
  Dialog,
  Text,
  mainFilter,
  pageSize,
  hiddenInList,
  hiddenInView,
  hiddenInEditor,
  hiddenInCreate,
  integer,
  inline,
  shortcut,
  Wizard,
  step,
  wizardCompletionAction,
  wizardLabels,
  wizardLayout,
  noBreadcrumbs,
  breadcrumbs,
  pageAvatar,
  pageHeader,
  pageFooter,
  Avatar,
  priority,
  columnWidth,
  line,
  fieldStyle,
  tooltip,
  status,
  mappedValue,
  ListingData,
  generatedValue,
  editableOnlyWhenCreating,
  style,
  cssClasses,
  useRadioButtons,
  optionsLayout,
  divStyle,
  notice,
  rule,
  validation,
  welcomeBanner,
  Dashboard,
  MetricCard,
  MetricTrend,
  panel,
  lookup,
  fieldAction,
  details,
  detailForm,
  type ActionRequest,
  AutoEditableView,
  foldoutDetail,
  Form,
  Button,
  splitButton,
  buttonGroup,
  ActionSection,
  menuSeparator,
  VerticalLayout,
  Breadcrumbs,
  Icon,
  Notification,
  Element,
  Tooltip,
  Details,
  SplitLayout,
  ConfirmDialog,
  restOptions,
  HeroSearchListing,
  multilingual,
  EmbeddedView,
  ListingComponent,
  recordPage,
  RouteEntrySupplier,
  type RouteEntry,
  typeName,
  PageBanner,
  UICommand,
  allowCustomValue,
  notCreatable,
  notDeletable,
  splitCrud,
} from "../../src/index.js";
import { moreCases } from "./fixtures-more.js";
import { matrixCases } from "./matrixFixtures.js";
import { backofficeCases } from "./fixtures-backoffice.js";
import { gapCases } from "./fixtures-gaps.js";
import { routedTabsCases, routedTabsClasses } from "./routedTabsFixtures.js";
import { deepNestingCases, deepNestingClasses } from "./deepNestingFixtures.js";
import type { Fixtures } from "./runner.js";
import { YamlCase } from "./runner.js";

enum Colour {
  red = "red",
  green = "green",
  blue = "blue",
}

@ui("/conformance/simple-form")
@title("Simple form")
@subtitle("Every basic field kind")
class SimpleForm {
  @section("Identity") name = "Ada";
  age = 36;
  active = true;
  @date() birthDate = new Date(1815, 11, 10);
  @enumOf(Colour) colour = Colour.green;
}

@ui("/conformance/form-columns")
@title("Form columns")
class FormColumnsForm {
  firstName = "Ada";
  lastName = "Lovelace";
  email = "ada@example.com";
  phone = "555-0100";
  city = "London";
  country = "UK";
  notes = "Analyst";
}

@ui("/conformance/page-header")
@title("Requisition 4471")
@subtitle("Pending approval")
@overline("Requisitions")
class PageHeader {
  @kpi("Amount") amount = "1,240 €";
  @timestamp("Last updated") updatedAt = "2026-07-20 12:00";
  notes = "";
}

@ui("/conformance/tabs")
@title("Tabs")
class Tabs {
  @tab("General") name = "Ada";
  @tab("General") email = "ada@example.com";
  @tab("Details") role = "Analyst";
  @tab("Details") city = "London";
}

@ui("/conformance/zones")
@title("Zoned form")
@zones(["left", "64%"], ["right", "36%"])
class ZonedForm {
  @section("Main", { zone: "left" }) name = "Ada";
  @section("Side", { zone: "right" }) notes = "Quiet";
}

@ui("/conformance/zones-band")
@title("Zoned form with bands")
@zones(["left", "62%"], ["right", ""])
class ZonedBandForm {
  @section("Contact") name = "Ada";
  @section("Account", { zone: "left" }) account = "ACC-1";
  @section("Customer", { zone: "right" }) customer = "Lovelace";
  @section("Notes") notes = "Quiet";
}

@ui("/conformance/money-field")
@title("Money field")
class MoneyField {
  @money() price = 1250.5;
  @money() @plainText() total = 99.5;
}

@ui("/conformance/banner")
@title("Banner page")
class BannerPage {
  name = "Ada";

  @banner("INFO", "Heads up")
  info(): string {
    return "Something to note";
  }
}

@ui("/conformance/fab")
@title("Fab page")
class FabPage {
  name = "Ada";

  @fab("vaadin:plus", "Add")
  add(): Message {
    return new Message("Added");
  }
}

@ui("/conformance/separator-text")
@title("Guest file")
class SeparatorText {
  @section("Documento", { propertyList: true }) documento = "12345678X";
  nombre = "María";
  @section("Contacto") telefono = "+34 600 000 000";
  @separatorBefore() email = "maria@example.com";
  @textField({ size: "xl" }) titular = "Bienvenida";
}

@ui("/conformance/client-rules")
@title("Client rules")
class ClientRules {
  @disabled() code = "X-1";
  special = false;
  @hidden("!state.special") nickname = "";
}

@ui("/conformance/static-view")
@title("About")
@staticView()
class StaticAbout {
  heading = "This page never changes";
}

enum Size {
  SMALL = 1,
  MEDIUM = 2,
  LARGE = 3,
}

@ui("/conformance/small-enum-radio")
@title("Small enum radio")
@autoLayout()
class SmallEnumRadio {
  @enumOf(Size) size = Size.MEDIUM;
}

@ui("/conformance/validation")
@title("Validated form")
class ValidatedForm {
  @required() name = "Ada";
  @required() email = "ada@example.com";
  @min(18) @max(99) age = 36;
}

@ui("/conformance/validation-text")
@title("Validated text")
class ValidatedTextForm {
  @required() @length({ min: 3, max: 8 }) @pattern("^[A-Z]+$") code = "ABC";
  @length({ min: 2 }) nickname = "";
  @length({ max: 140 }) bio = "";
  @length({ max: 10, message: "Too long" }) tag = "";
  @pattern("^[0-9]{5}$", "Five digits") @hidden("state['code'] === ''") zip = "";
}

@ui("/conformance/validation-locked")
@title("Locked fields")
class LockedFieldsForm {
  @required() name = "Ada";
  @required() @readOnly() code = "A-1";
  @length({ min: 3 }) @plainText() caption = "Hello";
}

@ui("/conformance/validation-unless")
@title("Locked by permission")
class LockedByPermissionForm {
  @required() name = "Ada";
  @required() @readOnlyUnless({ roles: ["manager"] }) notes = "n/a";
}

@ui("/conformance/validation-read-only-view")
@title("Read-only view")
@readOnly()
class ReadOnlyValidatedView {
  @required() name = "Ada";
  @length({ min: 3 }) code = "ABC";
}

@ui("/conformance/stereotypes")
@title("Stereotypes")
class Stereotypes {
  @stereotype("slider") volume = 50;
  @stereotype("stars") rating = 4;
  @password() secret = "hunter2";
  @stereotype("textarea") notes = "Some longer text";
}

/** multiline() on an editable string: the multiline flag AND the textarea stereotype. */
@ui("/conformance/multiline-field")
@title("Multiline field")
class MultilineFieldForm {
  name = "Ada";
  @multiline() notes = "line 1\nline 2";
}

@ui("/conformance/app-in-code")
@app("App in code")
class AppInCode implements AppSupplier {
  getApp(): AppShell {
    return {
      title: "App in code",
      variant: AppVariant.HAMBURGER_MENU,
      homeRoute: "/a",
      menu: [
        { label: "A", route: "/a" },
        { label: "G", route: "/g", submenus: [{ label: "X", route: "/g/x" }] },
      ],
    };
  }
}

@ui("/conformance/card-menu")
@app("Card menu")
class CardMenuApp implements AppSupplier {
  getApp(): AppShell {
    return {
      title: "Card menu",
      variant: AppVariant.HAMBURGER_MENU,
      homeRoute: "/plain",
      menu: [
        {
          label: "Bookings",
          route: "/b",
          display: "cards",
          submenus: [{ label: "Reservations", route: "/b/r", description: "Search and modify reservations" }],
        },
        { label: "Plain", route: "/plain" },
      ],
    };
  }
}

@ui("/conformance/app-extras")
@app("Extras app", { commandCenter: true })
class ExtrasApp {
  @menuItem("Home")
  home(): void {}

  notifications(): unknown[] {
    return [];
  }

  markNotificationsRead(): void {}

  globalSearch(): unknown[] {
    return [];
  }
}

enum Hotel {
  palma = "palma",
  madrid = "madrid",
}

@ui("/conformance/app-context")
@app("Context app")
class ContextApp {
  @appContext("Hotel", Hotel)
  hotel(): Hotel {
    return Hotel.palma;
  }

  @menuItem("Home")
  home(): void {}
}

@ui("/conformance/app-header-actions")
@app("Header actions")
class HeaderActionsApp implements AppActionsSupplier {
  @menuItem("Home")
  home(): void {}

  appActions(): AppHeaderAction[] {
    return [
      new AppHeaderAction("sync", "Sync now", "vaadin:refresh"),
      AppHeaderAction.menu("Export", "vaadin:download", [new AppHeaderAction("exportPdf", "As PDF"), new AppHeaderAction("exportExcel", "As Excel")]),
    ];
  }

  sync(): Message {
    return new Message("Synced");
  }
}

@ui("/conformance/app-no-home")
@app("No home app")
class NoHomeApp {
  @menuItem("Orders")
  orders(): void {}
}

@ui("/conformance/app-branding")
@app("Branded app", { layout: "SPLIT", accentColor: "#00796b", askLabel: "Ask Mateu", askIcon: "vaadin:question", defaultColorScheme: "dark" })
class BrandedApp {
  @menuItem("Home")
  home(): void {}
}

@ui("/conformance/app-back-link")
@app("Record", { backLink: "parent" })
class BackLinkApp {
  @menuItem("Overview")
  overview(): void {}
}

@ui("/conformance")
@title("Records")
class BackLinkParent {
  name: string | null = null;
}

@ui("/conformance/app-fabs")
@app("Fab app")
class FabApp {
  @menuItem("Home")
  home(): void {}

  @fab("vaadin:plus")
  create(): void {}

  @fab("vaadin:question", undefined, { buttonStyle: "tertiary", order: 1 })
  help(): void {}
}

@ui("/conformance/fab-style")
@title("Fab page")
class StyledFabPage {
  name = "Ada";

  @fab("vaadin:edit", undefined, { buttonStyle: "secondary" })
  edit(): void {}
}

@ui("/conformance/tree-select")
@title("Tree select")
class TreeSelectForm {
  @treeSelect({ leavesOnly: true }) zone = "";

  options(fieldName: string): unknown[] {
    if (fieldName === "zone") {
      return [
        { value: "es", label: "Spain", children: [{ value: "mca", label: "Mallorca" }, { value: "men", label: "Menorca" }] },
        { value: "pt", label: "Portugal" },
      ];
    }
    return [];
  }
}

@ui("/conformance/notice")
@title("Notice")
class NoticePage implements ComponentTreeSupplier {
  style(): string | null {
    return null;
  }

  component() {
    return new Notice({ text: "2 complaints pending", theme: "warning", actionLabel: "Review", actionId: "review", slim: true });
  }
}

@ui("/conformance/auto-save")
@title("Settings")
@autoSave({ debounceMillis: 500, action: "persist" })
class AutoSaveForm {
  nickname = "ada";
  @bool() newsletter: boolean | null = null;

  persist(): Message {
    return new Message("Saved");
  }
}

@ui("/conformance/triggers")
@title("Triggers")
@trigger("OnLoad", "refresh", { timeoutMillis: 5000, times: 0, background: true })
@trigger("OnSuccess", "reload", { calledAction: "save" })
@trigger("OnError", "notifyFailure", { calledAction: "save" })
@trigger("OnValueChange", "recalculate", { propertyName: "quantity" })
@subscribeTo({ event: "order-saved", action: "reload" })
class TriggersForm {
  quantity = 1;
  refresh(): void {}
  reload(): void {}
  save(): void {}
  notifyFailure(): void {}
  recalculate(): void {}
}

@ui("/conformance/field-help")
@title("Field help")
class FieldHelpForm {
  @help("We never share it") email = "";
  @sliderMin(10) @sliderMax(50) volume = 20;
}

@ui("/conformance/field-hints")
@title("Field hints")
class FieldHintsPage implements ComponentTreeSupplier {
  style(): string | null {
    return null;
  }

  component() {
    return new FormField({ fieldId: "amount", label: "Amount", dataType: "number", placeholder: "0.00", description: "Including taxes", autofocus: true, step: 0.5, sliderMin: 10, sliderMax: 50 });
  }
}

@ui("/conformance/page-toolbar")
@title("Page toolbar")
class PageToolbarForm {
  name = "Ada";

  @toolbar({ label: "Publish now", buttonStyle: "primary" })
  publish(): void {}
}

@ui("/conformance/bulleted-list")
@title("Bulleted list")
class BulletedListPage {
  @bulletedList() preferences = ["Extra pillow", "High floor", "Sea view"];
}

@ui("/conformance/toc")
@title("Long document")
@toc()
class TocPage {
  @section("Overview") summary = "All good";
  @section("Details") detail = "Everything";
  @section("Contact") phone = "+34 600 000 000";
  @section("History") history = "Created 2026";
  @section("Notes") notes = "None";
}

class GuestRow {
  name = "";
  age = 0;
}

@ui("/conformance/grid-field")
@title("Guest grid")
class GridField {
  @listOf(GuestRow) @onRowSelected("onSel") guests: GuestRow[] = [Object.assign(new GuestRow(), { name: "Alice", age: 34 }), Object.assign(new GuestRow(), { name: "Bob", age: 29 })];

  onSel(): void {}
}

@ui("/conformance/action-panel-inline")
@title("Customer")
class LinkCloudPage implements ComponentTreeSupplier {
  component() {
    return new ActionPanel({
      id: "related",
      label: "Related",
      shortcut: "ctrl+i",
      inline: true,
      columns: 4,
      hideUnpopulatedToggle: true,
      categories: [
        { title: "Activity", actions: [{ label: "Notes", actionId: "notes", count: 3 }, { label: "Changes", actionId: "changes" }] },
        {
          title: "Billing",
          actions: [
            { label: "Payments", actionId: "payments", populated: true },
            { label: "Refunds", actionId: "open", parameters: { what: "refunds" }, disabled: true },
          ],
        },
      ],
    });
  }
}

@ui("/conformance/status-list")
@title("Status list")
class StatusListPage implements ComponentTreeSupplier {
  component() {
    return new StatusList({
      id: "statusList",
      items: [
        { id: "ses", icon: "✓", title: "Traveller report", description: "Sent automatically on check-in", status: "Automatic", statusColor: "success" },
        { id: "key", icon: "🔑", title: "Encode key card", description: "Digital key add-on", actionLabel: "Encode", actionId: "encodeKey" },
      ],
    });
  }
}

@ui("/conformance/compact")
@title("Compact page")
@compact()
class CompactPage {
  name = "Ada";
  email = "ada@example.com";
}

@ui("/conformance/access-annotations")
@title("Access annotations")
class AccessAnnotations {
  name = "Ada";
  @eyesOnly({ roles: ["hr"] }) salary = "100k";
  @readOnlyUnless({ roles: ["manager"] }) notes = "n/a";

  @button()
  @disabledUnless({ roles: ["manager"] })
  approve(): void {}
}

enum ProductStatus {
  Available = "Available",
  OutOfStock = "OutOfStock",
  Discontinued = "Discontinued",
}

@confirmOnNavigationIfDirty()
class Product {
  id = "";
  name = "";
  @decimal() price = 0;
  @enumOf(ProductStatus) status = ProductStatus.Available;

  static of(id: string, name: string, price: number, status: ProductStatus): Product {
    return Object.assign(new Product(), { id, name, price, status });
  }

  toString(): string {
    return this.name && this.name.trim() ? this.name : "New product";
  }
}

const PRODUCTS = [
  Product.of("P-001", "Espresso machine", 249.0, ProductStatus.Available),
  Product.of("P-002", "Coffee grinder", 89.5, ProductStatus.Available),
  Product.of("P-003", "Milk frother", 39.9, ProductStatus.OutOfStock),
];

@ui("/conformance/crud")
@title("Products")
class ProductsCrud extends Crud(Product) {
  fetch(): Product[] {
    return [...PRODUCTS];
  }
  get(id: string): Product | undefined {
    return PRODUCTS.find((p) => p.id === id);
  }
  save(): void {}
  delete(): void {}
}

/** The plain CRUD whose record page is its edit form (record-edit-in-place, Java's InPlaceProductsCrud). */
@ui("/conformance/crud-in-place")
@title("Products")
@recordPage({ editInPlace: true })
class InPlaceProductsCrud extends ProductsCrud {}

@ui("/conformance/view-toolbar-button")
@title("Products")
class ProductsWithViewButton extends ProductsCrud {
  @viewToolbarButton(undefined, { confirmationRequired: true })
  discontinue(): Message {
    return new Message("Discontinued");
  }
}

@ui("/conformance/bulk-actions")
@title("Products")
class BulkProductsCrud extends ProductsCrud {
  @listToolbarButton("Discontinue", { confirmationRequired: true })
  @toolbar({ buttonStyle: "secondary", color: "error", size: "small", order: 10 })
  @actionOptions({
    confirmationTitle: "Discontinue products",
    confirmationMessage: "The selected products leave the catalogue.",
    confirmationText: "Discontinue them",
    confirmationDenialText: "Keep them",
  })
  discontinue(request: { selectedRows: unknown[] }): Message {
    return new Message(`${request.selectedRows.length} discontinued`);
  }

  @listToolbarButton("Refresh prices", { rowsSelectedRequired: false })
  @toolbar({ order: 1 })
  refreshPrices(): Message {
    return new Message("Prices refreshed");
  }
}

class Book {
  id = "";
  title = "";
  pages = 0;
  static of(id: string, title: string, pages: number): Book {
    return Object.assign(new Book(), { id, title, pages });
  }
}

class BookFilters {
  title: string | null = null;
  classic = false;
}

const BOOKS = [Book.of("b1", "El Quijote", 863), Book.of("b2", "Rayuela", 600)];

@ui("/conformance/listing-filters")
@title("Books")
@pageSize(50)
class FilteredBooks extends Listing(Book, { searchable: true, filters: BookFilters }) {
  search(): Book[] {
    return [...BOOKS];
  }
}

@ui("/conformance/bulk-actions-listing")
@title("Books")
class BulkBooks extends Listing(Book) {
  search(): Book[] {
    return [...BOOKS];
  }

  @listToolbarButton("Withdraw", { confirmationRequired: true })
  @toolbar({ buttonStyle: "secondary", color: "error", size: "small", order: 10 })
  @actionOptions({
    confirmationTitle: "Withdraw books",
    confirmationMessage: "The selected books leave the shelves.",
    confirmationText: "Withdraw them",
    confirmationDenialText: "Keep them",
  })
  withdraw(request: { selectedRows: unknown[] }): Message {
    return new Message(`${request.selectedRows.length} withdrawn`);
  }
}

class OrderLine {
  sku = "";
  product = "";
  quantity = 0;
  static of(sku: string, product: string, quantity: number): OrderLine {
    return Object.assign(new OrderLine(), { sku, product, quantity });
  }
}

/** A master–detail record (design/backoffice-components.md §4): a DENSE read-only header over a
 *  read-only grid of lines whose `@button({ forGrid })` methods form its bulk bar. */
@ui("/conformance/dense-header-bulk-bar")
@title("Order A-1001")
class DenseHeaderOrder {
  @section("Order", { dense: true }) number = "A-1001";
  customer = "Northwind";
  status = "OPEN";
  currency = "EUR";
  warehouse = "Madrid";
  @label("Sales rep") salesRep = "Ana";

  @section("Lines") @readOnly() @listOf(OrderLine) lines: OrderLine[] = [OrderLine.of("L1", "Desk", 2), OrderLine.of("L2", "Chair", 4), OrderLine.of("L3", "Lamp", 1)];

  @button(undefined, { forGrid: "lines", order: 1, selection: "many" })
  confirmLines(rq: ActionRequest): Message {
    return Message.success("Confirmed " + (rq.selectedRows as OrderLine[]).map((l) => l.sku).join(", "));
  }

  @button(undefined, { forGrid: "lines", order: 2, selection: "many", confirm: "Cancel ${selectionCount} lines?" })
  cancelLines(rq: ActionRequest): Message {
    return Message.success(`Cancelled ${rq.selectedRows!.length} lines`);
  }

  @button(undefined, { forGrid: "lines", group: "More", order: 3, selection: "one" })
  splitLine(rq: ActionRequest): Message {
    return Message.success("Split " + (rq.selectedRows as OrderLine[])[0]!.sku);
  }

  @button(undefined, { forGrid: "lines", group: "More", order: 4 })
  duplicateLines(rq: ActionRequest): Message {
    return Message.success(`Duplicated ${rq.selectedRows!.length} lines`);
  }
}

/** A listing that asks for a BULK BAR: its selection actions are drawn above the rows. */
@ui("/conformance/bulk-bar-listing")
@title("Books")
class BulkBarBooks extends Listing(Book) {
  search(): Book[] {
    return [...BOOKS];
  }

  override bulkBar(): boolean {
    return true;
  }

  @listToolbarButton(undefined, { selection: "many" })
  archive(request: { selectedRows: unknown[] }): Message {
    return Message.success(`${request.selectedRows.length} archived`);
  }
}

@ui("/conformance/bulk-actions-unlabeled")
@title("Books")
class UnlabeledBulkBooks extends Listing(Book) {
  search(): Book[] {
    return [...BOOKS];
  }

  @listToolbarButton()
  markRead(request: { selectedRows: unknown[] }): Message {
    return new Message(`${request.selectedRows.length} marked`);
  }
}

@ui("/conformance/listing-navigable")
@title("Books")
class NavigableBooks extends Listing(Book) {
  search(): Book[] {
    return [...BOOKS];
  }
  view(): Book {
    return BOOKS[0]!;
  }
}

@ui("/conformance/focus-command")
@title("Till")
class FocusTill {
  product = "Coffee";
  amount = 1;

  @action()
  addLine(): unknown[] {
    return [Message.success("Line added"), UICommand.focus("amount")];
  }
}

@ui("/conformance/allow-custom-value")
@title("Mail")
class Mail {
  @stereotype("combobox") @allowCustomValue() subject = "Hello";
  @stereotype("combobox") closed = "Hello";
}

class Lodger {
  name = "";
}

@ui("/conformance/fixed-rows-field")
@title("Stay")
class FixedRows {
  @listOf(Lodger) @notCreatable() @notDeletable() guests: Lodger[] = [Object.assign(new Lodger(), { name: "Ann" })];
  @listOf(Lodger) visitors: Lodger[] = [Object.assign(new Lodger(), { name: "Bob" })];
}

class OverdueStay {
  id = "1";
  guest = "Ann";

  banners(): PageBanner[] {
    return [new PageBanner("WARNING", "Overdue", "Since May")];
  }
  @button()
  pay(): Message {
    return new Message(`paid ${this.guest}`);
  }
  @toolbar()
  send(): Message {
    return new Message(`sent ${this.guest}`);
  }
  toString(): string {
    return `Stay ${this.id}`;
  }
}

@ui("/conformance/record-page-banner-buttons")
@title("Stays")
class OverdueStays extends Listing(Book) {
  search(): Book[] {
    return [...BOOKS];
  }
  view(): OverdueStay {
    return new OverdueStay();
  }
}

@ui("/conformance/split-listing")
@title("Books")
@splitCrud()
class SplitBooks extends NavigableBooks {}

@ui("/conformance/listing-own-actions")
@title("Books")
class OwnActionBooks extends NavigableBooks {
  @kpi("On loan") onLoan = 2;
  @toolbar()
  stocktake() {
    return Message.success("Counted");
  }
}

@ui("/conformance/listing-navigable-header")
@title("Books")
class NavigableBooksWithHeader extends NavigableBooks {
  subtitle(): string {
    return "Two on loan";
  }
  banners(): PageBanner[] {
    return [new PageBanner("INFO", "Stocktaking", "On Friday")];
  }
}

class Sale {
  id = "";
  @groupBy() region = "";
  @aggregate("sum") @decimal() amount = 0;
  @aggregate("count") @text() invoice: string | null = null;
  static of(id: string, region: string, amount: number, invoice: string): Sale {
    return Object.assign(new Sale(), { id, region, amount, invoice });
  }
}

enum Tone {
  calm = "calm",
  loud = "loud",
}

class Measurement {
  label = "";
  count = 0;
  @decimal() amount = 0;
  active = false;
  @date() day: Date | null = null;
  @dateTime() at: Date | null = null;
  @enumOf(Tone) tone = Tone.calm;
}

@ui("/conformance/listing-columns")
@title("Measurements")
class MeasurementsListing extends Listing(Measurement) {
  search(): Measurement[] {
    return [];
  }
}

@ui("/conformance/crud-grouped")
@title("Sales")
class SalesCrud extends Crud(Sale) {
  fetch(): Sale[] {
    return [Sale.of("1", "North", 100.0, "F-1"), Sale.of("2", "South", 50.0, "F-2"), Sale.of("3", "North", 25.0, "F-3")];
  }
  get(): undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}

@ui("/conformance/action-effects")
@title("Action effects")
class ActionEffectsPage {
  name = "Ada";

  @action()
  confirm(): unknown[] {
    return [
      new Message("Saved", { variant: "success", title: "Done", duration: 4000 }),
      new Message("Could not notify the warehouse", { variant: "error", title: "Warehouse", duration: 4000 }),
      "/conformance/simple-form",
    ];
  }
}

@ui("/conformance/drawer")
@title("Drawer")
class DrawerPage {
  name = "Ada";

  @action()
  openDetails(): unknown {
    return new Drawer({ headerTitle: "Details", subtitle: "Read only", content: new Text({ text: "Nothing to edit here" }), position: "end" });
  }
}

@ui("/conformance/action-panel-overlay")
@title("Order")
class ActionPanelOverlayPage {
  code = "O-1001";

  @action()
  actions(): unknown {
    return new ActionPanel({
      label: "Order O-1001",
      hideUnpopulatedToggle: true,
      categories: [
        { title: "View", actions: [{ label: "Notes", actionId: "notes", count: 3 }, { label: "Payments", actionId: "payments" }] },
        { title: "Go to", actions: [{ label: "Customer", actionId: "customer" }] },
      ],
    });
  }
}

@ui("/conformance/dialog-placement")
@title("Dialog placement")
class DialogPlacementPage {
  name = "Ada";

  @action()
  openNotes(): unknown {
    return new Dialog({
      headerTitle: "Notes",
      content: new Text({ text: "Free text" }),
      top: "4rem",
      left: "2rem",
      draggable: true,
      resizable: true,
      width: "30rem",
      height: "20rem",
      modeless: true,
      closeButtonOnHeader: true,
    });
  }
}

@ui("/conformance/action-extras")
@title("Action extras")
class ActionExtrasPage {
  name = "Ada";

  @action({
    sse: true,
    background: true,
    confirmationRequired: true,
    confirmationTitle: "Delete?",
    confirmationMessage: "It cannot be undone",
    confirmationText: "Delete",
    confirmationDenialText: "Keep",
    href: "https://mateu.io",
    js: "console.log('hi')",
    customEvent: "order-picked",
    busyLabel: "Working…",
  })
  act(): Message {
    return new Message("Done");
  }
}

@ui("/conformance/rejected-save")
@title("Rejected save")
class RejectedSaveForm {
  @required() @text() name: string | null = null;

  @button()
  save(): Message {
    return new Message("Saved");
  }
}

@ui("/conformance/error-boundary")
@title("Error boundary")
class FailingActionPage {
  name = "Ada";

  @action()
  explode(): never {
    throw new Error("database is down at db-01");
  }
}

@ui("/conformance/peer-nav")
@title("Record 2")
class PeerNavPage {
  name = "Two";

  peers() {
    return { prevLabel: "Record 1", prevRoute: "/records/1", nextLabel: "Record 3", nextRoute: "/records/3" };
  }
}

@ui("/conformance/section-options")
@title("Section options")
class SectionOptionsForm {
  @section("Guests", { sticky: true }) @text() lead: string | null = null;
  @text() second: string | null = null;
  @text() third: string | null = null;
  @text() fourth: string | null = null;
  @section("Notes", { columns: 1, style: "gap: 0;" }) @text() first: string | null = null;
  @text() other: string | null = null;
  @text() more: string | null = null;
  @text() last: string | null = null;
}

class Employee {
  id = "";
  @mainFilter() name = "";
  @hiddenInList() notes = "";
  @hiddenInView() salaryBand = "";
  @hiddenInEditor() createdBy = "";
  @hiddenInCreate() code = "";

  static of(id: string, name: string, notes: string, salaryBand: string, createdBy: string, code: string): Employee {
    return Object.assign(new Employee(), { id, name, notes, salaryBand, createdBy, code });
  }

  toString(): string {
    return this.name && this.name.trim() ? this.name : "New employee";
  }
}

const EMPLOYEES = [Employee.of("E-1", "Ada", "Likes tea", "B2", "admin", "ADA"), Employee.of("E-2", "Grace", "Navy", "B3", "admin", "GRC")];

@ui("/conformance/crud-hidden-in")
@title("Employees")
class EmployeesCrud extends Crud(Employee) {
  fetch(): Employee[] {
    return [...EMPLOYEES];
  }
  get(id: string): Employee | undefined {
    return EMPLOYEES.find((e) => e.id === id);
  }
  save(): void {}
  delete(): void {}
}

class Seat {
  id = "";
  name = "";
  @hiddenInCreate() @min(100) @max(999) @integer() code: number | null = null;
  @hiddenInEditor() @min(1) @max(9) @integer() quota: number | null = null;

  static of(id: string, name: string, code: number | null, quota: number | null): Seat {
    return Object.assign(new Seat(), { id, name, code, quota });
  }

  toString(): string {
    return this.name && this.name.trim() ? this.name : "New seat";
  }
}

const SEATS = [Seat.of("S-1", "Front", 101, 2)];

@ui("/conformance/crud-hidden-constraints")
@title("Seats")
class SeatsCrud extends Crud(Seat) {
  fetch(): Seat[] {
    return [...SEATS];
  }
  get(id: string): Seat | undefined {
    return SEATS.find((e) => e.id === id);
  }
  save(): void {}
  delete(): void {}
}

class SupplierInfo {
  name = "Acme";
  email = "sales@acme.test";

  @toolbar()
  @action()
  @shortcut("ctrl+alt+v")
  verify(): Message {
    return Message.success(`Verified ${this.name}`);
  }

  @button()
  contact(): Message {
    return Message.success(`Contacting ${this.email}`);
  }
}

class DeliveryInfo {
  city = "Palma";
  days = 3;
}

@ui("/conformance/inline-form")
@title("Inline form")
class InlineForm {
  @section("Order") reference = "PO-1";
  @section("Supplier") @inline() supplier = new SupplierInfo();
  @section("Delivery") delivery = new DeliveryInfo();
}

class StockAddress {
  street = "Main st";
  @lookup() town = "PMI";
}

class StockSupplier {
  name = "Acme";
  @lookup() city = "PMI";
  address = new StockAddress();
}

/** Lookups in nested forms: the page declares the search of each under its whole id. */
@ui("/conformance/nested-lookup")
@title("Nested lookup")
class NestedLookupForm {
  reference = "ST-1";
  supplier = new StockSupplier();
}

class ContactInfo {
  @hidden("state.reference == 'internal'") phone = "600 000 000";
  @disabled() email = "buyer@acme.test";
}

@ui("/conformance/inline-form-rules")
@title("Inline form rules")
class InlineFormRules {
  @disabled() reference = "PO-1";
  @inline() contact = new ContactInfo();
}

class PurchaseOrder {
  id = "";
  reference = "";
  supplier = new SupplierInfo();

  static of(id: string, reference: string): PurchaseOrder {
    return Object.assign(new PurchaseOrder(), { id, reference });
  }

  toString(): string {
    return this.reference;
  }
}

const PURCHASE_ORDERS = [PurchaseOrder.of("PO-1", "Q3 restock")];

@ui("/conformance/crud-nested")
@title("Purchase orders")
class PurchaseOrdersCrud extends Crud(PurchaseOrder) {
  fetch(): PurchaseOrder[] {
    return [...PURCHASE_ORDERS];
  }
  get(id: string): PurchaseOrder | undefined {
    return PURCHASE_ORDERS.find((p) => p.id === id);
  }
  save(): void {}
  delete(): void {}
}

@ui("/conformance/wizard")
@title("Sign up")
class SignUpWizard extends Wizard {
  @step(1) @required() email = "";
  @step(2) seats = 1;
  @step(3) reference = "";

  @wizardCompletionAction("Sign up")
  signUp(): unknown {
    return null;
  }

  override stepTitle(step: number): string | undefined {
    return ({ 1: "Account", 2: "Plan", 3: "Done" } as Record<number, string>)[step];
  }
}

@ui("/conformance/wizard-accordion")
@title("Sign up")
@wizardLayout("accordion")
class AccordionSignUpWizard extends SignUpWizard {}

@ui("/conformance/wizard-accumulative")
@title("Sign up")
@wizardLayout("accumulative")
class AccumulativeSignUpWizard extends SignUpWizard {}

@ui("/conformance/wizard-completion-error")
@title("Sign up")
class RefusedSignUpWizard extends SignUpWizard {
  @wizardCompletionAction("Sign up")
  override signUp(): unknown {
    return Message.error("No seats left on that plan.");
  }
}

@ui("/conformance/wizard-completed")
@title("Sign up")
class CompletedSignUpWizard extends SignUpWizard {
  @wizardCompletionAction("Sign up")
  override signUp(): unknown {
    return [Message.success("Welcome"), Message.warning("Confirm your email")];
  }
}

@ui("/conformance/wizard-labels")
@title("Join")
@wizardLabels({ back: "Previous", next: "Continue" })
class LabelledWizard extends Wizard {
  @step(1) name = "Ada";
  @step(2) city = "London";
  @step(3) agree = false;
  @step(4) reference = "";

  @wizardCompletionAction("Join")
  join(): unknown {
    return null;
  }

  override stepTitle(step: number): string | undefined {
    return ({ 1: "Who", 2: "Where", 3: "Confirm", 4: "Thanks" } as Record<number, string>)[step];
  }
}

@ui("/conformance/wizard-rules")
@title("Rules")
class RulesWizard extends Wizard {
  @step(1) kind = "";
  @step(1) @required() @hidden("state.kind != 'x'") reason = "";
  @step(1) @disabled("state.kind == 'x'") code = "";
  @step(1) check = new Button({ label: "Check it", actionId: "checkIt" });
  @step(2) city = "";
  @step(3) reference = "";

  @toolbar("Help")
  help(): unknown {
    return Message.success("Help is on the way");
  }

  checkIt(): unknown {
    return Message.success("Checked " + this.kind);
  }

  override beforeStepNavigate(_from: number, _to: number): unknown {
    return this.kind === "stay" ? this : undefined;
  }

  @wizardCompletionAction("Join")
  join(): unknown {
    return null;
  }

  override stepTitle(step: number): string | undefined {
    return ({ 1: "First", 2: "Where", 3: "Thanks" } as Record<number, string>)[step];
  }
}

@ui("/conformance/page-no-breadcrumbs")
@title("Welcome")
@noBreadcrumbs()
class PageNoBreadcrumbs {
  @text() name: string | null = null;
}

@ui("/conformance/page-breadcrumbs")
@title("Order 7")
@breadcrumbs(["Home", "/"], ["Orders", "/orders"])
class PageBreadcrumbs {
  @text() name: string | null = null;
}

@ui("/conformance/page-decorations")
@title("Customer")
class PageDecorationsPage {
  @pageAvatar() avatar = new Avatar({ name: "Ada Lovelace" });
  @pageHeader() banner = new Text({ text: "Gold member" });
  @pageFooter() legal = new Text({ text: "Data kept for five years" });
  name = "Ada";
}

@ui("/conformance/page-decorations-supplied")
@title("Customer")
class SuppliedDecorationsPage {
  name = "Ada";

  header() {
    return [new Text({ text: "Gold member" }), new Text({ text: "Since 2019" })];
  }

  footer() {
    return [new Text({ text: "Data kept for five years" })];
  }

  avatar() {
    return new Avatar({ name: "Ada Lovelace" });
  }
}

@ui("/conformance/tabs-in-sections")
@title("Tabs in sections")
class TabsInSections {
  @section("Customer") name = "Ada";
  @section("Customer") email = "ada@example.com";
  @section("Address") @tab("Home") street = "Baker Street";
  @section("Address") @tab("Work") office = "Bletchley Park";
}

@ui("/conformance/tab-shortcuts")
@title("Tabs")
class TabShortcuts {
  @tab("General", { shortcut: "alt+1" }) name = "Ada";
  @tab("Details", { shortcut: "alt+2" }) city = "London";
}

/** `ToneSupplier`: a key figure and a tab that need attention, beside others that do not. */
@ui("/conformance/tones")
@title("Order")
class Tones {
  @kpi("Total") total = "1,240 €";
  @kpi("Pending") pending = "992 €";
  @tab("Lines", { key: "lines" }) product = "Desk";
  @tab("Notes", { key: "remarks" }) note = "None";
  @tab("History") last = "Created";

  toneOf(name: string) {
    return ({ pending: "danger", lines: "warning", Notes: "info", total: "none" } as Record<string, string>)[name];
  }
}

/** `@kpi`: a date and an amount of money say what they are; a number does not. */
@ui("/conformance/key-figures")
@title("Stay")
class KeyFiguresPage {
  @kpi("Arrival") @date() arrival = new Date(2027, 4, 3);
  @kpi("Balance") @money() balance = 1552.75;
  @kpi("Nights") nights = 7;
  guest = "Ada";
}

class Shipment {
  @priority(1, true) code = "";
  @columnWidth("9rem") carrier = "";
  @line(2) destination = "";
  @fieldStyle("color: grey;") notes = "";
  @tooltip("notes") state = "";
}

@ui("/conformance/listing-column-options")
@title("Shipments")
class ShipmentsListing extends Listing(Shipment) {
  search(): Shipment[] {
    return [];
  }
}

class Ticket {
  id = "";
  @status({ OPEN: "WARNING", DONE: "SUCCESS" }, "NONE") state = "";
  @mappedValue({ H: "High", L: "Low" }, "Normal") urgency = "";
  static of(id: string, state: string, urgency: string): Ticket {
    return Object.assign(new Ticket(), { id, state, urgency });
  }
}

@ui("/conformance/listing-mapped-values")
@title("Tickets")
class TicketsListing extends Listing(Ticket) {
  search(): ListingData<Ticket> {
    const rows = [Ticket.of("t1", "OPEN", "H"), Ticket.of("t2", "DONE", "X")];
    return new ListingData(rows, rows.length, rows.length);
  }
}

class Case {
  id = "";
  @generatedValue(() => "T-100") reference = "";
  @editableOnlyWhenCreating() code = "";
  title = "";
  static of(id: string, reference: string, code: string, title: string): Case {
    return Object.assign(new Case(), { id, reference, code, title });
  }
  toString(): string {
    return this.title && this.title.trim() ? this.title : "New case";
  }
}

const CASES_STORE = [Case.of("T-001", "T-001", "INC", "Printer jam")];

@ui("/conformance/crud-generated")
@title("Cases")
class CasesCrud extends Crud(Case) {
  fetch(): Case[] {
    return [...CASES_STORE];
  }
  get(id: string): Case | undefined {
    return CASES_STORE.find((c) => c.id === id);
  }
  save(): void {}
  delete(): void {}
}

enum FieldSize {
  S = "S",
  M = "M",
  L = "L",
}

@ui("/conformance/field-decorations")
@title("Decorations")
@style("max-width: 40rem;")
@cssClasses("decorated")
class FieldDecorations {
  @enumOf(FieldSize) @useRadioButtons() @optionsLayout(3) size = FieldSize.M;
  @fieldStyle("color: grey;") styled = "a";
  @divStyle("padding: 1rem;") wrapped = "c";
  @notice({ theme: "warning", slim: true, actionLabel: "Review", actionId: "review" }) complaints = "2 complaints pending";
}

@ui("/conformance/class-rules")
@title("Order")
@rule("state.total > 100", "SetDataValue", { fieldName: "discount", fieldAttribute: "hidden", expression: "false" })
@validation("state.total >= 0", "total", "Cannot be negative")
class ClassRulesForm {
  total = 10;
  discount = "";
}

@ui("/conformance/banner-options")
@title("Banners")
class BannerOptionsPage {
  name = "Ada";

  @banner("WARNING", "Maintenance", { closeable: true, timeoutSeconds: 10 })
  maintenance(): string {
    return "Tonight at 22:00";
  }
}

@ui("/conformance/welcome-banner")
@title("Onboarding")
@welcomeBanner({ subtitle: "Three steps and you are done" })
class WelcomeBannerPage {
  name = "";
}

@ui("/conformance/dashboard")
@title("Ops dashboard")
class DashboardPage extends Dashboard {
  revenue = new MetricCard({ title: "Revenue", value: "1.2", unit: "M€", trend: MetricTrend.up, trendLabel: "+8%" });
  occupancy = new MetricCard({ title: "Occupancy", value: "87%" });
  overdue = new MetricCard({ title: "Overdue", value: "12", trend: MetricTrend.down, lowerIsBetter: true });
  @panel("Notes", { subtitle: "Today" }) notes = new Text({ text: "All systems nominal" });
}

@ui("/conformance/lookup")
@title("Lookup")
class LookupForm {
  @lookup() supplier = "a2";

  label(_field: string, id: unknown): string | null {
    return id === "a2" ? "Acme" : null;
  }
}

@ui("/conformance/field-actions")
@title("Field actions")
class FieldActionsForm {
  @fieldAction("review", { label: "Review", icon: "vaadin:eye" }) @fieldAction("cleanUp") description = "Draft";
  note = "";

  review(rq: ActionRequest): Message {
    const e = rq.event!;
    return new Message(`${e.fieldId} | ${String(e.value)} | ${e.language} | ${e.origin.trigger}`, { title: "Review", duration: 4000 });
  }

  cleanUp(): void {
    this.description = "";
  }
}

enum InvoiceLineKind {
  ROOM = "ROOM",
  MINIBAR = "MINIBAR",
}

class LineRow {
  product = "";
  @details() notes = "";
}

@ui("/conformance/grid-field-detail")
@title("Order lines")
class GridFieldDetail {
  @listOf(LineRow)
  @detailForm({ position: "bottom", columns: 1, style: "padding: 1rem;", theme: "compact", minHeightWhenDetailVisible: "20rem" })
  lines = [Object.assign(new LineRow(), { product: "Desk", notes: "Oak" })];
}

class InvoiceLineRow {
  @hidden() id = "l1";
  @required() concept = "Double room";
  @type(InvoiceLineKind) kind = InvoiceLineKind.ROOM;
  @min(1) quantity = 2;
  invoiced = true;
  @readOnly() total = "240";
}

class InvoicePartyRow {
  @required() name = "Ada";
  taxId = "X1";
  street = "Mayor 1";
  city = "Palma";
  postcode = "07001";
  country = "ES";
}

// Where a list's rows are edited when nothing is declared: in the grid when the row is small.
@ui("/conformance/grid-field-in-place")
@title("Invoice lines")
class GridFieldInPlace {
  @listOf(InvoiceLineRow) lines = [new InvoiceLineRow()];
  @listOf(InvoicePartyRow) parties = [new InvoicePartyRow()];
}

class Profile {
  @required() name = "Ada";
  city = "London";
}

@ui("/conformance/editable-view")
@title("Profile")
class ProfileView extends AutoEditableView<Profile> {
  load(): Profile {
    return new Profile();
  }
  persist(): void {}
}

@foldoutDetail({ overview: ["Booking", "Amounts"], folded: ["Tracking"] })
class FoldoutBooking {
  @section("Booking") locator = "QN29HB";
  hotel = "MRU01";
  partner = "";
  @section("Holder") holder = "Giulia Keller";
  phone: string | null = null;
  @section("Payments") payment = " ";
  @section("Amounts") total = "306.00 EUR";
  @section("Stay") arrival = "2026-12-01";
  departure = "2026-12-05";
  room = "101";
  board = "BB";
  rate = "FLEX";
  @section("Tracking", { panelWidth: "WIDE" }) version = "2";
}

@ui("/conformance/foldout-detail")
@title("Booking")
class FoldoutDetailView extends AutoEditableView<FoldoutBooking> {
  load(): FoldoutBooking {
    return new FoldoutBooking();
  }
  persist(): void {}
}

@ui("/conformance/button-groups")
class ButtonGroupsPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }
  component() {
    return new Form({
      title: "Button groups",
      toolbar: [
        splitButton(new Button({ label: "Publish", actionId: "publish", buttonStyle: "primary" }), new Button({ label: "Schedule", actionId: "schedule" })),
        buttonGroup("More", new Button({ label: "Print", actionId: "print" }), new Button({ label: "Duplicate", actionId: "duplicate" })),
      ],
      content: [
        splitButton(new Button({ label: "Save", actionId: "save" }), new Button({ label: "Save as draft", actionId: "saveDraft" })),
        buttonGroup("Export", new Button({ label: "CSV", actionId: "exportCsv" }), new Button({ label: "PDF", actionId: "exportPdf" })),
      ],
    });
  }
}

@ui("/conformance/action-tree")
class ActionTreePage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }
  component() {
    return new Form({
      title: "Orders",
      toolbar: [
        buttonGroup(
          "Documents",
          new Button({ label: "Invoice", actionId: "invoice", enabledWhen: "state.status == 'OPEN'", disabledReason: "Only open orders can be invoiced" }),
          buttonGroup("Print", new Button({ label: "Labels", actionId: "printLabels" }), new Button({ label: "Delivery note", actionId: "printNote" })),
          new ActionSection("Export", new Button({ label: "CSV", actionId: "exportCsv" }), new Button({ label: "PDF", actionId: "exportPdf", confirm: "Export ${state.code} as PDF?" })),
          menuSeparator(),
          new Button({ label: "Archive", actionId: "archive", visibleWhen: "appState.role === 'admin'" }),
        ),
        new Button({
          label: "Delete",
          actionId: "delete",
          color: "error",
          enabledWhen: "selectionCount >= 1",
          disabledReason: "Select at least one row",
          confirm: "Delete ${selectionCount} rows?",
        }),
      ],
      content: [splitButton(new Button({ label: "Save", actionId: "save" }), new ActionSection("Close", new Button({ label: "Save and close", actionId: "saveAndClose" })))],
    });
  }
  invoice() {
    return new Message("invoice");
  }
  printLabels() {
    return new Message("printLabels");
  }
  printNote() {
    return new Message("printNote");
  }
  exportCsv() {
    return new Message("exportCsv");
  }
  exportPdf() {
    return new Message("exportPdf");
  }
  archive() {
    return new Message("archive");
  }
  delete() {
    return new Message("delete");
  }
  save() {
    return new Message("save");
  }
  saveAndClose() {
    return new Message("saveAndClose");
  }
}

@ui("/conformance/generic-components")
@title("Components")
class GenericComponentsPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }
  component() {
    return new VerticalLayout({
      content: [
        new Breadcrumbs({ currentItemText: "Order 42", breadcrumbs: [{ text: "Home", link: "/" }, { text: "Orders", link: "/orders" }] }),
        new Icon({ icon: "vaadin:plus-circle" }),
        new Notification({ title: "Saved", text: "The order was saved" }),
        new Element({ name: "order-chart", attributes: { id: "chart", kind: "bar" }, on: { click: "drill" }, content: "loading" }),
        new Tooltip({ text: "Total including taxes", wrapped: new Text({ text: "1250 EUR" }) }),
        new Details({ summary: new Text({ text: "More" }), content: new Text({ text: "Delivery notes" }), opened: true }),
        new SplitLayout({ master: new Text({ text: "Master" }), detail: new Text({ text: "Detail" }), orientation: "vertical", variant: "small" }),
        new ConfirmDialog({
          header: "Delete order?",
          content: new Text({ text: "This cannot be undone" }),
          canCancel: true,
          confirmText: "Delete",
          confirmActionId: "deleteOrder",
          cancelActionId: "keepOrder",
        }),
      ],
    });
  }
}

@ui("/conformance/rest-source")
@title("Shipping")
class RestSourceForm {
  @restOptions({ url: "https://api.example.com/countries?q=${state.country}", itemsPath: "items", valuePath: "code", labelPath: "name" })
  @text()
  country: string | null = null;
  @restOptions({ source: "currencies" }) @text() currency: string | null = null;
}

@ui("/conformance/hero-search-filters")
@title("Books")
class HeroBooks extends HeroSearchListing(Book, { filters: BookFilters }) {
  override heroTitle(): string {
    return "Find a book";
  }
  override heroSubtitle(): string {
    return "Search the catalogue";
  }
  search(): Book[] {
    return [...BOOKS];
  }
}

@ui("/conformance/multilingual-field")
@title("Multilingual field")
class MultilingualFieldForm {
  @multilingual({ languages: ["es", "en", "de"], multiline: true }) @required() description: Record<string, string> = { es: "Mesa" };
  @multilingual({ languages: ["en", "fr"], translatable: false, autoTranslate: true }) slogan: Record<string, string> = {};
}

class SupplierIsland {
  @lookup() supplier = "a2";
  label(_field: string, id: unknown): string | null {
    return id === "a2" ? "Acme" : null;
  }
}

@ui("/conformance/island-data")
@title("Island")
class IslandDataPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }
  component() {
    return new EmbeddedView(new SupplierIsland());
  }
}

@ui("/conformance/fluent-crudl-options")
@title("Fluent listing options")
class FluentCrudlOptionsPage implements ComponentTreeSupplier {
  style(): null {
    return null;
  }
  component() {
    return new ListingComponent({
      id: "orders",
      title: "Orders",
      listingType: "card",
      columns: [{ id: "customer", label: "Customer", dataType: "string" }],
      toolbar: [new Button({ label: "Export", actionId: "export" })],
      size: 3,
      initialPage: 2,
      header: [new Text({ text: "Head" })],
      footer: [new Text({ text: "Foot" })],
      preSearch: [new Text({ text: "Search to start" })],
      detailPath: "notes",
      useButtonForDetail: true,
      lazyColumnRendering: true,
      lazyLoading: true,
      infiniteScrolling: true,
      vaadinGridCellBackground: "#fafafa",
      vaadinGridCellPadding: "4px",
      onRowSelectionChangedActionId: "rowsChanged",
      contentHeight: "20rem",
      searchOnEnter: false,
      autoFocusOnSearchText: false,
      groupBy: "status",
      groupActions: [new Button({ label: "Close group", actionId: "closeGroup" })],
      rowStatusField: "status",
      dragType: "order",
      rowsSelectionEnabled: true,
    });
  }
}

// Wave 1 record editing (lazy-tab, bound-dialog): a record whose Allotment tab is built on open (its
// level an island loaded when shown, part of the host's save) and whose Prices level opens a dialog
// BOUND to its own state (Apply writes it back into the host's). Java's W1Hotel › W1Prices ›
// W1RoomRates, W1Allotment, bound to /conformance/w1/hotel/:id.
export class W1RoomRates {
  doubleRoom = 120;
  singleRoom = 90;
}

export class W1Prices {
  season = "High";
  roomRates = new W1RoomRates();

  @toolbar()
  editRates(): InstanceType<typeof Dialog> {
    return new Dialog({ headerTitle: "Edit rates", bind: "roomRates", closeButtonOnHeader: false, content: new EmbeddedView(this.roomRates) });
  }
}

export class W1Allotment {
  released = 0;
}

@title("Hotel")
export class W1Hotel {
  id: string | null = null;
  @tab("Prices", { key: "prices" }) prices = new W1Prices();
  @tab("Allotment", { key: "allotment", load: "ON_OPEN" }) allotment = new W1Allotment();
}

export class W1Routes extends RouteEntrySupplier {
  routes(): RouteEntry[] {
    return [{ route: "conformance/w1/hotel/:id", viewModel: typeName(W1Hotel) }];
  }
}

// A tree that declares nothing but its title: the title is not dropped.
@ui("/conformance/tree-title")
@title("Stock room")
class TreeTitlePage {
  component() {
    return new Text({ id: "note", text: "Counted on Monday." });
  }
}

// Code as it is written, and the difference between two versions of it.
@ui("/conformance/code")
@title("Code")
class CodePage {
  file = new Code({ id: "file", fileName: "src/rates.json", code: '{\n  "hotel": "${state.hotel} <b>"\n}\n', lineNumbers: true, firstLine: 41, lineActionId: "comment" });
  change = new Code({ id: "change", language: "yaml", before: "rooms: 120\n", code: "rooms: 125\n", wrapLines: true });

  @action() comment() {
    return Message.success("ok");
  }
}

enum City {
  palma = "palma",
  madrid = "madrid",
}

// The option an application context selector starts with.
@ui("/conformance/app-context-default")
@app("Context default")
class ContextDefaultApp {
  @appContext("City", City, "madrid")
  city(): City {
    return City.madrid;
  }

  @menuItem("Home")
  home(): void {}
}

// A board whose column says how many cards it should hold.
@ui("/conformance/kanban-column-limit")
@title("Board")
class LimitedBoard {
  board = new Kanban({ id: "board", columns: [{ id: "doing", title: "Doing", limit: 1, cards: [] }, { id: "done", title: "Done", cards: [] }] });
}

// A change under review: side by side, with a discussion and a form under the lines they are of.
@ui("/conformance/code-review")
@title("Code review")
class CodeReviewPage implements ComponentTreeSupplier {
  comment = "Why?";

  component() {
    return new Code({
      id: "change",
      before: "rooms: 120\nbar: true\n",
      code: "rooms: 125\nbar: true\nspa: true\n",
      sideBySide: true,
      lineActionId: "note",
      notes: [
        { line: 2, endLine: 3, side: "after", content: new CommentThread({ id: "thread", comments: [{ author: "Ana", text: "Since when?" }] }) },
        {
          line: 1,
          endLine: 1,
          side: "before",
          content: new VerticalLayout({
            id: "draft",
            content: [
              // (0: Java's builder says no column count nor slider bound)
              new FormField({ fieldId: "comment", label: "Comment", dataType: "string", stereotype: "textarea", optionsColumns: 0, sliderMax: 0 } as never),
              new Button({ label: "Add", actionId: "add" }),
            ],
          }),
        },
        { line: 1 },
      ],
    });
  }

  @action() note() {
    return this;
  }
  @action() add() {
    return this;
  }
}

// A conversation: whose each message is, what it holds, and the box to write the next one.
@ui("/conformance/conversation")
@title("Conversation")
class ConversationPage {
  talk = new MessageList({
    id: "talk",
    emptyText: "Ask me",
    items: [
      { id: "q1", text: "Plan my week", userName: "You", mine: true, actions: [new Button({ label: "Edit", actionId: "edit", id: "edit" })] },
      { text: "${state.answer}", userName: "Assistant", content: [new Text({ text: "A chart" })], writing: true },
    ],
    input: new MessageInput({ actionId: "send", placeholder: "Ask", attachments: true, busy: true, stopActionId: "stop" }),
  });

  @action() send() {
    return Message.success("ok");
  }
  @action() stop() {
    return Message.success("ok");
  }
  @action() edit() {
    return Message.success("ok");
  }
}

// A side panel beside a page: its width, and the name that folds it where there is no room.
@ui("/conformance/side-panel")
@title("Side panel")
class SidePanelPage {
  split = new SplitLayout({
    id: "split",
    masterWidth: "18rem",
    masterLabel: "Conversations",
    master: new Text({ text: "Trip to Rome" }),
    detail: new MessageInput({ id: "box", actionId: "ask", text: "Where is it?" }),
  });
  @action() ask() {
    return Message.success("ok");
  }
}

// A planning board by hours: what is assigned to each vehicle, against the clock of a day.

@ui("/conformance/chart")
@title("Chart")
class ChartPage {
  byAge = new Chart({
    chartType: "bar",
    chartData: { labels: ["Not due", "Late"], datasets: [{ label: "Owed", data: [1400, 300.5] }] },
    actionId: "open",
  });
  @action() open() {
    return Message.success("ok");
  }
}

@ui("/conformance/field-errors")
@title("Field errors")
class FieldErrorsPage {
  email = "ada@example.com";
  code = "X1";
  @action() create() {
    return Message.invalid("email", "That email is already used").withFieldError("code", "Unknown code");
  }
}

@ui("/conformance/planning-hours")
@title("Planning by hours")
class PlanningHoursPage {
  board = new PlanningBoard({
    id: "board",
    from: "2027-01-04",
    slotMinutes: 30,
    dayStart: "06:00",
    dayEnd: "22:00",
    resources: [{ id: "v1", label: "Van 1", group: "Vans" }],
    blocks: [{ id: "t1", resourceId: "v1", start: "2027-01-04", startTime: "08:10", endTime: "08:55", label: "Transfer" }],
    moveActionId: "move",
  });
  @action() move() {
    return Message.success("ok");
  }
}

const cases: Record<string, Function> = {
  "side-panel": SidePanelPage,
  "planning-hours": PlanningHoursPage,
  chart: ChartPage,
  "field-errors": FieldErrorsPage,
  conversation: ConversationPage,
  "code-review": CodeReviewPage,
  code: CodePage,
  "tree-title": TreeTitlePage,
  "app-context-default": ContextDefaultApp,
  "kanban-column-limit": LimitedBoard,
  "focus-command": FocusTill,
  "allow-custom-value": Mail,
  "fixed-rows-field": FixedRows,
  "record-page-banner-buttons": OverdueStays,
  "split-listing": SplitBooks,
  "simple-form": SimpleForm,
  "form-columns": FormColumnsForm,
  "page-header": PageHeader,
  tabs: Tabs,
  zones: ZonedForm,
  "zones-band": ZonedBandForm,
  "money-field": MoneyField,
  banner: BannerPage,
  fab: FabPage,
  "separator-text": SeparatorText,
  "client-rules": ClientRules,
  "static-view": StaticAbout,
  "small-enum-radio": SmallEnumRadio,
  validation: ValidatedForm,
  "validation-text": ValidatedTextForm,
  "validation-locked": LockedFieldsForm,
  "validation-unless": LockedByPermissionForm,
  "validation-read-only-view": ReadOnlyValidatedView,
  stereotypes: Stereotypes,
  "multiline-field": MultilineFieldForm,
  "app-in-code": AppInCode,
  "card-menu": CardMenuApp,
  "app-extras": ExtrasApp,
  "app-context": ContextApp,
  "app-header-actions": HeaderActionsApp,
  "app-no-home-content": NoHomeApp,
  "app-branding": BrandedApp,
  "app-back-link": BackLinkApp,
  "app-fabs": FabApp,
  "fab-style": StyledFabPage,
  "tree-select": TreeSelectForm,
  notice: NoticePage,
  "auto-save": AutoSaveForm,
  triggers: TriggersForm,
  "field-help": FieldHelpForm,
  "field-hints": FieldHintsPage,
  "page-toolbar": PageToolbarForm,
  "bulleted-list": BulletedListPage,
  toc: TocPage,
  "grid-field": GridField,
  "status-list": StatusListPage,
  "action-panel-inline": LinkCloudPage,
  compact: CompactPage,
  "access-annotations": AccessAnnotations,
  crud: ProductsCrud,
  "crud-search": ProductsCrud,
  "crud-new": ProductsCrud,
  "crud-edit": ProductsCrud,
  "crud-view": ProductsCrud,
  "view-toolbar-button": ProductsWithViewButton,
  "bulk-actions": BulkProductsCrud,
  "listing-filters": FilteredBooks,
  "bulk-actions-listing": BulkBooks,
  "bulk-actions-unlabeled": UnlabeledBulkBooks,
  "bulk-bar-listing": BulkBarBooks,
  "dense-header-bulk-bar": DenseHeaderOrder,
  "dense-header-bulk-bar-action": DenseHeaderOrder,
  "dense-header-bulk-bar-refused": DenseHeaderOrder,
  "listing-navigable": NavigableBooks,
  "listing-navigable-header": NavigableBooksWithHeader,
  "listing-own-actions": OwnActionBooks,
  "wizard-completed": CompletedSignUpWizard,
  "listing-columns": MeasurementsListing,
  "crud-grouped": SalesCrud,
  "action-effects": ActionEffectsPage,
  drawer: DrawerPage,
  "action-panel-overlay": ActionPanelOverlayPage,
  "dialog-placement": DialogPlacementPage,
  "action-extras": ActionExtrasPage,
  "rejected-save": RejectedSaveForm,
  "error-boundary": FailingActionPage,
  "peer-nav": PeerNavPage,
  "section-options": SectionOptionsForm,
  "crud-hidden-in": EmployeesCrud,
  "crud-hidden-in-edit": EmployeesCrud,
  "crud-hidden-in-new": EmployeesCrud,
  "crud-hidden-constraints-edit": SeatsCrud,
  "crud-hidden-constraints-new": SeatsCrud,
  "inline-form": InlineForm,
  "inline-form-action": InlineForm,
  "nested-lookup": NestedLookupForm,
  "inline-form-rules": InlineFormRules,
  "crud-nested-form": PurchaseOrdersCrud,
  "crud-nested-form-action": PurchaseOrder,
  wizard: SignUpWizard,
  "wizard-step-2": SignUpWizard,
  "wizard-completion-error": RefusedSignUpWizard,
  "wizard-accordion": AccordionSignUpWizard,
  "wizard-accumulative": AccumulativeSignUpWizard,
  "wizard-labels": LabelledWizard,
  "wizard-rules": RulesWizard,
  "wizard-rules-next": RulesWizard,
  "wizard-rules-veto": RulesWizard,
  "wizard-step-button": RulesWizard,
  "wizard-toolbar-run": RulesWizard,
  "page-no-breadcrumbs": PageNoBreadcrumbs,
  "page-breadcrumbs": PageBreadcrumbs,
  "page-decorations": PageDecorationsPage,
  "page-decorations-supplied": SuppliedDecorationsPage,
  tones: Tones,
  "key-figures": KeyFiguresPage,
  "tab-shortcuts": TabShortcuts,
  "tabs-in-sections": TabsInSections,
  "listing-column-options": ShipmentsListing,
  "listing-mapped-values": TicketsListing,
  "crud-generated-new": CasesCrud,
  "crud-generated-edit": CasesCrud,
  "field-decorations": FieldDecorations,
  "class-rules": ClassRulesForm,
  "banner-options": BannerOptionsPage,
  "welcome-banner": WelcomeBannerPage,
  dashboard: DashboardPage,
  lookup: LookupForm,
  "field-actions": FieldActionsForm,
  "field-action-run": FieldActionsForm,
  "grid-field-detail": GridFieldDetail,
  "grid-field-in-place": GridFieldInPlace,
  "editable-view": ProfileView,
  "foldout-detail": FoldoutDetailView,
  "editable-view-edit": ProfileView,
  "definition-actions": YamlCase,
  "definition-triggers": YamlCase,
  "definition-path-params": YamlCase,
  "definition-path-params-seeded": YamlCase,
  "trail-deep-path": YamlCase,
  "yaml-partial": YamlCase,
  "yaml-component-ref": YamlCase,
  "yaml-eyes-only": YamlCase,
  "yaml-field-types": YamlCase,
  "yaml-environment": YamlCase,
  "yaml-layout-attributes": YamlCase,
  "yaml-display-components": YamlCase,
  "yaml-form-field-attributes": YamlCase,
  "yaml-menus-buttons": YamlCase,
  "yaml-slot-layouts": YamlCase,
  "yaml-template": YamlCase,
  "definition-proxied-listing": YamlCase,
  "definition-proxied-bulk": YamlCase,
  "app-source-proxied": YamlCase,
  "app-source-no-such-role": YamlCase,
  "app-page-width": YamlCase,
  "density-app": YamlCase,
  "button-groups": ButtonGroupsPage,
  "action-tree": ActionTreePage,
  "action-tree-refused": ActionTreePage,
  "generic-components": GenericComponentsPage,
  "rest-source": RestSourceForm,
  "hero-search-filters": HeroBooks,
  "multilingual-field": MultilingualFieldForm,
  "island-data": IslandDataPage,
  "fluent-crudl-options": FluentCrudlOptionsPage,
  ...moreCases,
  ...matrixCases,
  ...backofficeCases,
  ...gapCases,
  ...routedTabsCases,
  ...deepNestingCases,
  "lazy-tab": W1Hotel,
  "bound-dialog": W1Hotel,
  "record-edit-in-place": InPlaceProductsCrud,
};

export const fixtures: Fixtures = {
  classes: [...new Set([...Object.values(cases), BackLinkParent, ...routedTabsClasses, ...deepNestingClasses, W1Routes])].filter((c) => c !== YamlCase),
  cases,
};
