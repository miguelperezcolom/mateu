// Smoke test: the shell, the home page and the CRUD answer on the sync endpoint.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mateu } from "./main.js";

async function sync(route: string, body: Record<string, unknown>) {
  const out = await mateu.handle({ method: "POST", path: `/mateu/v3/sync/${route}`, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal(out.status, 200);
  return JSON.parse(String(out.body));
}

test("the shell lists its menu", async () => {
  const inc = await sync("", { route: "", consumedRoute: "_empty" });
  const menu = inc.fragments[0].component.metadata.menu.map((m: { label: string }) => m.label);
  assert.deepEqual(menu, ["Home", "Products"]);
});

test("the crud searches its products", async () => {
  const inc = await sync("products", { route: "/products", actionId: "search", serverSideType: "Products", componentState: {} });
  assert.equal(inc.fragments[0].data.crud.page.totalElements, 4);
});
