import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";
import { button, Dialog, Drawer, EmbeddedView, Message, ui } from "../src/index.js";
import { MateuHttp } from "../src/http/server.js";

// conformance/who-sees-what/places.json: every place of a YAML definition where a key says who sees, changes or
// runs something. Java, .NET and Python run the same table.

class PlacesPage {
  open = "OPENVAL";
  own = "HUSH-own";
  fixed = "server";
  @button() act() {
    return new Message("HUSH-acted");
  }
  @button() tell() {
    return new Message(`fixed=${this.fixed}`);
  }
}

@ui("/own-page")
class PlacesOwnPage extends PlacesPage {}
/** Nobody uses it: that it is there does not take the route of its parent, nor what the file of it says. */
class PlacesOwnSubPage extends PlacesOwnPage {}
class PlacesOwnSiblingPage extends PlacesOwnPage {}
@ui("/own-sub-page") class PlacesOwnRoutedPage extends PlacesOwnPage {}

@ui("/other-page")
class PlacesOtherPage {
  name = "other";
}

let opened: new () => object = PlacesPage;

const kept = (...held: PlacesPage[]) => new Message(held.length > 0 && held.every((one) => one.own === "HUSH-own" && one.fixed === "server") ? "is-kept" : "is-changed");

@ui("/holds-field")
class PlacesHoldsField {
  held = new opened() as PlacesPage;
  @button() kept() {
    return kept(this.held);
  }
}

@ui("/holds-list")
class PlacesHoldsList {
  many = [new opened() as PlacesPage];
  @button() kept() {
    return kept(...this.many);
  }
}

class PlacesMiddle {
  held = new opened() as PlacesPage;
}

@ui("/holds-nested")
class PlacesHoldsNested {
  mid = new PlacesMiddle();
  @button() kept() {
    return kept(this.mid.held);
  }
}

class PlacesGroup {
  many = [new opened() as PlacesPage];
}

@ui("/holds-lists")
class PlacesHoldsLists {
  groups = [new PlacesGroup()];
  @button() kept() {
    return kept(...this.groups.flatMap((group) => group.many));
  }
}

@ui("/host-page")
class PlacesHostPage {
  name = "host";
  @button() holder() {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(new PlacesHoldsField()) });
  }
  @button() dialog() {
    return new Dialog({ headerTitle: "d", content: new EmbeddedView(new opened()) });
  }
  @button() drawer() {
    return new Drawer({ headerTitle: "d", content: new EmbeddedView(new opened()) });
  }
}

interface Place {
  place: string;
  keys: string;
  files: Record<string, string>;
  at?: string;
  typed?: boolean;
  action?: string;
  state?: Record<string, unknown>;
  boss?: boolean;
}
const TABLE = JSON.parse(readFileSync(join(__dirname, "../../../conformance/who-sees-what/places.json"), "utf8")) as { places: Place[]; keys: Record<string, string[]>; anyRoute: { routes: string[]; consumed: string[]; types: string[]; hostActions: string[]; heldIn: string; posts: unknown[]; changes: unknown; holders: { at: string; type: string; state: unknown }[]; guards: { guard: string; only?: string; hosted?: boolean; class: string; at: string; open?: string; skip: string[]; routes?: string[]; files: Record<string, string> }[] } };

