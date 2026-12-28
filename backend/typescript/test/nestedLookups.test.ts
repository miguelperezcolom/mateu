// A lookup is searched wherever it is drawn: as one of the page's own fields, or in a nested form at any depth. And
// a state repeats, flattened, only its declared nested forms.
import { describe, expect, it } from "vitest";
import { action, AutoEditableView, Crud, eyesOnly, hidden, Listing, lookup, ui, Wizard, step, wizardCompletionAction } from "../src/index.js";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";

type Json = Record<string, any>;

class Address {
  @lookup() city = "";
}
class Supplier {
  name = "none";
  @lookup() city = "";
  @lookup() @eyesOnly({ roles: ["boss"] }) secret = "";
  @lookup() @hidden() undrawn = "";
  address = new Address();
  options(field: string) {
    return [{ value: "own", label: `${field} of ${this.name}` }, { value: "x", label: "another" }];
  }
}
const forThePage = (field: string) => (field === "supplier-address-city" || field === "city" ? [{ value: "page", label: `page's ${field}` }] : []);

@ui("/nested-lookup")
class Page {
  @lookup() city = "";
  supplier = new Supplier();
  @eyesOnly({ roles: ["boss"] }) closed = new Supplier();
  options = forThePage;
}

class Purchase {
  id = "";
  @lookup() city = "";
  supplier = new Supplier();
}
@ui("/nested-lookup-crud")
class Purchases extends Crud(Purchase) {
  fetch() {
    return [];
  }
  get() {
    return Object.assign(new Purchase(), { id: "1" });
  }
  save() {}
  delete() {}
  options = forThePage;
}
@ui("/nested-lookup-listing")
class Listed extends Listing(Purchase) {
  search() {
    return [Object.assign(new Purchase(), { id: "1" })];
  }
  view() {
    return this.search()[0];
  }
  edit() {
    return this.search()[0];
  }
  save() {
    return "1";
  }
  creationForm() {
    return new Purchase();
  }
  create() {
    return "2";
  }
  options = forThePage;
}
@ui("/nested-lookup-view")
class Editable extends AutoEditableView<Purchase> {
  load() {
    return Object.assign(new Purchase(), { id: "1" });
  }
  persist() {}
  options = forThePage;
}
@ui("/nested-lookup-wizard")
class Steps extends Wizard {
  @step(1) @lookup() city = "";
  @step(1) supplier = new Supplier();
  @step(2) later = new Supplier();
  @wizardCompletionAction() finish() {}
  options = forThePage;
}

class Note {
  text = "t";
  about: Note | null = null;
}
@ui("/free-form")
class Free {
  any: Record<string, unknown> = {};
  address = Object.assign(new Address(), { city: "Palma" });
  note = new Note();
  @action() again() {
    return this;
  }
}

const handler = createSyncHandler(new MateuRegistry([Page, Purchases, Listed, Editable, Steps, Free]), {});
const ask = async (rq: Json, role = "bob"): Promise<Json> =>
  JSON.parse(JSON.stringify(await withRequest({ identity: { name: role, roles: [role], groups: [], scopes: [], permissions: [] } as never }, () => handler.handle(rq as never))));
const load = async (route: string, serverSideType: string) => (await ask({ route, serverSideType, consumedRoute: "/" + route.split("/")[1] })).fragments[0];

const PLACES = [
  ["/nested-lookup", "Page"],
  ["/nested-lookup-crud/new", "Purchases"],
  ["/nested-lookup-crud/1/edit", "Purchases"],
  ["/nested-lookup-listing/new", "Listed"],
  ["/nested-lookup-listing/1/edit", "Listed"],
  ["/nested-lookup-view/edit", "Editable"],
  ["/nested-lookup-wizard", "Steps"],
] as const;

