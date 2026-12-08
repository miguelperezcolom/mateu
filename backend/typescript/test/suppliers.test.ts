// The supplier interfaces (the code twins of the page/field decorators), @wizardLayout and the
// code shell's extra members, beyond what the conformance corpus pins.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry, typeName } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, label, menuItem, title, ui, type AppShell, type AppSupplier } from "../src/index.js";

type J = Record<string, any>;

@ui("/supplier-tests/titled")
@title("Static title")
class TitledBySupplier {
  name = "Ada";
  title(): string {
    return "Dynamic title";
  }
}

@ui("/supplier-tests/fields")
class FieldSupplied {
  @label("Static") name = "Ada";
  other = "";
  labelOf(field: string): string | undefined {
    return field === "name" ? "Supplied" : undefined;
  }
  isRequired(field: string): boolean {
    return field === "other";
  }
  isHidden(field: string): boolean {
    return field === "nothing";
  }
}

@ui("/supplier-tests/shell")
@app("Shell", { liveUpdates: true, idleTimeoutMinutes: 1 })
class ShellApp implements AppSupplier {
  getApp(): AppShell {
    return { title: "Shell", menu: [{ label: "A", route: "/a" }], logo: "/l.png", headerValues: [{ id: "d", value: "x" }] };
  }
}

@ui("/supplier-tests/decorated")
@app("Decorated", { liveUpdates: true, idleTimeoutMinutes: 2, idleWarningSeconds: 999 })
class DecoratedApp {
  @menuItem("Home") home() {}
}

async function load(cls: Function): Promise<J> {
  const handler = createSyncHandler(new MateuRegistry([TitledBySupplier, FieldSupplied, ShellApp, DecoratedApp]));
  return JSON.parse(JSON.stringify(await withRequest({}, () => handler.handle({ serverSideType: typeName(cls) })))) as J;
}

function fields(node: unknown, out: J[] = []): J[] {
  if (Array.isArray(node)) node.forEach((n) => fields(n, out));
  else if (node && typeof node === "object") {
    const o = node as J;
    if (o["type"] === "FormField") out.push(o);
    Object.values(o).forEach((v) => fields(v, out));
  }
  return out;
}

describe("page and field suppliers", () => {
  test("a title() supplier wins over @title, also in the window title", async () => {
    const inc = await load(TitledBySupplier);
    expect(inc["commands"][0]["data"]).toBe("Dynamic title");
  });

  test("labelOf wins over @label; isRequired marks the field", async () => {
    const fs = fields((await load(FieldSupplied))["fragments"]);
    expect(fs.find((f) => f["fieldId"] === "name")?.["label"]).toBe("Supplied");
    expect(fs.find((f) => f["fieldId"] === "other")?.["required"]).toBe(true);
  });
});

describe("app shell members", () => {
  test("a code shell carries logo + header values; @app's live updates and idle warning stay", async () => {
    const md = (await load(ShellApp))["fragments"][0]["component"]["metadata"];
    expect(md["logo"]).toBe("/l.png");
    expect(md["headerValues"]).toEqual([{ id: "d", value: "x" }]);
    expect(md["liveUpdates"]).toBe(true);
    expect(md["idleSession"]["timeoutSeconds"]).toBe(60);
  });

  test("@app's idle warning is capped by the timeout", async () => {
    const md = (await load(DecoratedApp))["fragments"][0]["component"]["metadata"];
    expect(md["idleSession"]).toEqual({ timeoutSeconds: 120, warningSeconds: 120, signOutUrl: "/supplier-tests/decorated", keepAliveActionId: "_keep-alive" });
  });
});
