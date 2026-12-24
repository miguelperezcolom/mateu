// A value the caller may not read is in no answer, wherever the object that holds it is drawn. One
// restricted field of each kind, each with a value of its own: none of them may be anywhere in the
// raw answer (Java's RestrictedValueNowhereSyncTest).
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import {
  AutoEditableView, Avatar, button, Crud, Dashboard, date, Dialog, Drawer, editInDrawer, EmbeddedView, eyesOnly, Foldout, headerBadge,
  integer, ItemOverview, kpi, listOf, lookup, Message, MetricCard, objectOf, pageAvatar, pageFooter, pageHeader, panel, Text,
  timestamp, type, ui, UserFacingException, VerticalLayout, Welcome, widget, app, menuItem, listToolbarButton, step, subresource, Wizard,
} from "../src/index.js";

const RESTRICTED = /HUSH-[a-z-]+|77700\d|2077-07-0\d/g;
const boss = () => eyesOnly({ roles: ["boss"] });

class Inner {
  note = "OPEN-INNER";
  @boss() innerSecret = "HUSH-inner";
  @lookup() @boss() innerLookup = "HUSH-inner-lookup";
}
class WholeInner {
  note = "HUSH-whole-inner";
}
class Line {
  note = "OPEN-LINE";
  @boss() lineSecret = "HUSH-line";
}
class WholeLine {
  note = "HUSH-whole-line";
}

class Everything {
  id = "1";
  name = "OPEN-NAME";
  @lookup() ref = "OPEN-REF";
  @boss() text = "HUSH-text";
  @integer() @boss() number = 777001;
  @date() @boss() day = "2077-07-01";
  @listOf("string") @boss() tags = ["HUSH-tag"];
  @objectOf(WholeInner) @boss() inner = new WholeInner();
  @listOf(WholeLine) @boss() lines = [new WholeLine()];
  @lookup() @boss() look = "HUSH-lookup";
  @listOf("string") @lookup() @boss() lookups = ["HUSH-lookups"];
  @kpi("Figure") @boss() figure = "HUSH-kpi";
  @headerBadge() @boss() badge = "HUSH-badge";
  @timestamp("At") @boss() at = "HUSH-timestamp";
  @type({ kind: "component" }) @boss() component = new Text({ text: "HUSH-component" });
  @pageHeader() @boss() header = new Text({ text: "HUSH-header" });
  @pageFooter() @boss() footer = new Text({ text: "HUSH-footer" });
  @pageAvatar() @boss() avatar = new Avatar({ name: "HUSH-avatar" });
  @objectOf(Inner) open = new Inner();
  @listOf(Line) openLines = [new Line()];
  label(_field: string, id: unknown): string {
    return `LABEL-${id}`;
  }
}
const embedded = () => new EmbeddedView(new Everything());

@ui("/rv-page")
class Page extends Everything {
  @button() again(): unknown {
    return this;
  }
  @button() nothing(): void {}
  @button() message(): unknown {
    return new Message("done");
  }
  @button() dialog(): unknown {
    return new Dialog({ content: embedded() } as never);
  }
  @button() drawer(): unknown {
    return new Drawer({ content: embedded() } as never);
  }
  @button() several(): unknown {
    return [new Message("done"), this];
  }
}

@ui("/rv-tree")
class Tree {
  @boss() secret = "HUSH-text";
  component(): unknown {
    return new VerticalLayout({ content: [embedded()] } as never);
  }
}

@ui("/rv-blocks")
class Blocks {
  @type({ kind: "component" }) one = embedded();
  @type({ kind: "component" }) @boss() two = new Text({ text: "HUSH-block" });
}

@ui("/rv-dashboard")
class Board extends Dashboard {
  open = new MetricCard({ title: "OPEN-CARD", value: "1" });
  @boss() card = new MetricCard({ title: "HUSH-card", value: "777004" });
  @panel("HUSH-panel") @boss() tile = new Text({ text: "HUSH-tile" });
}

