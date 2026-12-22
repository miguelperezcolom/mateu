// Field rules by scope (Java's FieldRulesByScopeSyncTest): a FieldOverrideStore holds required /
// visible / read-only overrides per scope, the app's FieldRuleScopes says the request's chain (here
// from the `region` and `site` app contexts), and the most specific scope wins — on render, in the
// client validations and rules, in the server's own check and in what the client may write.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { errorIncrement, newCorrelationId } from "../src/core/errors.js";
import { resolveOverrides } from "../src/core/fieldRules.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import {
  Crud,
  button,
  FieldOverrideStore,
  FieldRuleScopes,
  hidden,
  InMemoryFieldOverrideStore,
  Message,
  readOnly,
  required,
  rule,
  ui,
  type FieldOverride,
} from "../src/index.js";

type J = Record<string, any>;

@ui("/scoped-customer")
class ScopedCustomer {
  name: string | null = null;
  taxId: string | null = null;
  @required() email: string | null = null;
  loyaltyNumber: string | null = null;
  @readOnly() code: string | null = "C-1";
  discount: string | null = "0";
  @hidden() internalNote: string | null = null;

  @button()
  save(): Message {
    return new Message(`saved ${this.discount}/${this.loyaltyNumber}`);
  }
}

/** A view whose own client rule drives taxId's requiredness: the override must win. */
@ui("/scoped-ruled")
@rule("true", "SetDataValue", { fieldName: "taxId", fieldAttribute: "required", expression: "state.company === true" })
class ScopedRuled {
  company = false;
  taxId: string | null = null;
}

class Store extends InMemoryFieldOverrideStore {
  constructor() {
    super();
    this.readOnly(FieldRuleScopes.GLOBAL, "ScopedCustomer", "discount", true)
      .visible("region:NORTH", "ScopedCustomer", "loyaltyNumber", false)
      .required("region:NORTH", "ScopedCustomer", "email", false)
      .required("site:BCN", "ScopedCustomer", "taxId", true)
      .visible("site:BCN", "ScopedCustomer", "loyaltyNumber", true)
      .readOnly("site:BCN", "ScopedCustomer", "code", false)
      .visible("site:BCN", "ScopedCustomer", "internalNote", true)
      .required("site:BCN", "ScopedRuled", "taxId", true);
  }
}

class Scopes extends FieldRuleScopes {
  scopeChain(appState: Record<string, unknown>, user?: string | null): string[] {
    return FieldRuleScopes.fromAppContext(appState, user, "region", "site");
  }
}

const handler = createSyncHandler(new MateuRegistry([ScopedCustomer, ScopedRuled, Store, Scopes]));

/** One sync request; a refusal answers as the HTTP layer answers it (a message). */
async function run(route: string, type: Function, appState: J, actionId = "", state: J = {}, identity?: CallerIdentity): Promise<J> {
  try {
    return (await withRequest({ identity }, () =>
      handler.handle({ route, consumedRoute: "_empty", serverSideType: typeName(type), actionId, initiatorComponentId: "app", componentState: state, appState, parameters: {} }),
    )) as J;
  } catch (error) {
    return JSON.parse(JSON.stringify(errorIncrement(error, newCorrelationId(), false, actionId, { error: () => {}, warn: () => {} }))) as J;
  }
}

const component = (inc: J): J => inc["fragments"][0]["component"];

function fields(inc: J): Record<string, J> {
  const out: Record<string, J> = {};
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      const md = (node as J)["metadata"];
      if (md && md["type"] === "FormField") out[md["fieldId"]] = md;
      Object.values(node).forEach(walk);
    }
  };
  walk(component(inc));
  return out;
}

const validatedFields = (inc: J): string[] => ((component(inc)["validations"] ?? []) as J[]).map((v) => v["fieldId"]);

function customer(): J {
  return { name: "Ada", email: "ada@example.com", taxId: "", loyaltyNumber: "L-9", discount: "99" };
}

function message(inc: J): J {
  expect(inc["messages"]).toHaveLength(1);
  return inc["messages"][0];
}

