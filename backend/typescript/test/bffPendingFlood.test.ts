// A flood of abandoned bff sign-ins does not lock everyone out. Starting a sign-in is a plain GET
// anyone can send; the in-memory store keeps at most 10 000 in progress and, when full, DROPPED
// the new one: after 10 000 logins nobody finished, every real sign-in came back "expired" for the
// next ten minutes. The oldest now make room (Java's InMemoryBffSessionStore).
import { expect, test } from "vitest";
import { InMemoryBffSessionStore, type BffPendingLogin } from "../src/core/bffAuth.js";

const login = (n: number): BffPendingLogin => ({ providerId: "sso", nonce: `n${n}`, codeVerifier: "v", redirectUri: "https://app/cb", returnTo: "/", createdAt: 1_000 });

test("when the store is full the oldest sign-ins in progress make room for the new one", () => {
  const store = new InMemoryBffSessionStore(() => 1_000);
  for (let i = 0; i < 10_000; i++) store.savePending(`flood-${i}`, login(i));
  store.savePending("real", login(-1));
  expect(store.takePending("real")?.nonce).toBe("n-1");
  // the oldest went, the newest of the flood are still there: the store did not grow
  expect(store.takePending("flood-0")).toBeNull();
  expect(store.takePending("flood-9999")?.nonce).toBe("n9999");
});