describe("a lookup's search", () => {
  for (const [route, type] of PLACES)
    for (const [field, label] of [
      ["city", "page's city"],
      ["supplier-city", "city of Acme"],
      ["supplier-address-city", "page's supplier-address-city"],
    ] as const)
      it(`${route} declares and answers search-${field}`, async () => {
        const page = await load(route, type);
        expect(JSON.stringify(page.component.children)).toContain(`"search-${field}"`);
        expect(page.component.actions.map((a: Json) => a["id"])).toContain(`search-${field}`);
        const answer = await ask({
          route,
          serverSideType: page.component.serverSideType,
          consumedRoute: "/" + route.split("/")[1],
          actionId: `search-${field}`,
          componentState: { ...page.state, "supplier-name": "Acme" },
          parameters: { searchText: field === "supplier-city" ? "OF" : "" },
        });
        expect(answer["fragments"]?.[0]?.data?.[field]).toMatchObject({ totalElements: 1, pageNumber: 0, content: [{ label }] });
      });

  for (const field of ["closed-city", "supplier-secret", "supplier-undrawn", "supplier-name", "supplier-nothing", "nothing-city", "supplier"])
    it(`search-${field}, which is not drawn for the caller, is refused`, async () => {
      const page = await load("/nested-lookup", "Page");
      expect(page.component.actions.map((a: Json) => a["id"])).not.toContain(`search-${field}`);
      await expect(ask({ route: "/nested-lookup", serverSideType: "Page", actionId: `search-${field}`, componentState: {} })).rejects.toThrow("no such action");
    });

  it("is answered to who may see the form", async () => {
    const answer = await ask({ route: "/nested-lookup", serverSideType: "Page", actionId: "search-closed-city", componentState: {} }, "boss");
    expect(JSON.stringify(answer)).toContain("city of none");
  });

  it("is refused for another step's field", async () => {
    await expect(ask({ route: "/nested-lookup-wizard", serverSideType: "Steps", actionId: "search-later-city", componentState: { __step: 1 } })).rejects.toThrow("no such action");
  });
});

describe("a state's nested data", () => {
  const deep = (levels: number, each: Json, within: string): Json => (levels > 1 ? { ...each, [within]: deep(levels - 1, each, within) } : each);
  const again = async (componentState: Json): Promise<Json> => (await ask({ route: "/free-form", serverSideType: "Free", actionId: "again", componentState }))["fragments"][0].state;
  const keys = (state: Json, of: string) => Object.keys(state).filter((k) => k.startsWith(of));

  it("travels whole and once when it is free-form", async () => {
    const any = deep(12, { leaf: "v" }, "a");
    const state = await again({ any });
    expect(state["any"]).toEqual(any);
    expect(keys(state, "any")).toEqual(["any"]);
  });

  it("travels by its fields too when it is a declared form", async () => {
    const state = await again({});
    expect(state["address"]).toEqual({ city: "Palma" });
    expect(state["address-city"]).toBe("Palma");
  });

  it("travels once below a form of its own class", async () => {
    const note = deep(12, { text: "said" }, "about");
    const state = await again({ note });
    expect(state["note-text"]).toBe("said");
    expect(keys(state, "note-about-")).toEqual([]);
    expect(JSON.stringify(state).length).toBeLessThan(5000);
  });
});

class Stay {
  @lookup() city = "PMI";
  options() {
    return [{ value: "PMI", label: "Palma" }];
  }
}
class Trip {
  @lookup() own = "o1";
  @lookup() @hidden() undrawn = "o1";
  stay = new Stay();
}
@ui("/nested-lookup-label")
class Labelled {
  trip = new Trip();
  label(field: string, id: unknown) {
    return `page's ${field} ${id}`;
  }
}

describe("a nested form's lookup, when the page loads", () => {
  it("shows the label of what it holds", async () => {
    const labelled = createSyncHandler(new MateuRegistry([Labelled]), {});
    const answer: Json = await labelled.handle({ route: "/nested-lookup-label", serverSideType: "Labelled" } as never);
    const data = answer["fragments"][0].data;
    expect(data["trip-own-label"]).toBe("page's trip-own o1");
    expect(data["trip-stay-city-label"]).toBe("Palma");
    expect(data["trip-stay-city"].content).toEqual([{ value: "PMI", label: "Palma" }]);
    expect(data["trip-undrawn-label"]).toBeUndefined();
  });
});
