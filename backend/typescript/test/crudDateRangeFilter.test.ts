// A date-range filter compares the day the listing SHOWS. The row's day was read off
// toISOString() — the UTC day — while the cell is written with the local one: east of Greenwich a
// date at local midnight is the day before in UTC, so filtering by a row's own date dropped it
// (and CI, which runs in UTC, never saw it).
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { Crud, date, ui } from "../src/index.js";

class Task {
  id = "";
  @date() due: Date | null = null;
  constructor(id = "", due: Date | null = null) {
    this.id = id;
    this.due = due;
  }
}

@ui("/dates/tasks")
class Tasks extends Crud(Task) {
  fetch(): Task[] {
    return [new Task("t9", new Date(2026, 2, 9)), new Task("t10", new Date(2026, 2, 10)), new Task("t11", new Date(2026, 2, 11))];
  }
  get(): undefined {
    return undefined;
  }
  save(): void {}
  delete(): void {}
}

const handler = createSyncHandler(new MateuRegistry([Tasks]));
const search = async (componentState: Record<string, unknown>) => {
  const answer = await withRequest({ identity: null }, () => handler.handle({ serverSideType: "Tasks", route: "/dates/tasks", actionId: "search", componentState }));
  const page = ((answer["fragments"] as { data: { crud: { page: { content: { id: string; due: string }[] } } } }[])[0]!.data.crud.page.content);
  return page.map((r) => `${r.id}=${r.due}`);
};

describe("a crud's date range filter, away from UTC", () => {
  // UTC+12/+13 for this file only (Node re-reads TZ when it is set): the worker goes on to other files
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "Pacific/Auckland";
  });
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  test("the time zone of this test is not UTC", () => {
    expect(new Date(2026, 2, 10).getTimezoneOffset()).not.toBe(0);
  });

  test("a row is found by the date it shows", async () => {
    expect(await search({})).toEqual(["t9=2026-03-09", "t10=2026-03-10", "t11=2026-03-11"]);
    expect(await search({ due_from: "2026-03-10", due_to: "2026-03-10" })).toEqual(["t10=2026-03-10"]);
    expect(await search({ due_from: "2026-03-10" })).toEqual(["t10=2026-03-10", "t11=2026-03-11"]);
    expect(await search({ due_to: "2026-03-10" })).toEqual(["t9=2026-03-09", "t10=2026-03-10"]);
  });
});
