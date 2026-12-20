// A field declared a date / date-time / time holds a Date after the client's state is bound,
// whether it held one or nothing yet. `@date() day: Date | null = null` (the declaration the
// README gives for a date that starts empty) was handed the wire's STRING — `this.day.getTime()`
// threw in the action — and a `@time()` holding a Date never took the client's value at all.
import { describe, expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { fromWire } from "../src/core/values.js";
import { button, date, dateTime, Message, time, ui } from "../src/index.js";

@ui("/dates/form")
class Appointment {
  @date() day: Date | null = null;
  @dateTime() at: Date | null = null;
  @time() opens: Date | null = null;
  @time() closes: Date = new Date(2026, 0, 1, 18, 0);
  @date() textual = "2026-01-01";

  @button()
  book(): Message {
    const d = this.day!;
    const a = this.at!;
    return new Message(
      [
        `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}`,
        `${a.getFullYear()}-${a.getMonth() + 1}-${a.getDate()} ${a.getHours()}:${a.getMinutes()}`,
        `${this.opens!.getHours()}:${this.opens!.getMinutes()}`,
        `${this.closes.getFullYear()} ${this.closes.getHours()}:${this.closes.getMinutes()}`,
        typeof this.textual,
      ].join(" | "),
    );
  }
}

const handler = createSyncHandler(new MateuRegistry([Appointment]));
const run = (componentState: Record<string, unknown>) => withRequest({ identity: null }, () => handler.handle({ serverSideType: "Appointment", route: "/dates/form", actionId: "book", componentState }));

describe("date fields after binding", () => {
  test("the action reads Dates, in local time like the values the form was sent", async () => {
    const answer = await run({ day: "2026-03-10", at: "2026-03-10T10:30:00", opens: "09:15", closes: "20:45", textual: "2026-05-05" });
    expect((answer["messages"] as { text: string }[])[0]!.text).toBe("2026-3-10 0 | 2026-3-10 10:30 | 9:15 | 2026 20:45 | string");
  });

  test("what comes back is what was sent", async () => {
    const state = { day: "2026-03-10", at: "2026-03-10T10:30:00", opens: "09:15", closes: "20:45" };
    const load = await withRequest({ identity: null }, () => handler.handle({ serverSideType: "Appointment", route: "/dates/form", actionId: "", componentState: state }));
    const sent = (load["fragments"] as { state: Record<string, unknown> }[])[0]!.state;
    expect(sent).toMatchObject(state);
  });

  test("an empty text clears, a text naming no date keeps the value", () => {
    const held = new Date(2026, 0, 1);
    expect(fromWire({ kind: "date" }, "", held)).toBeNull();
    expect(fromWire({ kind: "date" }, "garbage", held)).toBe(held);
    expect(fromWire({ kind: "date" }, "2026-02-31", held)).toBe(held);
    expect(fromWire({ kind: "time" }, "25:00", held)).toBe(held);
    expect(fromWire({ kind: "dateTime" }, "not a moment", null)).toBeNull();
  });
});
