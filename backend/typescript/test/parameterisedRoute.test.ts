// A `:parameter` in a `@ui` route (Java's `@UI("/things/:id")`): the route answers, and the view gets the value.
// Python runs the same cases (test_parameterised_route.py).
import { beforeEach, describe, expect, test } from "vitest";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { createSyncHandler } from "../src/core/handler.js";
import { withRequest } from "../src/core/request.js";
import { app, button, Crud, Listing, MateuHttp, menuItem, Message, readOnly, subresource, text, title, ui } from "../src/index.js";

type J = Record<string, any>;

@ui("/param-things/:thingId")
@title("Thing")
class ParamThing {
  thingId = "";
  name = "unnamed";

  @button() ping(): Message {
    return Message.success("pinged " + this.thingId);
  }
}

class Order {
  @text() id = "";
  @text() name = "";
}
const order = (id: string, name: string): Order => Object.assign(new Order(), { id, name });

@ui("/param-cust/:parent/orders")
@title("Orders")
class ParamOrders extends Crud(Order) {
  parent: string | null = null;
  fetch(): Order[] {
    return [order("o1", "of " + this.parent)];
  }
  get(id: string): Order {
    return order(id, "of " + this.parent);
  }
  save(): void {}
  delete(): void {}
}

const SAVED: [string, string, string | null][] = [];

class Bill {
  @text() id = "";
  @text() name = "";
  note: string | null = null;
}
const bill = (id: string, name: string, note: string | null = null): Bill => Object.assign(new Bill(), { id, name, note });

class BillStore extends Crud(Bill) {
  fetch(): Bill[] {
    return [bill("b1", "One")];
  }
  get(id: string): Bill {
    return (id === "b1" ? bill("b1", "One", "kept") : null) as Bill;
  }
  save(item: Bill): void {
    SAVED.push([item.id, item.name, item.note]);
    item.id ||= "b9";
  }
  delete(): void {}
}

@ui("/param-owners/:id/bills")
class OwnerBills extends BillStore {
  id: string | null = null;
}

@ui("/param-owners/:parent/notes")
class OwnerNotes extends Listing(Bill) {
  parent: string | null = null;
  search(): Bill[] {
    return [bill("n1", `of ${this.parent}`)];
  }
}

@ui("/param-bills")
class Bills extends BillStore {}

@ui("/param-bills/:id")
class BillPage {
  id = "";
  note: string | null = "default";

  @button() keep(): Message {
    return Message.success(`note ${this.note}`);
  }
}

@ui("/:slug")
class Slug {
  slug = "";
}

@ui("/:area/:page")
class AreaPage {
  area = "";
}

@app("Root")
@ui("")
class Root {
  @menuItem("Bills") bills = Bills;
}

@app("Desk")
@ui("/param-desk")
class Desk {
  @menuItem("Bills") bills = Bills;
}

@ui("/param-hosts/:parent")
class HostPage {
  @readOnly() parent: string | null = null;
  @subresource(OwnerNotes, { context: ["parent"] }) notes: OwnerNotes | null = null;
}

async function ask(classes: Function[], route: string, type?: Function, actionId = "", state: J = {}, consumedRoute = "/"): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry(classes), {});
  const rq = { route, consumedRoute, serverSideType: type ? typeName(type) : null, actionId, initiatorComponentId: "c", componentState: state, parameters: {} };
  return JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle(rq)))) as J;
}

const run = async (route: string, actionId = "", type?: Function, consumed = "_empty"): Promise<string> =>
  JSON.stringify(await ask([ParamThing, ParamOrders], route, type, actionId, {}, consumed));

const shown = (answer: J): string => answer.fragments[0].component.serverSideType ?? answer.fragments[0].component.metadata.type;
const navigated = (answer: J): unknown[] => answer.commands.filter((c: J) => c.type === "NavigateTo").map((c: J) => c.data);