@ui("/rv-plain-dashboard")
class PlainBoard {
  open = new MetricCard({ title: "OPEN-CARD", value: "1" });
  @boss() card = new MetricCard({ title: "HUSH-card", value: "777004" });
}

@ui("/rv-welcome")
class Hello extends Welcome {
  @panel("OPEN-PANEL") open = new Text({ text: "OPEN-TILE" });
  @panel("HUSH-panel") @boss() tile = new Text({ text: "HUSH-tile" });
}

@ui("/rv-item")
class Item extends ItemOverview {
  @boss() key = new Text({ text: "HUSH-key" });
  @panel("OPEN-PANEL") open = new Text({ text: "OPEN-TILE" });
  @panel("HUSH-panel") @boss() tile = new Text({ text: "HUSH-tile" });
}

@ui("/rv-panels")
class Panels extends Foldout {
  overview = new Text({ text: "OPEN-OVERVIEW" });
  @panel("HUSH-panel") @boss() tile = new Text({ text: "HUSH-tile" });
}

@ui("/rv-editable")
class Editable extends AutoEditableView<Everything> {
  @boss() own = "HUSH-own";
  load(): Everything {
    return new Everything();
  }
  persist(): void {}
}

function records() {
  return class extends Crud(Everything) {
    fetched(): void {}
    fetch(): Everything[] {
      this.fetched();
      return [new Everything()];
    }
    get(): Everything {
      return new Everything();
    }
    save(entity: Everything): void {
      if (entity.name === "fail") throw new UserFacingException("not saved");
    }
    delete(): void {}
  };
}
@ui("/rv-crud")
class Records extends records() {
  @boss() own = "HUSH-own";
}
@ui("/rv-drawer")
@editInDrawer()
class InDrawer extends records() {
  @boss() own = "HUSH-own";
}

let asked = "";
/** A list a page holds is about what the page says: here, something its reader may not read. */
@ui("/rv-held")
class Held extends records() {
  scope = "OPEN-SCOPE";
  @boss() own = "";
  override fetched(): void {
    asked = `${this.scope}/${this.own}`;
  }
  @listToolbarButton() again(): unknown {
    asked = `${this.scope}/${this.own}`;
    return this;
  }
  @listToolbarButton() broken(): unknown {
    asked = `${this.scope}/${this.own}`;
    throw new Error("it broke");
  }
}
/** Its own field is anybody's; what the page takes it from is not. */
@ui("/rv-under")
class Under extends records() {
  scope = "OPEN-SCOPE";
  about = "";
  override fetched(): void {
    asked = `${this.scope}/${this.about}`;
  }
  @listToolbarButton() again(): unknown {
    asked = `${this.scope}/${this.about}`;
    return this;
  }
  @listToolbarButton() broken(): unknown {
    asked = `${this.scope}/${this.about}`;
    throw new Error("it broke");
  }
}
@ui("/rv-over")
class Over {
  name = "OPEN-NAME";
  @boss() own = "HUSH-own";
  @subresource(Under, { context: ["about=own"] }) list: Under | null = null;
}
const held = () => Object.assign(new Held(), { own: "HUSH-own" });

@ui("/rv-holder")
class Holder {
  name = "OPEN-NAME";
  list = held();
}

@ui("/rv-built")
class Built {
  component(): unknown {
    return new VerticalLayout({ content: [new EmbeddedView(held())] } as never);
  }
}

@ui("/rv-wizard")
class Steps extends Wizard {
  @step(1) email = "OPEN-EMAIL";
  @step(1) @boss() own = "HUSH-own";
  @step(2) plan = "";
  @step(2) @lookup() @boss() next = "HUSH-lookup";
  override complete(): unknown {
    return new Message("done");
  }
}

@ui("/rv-app")
@app("Shop")
class Shell {
  @widget() @boss() tool = new Text({ text: "HUSH-widget" });
  @menuItem({ label: "One" }) one(): unknown {
    return new Page();
  }
}

