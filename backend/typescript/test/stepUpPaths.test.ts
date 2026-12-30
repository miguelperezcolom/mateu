// Every way to run an action goes through the same check: with a step-up on it, the first request runs and stores
// nothing, and the confirmed one runs it once.
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { requireStepUp, resetStepUp } from "../src/core/stepUp.js";
import {
  action, AutoEditableView, button, Crud, editInDrawer, fieldAction, groupAction, groupBy, inline, Listing, listToolbarButton, LongTask, MateuHttp, restAction, step, stepUp,
  toolbar, typeName, ui, viewToolbarButton, Wizard, wizardCompletionAction, type Draftable,
} from "../src/index.js";

type J = Record<string, any>;
const ran: string[] = [];
const did = (what: string) => void ran.push(what);

class Item {
  id = "";
  @groupBy() name = "a";
}
const stored = () => Object.assign(new Item(), { id: "1" });
abstract class Store extends Crud(Item) {
  fetch() {
    return [stored()];
  }
  override get(id: string) {
    return id === "1" ? stored() : undefined;
  }
  override save() {
    did("save");
  }
  override delete() {
    did("delete");
  }
}

@ui("saves") @stepUp({ actions: ["save"] }) class Saves extends Store {}
@ui("creates") @stepUp({ actions: ["create"] }) class Creates extends Store {}
@ui("rows") @stepUp({ actions: ["delete", "bulk", "group", "one"] })
class Rows extends Store {
  @listToolbarButton() bulk() {
    did("bulk");
  }
  @groupAction("Group") group() {
    did("group");
  }
  @viewToolbarButton() one() {
    did("one");
  }
}
@ui("drawer") @editInDrawer()
class InDrawer extends Store {
  @stepUp() override save() {
    did("save");
  }
}
@ui("list-drawer") @editInDrawer()
class ListDrawer extends Listing(Item) {
  search() {
    return [];
  }
  creationForm() {
    return new Item();
  }
  @stepUp() create() {
    did("create");
  }
  edit() {
    return new Item();
  }
  @stepUp() save() {
    did("save");
  }
  @stepUp() deleteAllById() {
    did("delete");
  }
}

@stepUp({ actions: ["wipe"] })
class Inner {
  x = "1";
  @button() wipe() {
    did("wipe");
  }
}
@ui("page")
class Page {
  @fieldAction("lookAt") code = "";
  inner = new Inner();
  @stepUp() lookAt() {
    did("field");
  }
  @button() @stepUp() press() {
    did("button");
  }
  @toolbar() @stepUp() tool() {
    did("toolbar");
  }
  @action() @stepUp() plain() {
    did("action");
  }
  @button() calls() {
    did("before");
    this.press();
  }
  @button() @stepUp() task() {
    did("task");
    return LongTask.create("Task").run(async function* (p) {
      yield p.step("1");
      did("work");
      yield p.step("2");
    });
  }
  @button() taskThatCalls() {
    const press = () => this.press();
    return LongTask.create("Task").run(async function* (p) {
      yield p.step("1");
      press();
      yield p.step("2");
    });
  }
}

class Offer {
  id = "o1";
  headline = "e";
}
abstract class OfferView extends AutoEditableView<Offer> {
  load() {
    return new Offer();
  }
  persist() {
    did("island");
  }
}
@ui("offers") class Offers extends OfferView {}
@ui("held-offers") @stepUp({ actions: ["save"] }) class HeldOffers extends OfferView {}
@ui("hotel")
class Hotel {
  name = "h";
  @inline({ participatesInHostSave: true }) offers = new Offers();
  @toolbar() @stepUp() save() {
    did("host");
  }
}
@ui("hostel")
class Hostel {
  @inline({ participatesInHostSave: true }) offers = new Offers();
  @inline({ participatesInHostSave: true }) more = new HeldOffers();
  @toolbar() save() {
    did("host");
  }
}