describe("field rules by scope", () => {
  test("the global scope applies with no context", async () => {
    const inc = await run("/scoped-customer", ScopedCustomer, {});
    const f = fields(inc);
    expect(f["discount"]!["readOnly"]).toBe(true);
    expect(f["taxId"]!["required"]).toBeUndefined();
    expect(f["email"]!["required"]).toBe(true);
    expect(f).toHaveProperty("loyaltyNumber");
    expect(f["code"]!["readOnly"]).toBe(true);
    expect(validatedFields(inc)).toEqual(["email"]);
  });

  test("a region hides a field and relaxes a required one", async () => {
    const inc = await run("/scoped-customer", ScopedCustomer, { region: "NORTH" });
    const f = fields(inc);
    expect(f).not.toHaveProperty("loyaltyNumber");
    expect(f["email"]!["required"]).toBeUndefined();
    expect(validatedFields(inc)).not.toContain("email");
    // inherited from global
    expect(f["discount"]!["readOnly"]).toBe(true);
  });

  test("the most specific scope wins", async () => {
    const inc = await run("/scoped-customer", ScopedCustomer, { region: "NORTH", site: "BCN" });
    const f = fields(inc);
    // the site shows what the region hides, and requires taxId
    expect(f).toHaveProperty("loyaltyNumber");
    expect(f["taxId"]!["required"]).toBe(true);
    expect(validatedFields(inc)).toContain("taxId");
    expect(validatedFields(inc)).not.toContain("email");
    // the site lifts @readOnly and keeps @hidden's field shown
    expect(f["code"]!["readOnly"]).toBeUndefined();
    expect(f).toHaveProperty("internalNote");
    // still inherited: the region's email relaxation and the global read-only discount
    expect(f["email"]!["required"]).toBeUndefined();
    expect(f["discount"]!["readOnly"]).toBe(true);
  });

  test("the server enforces a required override", async () => {
    const refused = message(await run("/scoped-customer", ScopedCustomer, { site: "BCN" }, "save", customer()));
    expect(refused["title"]).toBe("There are validation errors");
    expect(refused["text"]).toContain("• Tax id: Cannot be empty");
    // elsewhere taxId is optional
    expect(message(await run("/scoped-customer", ScopedCustomer, {}, "save", customer()))["text"]).toMatch(/^saved/);
  });

  test("the server honours a relaxed required field", async () => {
    const state = { ...customer(), email: "" };
    expect(message(await run("/scoped-customer", ScopedCustomer, {}, "save", state))["text"]).toContain("Email: Cannot be empty");
    expect(message(await run("/scoped-customer", ScopedCustomer, { region: "NORTH" }, "save", state))["text"]).toMatch(/^saved/);
  });

  test("the client cannot write a read-only or hidden field", async () => {
    // discount is read-only everywhere, loyaltyNumber hidden in NORTH: the posted values are dropped
    expect(message(await run("/scoped-customer", ScopedCustomer, { region: "NORTH" }, "save", customer()))["text"]).toBe("saved 0/null");
    // in BCN loyaltyNumber is shown again: it is an input, so it is written
    const state = { ...customer(), taxId: "B123" };
    expect(message(await run("/scoped-customer", ScopedCustomer, { region: "NORTH", site: "BCN" }, "save", state))["text"]).toBe("saved 0/L-9");
  });

  test("an override pins itself over a competing client rule", async () => {
    const global = component(await run("/scoped-ruled", ScopedRuled, {}));
    expect(global["rules"]).toHaveLength(1);
    const bcn = component(await run("/scoped-ruled", ScopedRuled, { site: "BCN" }));
    expect(bcn["rules"]).toHaveLength(2);
    const pin = bcn["rules"][1];
    expect(pin["fieldName"]).toBe("taxId");
    expect(pin["fieldAttribute"]).toBe("required");
    expect(pin["expression"]).toBe("true");
    expect(pin["action"]).toBe("SetDataValue");
  });

  test("each attribute is inherited on its own", () => {
    const store = new (class extends FieldOverrideStore {
      overrides(): FieldOverride[] {
        return [
          { scope: "global", fieldId: "f", required: true, visible: false },
          { scope: "site:A", fieldId: "f", visible: true },
          { scope: "user:ann", fieldId: "f", required: false, readOnly: true },
          { scope: "site:OTHER", fieldId: "f", readOnly: false },
        ];
      }
    })();
    const resolved = resolveOverrides([store], "V", ["global", "site:A"]).get("f")!;
    expect(resolved.required).toBe(true);
    expect(resolved.visible).toBe(true);
    expect(resolved.visibleScope).toBe("site:A");
    expect(resolved.readOnly).toBeNull();

    const forAnn = resolveOverrides([store], "V", ["global", "site:A", "user:ann"]).get("f")!;
    expect(forAnn.required).toBe(false);
    expect(forAnn.readOnly).toBe(true);
    expect(forAnn.requiredScope).toBe("user:ann");
  });

  test("the default chain is global plus the caller; fromAppContext skips blank contexts", async () => {
    expect(FieldRuleScopes.fromAppContext({ region: "", site: "BCN" }, "ann", "region", "site")).toEqual(["global", "site:BCN", "user:ann"]);
    expect(FieldRuleScopes.fromAppContext(undefined, null)).toEqual(["global"]);
    // with no FieldRuleScopes, a user scope applies to the authenticated caller
    const userStore = new InMemoryFieldOverrideStore().readOnly("user:ann", "ScopedRuled", "company", true);
    const plain = createSyncHandler(new MateuRegistry([ScopedRuled]));
    plain.fieldOverrideStores.push(userStore);
    const load = async (identity?: CallerIdentity) =>
      fields(
        (await withRequest({ identity }, () =>
          plain.handle({ route: "/scoped-ruled", consumedRoute: "_empty", serverSideType: typeName(ScopedRuled), actionId: "", componentState: {}, appState: {}, parameters: {} }),
        )) as J,
      );
    expect((await load({ name: "ann" }))["company"]!["readOnly"]).toBe(true);
    expect((await load({ name: "bob" }))["company"]!["readOnly"]).toBeUndefined();
    expect((await load())["company"]!["readOnly"]).toBeUndefined();
  });

  test("the in-memory store clears an attribute, a field and everything", () => {
    const store = new InMemoryFieldOverrideStore().required("global", "V", "a", true).visible("global", "V", "a", false).readOnly("site:X", "V", "b", true);
    expect(store.overrides("V", ["global"])).toEqual([{ scope: "global", fieldId: "a", required: true, visible: false, readOnly: null }]);
    store.required("global", "V", "a", null);
    expect(store.overrides("V", ["global"])).toEqual([{ scope: "global", fieldId: "a", required: null, visible: false, readOnly: null }]);
    store.clear("global", "V", "a");
    expect(store.overrides("V", ["global", "site:X"])).toHaveLength(1);
    store.clearAll();
    expect(store.overrides("V", ["global", "site:X"])).toEqual([]);
  });

  test("a crud save keeps the stored value of a locked field and enforces a required override", async () => {
    class ScopedStore {
      id = "";
      name = "";
      @readOnly() code = "";
      discount = "";
      taxId: string | null = null;
    }
    const rows = new Map<string, ScopedStore>();
    @ui("/scoped-stores")
    class ScopedStores extends Crud(ScopedStore) {
      fetch(): ScopedStore[] {
        return [...rows.values()];
      }
      get(id: string) {
        return rows.get(id);
      }
      save(r: ScopedStore): void {
        rows.set(r.id, r);
      }
      delete(id: string): void {
        rows.delete(id);
      }
    }
    const store = new InMemoryFieldOverrideStore()
      .readOnly("global", "ScopedStore", "discount", true)
      .readOnly("site:BCN", "ScopedStore", "code", false)
      .required("site:BCN", "ScopedStore", "taxId", true);
    const crud = createSyncHandler(new MateuRegistry([ScopedStores, Scopes]), { logger: { warn() {}, error() {}, info() {} } as never });
    crud.fieldOverrideStores.push(store);
    const save = (appState: J, componentState: J) =>
      withRequest({ identity: null }, () => crud.handle({ serverSideType: "ScopedStores", route: "/scoped-stores/s1/edit", actionId: "save", componentState, appState })) as Promise<J>;
    rows.set("s1", Object.assign(new ScopedStore(), { id: "s1", name: "Central", code: "C-1", discount: "0" }));
    // global: discount is locked (and @readOnly code too) — the posted values are not written
    await save({}, { name: "Main", code: "X", discount: "50" });
    expect(rows.get("s1")).toMatchObject({ name: "Main", code: "C-1", discount: "0" });
    // BCN: taxId required — refused, nothing written
    const refused = await save({ site: "BCN" }, { name: "Again", code: "B-2", taxId: "" });
    expect(JSON.stringify(refused)).toContain("Tax id");
    expect(rows.get("s1")!.name).toBe("Main");
    // BCN with a tax id: the lifted @readOnly code is written now
    await save({ site: "BCN" }, { name: "Again", code: "B-2", taxId: "T-1" });
    expect(rows.get("s1")).toMatchObject({ name: "Again", code: "B-2", taxId: "T-1", discount: "0" });
  });
});