describe("a :parameter in a @ui route", () => {
  beforeEach(() => void (SAVED.length = 0));

  test.each(["_empty", ""])("the route answers and the view gets the value (consumed '%s')", async (consumed) => {
    const answer = await run("/param-things/7", "", undefined, consumed);
    expect(answer).not.toContain("Route not found");
    expect(answer).toContain('"thingId":"7"');
  });

  test("as a browser asks, through MateuHttp", async () => {
    const http = new MateuHttp([ParamThing]);
    const answer = await http.handle({ method: "POST", path: "/mateu/v3/sync/param-things/7", headers: { "content-type": "application/json" }, body: JSON.stringify({ route: "/param-things/7", consumedRoute: "_empty", actionId: "", componentState: {}, initiatorComponentId: "c" }) });
    const said = String(answer.body);
    expect(said).not.toContain("Route not found");
    expect(said).toContain('"thingId":"7"');
  });

  test("its actions see the value", async () => {
    expect(await run("/param-things/7", "ping", ParamThing, "/")).toContain("pinged 7");
  });

  test("a crud below a parameter lists for it", async () => {
    expect(await run("/param-cust/42/orders")).not.toContain("Route not found");
    expect(await run("/param-cust/42/orders", "search", ParamOrders, "/param-cust/42/orders")).toContain("of 42");
    expect(await run("/param-cust/42/orders/o1", "", undefined, "/")).toContain("of 42");
  });

  test.each([undefined, OwnerBills])("a save below a parameter updates the record of its route (sent as %o)", async (sentAs) => {
    const answer = await ask([OwnerBills], "/param-owners/42/bills/b1/edit", sentAs, "save", { name: "Two" });
    expect(SAVED).toEqual([["b1", "Two", "kept"]]);
    expect(navigated(answer)).toEqual(["/param-owners/42/bills"]);
  });

  test.each([["edit", "/param-owners/42/bills/b1/edit"], ["cancel-view", "/param-owners/42/bills"]])("a crud below a parameter moves within it: %s", async (action, target) => {
    expect(navigated(await ask([OwnerBills], "/param-owners/42/bills/b1", OwnerBills, action))).toEqual([target]);
  });

  test("the parameter of the list is not the id of a new record", async () => {
    await ask([OwnerBills], "/param-owners/42/bills/new", undefined, "create", { name: "New", id: null }).catch(() => undefined);
    expect(SAVED.map((s) => s[0])).not.toContain("42");
  });

  test.each([undefined, OwnerNotes])("a listing gets the parameter (sent as %o)", async (sentAs) => {
    expect(JSON.stringify(await ask([OwnerNotes], "/param-owners/42/notes", sentAs, "search"))).toContain("of 42");
  });

  test("a cleared field stays cleared", async () => {
    const answer = await ask([BillPage], "/param-bills/7", BillPage, "keep", { note: null });
    expect(answer.messages[0].text).toBe("note null");
  });

  test("the root is not a parameter", async () => {
    const answers = [];
    for (const r of ["", "/", "_empty", "about"]) answers.push(shown(await ask([Root, Slug, Bills], r)));
    expect(answers).toEqual(["App", "App", "App", typeName(Slug)]);
  });

  test("the screens of a crud are its own", async () => {
    const classes = [Bills, BillPage];
    expect(shown(await ask(classes, "/param-bills/7"))).toBe(typeName(BillPage));
    expect(shown(await ask(classes, "/param-bills/new"))).toBe(typeName(Bills));
    expect(shown(await ask(classes, "/param-bills/b1/edit"))).toBe(typeName(Bills));
  });

  test("a page a mount serves by name wins", async () => {
    expect(shown(await ask([Desk, Bills, AreaPage], "/param-desk/param-bills"))).toBe(typeName(Bills));
    expect(shown(await ask([Desk, Bills, AreaPage], "/param-desk/other"))).toBe(typeName(AreaPage));
  });

  test("the address says whose list a page embeds", async () => {
    const answer = await ask([HostPage, OwnerNotes], "/param-hosts/7", HostPage, "", { parent: "8" });
    expect(answer.fragments[0].state.parent).toBe("7");
  });
});
