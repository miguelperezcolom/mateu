// User-switchable result views: a listing's (or crud's) gridLayouts() travel as gridLayouts, with
// gridLayout the default — mirrors Java's GridLayoutsSyncTest. The full wire is pinned by the
// grid-layouts conformance case.
import { describe, expect, test } from "vitest";
import { defaultGridLayout, offeredGridLayouts } from "../src/core/gridLayouts.js";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, Listing, ListingData, title, ui } from "../src/index.js";

class GlProduct {
  name = "";
  static of(name: string): GlProduct {
    return Object.assign(new GlProduct(), { name });
  }
}

abstract class GlProducts extends Listing(GlProduct) {
  search(): ListingData<GlProduct> {
    return new ListingData([GlProduct.of("Desk")], 1, 1);
  }
}

@ui("/gl-switchable")
@title("Products")
class GlSwitchable extends GlProducts {
  override gridLayouts(): string[] {
    return ["table", "list", "cards"];
  }
}

@ui("/gl-declared-default")
@title("Products")
class GlDeclaredDefault extends GlProducts {
  override gridLayout(): string {
    return "cards";
  }
  override gridLayouts(): string[] {
    return ["table", "masterDetail"];
  }
}

@ui("/gl-listed-default")
@title("Products")
class GlListedDefault extends GlProducts {
  override gridLayout(): string {
    return "list";
  }
  override gridLayouts(): string[] {
    return ["table", "list", "cards"];
  }
}

@ui("/gl-single")
@title("Products")
class GlSingle extends GlProducts {
  override gridLayouts(): string[] {
    return ["cards", "tree", "auto", "cards"];
  }
}

@ui("/gl-plain")
@title("Products")
class GlPlain extends GlProducts {}

class GlItem {
  id = "";
  name = "";
}

@ui("/gl-items")
@title("Items")
class GlItemsCrud extends Crud(GlItem) {
  fetch(): GlItem[] {
    return [Object.assign(new GlItem(), { id: "1", name: "One" })];
  }
  get(): GlItem | undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
  override gridLayouts(): string[] {
    return ["cards", "table"];
  }
}

type J = Record<string, any>;
const ALL = [GlSwitchable, GlDeclaredDefault, GlListedDefault, GlSingle, GlPlain, GlItemsCrud];

function find(node: unknown): J | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = find(n);
      if (f) return f;
    }
  } else if (node && typeof node === "object") {
    const o = node as J;
    if (o["metadata"]?.["type"] === "Crud") return o["metadata"];
    for (const v of Object.values(o)) {
      const f = find(v);
      if (f) return f;
    }
  }
  return undefined;
}

async function listing(cls: Function): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry(ALL));
  const wire = JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ serverSideType: typeName(cls) })))) as J;
  const crud = find(wire);
  expect(crud).toBeDefined();
  return crud!;
}

describe("gridLayouts", () => {
  test("the first declared layout is the default", async () => {
    const crud = await listing(GlSwitchable);
    expect(crud["gridLayouts"]).toEqual(["table", "list", "cards"]);
    expect(crud["gridLayout"]).toBe("table");
  });

  test("a declared gridLayout is the default and offered first when the list leaves it out", async () => {
    const crud = await listing(GlDeclaredDefault);
    expect(crud["gridLayout"]).toBe("cards");
    expect(crud["gridLayouts"]).toEqual(["cards", "table", "masterDetail"]);
  });

  test("a declared gridLayout the list holds keeps the developer's order", async () => {
    const crud = await listing(GlListedDefault);
    expect(crud["gridLayout"]).toBe("list");
    expect(crud["gridLayouts"]).toEqual(["table", "list", "cards"]);
  });

  test("tree, auto and duplicates are not choices and one choice is no switcher", async () => {
    const crud = await listing(GlSingle);
    expect(crud["gridLayouts"]).toBeUndefined();
    expect(crud["gridLayout"]).toBe("auto");
  });

  test("a listing that declares nothing offers no switcher", async () => {
    const crud = await listing(GlPlain);
    expect("gridLayouts" in crud).toBe(false);
    expect(crud["gridLayout"]).toBe("auto");
  });

  test("a crud offers its layouts too", async () => {
    const crud = await listing(GlItemsCrud);
    expect(crud["gridLayouts"]).toEqual(["cards", "table"]);
    expect(crud["gridLayout"]).toBe("cards");
  });

  test("a tree default offers nothing and keeps tree", () => {
    expect(offeredGridLayouts("tree", ["list", "cards"])).toBeUndefined();
    expect(defaultGridLayout("tree", ["list", "cards"])).toBe("tree");
    expect(defaultGridLayout(undefined, ["list", "cards"])).toBe("list");
  });
});
