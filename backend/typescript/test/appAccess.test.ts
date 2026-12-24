// `@eyesOnly` on an app class: the shell and its menu are for those it names, whichever way the request
// names the app (as Java, .NET and Python refuse it).
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { app, eyesOnly, menuItem, typeName, ui } from "../src/index.js";

@ui("/closed/runs")
class Runs {
  heading = "RUNS-PAGE";
}

@ui("/closed")
@app("CLOSED-APP")
@eyesOnly({ roles: ["boss"] })
class Closed {
  @menuItem({ label: "RUNS-ENTRY", view: Runs }) runs(): void {}
}

@ui("/open")
@app("OPEN-APP")
class Open {
  @menuItem({ label: "RUNS-ENTRY", view: Runs }) runs(): void {}
}

const ask = (classes: Function[], role: string | undefined, rq: Record<string, unknown>) =>
  withRequest({ identity: role ? { name: "ann", roles: [role] } : null }, () =>
    createSyncHandler(new MateuRegistry(classes)).handle({ actionId: "", componentState: {}, ...rq } as never),
  ).then((inc) => JSON.stringify(inc));

const requests: [string, Record<string, unknown>][] = [
  ["its route", { route: "/closed" }],
  ["its route, opened by a browser", { route: "/closed", consumedRoute: "_empty" }],
  ["its type", { route: "/closed", serverSideType: typeName(Closed) }],
  ["its type, on a page of its menu", { route: "/closed/runs", serverSideType: typeName(Closed) }],
  ["a deep link that opens the shell", { route: "/closed/runs", consumedRoute: "_empty" }],
  ["its type, for one of the shell's actions", { route: "/closed", serverSideType: typeName(Closed), actionId: "_notifications-list" }],
];

test.each(requests)("an app for others is refused: %s", async (_, rq) => {
  await expect(ask([Closed, Runs], "clerk", rq)).rejects.toThrow("denied by class-level eyesOnly");
  await expect(ask([Closed, Runs], undefined, rq)).rejects.toThrow("denied by class-level eyesOnly");
});

test("who it is for gets the shell and its pages", async () => {
  const shell = await ask([Closed, Runs], "boss", { route: "/closed" });
  expect(shell).toContain("CLOSED-APP");
  expect(shell).toContain("RUNS-ENTRY");
  expect(await ask([Closed, Runs], "boss", { route: "/closed/runs", serverSideType: typeName(Closed) })).toContain("RUNS-PAGE");
});

test("an app that says nothing is everybody's", async () => {
  expect(await ask([Open, Runs], undefined, { route: "/open" })).toContain("OPEN-APP");
});
