// A page header says nothing of a field the caller may not read (Java's
// PageHeaderFieldAccessSyncTest): the KPI, the timestamp and the header badge of an @eyesOnly
// field were read from the view into the page's metadata, past the rule that keeps the field out
// of the form and of the state.
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import { eyesOnly, headerBadge, kpi, timestamp, ui } from "../src/index.js";

@ui("/header-acl")
class Account {
  name = "Ana";
  @kpi() visits = "12";
  @eyesOnly({ roles: ["hr"] }) @kpi() revenue = "KPI-SECRET";
  @eyesOnly({ roles: ["hr"] }) @timestamp("Paid") paidAt = "TIMESTAMP-SECRET";
  @eyesOnly({ roles: ["hr"] }) @headerBadge() grade = "BADGE-SECRET";
}

const handler = createSyncHandler(new MateuRegistry([Account]), { logger: { warn() {}, error() {}, info() {} } as never });
const HR: CallerIdentity = { name: "h", roles: ["hr"] };
const load = async (identity: CallerIdentity | null) =>
  JSON.stringify(await withRequest({ identity }, () => handler.handle({ serverSideType: "Account", route: "/header-acl", consumedRoute: "/header-acl", actionId: "", componentState: {} })));

test("the KPI of a hidden field is not sent", async () => {
  expect(await load(null)).toContain('"text":"12"');
  expect(await load(null)).not.toContain("KPI-SECRET");
  expect(await load(HR)).toContain("KPI-SECRET");
});

test("the timestamp of a hidden field is not sent", async () => {
  expect(await load(null)).not.toContain("TIMESTAMP-SECRET");
  expect(await load(HR)).toContain("Paid TIMESTAMP-SECRET");
});

test("the header badge of a hidden field is not drawn", async () => {
  expect(await load(null)).not.toContain("BADGE-SECRET");
  expect(await load(HR)).toContain("BADGE-SECRET");
});
