// What the caller may not read of a seal: it travels encrypted, and opens with its own seal only.
import { createHmac } from "node:crypto";
import { afterEach, expect, test } from "vitest";
import { Uploads } from "../src/core/uploads.js";

const partsOf = (seal: string): string[] => Buffer.from(seal.split(".")[0]!, "base64url").toString("utf8").split("|");
function signed(parts: string[], secret = "s"): string {
  const body = Buffer.from(parts.join("|"), "utf8").toString("base64url");
  return body + "." + createHmac("sha256", secret).update("seal|" + body).digest("base64url");
}
const SCOPE = { bookingId: "7", tenant: "HUSH-tenant" };
const ana = { name: "ana", roles: ["agent"] };
const hiding = (u: Uploads, o: { island?: string; origin?: string; scope?: Record<string, unknown>; identity?: typeof ana; now?: number } = {}): string =>
  u.issueSeal(o.island ?? "app.Notes", o.origin ?? "BookingPage.notes", o.scope ?? SCOPE, o.identity, o.now ?? 1000, ["tenant"]);

const configured = process.env["MATEU_UPLOADS_SECRET"];
afterEach(() => {
  if (configured === undefined) delete process.env["MATEU_UPLOADS_SECRET"];
  else process.env["MATEU_UPLOADS_SECRET"] = configured;
});

test("a seal with nothing to hide is the one it was", () => {
  const u = new Uploads([], { secret: "s" });
  const parts = partsOf(u.issueSeal("app.Notes", "BookingPage.notes", { bookingId: "7" }, undefined, 1000, ["tenant"]));
  expect([parts.length, parts[0]]).toEqual([6, "s1"]);
  // one a page open since before the update carries
  const before = signed(["s1", "app.Notes", "BookingPage.notes", encodeURIComponent('{"tenant":"x"}'), parts[4]!, "2000"]);
  expect(u.openSeal(before, undefined, 1001)?.scope).toEqual({ tenant: "x" });
});

test("its length does not tell the value", () => {
  const u = new Uploads([], { secret: "s" });
  const values = [true, false, null, 5, 50000, "", "GOLD", "SILVER", "x".repeat(200)];
  const seals = values.map((tenant) => hiding(u, { scope: { bookingId: "7", tenant } }));
  expect(new Set(seals.map((s) => s.length)).size).toBe(1);
  expect(seals.map((s) => u.openSeal(s, undefined, 1001)!.scope["tenant"])).toEqual(values);
  // one that takes more than a block opens too
  expect(u.openSeal(hiding(u, { scope: { tenant: "ñ".repeat(900) } }), undefined, 1001)!.scope["tenant"]).toBe("ñ".repeat(900));
});

test("what the caller may not read travels encrypted", () => {
  const u = new Uploads([], { secret: "s" });
  const seal = hiding(u);
  const parts = partsOf(seal);
  expect(parts[0]).toBe("s2");
  expect(parts.join("|") + Buffer.from(parts[6]!, "base64url").toString("latin1")).not.toContain("HUSH");
  expect(partsOf(hiding(u))[6]).not.toBe(parts[6]); // a nonce of its own
  const opened = u.openSeal(seal, undefined, 1001)!;
  expect(opened.scope).toMatchObject(SCOPE);
  // issued again with what it opened with, it still hides it
  const again = u.issueSeal("app.Notes", "BookingPage.notes", opened.scope, undefined, 1000);
  expect(partsOf(again).join("|")).not.toContain("HUSH");
  expect(u.openSeal(again, undefined, 1001)!.scope).toMatchObject(SCOPE);
});

test("an encrypted value opens with its own seal only", () => {
  const u = new Uploads([], { secret: "s" });
  const taken = partsOf(hiding(u));
  expect(u.openSeal(signed(taken), undefined, 1001)).toBeDefined();
  for (const [other, reader] of [
    [hiding(u, { island: "app.Calls" }), undefined],
    [hiding(u, { origin: "OtherPage.notes" }), undefined],
    [hiding(u, { scope: { ...SCOPE, bookingId: "8" } }), undefined],
    [hiding(u, { identity: ana }), ana],
    [hiding(u, { now: 1005 }), undefined],
  ] as const) {
    expect(u.openSeal(other, reader, 1006)).toBeDefined();
    expect(u.openSeal(signed([...partsOf(other).slice(0, 6), taken[6]!]), reader, 1006)).toBeUndefined();
  }
  const broken = (taken[6]![0] === "x" ? "y" : "x") + taken[6]!.slice(1);
  expect(u.openSeal(signed([...taken.slice(0, 6), broken]), undefined, 1001)).toBeUndefined();
  expect(u.openSeal(signed([...taken.slice(0, 6), ""]), undefined, 1001)).toBeUndefined();
});

test("without a configured secret one instance opens its seals, and no other", () => {
  delete process.env["MATEU_UPLOADS_SECRET"];
  const one = new Uploads();
  expect(one.openSeal(hiding(one), undefined, 1001)).toBeDefined();
  expect(new Uploads().openSeal(hiding(one), undefined, 1001)).toBeUndefined();
  process.env["MATEU_UPLOADS_SECRET"] = "shared";
  expect(new Uploads().openSeal(hiding(new Uploads()), undefined, 1001)).toBeDefined();
});