const VIEWS = [Page, Tree, Blocks, Board, PlainBoard, Hello, Item, Panels, Editable, Records, InDrawer, Shell, Held, Holder, Under, Over, Built, Steps];
const logged: string[] = [];
const log = (...said: unknown[]): void => void logged.push(said.map((x) => (x instanceof Error ? x.stack : typeof x === "string" ? x : JSON.stringify(x))).join(" "));
const handler = createSyncHandler(new MateuRegistry(VIEWS), { logger: { warn: log, error: log, info: log } as never });

async function call(route: string, action: string, role: string): Promise<string> {
  const type = VIEWS.find((v) => (v as unknown as { name: string }) && route.split("/")[1] === ROUTES.get(v))!;
  const fails = action.startsWith("fail:");
  try {
    return JSON.stringify(
      await withRequest({ identity: { name: "ann", roles: [role] } }, () =>
        handler.handle({
          serverSideType: type.name,
          route,
          consumedRoute: `/${ROUTES.get(type)}`,
          actionId: action.replace("fail:", ""),
          componentState: { id: "1", name: fails ? "fail" : "OPEN-NAME" },
          parameters: { id: "1", _clickedRow: { id: "1", name: "OPEN-NAME" } },
        }),
      ),
    );
  } catch (e) {
    return String(e);
  }
}
const ROUTES = new Map<Function, string>([
  [Page, "rv-page"], [Tree, "rv-tree"], [Blocks, "rv-blocks"], [Board, "rv-dashboard"], [PlainBoard, "rv-plain-dashboard"], [Hello, "rv-welcome"],
  [Item, "rv-item"], [Panels, "rv-panels"], [Editable, "rv-editable"], [Records, "rv-crud"], [InDrawer, "rv-drawer"], [Shell, "rv-app"], [Held, "rv-held"], [Holder, "rv-holder"], [Under, "rv-under"], [Over, "rv-over"], [Built, "rv-built"], [Steps, "rv-wizard"],
]);

/** Where in an answer they are, for whoever reads a failure. */
function placesIn(node: unknown, at = ""): string[] {
  if (typeof node === "string") return restrictedIn(node).size ? [`${at} = ${node.slice(0, 60)}`] : [];
  return node && typeof node === "object" ? Object.entries(node).flatMap(([k, v]) => placesIn(v, `${at}/${k}`)) : [];
}

/** What of the restricted values an answer carries, in the open or inside a token. */
function restrictedIn(text: string, where = "", depth = 0): Set<string> {
  const found = new Set((text.match(RESTRICTED) ?? []).map((v) => where + v));
  for (const token of depth < 4 ? (text.match(/[A-Za-z0-9+/_-]{12,}/g) ?? []) : [])
    for (const v of restrictedIn(Buffer.from(token, "base64url").toString("utf8"), "encoded:", depth + 1)) found.add(v);
  return found;
}

test.each([
  ["/rv-page", ""], ["/rv-page", "again"], ["/rv-page", "nothing"], ["/rv-page", "message"], ["/rv-page", "dialog"], ["/rv-page", "drawer"],
  ["/rv-page", "several"], ["/rv-tree", ""], ["/rv-blocks", ""], ["/rv-dashboard", ""], ["/rv-plain-dashboard", ""], ["/rv-welcome", ""],
  ["/rv-item", ""], ["/rv-panels", ""], ["/rv-editable", ""], ["/rv-editable", "edit"], ["/rv-editable", "save"], ["/rv-crud", ""],
  ["/rv-crud", "search"], ["/rv-crud/1", ""], ["/rv-crud/1/edit", ""], ["/rv-crud/new", ""], ["/rv-crud/1/edit", "save"],
  ["/rv-crud/1/edit", "fail:save"], ["/rv-crud/new", "create"], ["/rv-crud", "delete"], ["/rv-drawer/1", ""], ["/rv-drawer/new", ""],
  ["/rv-drawer/1/edit", ""], ["/rv-drawer/1/edit", "save"], ["/rv-drawer/1/edit", "fail:save"], ["/rv-app", ""], ["/rv-holder", ""], ["/rv-built", ""], ["/rv-wizard", ""], ["/rv-wizard", "wizard-next"],
])("no answer carries a value the caller may not read: %s %s", async (route, action) => {
  const answer = await call(route, action, "clerk");
  expect(answer).not.toMatch(/Something went wrong|no such action|Forbidden|not found/);
  const where = [...answer.matchAll(RESTRICTED)].map((m) => answer.slice(Math.max(0, m.index - 110), m.index + 24));
  expect([...restrictedIn(answer)], where.join("\n")).toEqual([]);
});

