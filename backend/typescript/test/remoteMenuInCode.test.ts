// A remote menu declared in code is what a YAML `type: RemoteMenu` is on the wire.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, eyesOnly, menuItem, typeName, ui, type AppShell } from "../src/index.js";

type J = Record<string, any>;

@ui("shell")
@app({})
class Shell {
  @menuItem({ remote: { baseUrl: "/forms-service" } }) forms() {}
  @menuItem({ label: "Workflows", group: "Admin", remote: { baseUrl: "/wf", explode: true, hidden: true } }) workflow() {}
  @menuItem({ remote: { baseUrl: "/secret" } }) @eyesOnly({ roles: ["boss"] }) secret() {}
}

@ui("coded")
@app({})
class Coded {
  getApp(): AppShell {
    return { menu: [{ label: "", remote: { baseUrl: "/sales", path: "/sales" } }] };
  }
}

@ui("broken")
@app({})
class Broken {
  getApp(): AppShell {
    return { menu: [{ label: "", remote: { baseUrl: "/x" } }] };
  }
}

async function menu(cls: Function, route: string): Promise<J[]> {
  const handler = createSyncHandler(new MateuRegistry([Shell, Coded, Broken]));
  const answer = (await withRequest({}, () => handler.handle({ serverSideType: typeName(cls), route }))) as J;
  return answer.fragments[0].component.metadata.menu;
}

describe("remote menus in code", () => {
  test("declared entries", async () => {
    const [forms, admin, ...rest] = await menu(Shell, "shell");
    expect(forms).toMatchObject({ remote: true, baseUrl: "/forms-service", label: "Forms", path: "/forms", routePrefix: "/forms", route: "", uriPrefix: "/shell", visible: true });
    expect(admin!.submenus[0]).toMatchObject({ remote: true, baseUrl: "/wf", label: "Workflows", shellLabel: true, explode: true, visible: false, path: "/workflow" });
    expect(rest).toEqual([]);
  });

  test("a code shell's entry; one with no name is refused", async () => {
    expect((await menu(Coded, "coded"))[0]).toMatchObject({ remote: true, baseUrl: "/sales", routePrefix: "/sales", label: "Sales" });
    await expect(menu(Broken, "broken")).rejects.toThrow(/needs a path or a label/);
  });
});
