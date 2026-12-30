// @stepUp on a method and on a class: held without a proof, run once with one.
import { beforeEach, describe, expect, test } from "vitest";
import { createSyncHandler, type HandlerOptions } from "../src/core/handler.js";
import { MateuRegistry } from "../src/core/registry.js";
import { withRequest, type CallerIdentity } from "../src/core/request.js";
import * as idempotency from "../src/core/idempotency.js";
import { resetStepUp } from "../src/core/stepUp.js";
import { button, Crud, Message, stepUp, totpCode, typeName, ui } from "../src/index.js";

type J = Record<string, any>;
const SECRET = "JBSWY3DPEHPK3PXP";
let clock = 1_000_000;
const ran: string[] = [];

@ui("vault")
class Vault {
  amount = 1;
  @button() @stepUp() pay() {
    ran.push("pay");
    return new Message("Paid");
  }
}

class Item {
  id = "1";
  name = "a";
}

@ui("items")
@stepUp({ actions: ["delete", "save"] })
class Items extends Crud(Item) {
  fetch() {
    return [new Item()];
  }
  override get() {
    return new Item();
  }
  override save() {
    ran.push("save");
  }
  override delete() {
    ran.push("delete");
  }
}

const options: HandlerOptions = { totpSecrets: { secretFor: (c) => (c.name === "nosecret" ? null : SECRET) }, stepUpSecret: "k", stepUpClock: () => clock };
const handler = createSyncHandler(new MateuRegistry([Vault, Items]), options);
const call = (cls: Function, route: string, extra: J, proof?: string, who: CallerIdentity | null = { name: "ana" }) =>
  withRequest({ identity: who, headers: proof ? { "x-mateu-step-up": proof } : {} }, () =>
    handler.handle({ serverSideType: typeName(cls), route, componentState: { amount: 1 }, ...extra })) as Promise<J>;
const pay = (proof?: string, extra: J = {}, who?: CallerIdentity | null) => call(Vault, "vault", { actionId: "pay", ...extra }, proof, who);
const challengeOf = (answer: J) => answer.commands[0].data.challenge as string;
const verify = async (challenge: string, response: string, who?: CallerIdentity | null) =>
  (await call(Vault, "vault", { actionId: "_step-up-verify", parameters: { challenge, response } }, undefined, who)).fragments[0].data._stepUp as J;
const proofFor = async (held: J) => (await verify(challengeOf(held), totpCode(SECRET, clock))).proof as string;

beforeEach(() => {
  ran.length = 0;
  clock += 3600;
  resetStepUp();
});

describe("@stepUp", () => {
  test("held, confirmed, run once", async () => {
    const held = await pay();
    expect(held.commands[0]).toMatchObject({ type: "StepUpRequired", data: { method: "totp", input: "code", actionId: "pay" } });
    expect(ran).toEqual([]);
    const proof = await proofFor(held);
    expect((await pay(proof)).messages[0].text).toBe("Paid");
    expect((await pay(proof)).commands[0].type).toBe("StepUpRequired"); // single use
    expect(ran).toEqual(["pay"]);
  });

  test("a proof is bound to its payload and caller, and expires", async () => {
    const proof = await proofFor(await pay());
    expect((await pay(proof, { componentState: { amount: 1000 } })).commands[0].type).toBe("StepUpRequired");
    expect((await pay(proof, {}, { name: "bo" })).commands[0].type).toBe("StepUpRequired");
    expect((await pay(proof.slice(0, -2) + "AA")).commands[0].type).toBe("StepUpRequired");
    clock += 301;
    expect((await pay(proof)).commands[0].type).toBe("StepUpRequired");
    expect(ran).toEqual([]);
  });

  test("wrong codes are limited, an anonymous caller refused, an expired challenge said", async () => {
    const challenge = challengeOf(await pay());
    for (let i = 0; i < 5; i++) expect(await verify(challenge, "000000")).toEqual({ error: "That did not confirm it's you. Try again." });
    expect(await verify(challenge, totpCode(SECRET, clock))).toEqual({ error: "Too many attempts. Wait a few minutes and try again." });
    clock += 301;
    expect(await verify(challenge, totpCode(SECRET, clock))).toEqual({ error: "This confirmation has expired. Try the action again." });
    await expect(pay(undefined, {}, null)).rejects.toThrow(/signed-in/);
    expect(ran).toEqual([]);
  });

  test("no provider: refused", async () => {
    const bare = createSyncHandler(new MateuRegistry([Vault]));
    await expect(withRequest({ identity: { name: "ana" } }, () => bare.handle({ serverSideType: typeName(Vault), route: "vault", actionId: "pay" }))).rejects.toThrow(/offers no way/);
    expect(ran).toEqual([]);
  });

  test("a class names its crud's actions: the inline save is a save", async () => {
    for (const actionId of ["delete", "save", "update-row"]) {
      const answer = await call(Items, "items/1/edit", { actionId, componentState: { id: "1", crud_selected_items: [{ id: "1" }] } });
      expect(answer.commands[0].type, actionId).toBe("StepUpRequired");
    }
    expect(ran).toEqual([]);
    const extra = { actionId: "delete", componentState: { crud_selected_items: [{ id: "1" }] } };
    const proof = await proofFor(await call(Items, "items", extra));
    await call(Items, "items", extra, proof);
    expect(ran).toEqual(["delete"]);
  });

  test("a held answer is not remembered under its Idempotency-Key", async () => {
    idempotency.clearIdempotencyKeys();
    const run = (proof?: string) => idempotency.guarded("ana", "pay", "key-12345678", () => pay(proof));
    const held = (await run()) as J;
    const done = (await run(await proofFor(held))) as J;
    expect(done.messages[0].text).toBe("Paid");
    expect(ran).toEqual(["pay"]);
  });
});
