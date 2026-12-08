// Corpus fixtures for the cases closed after v1 (supplier interfaces, page title, app-shell
// extras, wizard layouts, the auditable crud). Same semantics and class names as the Java, .NET
// and Python fixtures.
import * as fl from "../../src/index.js";
import { PageBanner, UICommand, pageTitle, pageWidth, subtitle, title, ui } from "../../src/index.js";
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

export const gapCases: Record<string, Function> = {

  "page-suppliers": PageSuppliersPage,
  "page-title": PageTitlePage,
  "field-suppliers": FieldSuppliersForm,
};
