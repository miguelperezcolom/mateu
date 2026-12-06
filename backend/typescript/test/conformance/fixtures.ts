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
};

export const fixtures: Fixtures = {
  classes: [...new Set(Object.values(cases))].filter((c) => c !== YamlCase),
  cases,
};
