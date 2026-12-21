// A bff session refreshed without end is revoked, not remembered handle by handle forever. Every
// refresh rotates the handle and the in-memory store keeps each retired one for the session's
// life (presenting it is a reuse); nothing bounded how many: a signed-in client calling POST
// refresh in a loop made the store hold one more entry per request. A session that has had more
// than 10 000 handles is revoked WHOLE — never trimmed, which would let a stolen handle pass for
// an unknown one (Java's InMemoryBffSessionStore.MAX_HANDLES_PER_SESSION).
import { expect, test } from "vitest";
import { InMemoryBffSessionStore, type BffSession } from "../src/core/bffAuth.js";

const session = (n: number): BffSession => ({
  familyId: "fam", providerId: "sso", currentHandle: `h${n}`, previousHandle: n ? `h${n - 1}` : null, rotatedAt: 0,
  accessToken: "a", accessExpiresAt: 10_000, refreshToken: "r", idToken: null, createdAt: 0, expiresAt: 10_000,
});

test("a session that has had more than 10 000 handles is revoked whole", () => {
  const store = new InMemoryBffSessionStore(() => 1_000);
  for (let n = 0; n < 10_000; n++) store.save(session(n));
  expect(store.byHandle("h9999")?.familyId).toBe("fam");
  expect(store.byHandle("h0")?.familyId).toBe("fam"); // a retired handle is still told as this session's
  store.save(session(10_000));
  expect(store.size).toBe(0);
  for (const h of ["h0", "h5000", "h9999", "h10000"]) expect(store.byHandle(h), h).toBeNull();
  // the user signs in again
  store.save({ ...session(0), familyId: "fam2", currentHandle: "x0" });
  expect(store.byHandle("x0")?.familyId).toBe("fam2");
});