test("who may read them gets them", async () => {
  const page = restrictedIn(await call("/rv-page", "", "boss"));
  for (const v of ["HUSH-text", "777001", "2077-07-01", "HUSH-tag", "HUSH-whole-inner", "HUSH-whole-line", "HUSH-lookup", "HUSH-lookups", "HUSH-kpi", "HUSH-badge",
    "HUSH-timestamp", "HUSH-component", "HUSH-header", "HUSH-footer", "HUSH-avatar", "HUSH-inner", "HUSH-inner-lookup", "HUSH-line"]) expect([...page]).toContain(v);
  for (const route of ["/rv-tree", "/rv-blocks", "/rv-dashboard", "/rv-plain-dashboard", "/rv-welcome", "/rv-item", "/rv-panels", "/rv-editable", "/rv-crud/1/edit", "/rv-app"])
    expect([...restrictedIn(await call(route, "", "boss"))], route).not.toEqual([]);
  expect([...restrictedIn(await call("/rv-crud", "search", "boss"))]).toContain("HUSH-text");
  expect([...restrictedIn(await call("/rv-drawer/1/edit", "", "boss"))]).toContain("HUSH-text");
});

type Node = Record<string, unknown>;
function served(node: unknown, type: string): Node | undefined {
  if (!node || typeof node !== "object") return undefined;
  if ((node as Node)["serverSideType"] === type && (node as Node)["initialData"]) return node as Node;
  for (const v of Object.values(node)) {
    const found = served(v, type);
    if (found) return found;
  }
  return undefined;
}

test.each(
  ["/rv-holder", "/rv-built", "/rv-over"].flatMap((page) => ["clerk", "boss"].flatMap((role) => ["", "new", "view", "edit", "fail:create", "search", "action-on-row-again", "action-on-row-broken"].map((action) => [page, role, action] as const))),
)("a list %s holds is still about what the page said, for the %s: %s", async (page, role, action) => {
  const type = page === "/rv-over" ? "Under" : "Held";
  const drawn = await call(page, "", role);
  if (role === "clerk") expect([...restrictedIn(drawn)]).toEqual([]);
  const island = served(JSON.parse(drawn), type)!;
  const route = String(island["route"]).includes("?") ? String(island["route"]) : type === "Held" ? "/rv-held" : "/rv-under";
  asked = "";
  logged.length = 0;
  const answer = await withRequest({ identity: { name: "ann", roles: [role] } }, () =>
    handler.handle({ serverSideType: type, route, consumedRoute: route, actionId: action.replace("fail:", ""), componentState: { ...(island["initialData"] as Node), ...(action === "fail:create" ? { _islandRoute: "/new", name: "fail" } : {}) },
      parameters: { "crud_selected_items": [{ id: "1", name: "OPEN-NAME" }], _clickedRow: { id: "1", name: "OPEN-NAME" }, id: "1" },
    }),
  ).catch((e: unknown) => String(e));
  if (/search|row/.test(action)) expect(asked, JSON.stringify(answer)).toBe("OPEN-SCOPE/HUSH-own");
  if (role === "clerk") expect([...restrictedIn(JSON.stringify(answer)), ...restrictedIn(logged.join("\n"))], placesIn(answer).join("\n")).toEqual([]);
  // and what it answered is enough for the request after it
  const again = served(answer, type);
  if (!again) return;
  asked = "";
  await withRequest({ identity: { name: "ann", roles: [role] } }, () =>
    handler.handle({ serverSideType: type, route: type === "Held" ? "/rv-held" : "/rv-under", actionId: "search", componentState: again["initialData"] as Node }),
  );
  expect(asked).toBe("OPEN-SCOPE/HUSH-own");
});
