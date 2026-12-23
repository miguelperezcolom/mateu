// The TypeScript half of `conformance/lists-in-tabs/record-gates.json`: a button on a crud's record is enabled
// by the stored record, never by what the request says of it.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { createSyncHandler } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest } from "../src/core/request.js";
import { button, Crud, fieldAction, listToolbarButton, readOnly, step, typeName, ui, viewToolbarButton, Wizard, wizardCompletionAction } from "../src/index.js";

type J = Record<string, any>;
const SPEC = JSON.parse(readFileSync(new URL("../../../conformance/lists-in-tabs/record-gates.json", import.meta.url), "utf8")) as J;
const when = (of: string) => ({ enabledWhen: SPEC["enabledWhen"][of] as string, disabledReason: SPEC["reason"] as string });
const ran: string[] = [];

class Part {
  text = "";
  @button("Settle", when("status")) settle(): void {
    ran.push("settle");
  }
  @button("Check", when("note")) check(): void {
    ran.push("check");
  }
}
class Rec {
  id = "";
  @readOnly() status = "closed";
  note = "";
  part = new Part();
}
const rec = (id: string, status: string, note: string): Rec => Object.assign(new Rec(), { id, status, note });

@ui("/gates/records")
class Records extends Crud(Rec) {
  fetch(): Rec[] {
    return [rec("1", "closed", ""), rec("2", "open", "ok")];
  }
  get(id: string): Rec | undefined {
    return this.fetch().find((r) => r.id === id);
  }
  save(): void {}
  delete(): void {}
  @button("Pay", when("status")) @viewToolbarButton("Pay", { confirmationRequired: false }) pay(): void {
    ran.push("pay");
  }
  @button("Refund", when("note")) @viewToolbarButton("Refund", { confirmationRequired: false }) refund(): void {
    ran.push("refund");
  }
  @viewToolbarButton("Touch", { confirmationRequired: false }) touch(): void {
    ran.push("touch");
  }
  @button("Bulk", when("rows")) @listToolbarButton("Bulk") bulk(): void {
    ran.push("bulk");
  }
}

test.each((SPEC["cases"] as J[]).map((c) => [c["name"], c] as [string, J]))("%s", async (_name, c) => {
  ran.length = 0;
  const row = { id: c["id"], ...c["request"] };
  const [route, prefix, componentState] = (
    {
      view: [`/gates/records/${c["id"]}`, "action-on-view-", row],
      form: [`/gates/records/${c["id"]}/edit`, "nested-form-action-part-", row],
      rows: ["/gates/records", "action-on-row-", { crud_selected_items: [row] }],
    } as Record<string, [string, string, J]>
  )[c["on"] as string]!;
  const handler = createSyncHandler(new MateuRegistry([Records, Rec, Part]), {});
  const refused = await withRequest({}, () =>
    handler.handle({ route, consumedRoute: "/gates/records", serverSideType: typeName(Records), actionId: prefix + String(c["button"]), componentState, parameters: {} } as never),
  ).then(() => undefined, (e: unknown) => (e as Error).message);
  expect(refused).toBe(c["then"] === "runs" ? undefined : SPEC[c["then"] as string]);
  expect(ran).toEqual(c["then"] === "runs" ? [c["button"]] : []);
});

let done = 0;
@ui("/gates/form")
class Form {
  @readOnly() status = "closed";
  @fieldAction("reveal") code = "";
  @button("Reveal", when("status")) reveal(): void {
    done++;
  }
}
@ui("/gates/wizard")
class Signup extends Wizard {
  @step(1) name = "";
  @step(2) outcome = "";
  @step(1) @readOnly() status = "closed";
  @wizardCompletionAction("Finish")
  @button("Finish", when("status"))
  finish(): void {
    done++;
  }
}

test.each([
  ["a field's own action", Form, "/gates/form", "fieldaction-code-reveal", {}],
  ["a wizard's completion", Signup, "/gates/wizard", "finish", { __step: 1, name: "n" }],
])("%s is checked too", async (_name, page, route, actionId, state) => {
  done = 0;
  const handler = createSyncHandler(new MateuRegistry([Form, Signup]), {});
  await expect(withRequest({}, () => handler.handle({ route, consumedRoute: route, serverSideType: typeName(page), actionId, componentState: state, parameters: {} } as never))).rejects.toThrow("closed");
  expect(done).toBe(0);
});