@ui("signup") @stepUp({ actions: ["finish"] })
class Signup extends Wizard implements Draftable {
  @step(1) a = "x";
  @step(2) b = "y";
  @stepUp() saveDraft() {
    did("draft");
  }
  @wizardCompletionAction("Finish") finish() {
    did("finish");
  }
}
@ui("plain-wizard")
class PlainWizard extends Wizard {
  @step(1) a = "x";
  @stepUp() override complete() {
    did("complete");
    return undefined;
  }
}

@ui("bank")
class Bank {
  @button() @stepUp() @restAction({ url: "/pay", proxy: true }) pay() {}
}
@ui("bank-of-class") @stepUp({ actions: ["pay"] })
class BankOfClass {
  @button() @restAction({ url: "/pay", proxy: true }) pay() {}
}
@ui("direct")
class Direct {
  @button() @stepUp() @restAction({ url: "/pay" }) pay() {}
}
@stepUp({ actions: ["wipe"] })
class Mounted {
  @button() wipe() {
    did("mounted");
  }
}

const classes = [Saves, Creates, Rows, InDrawer, ListDrawer, Page, Offers, HeldOffers, Hotel, Hostel, Signup, PlainWizard, Bank, BankOfClass, Direct, Mounted];
let server: Server;
let dir: string;
let handler: ReturnType<typeof createSyncHandler>;
const options: HandlerOptions = { stepUpProviders: [{ method: "ok", verify: () => true }], stepUpSecret: "k" };
beforeAll(async () => {
  server = createServer((_rq, res) => {
    did("rest");
    res.setHeader("Content-Type", "application/json");
    res.end("{}");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  dir = mkdtempSync(join(tmpdir(), "mateu-step-up-paths-"));
  writeFileSync(join(dir, "gallery.yaml"), "type: UI\nbasePath: gallery\nhome: badge\n");
  writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: gallery/badge, viewModel: Mounted}\n");
  handler = createSyncHandler(new MateuRegistry(classes), { ...options, specsDirectory: dir, selfBaseUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
});
afterAll(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  ran.length = 0;
  resetStepUp();
});

const send = (rq: J, proof?: string) => withRequest({ identity: { name: "ana" }, headers: proof ? { "x-mateu-step-up": proof } : {} }, () => handler.handle(rq)) as Promise<J>;
const held = (answer: J): boolean => answer.commands?.[0]?.type === "StepUpRequired";
const proofFor = async (rq: J, answer: J) =>
  (await send({ ...rq, actionId: "_step-up-verify", parameters: { challenge: answer.commands[0].data.challenge, response: "x" } })).fragments[0].data._stepUp.proof as string;

const on = (cls: Function, route: string, actionId: string, componentState: J = {}, parameters: J = {}) => ({ serverSideType: typeName(cls), route, actionId, componentState, parameters });
const row = { id: "1", name: "b" };
const chosen = { crud_selected_items: [row] };
const rest = (cls: Function, route: string) => on(cls, route, "__restfetch__", {}, { _sourceKind: "action", _sourceId: "pay" });
const island = { id: "o1", headline: "x" };

const PATHS: [string, J, string[]][] = [
  ["a button", on(Page, "page", "press"), ["button"]],
  ["a toolbar button", on(Page, "page", "tool"), ["toolbar"]],
  ["an action", on(Page, "page", "plain"), ["action"]],
  ["a field's button", on(Page, "page", "fieldaction-code-lookAt"), ["field"]],
  ["a nested object's button, by its own class", on(Page, "page", "nested-form-action-inner-wipe"), ["wipe"]],
  ["a long task", on(Page, "page", "task"), ["task", "work"]],
  ["a crud's save", on(Saves, "saves/1/edit", "save", row), ["save"]],
  ["an edit sent as a create", on(Saves, "saves/1/edit", "create", row), ["save"]],
  ["an inline save", on(Saves, "saves/1/edit", "update-row", row), []],
  ["a crud's create", on(Creates, "creates/new", "create", { id: "2" }), ["save"]],
  ["a create sent as a save", on(Creates, "creates/new", "save", { id: "2" }), ["save"]],
  ["a crud's delete", on(Rows, "rows", "delete", chosen), ["delete"]],
  ["a bulk action", on(Rows, "rows", "action-on-row-bulk", chosen), ["bulk"]],
  ["a group's action", on(Rows, "rows", "action-on-row-group", {}, { _groupValue: "a" }), ["group"]],
  ["a record's action", on(Rows, "rows/1", "action-on-view-one", row), ["one"]],
  ["a save in the drawer", on(InDrawer, "drawer", "save", row), ["save"]],
  ["a create in the drawer", on(InDrawer, "drawer", "create", { id: "2" }), ["save"]],
  ["a listing's save in the drawer", on(ListDrawer, "list-drawer", "save", row), ["save"]],
  ["a listing's create in the drawer", on(ListDrawer, "list-drawer", "create", row), ["create"]],
  ["a listing's create", on(ListDrawer, "list-drawer/new", "create", row), ["create"]],
  ["a listing's delete", on(ListDrawer, "list-drawer", "delete", chosen), ["delete"]],
  ["an editable view's save", on(HeldOffers, "held-offers/edit", "save", island), ["island"]],
  ["a host's save, with its islands", on(Hotel, "hotel", "save", { _islands: { offers: island } }), ["island", "host"]],
  ["a save one of whose islands is held", on(Hostel, "hostel", "save", { _islands: { offers: island, more: island } }), ["island", "island", "host"]],
  ["a wizard's completion", on(Signup, "signup", "finish", { __step: 1 }), ["finish"]],
  ["a wizard's draft", on(Signup, "signup", "saveDraft", { __step: 1 }), ["draft"]],
  ["a wizard's last next", on(PlainWizard, "plain-wizard", "next", { __step: 1 }), ["complete"]],
  ["a proxied @restAction", rest(Bank, "bank"), ["rest"]],
  ["a proxied @restAction its class names", rest(BankOfClass, "bank-of-class"), ["rest"]],
  ["a view of a mount, by its whole route", { route: "/gallery/badge", actionId: "wipe" }, ["mounted"]],
  ["a view of a mount, by its route in it", { route: "/badge", consumedRoute: "/gallery", actionId: "wipe" }, ["mounted"]],
];

describe("step-up is asked for once, before anything runs", () => {
  test.each(PATHS)("%s", async (_what, rq, runs) => {
    const first = await send(rq);
    expect(held(first)).toBe(true);
    expect(ran).toEqual([]);
    const second = await send(rq, await proofFor(rq, first)).catch((e: Error) => ({ failed: e.message }) as J);
    expect(held(second)).toBe(false);
    expect(ran).toEqual(runs);
  });

  test("only the action asked for is held, not the methods it calls", async () => {
    expect(held(await send(on(Page, "page", "calls")))).toBe(false);
    expect(ran).toEqual(["before", "button"]);
  });

  test("a task streamed to the browser is held before it starts", async () => {
    const http = new MateuHttp(classes, options);
    const stream = async (actionId: string) => {
      const answer = await http.handle({ method: "POST", path: "/mateu/v3/sse/page", headers: { "content-type": "application/json" }, principal: { name: "ana" }, body: on(Page, "page", actionId) } as never);
      let text = "";
      if (typeof answer.body === "string") text = answer.body;
      else for await (const chunk of answer.body as AsyncIterable<string>) text += chunk;
      return text;
    };
    expect(await stream("task")).toContain("StepUpRequired");
    expect(ran).toEqual([]);
    expect(await stream("taskThatCalls")).not.toContain("StepUpRequired");
    expect(ran).toEqual(["button"]);
  });

  test("a @restAction the browser calls itself cannot be held: said when the page is drawn", async () => {
    await expect(send({ serverSideType: typeName(Direct), route: "direct" })).rejects.toThrow(/Direct\.pay.*proxy: true/);
  });

  test("with no request to ask through, refused", () => {
    expect(() => requireStepUp({ maxAge: "PT5M", method: "" })).toThrow(/step-up is needed/);
  });

  test("an action the class does not name is not held", async () => {
    expect((await send(on(Saves, "saves", "delete", chosen))).messages[0].text).toBe("Deleted");
  });
});
