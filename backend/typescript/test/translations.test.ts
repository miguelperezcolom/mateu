// `type: Translations` files, `translations/<locale>.yaml` and TranslationsSupplier classes; `${i18n.key}` resolved
// per request locale: exact → language → fallback → key (Java's TranslationRegistry, Python's test_yaml_translations).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test, vi } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { TranslationRegistry } from "../src/core/translations.js";
import { button, Crud, label, Listing, Message, step, title, TranslationsSupplier, ui, Wizard, type Translations } from "../src/index.js";

class CodeMessages extends TranslationsSupplier {
  translations(): Translations[] {
    return [{ locale: "es", messages: { orders: { title: "Pedidos (código)", code: "Solo en código" } } }];
  }
}

@ui("i18n-view")
@title("${i18n.orders.title}")
class Translated {
  @label("orders.onlyEnglish") note = "";
  @button() go(): Message { return new Message("went"); }
}

class Note { id = ""; name = ""; }
@ui("i18n-crud")
@title("${i18n.orders.title}")
class TranslatedCrud extends Crud(Note) {
  fetch() { return []; }
  get() { return undefined; }
  save() {}
  delete() {}
}
@ui("i18n-listing")
@title("orders.title")
class TranslatedListing extends Listing(Note) {
  search() { return []; }
}
@ui("i18n-wizard")
@title("${i18n.orders.title}")
class TranslatedWizard extends Wizard {
  @step(1) name = "";
}

const root = mkdtempSync(join(tmpdir(), "mateu-i18n-"));
mkdirSync(join(root, "translations"), { recursive: true });
writeFileSync(join(root, "translations", "en.yaml"), "messages:\n  orders:\n    title: Orders\n    onlyEnglish: Only in English\n");
writeFileSync(join(root, "es.yaml"), "type: Translations\nlocale: es\nmessages:\n  orders:\n    title: Pedidos\n");
writeFileSync(join(root, "routes.yaml"), "routes:\n  - route: orders\n    layout: orders.yaml\n");
writeFileSync(join(root, "orders.yaml"), `layout:
  type: VerticalLayout
  content:
    - {type: Text, text: "\${i18n.orders.title}"}
    - {type: Text, text: "Fallback: \${i18n.orders.onlyEnglish}"}
    - {type: Text, text: "Missing: \${i18n.orders.nope}"}
    - {type: Text, text: "Code: \${i18n.orders.code}"}
`);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const render = async (locale: string | null, route = "/orders", options: HandlerOptions = {}): Promise<string> => {
  const handler = createSyncHandler(new MateuRegistry([CodeMessages, Translated, TranslatedCrud, TranslatedListing, TranslatedWizard]), { specsDirectory: root, logger: { warn: () => {}, error: () => {}, info: () => {} }, ...options });
  return JSON.stringify(await withRequest({ locale, headers: {}, query: {} }, () => handler.handle({ route })));
};

describe("translations", () => {
  test("the files win over the code, key by key, and the file name is a locale", () => {
    const registry = new TranslationRegistry({ directory: root, classes: [CodeMessages] });
    expect(registry.message("orders.title", "es")).toBe("Pedidos");
    expect(registry.message("orders.code", "es")).toBe("Solo en código");
    expect(registry.message("orders.title", "en")).toBe("Orders");
    expect(registry.inEveryLanguage("orders.title").sort()).toEqual(["Orders", "Pedidos"]);
  });

  test("a YAML page follows the request's locale: exact, language, fallback, then the key", async () => {
    const es = await render("es-ES");
    expect(es).toContain("Pedidos");
    expect(es).toContain("Fallback: Only in English");
    expect(es).toContain("Missing: orders.nope");
    expect(es).toContain("Code: Solo en código");
    expect(es).not.toContain("${i18n");
    const en = await render("en");
    expect(en).toContain("Orders");
    expect(en).not.toContain("Pedidos");
    expect(await render(null)).toContain("Orders");
  });

  test("a view written in code: an expression, and a text that is a key", async () => {
    const es = await render("es", "/i18n-view");
    expect(es).toContain("Pedidos");
    expect(es).toContain("Only in English");
    expect(es).not.toContain("orders.onlyEnglish");
    expect(es).not.toContain("${i18n");
  });

  test.each(["/i18n-crud", "/i18n-listing", "/i18n-wizard"])("the title of %s", async (route) => {
    const es = await render("es", route);
    expect(es).toContain("Pedidos");
    expect(es).not.toMatch(/orders\.title/);
    expect(await render("en", route)).not.toContain("Pedidos");
  });

  test("an app translator runs too, and a key is still looked up", async () => {
    const shouting = { translator: (t: string) => (t === "go" || t === "Go" ? "GO!" : t) };
    const es = await render("es", "/i18n-view", shouting);
    expect(es).toContain("GO!");
    expect(es).toContain("Only in English");
  });

  test("a pinned language wins over the request's", async () => {
    expect(await render("en", "/orders", { locale: "es" })).toContain("Pedidos");
  });

  test("the fallback locale is configurable, and a missing key is warned about once", () => {
    vi.stubEnv("MATEU_I18N_FALLBACK", "es");
    const warned: string[] = [];
    const registry = new TranslationRegistry({ directory: root, logger: { warn: (m: string) => warned.push(m) } });
    expect(registry.message("orders.title", "fr")).toBe("Pedidos");
    registry.interpolate("${i18n.orders.nope}", "fr");
    registry.interpolate("${i18n.orders.nope}", "fr");
    expect(warned).toHaveLength(1);
    vi.unstubAllEnvs();
  });
});