test.each(TABLE.places.flatMap((p) => TABLE.keys[p.keys]!.map((key) => [p.place, key, p] as const)))("%s | %s", async (_place, key, p) => {
  const dir = mkdtempSync(join(tmpdir(), "places-"));
  try {
    for (const [name, text] of Object.entries(p.files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), text.replace("<key>", key).replace("{page}", "PlacesPage"));
    }
    const http = new MateuHttp([PlacesPage] as never, { uploadsSecret: "s3cret", specsDirectory: dir, logger: { error: () => {}, warn: () => {} } } as never);
    const route = p.at ?? "/p";
    const ask = async (role: string) => {
      const body = { route, consumedRoute: "_empty", serverSideType: p.typed ? "PlacesPage" : "", actionId: p.action ?? "", componentState: p.state ?? {}, appState: {}, parameters: {}, initiatorComponentId: "x" };
      const r = await http.handle({ method: "POST", path: `/mateu/v3/sync${route}`, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(body)), principal: { name: role, roles: [role] } } as never);
      return Buffer.from((r as { body: Uint8Array }).body).toString();
    };
    expect(await ask("staff")).not.toContain("HUSH");
    if (p.boss !== false) expect(await ask("boss")).toContain("HUSH");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a lock that closes what it is on is said at startup", () => {
  const dir = mkdtempSync(join(tmpdir(), "places-"));
  try {
    writeFileSync(join(dir, "routes.yaml"), "type: Routes\nroutes:\n  - {route: p, readOnlyUnless: boss, layout: page.yaml}\n");
    writeFileSync(join(dir, "page.yaml"), "layout:\n  type: VerticalLayout\n  readOnlyUnless: boss\n  content: [{type: Text, text: hi}]\n");
    writeFileSync(join(dir, "acts.yaml"), "layout: {type: Text, text: hi}\nactions:\n  - {id: go, disabledUnless: boss}\n");
    const said: string[] = [];
    new MateuHttp([PlacesPage] as never, { uploadsSecret: "s3cret", specsDirectory: dir, logger: { error: () => {}, warn: (text: string) => said.push(text) } } as never);
    expect(said.filter((t) => t.includes("Write access: there")).map((t) => t.split(" on a route")[0]).sort()).toEqual(["acts.yaml: 'disabledUnless'", "routes.yaml: 'readOnlyUnless'"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a page file that ends in .yml is said at startup", () => {
  const dir = mkdtempSync(join(tmpdir(), "places-"));
  try {
    const page = "layout: {type: Text, text: hi, eyesOnly: {roles: [boss]}}\n";
    mkdirSync(join(dir, "partials"));
    for (const name of ["ignored.yml", "read.yaml", "named.yml"]) writeFileSync(join(dir, name), page);
    writeFileSync(join(dir, "partials/part.yml"), "- {type: Text, text: hi}\n");
    writeFileSync(join(dir, "more.yml"), "type: Routes\nroutes:\n  - {route: n, layout: named.yml}\n");
    const said: string[] = [];
    new MateuHttp([PlacesPage] as never, { uploadsSecret: "s3cret", specsDirectory: dir, logger: { error: () => {}, warn: (text: string) => said.push(text) } } as never);
    expect(said.filter((t) => t.includes("is not read"))).toEqual(["ignored.yml is not read, so the page and the rules in it do not count: page files end in .yaml. Rename it to ignored.yaml"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const ANY = TABLE.anyRoute;
test.each(ANY.guards.filter((g) => !g.only).map((g) => [g.guard, g] as const))("closed whatever the request names: %s", async (_name, guard) => {
  const dir = mkdtempSync(join(tmpdir(), "places-"));
  try {
    opened = guard.class === "page" ? PlacesPage : PlacesOwnPage;
    const names: Record<string, string> = { "{class}": opened.name, "{host}": "PlacesHostPage", "{other}": "PlacesOtherPage", "{below}": "PlacesOwnRoutedPage", "{holds-field}": "PlacesHoldsField", "{holds-list}": "PlacesHoldsList", "{holds-nested}": "PlacesHoldsNested", "{holds-lists}": "PlacesHoldsLists" };
    for (const [name, text] of Object.entries(guard.files)) writeFileSync(join(dir, name), text.replaceAll("{page}", "PlacesPage").replaceAll("{class}", opened.name));
    const http = new MateuHttp([PlacesPage, PlacesOwnPage, PlacesOwnSubPage, PlacesOwnSiblingPage, PlacesOwnRoutedPage, PlacesOtherPage, PlacesHostPage, PlacesHoldsField, PlacesHoldsList, PlacesHoldsNested, PlacesHoldsLists] as never, { uploadsSecret: "s3cret", specsDirectory: dir, logger: { error: () => {}, warn: () => {} } } as never);
    const ask = async (role: string, route: string, consumedRoute: string, type: string, actionId: string, componentState: Record<string, unknown> = {}) => {
      const body = { route, consumedRoute, serverSideType: names[type] ?? "", actionId, componentState, appState: {}, parameters: {}, initiatorComponentId: "x" };
      const r = await http.handle({ method: "POST", path: `/mateu/v3/sync${route}`, headers: { "content-type": "application/json" }, body: Buffer.from(JSON.stringify(body)), principal: { name: role, roles: [role] } } as never);
      return Buffer.from((r as { body: Uint8Array }).body).toString();
    };
    const seen: string[] = [];
    for (const route of [...ANY.routes, ...(guard.routes ?? [])].filter((r) => r !== guard.open && !guard.skip.includes(r)))
      for (const consumed of ANY.consumed)
        for (const type of ANY.types)
          for (const action of ["", "act"])
            if ((await ask("staff", route, consumed, type, action)).includes("HUSH")) seen.push(`${action || "read"} at '${route}', consumed '${consumed}', type '${type}'`);
    expect(seen).toEqual([]);
    // a class below it, at a route of its own
    if (guard.hosted ?? true) {
      const below = (role: string, action: string, state = {}) => ask(role, "/own-sub-page", "", "{below}", action, state);
      expect(await below("staff", "")).not.toContain("HUSH");
      expect(await below("staff", "")).toContain("OPENVAL");
      expect(await below("staff", "tell", { fixed: "forged" })).toContain("fixed=server");
      expect(await below("boss", "tell", { fixed: "forged" })).toContain("fixed=forged");
      expect(await below("staff", "act")).not.toContain("HUSH");
      expect(await below("boss", "act")).toContain("HUSH-acted");
    }
    // here a file the class's own route is called after is drawn by itself, without the class's values, and one that
    // names its class is served only through a route that names the file
    if (guard.files["routes.yaml"]) expect(await ask("boss", guard.at, "", "", "")).toContain("HUSH-own");
    else if (guard.class === "own") expect(await ask("boss", guard.at, "", "", "")).toContain('"fieldId":"own"');
    expect(await ask("boss", guard.at, "", "{class}", "act")).toContain("HUSH-acted");
    for (const action of ANY.hostActions) {
      expect(await ask("boss", "/host-page", "", "{host}", action)).toContain("HUSH-own");
      if (guard.hosted ?? true) expect(await ask("staff", "/host-page", "", "{host}", action)).not.toContain("HUSH");
    }
    const shown: string[] = [];
    if (guard.hosted ?? true) {
      for (const { at, type, state } of ANY.holders) {
        if (!(await ask("boss", at, "", type, "")).includes("HUSH-own")) shown.push(`boss does not see it at ${at}`);
        if ((await ask("staff", at, "", type, "")).includes("HUSH")) shown.push(`staff sees it at ${at}`);
        for (const it of ANY.posts)
          if (!(await ask("staff", at, "", type, "kept", JSON.parse(JSON.stringify(state).replaceAll('"<it>"', JSON.stringify(it))) as Record<string, unknown>)).includes("is-kept")) shown.push(`staff changes it at ${at} with ${JSON.stringify(it)}`);
        if (!(await ask("boss", at, "", type, "kept", JSON.parse(JSON.stringify(state).replaceAll('"<it>"', JSON.stringify(ANY.changes))) as Record<string, unknown>)).includes("is-changed")) shown.push(`boss does not change it at ${at}`);
      }
      if ((await ask("staff", "/host-page", "", "{host}", ANY.heldIn)).includes("HUSH")) shown.push("staff sees it in the dialog of a page that has it");
      if (!(await ask("boss", "/host-page", "", "{host}", ANY.heldIn)).includes("HUSH-own")) shown.push("boss does not see it in the dialog of a page that has it");
    }
    expect(shown).toEqual([]);
    if (guard.hosted ?? true) {
      expect(await ask("staff", "/host-page", "", "{class}", "tell", { fixed: "forged" })).toContain("fixed=server");
      expect(await ask("boss", "/host-page", "", "{class}", "tell", { fixed: "forged" })).toContain("fixed=forged");
    }
    expect((await ask("staff", "/host-page", "", "{class}", "tell")).includes("fixed=")).toBe(guard.hosted ?? true);
    if (guard.open) expect(await ask("staff", guard.open, "", "{class}", "act")).toContain("HUSH-acted");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
