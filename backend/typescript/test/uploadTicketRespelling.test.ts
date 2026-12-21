// A spent upload ticket is not accepted again in another Base64 spelling of its signature. A
// ticket's share of files is counted by its TEXT; Base64 decodes several texts to the same bytes
// ("=" padding, the unread bits of the last character), so the signature must be compared as text
// against the one spelling the server writes (Java's UploadTickets). This port always did — the
// test pins it.
import { expect, test } from "vitest";
import { Uploads } from "../src/core/uploads.js";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function respellings(token: string): string[] {
  const head = token.slice(0, -1);
  const last = ALPHABET.indexOf(token.at(-1)!);
  const out: string[] = [];
  for (let spare = 0; spare < 4; spare++) {
    const respelled = head + ALPHABET[(last & ~3) | spare];
    if (respelled !== token) out.push(respelled);
    out.push(respelled + "=");
  }
  return out;
}

test("a ticket is ours only in the spelling the server wrote", () => {
  const uploads = new Uploads([], { secret: "secret" });
  const ticket = uploads.issue("", "photo", 0, "", false, null);
  expect(uploads.verify(ticket, null)).toBeDefined();
  for (const respelled of respellings(ticket)) expect(uploads.verify(respelled, null), respelled).toBeUndefined();
});
