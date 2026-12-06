// The corpus fixtures: one class per case with the SAME semantics as the Java, .NET and Python
// fixtures (same routes, fields, declarations). Class names match the other ports' (the page's
// `pageTitle` is the class name humanized).
import {
  banner,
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
  menuItem,
  AppHeaderAction,
  AppVariant,
  type AppShell,
  type AppSupplier,
  type AppActionsSupplier,
} from "../../src/index.js";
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
@app("Branded app", { layout: "SPLIT", accentColor: "#00796b", askLabel: "Ask Mateu", askIcon: "vaadin:question" })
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

const cases: Record<string, Function> = {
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
};

export const fixtures: Fixtures = {
  classes: [...new Set([...Object.values(cases), BackLinkParent])].filter((c) => c !== YamlCase),
  cases,
};
