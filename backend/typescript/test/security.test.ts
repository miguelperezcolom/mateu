// The security defaults every Mateu server shares: strict actions, identity only from the host,
// field access on both legs, CRUD write gates.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { button, Crud, eyesOnly, Message, readOnlyUnless, title, ui } from "../src/index.js";

@ui("/sec/form")
@title("Secured")
class SecuredForm {
  name = "Ada";
  @eyesOnly({ roles: ["hr"] }) salary = "100k";
  @readOnlyUnless({ roles: ["manager"] }) notes = "n/a";

  @button()
  save(): Message {
    return new Message(`${this.name}|${this.salary}|${this.notes}`);
  }

  notMarked(): Message {
    return new Message("should never run");
  }
}

class Item {
  id = "";
  name = "";
}

@ui("/sec/items")
class ReadOnlyItems extends Crud(Item) {
  fetch(): Item[] {
    return [];
  }
  get(): undefined {
    return undefined;
  }
  save(): void {
    throw new Error("must not save");
  }
  delete(): void {
    throw new Error("must not delete");
  }
  override canCreate(): boolean {
    return false;
  }
  override canDelete(): boolean {
    return false;
  }
}

const handler = createSyncHandler(new MateuRegistry([SecuredForm, ReadOnlyItems]));
const as = (identity: CallerIdentity | null, rq: Parameters<typeof handler.handle>[0]) => withRequest({ identity }, () => handler.handle(rq));

describe("security defaults", () => {
  test("an action that is neither marked nor advertised is refused", async () => {
    await expect(as(null, { serverSideType: "SecuredForm", actionId: "notMarked" })).rejects.toThrow(/no such action/);
  });

  test("an eyesOnly field never reaches an unauthorized caller, not even in state", async () => {
    const anon = JSON.stringify(await as(null, { serverSideType: "SecuredForm" }));
    expect(anon).not.toContain("100k");
    const hr = JSON.stringify(await as({ roles: ["hr"] }, { serverSideType: "SecuredForm" }));
    expect(hr).toContain("100k");
  });

  test("the wire never writes a field the caller may not write", async () => {
    const inc = await as(null, { serverSideType: "SecuredForm", actionId: "save", componentState: { name: "Eve", salary: "1M", notes: "hacked" } });
    const text = (inc["messages"] as { text: string }[])[0]!.text;
    expect(text).toBe("Eve|100k|n/a");
  });

  test("a crud refuses the writes it does not offer", async () => {
    await expect(as(null, { serverSideType: "ReadOnlyItems", route: "/sec/items/new", actionId: "create" })).rejects.toThrow(/Forbidden/);
    await expect(as(null, { serverSideType: "ReadOnlyItems", route: "/sec/items", actionId: "delete", componentState: { crud_selected_items: [{ id: "1" }] } })).rejects.toThrow(/Forbidden/);
  });
});
