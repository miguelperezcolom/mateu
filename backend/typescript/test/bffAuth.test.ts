// The server half of a bff sign-in provider (core/bffAuth.ts): the same cases as Java's
// BffAuthEndpointTest — login with PKCE, the callback, rotation, the grace window, reuse detection,
// CSRF, logout.
import { describe, expect, it, beforeEach } from "vitest";
import {
  BffAuthEndpoint,
  hashHandle,
  idTokenProblem,
  InMemoryBffSessionStore,
  isLoopback,
  opOf,
  sameSite,
  type BffIdentityProvider,
  type BffRequest,
  type Discovery,
  type Tokens,
  BffFailure,
} from "../src/core/bffAuth.js";
import type { BffProvider } from "../src/core/signInProviders.js";

const ISSUER = "https://idp.example/realms/acme";
const SSO: BffProvider = { id: "sso", issuer: ISSUER, clientId: "mateu-web", clientSecret: "s3cret", scopes: ["openid", "profile"] };
const DISCOVERY: Discovery = { issuer: ISSUER, authorizationEndpoint: ISSUER + "/auth", tokenEndpoint: ISSUER + "/token", endSessionEndpoint: ISSUER + "/logout", revocationEndpoint: ISSUER + "/revoke" };
const idToken = (iss: string, aud: string, nonce: string | undefined) => "h." + Buffer.from(JSON.stringify({ iss, aud, nonce })).toString("base64url") + ".sig";

class FakeIdp implements BffIdentityProvider {
  calls: string[] = [];
  revoked: (string | null)[] = [];
  nonce: string | undefined;
  issued = 0;
  refuseRefresh = false;
  async discover(): Promise<Discovery> {
    return DISCOVERY;
  }
  async redeem(_p: BffProvider, _d: Discovery, code: string, _v: string, redirectUri: string): Promise<Tokens> {
    this.calls.push(`redeem ${code} ${redirectUri}`);
    return { accessToken: "access-" + ++this.issued, refreshToken: "refresh-1", idToken: idToken(ISSUER, "mateu-web", this.nonce), expiresIn: 300 };
  }
  async refresh(_p: BffProvider, _d: Discovery, refreshToken: string): Promise<Tokens> {
    this.calls.push(`refresh ${refreshToken}`);
    if (this.refuseRefresh) throw new BffFailure("invalid_grant", "refused");
    return { accessToken: "access-" + ++this.issued, refreshToken: null, idToken: null, expiresIn: 300 };
  }
  async revoke(_p: BffProvider, _d: Discovery, refreshToken: string | null): Promise<void> {
    this.revoked.push(refreshToken);
  }
}

const rq = (over: Partial<{ method: string; query: Record<string, string>; headers: Record<string, string>; scheme: string; base: string }> = {}): BffRequest => {
  const query = over.query ?? {};
  const headers: Record<string, string> = { host: "app.example", ...Object.fromEntries(Object.entries(over.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])) };
  return { method: over.method ?? "GET", query: (n) => query[n], header: (n) => headers[n.toLowerCase()], scheme: over.scheme ?? "https", base: over.base ?? "" };
};
const post = (handle: string | null, extra: Record<string, string> = {}) =>
  rq({ method: "POST", headers: { "X-Mateu-Bff": "1", Origin: "https://app.example", ...(handle ? { Cookie: `mateu_bff=${handle}` } : {}), ...extra } });
const valueOf = (cookies: string[], name: string) => {
  const c = cookies.find((x) => x.startsWith(name + "="));
  return c ? c.slice(name.length + 1, c.indexOf(";")) : null;
};

let now: number;
let settings: Record<string, string>;
let idp: FakeIdp;
let store: InMemoryBffSessionStore;
let endpoint: BffAuthEndpoint;

beforeEach(() => {
  now = 1_000_000_000;
  settings = {};
  idp = new FakeIdp();
  store = new InMemoryBffSessionStore(() => now);
  endpoint = new BffAuthEndpoint({ providers: (id) => (id === "sso" ? SSO : undefined), store, idp, settings: (k) => settings[k], clock: () => now });
});

async function signIn(): Promise<string> {
  const toIdp = await endpoint.handle("sso/login", rq({ query: { returnTo: "https://app.example/orders?page=2" } }));
  const q = new URL(toIdp.headers["Location"]).searchParams;
  idp.nonce = q.get("nonce")!;
  const back = await endpoint.handle("callback", rq({ query: { state: q.get("state")!, code: "the-code" }, headers: { Cookie: `mateu_bff_state=${valueOf(toIdp.cookies, "mateu_bff_state")}` } }));
  expect(back.status).toBe(302);
  expect(back.headers["Location"]).toBe("https://app.example/orders?page=2");
  return valueOf(back.cookies, "mateu_bff")!;
}

describe("bff: login and callback", () => {
  it("sends the browser to the provider with PKCE, state and nonce", async () => {
    const answer = await endpoint.handle("sso/login", rq({ query: { returnTo: "https://app.example/orders" } }));
    expect(answer.status).toBe(302);
    const url = new URL(answer.headers["Location"]);
    expect(url.origin + url.pathname).toBe(ISSUER + "/auth");
    const q = url.searchParams;
    expect(q.get("response_type")).toBe("code");
    expect(q.get("client_id")).toBe("mateu-web");
    expect(q.get("redirect_uri")).toBe("https://app.example/mateu/auth/bff/callback");
    expect(q.get("scope")).toBe("openid profile");
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    expect(answer.headers["Location"]).not.toContain("s3cret");
    expect(answer.cookies[0]).toBe(`mateu_bff_state=${q.get("state")}; Path=/mateu/auth/bff; HttpOnly; SameSite=Lax; Secure; Max-Age=600`);
    expect(answer.headers["Cache-Control"]).toBe("no-store");
  });

  it("an unknown provider is not found", async () => {
    expect((await endpoint.handle("nope/login", rq())).status).toBe(404);
    expect((await endpoint.handle(null, rq())).status).toBe(404);
  });

  it("the callback redeems the code and sets an HttpOnly Strict handle the store only knows hashed", async () => {
    const toIdp = await endpoint.handle("sso/login", rq({ base: "/crm" }));
    const q = new URL(toIdp.headers["Location"]).searchParams;
    expect(q.get("redirect_uri")).toBe("https://app.example/crm/mateu/auth/bff/callback");
    idp.nonce = q.get("nonce")!;
    const back = await endpoint.handle("callback", rq({ base: "/crm", query: { state: q.get("state")!, code: "c1" }, headers: { Cookie: `mateu_bff_state=${q.get("state")}` } }));
    expect(back.headers["Location"]).toBe("https://app.example/crm/");
    const handle = valueOf(back.cookies, "mateu_bff")!;
    expect(back.cookies).toContain(`mateu_bff=${handle}; Path=/crm/mateu/auth/bff; HttpOnly; SameSite=Strict; Secure; Max-Age=43200`);
    expect(back.cookies[0]).toContain("Max-Age=0");
    expect(store.byHandle(handle)).toBeNull();
    expect(store.byHandle(hashHandle(handle))).not.toBeNull();
  });

  it("refuses a callback this browser did not start, and comes back with the provider's error", async () => {
    const toIdp = await endpoint.handle("sso/login", rq({ query: { returnTo: "/orders#top" } }));
    const state = new URL(toIdp.headers["Location"]).searchParams.get("state")!;
    const forged = await endpoint.handle("callback", rq({ query: { state, code: "c1" }, headers: { Cookie: "mateu_bff_state=another" } }));
    expect(forged.headers["Location"]).toBe("https://app.example/orders?mateu_auth_error=state_mismatch#top");
    const toIdp2 = await endpoint.handle("sso/login", rq({ query: { returnTo: "/orders" } }));
    const state2 = new URL(toIdp2.headers["Location"]).searchParams.get("state")!;
    const denied = await endpoint.handle("callback", rq({ query: { state: state2, error: "access_denied" }, headers: { Cookie: `mateu_bff_state=${state2}` } }));
    expect(denied.headers["Location"]).toBe("https://app.example/orders?mateu_auth_error=access_denied");
    const replay = await endpoint.handle("callback", rq({ query: { state: state2, error: "access_denied" }, headers: { Cookie: `mateu_bff_state=${state2}` } }));
    expect(replay.headers["Location"]).toBe("https://app.example/?mateu_auth_error=expired");
  });

  it("checks the id token", () => {
    expect(idTokenProblem(idToken(ISSUER, "mateu-web", "n"), SSO, DISCOVERY, "n")).toBeNull();
    expect(idTokenProblem(idToken("https://evil.example", "mateu-web", "n"), SSO, DISCOVERY, "n")).toBe("another issuer");
    expect(idTokenProblem(idToken(ISSUER, "other", "n"), SSO, DISCOVERY, "n")).toBe("another audience");
    expect(idTokenProblem(idToken(ISSUER, "mateu-web", "forged"), SSO, DISCOVERY, "n")).toBe("another nonce");
  });

  it("returnTo is followed only to this site", () => {
    const site = { origin: "https://app.example", base: "", secure: true };
    expect(sameSite("https://evil.example/x", site)).toBe("https://app.example/");
    expect(sameSite("//evil.example/x", site)).toBe("https://app.example/");
    expect(sameSite("/\\evil.example", site)).toBe("https://app.example/");
    expect(sameSite("javascript:alert(1)", site)).toBe("https://app.example/");
    expect(sameSite("/a?b=1", site)).toBe("https://app.example/a?b=1");
    expect(opOf("/crm/mateu/auth/bff/sso/login")).toBe("sso/login");
    expect(opOf("/other")).toBeNull();
  });
});

describe("bff: refresh, rotation and reuse", () => {
  it("answers the token and rotates the handle", async () => {
    const h1 = await signIn();
    const first = await endpoint.handle("refresh", post(h1));
    expect(first.status).toBe(200);
    expect(first.body).toBe('{"accessToken":"access-1","expiresIn":300,"provider":"sso"}');
    const h2 = valueOf(first.cookies, "mateu_bff")!;
    expect(h2).not.toBe(h1);
    expect((await endpoint.handle("refresh", post(h2))).status).toBe(200);
    expect(idp.calls).toHaveLength(1);
  });

  it("refreshes an access token about to expire at the provider; a refusal ends the session", async () => {
    const h1 = await signIn();
    now += 250_000;
    const answer = await endpoint.handle("refresh", post(h1));
    expect(answer.body).toContain('"accessToken":"access-2"');
    idp.refuseRefresh = true;
    now += 290_000;
    const refused = await endpoint.handle("refresh", post(valueOf(answer.cookies, "mateu_bff")));
    expect(refused.status).toBe(401);
    expect(refused.body).toBe('{"error":"expired"}');
    expect(store.size).toBe(0);
  });

  it("the replaced handle still answers within the grace window", async () => {
    const h1 = await signIn();
    const h2 = valueOf((await endpoint.handle("refresh", post(h1))).cookies, "mateu_bff")!;
    now += 3_000;
    const late = await endpoint.handle("refresh", post(h1));
    expect(late.status).toBe(200);
    expect(late.cookies).toHaveLength(0);
    expect((await endpoint.handle("refresh", post(h2))).status).toBe(200);
  });

  it("a replayed handle after the grace window revokes the whole family; an older one at once", async () => {
    const h1 = await signIn();
    const h2 = valueOf((await endpoint.handle("refresh", post(h1))).cookies, "mateu_bff")!;
    now += 11_000;
    const replay = await endpoint.handle("refresh", post(h1));
    expect(replay.status).toBe(401);
    expect(replay.body).toBe('{"error":"reuse_detected"}');
    expect(idp.revoked).toEqual(["refresh-1"]);
    expect((await endpoint.handle("refresh", post(h2))).status).toBe(401);

    const g1 = await signIn();
    const g2 = valueOf((await endpoint.handle("refresh", post(g1))).cookies, "mateu_bff")!;
    const g3 = valueOf((await endpoint.handle("refresh", post(g2))).cookies, "mateu_bff")!;
    expect((await endpoint.handle("refresh", post(g1))).body).toContain("reuse_detected");
    expect((await endpoint.handle("refresh", post(g3))).status).toBe(401);
  });

  it("two refreshes at once see one rotation", async () => {
    const h1 = await signIn();
    const [a, b] = await Promise.all([endpoint.handle("refresh", post(h1)), endpoint.handle("refresh", post(h1))]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect([a.cookies.length, b.cookies.length].sort()).toEqual([0, 1]);
  });

  it("refresh and logout need the header and our origin", async () => {
    const h1 = await signIn();
    expect((await endpoint.handle("refresh", post(h1, { "X-Mateu-Bff": "" }))).status).toBe(403);
    expect((await endpoint.handle("refresh", post(h1, { Origin: "https://evil.example" }))).status).toBe(403);
    expect((await endpoint.handle("logout", post(h1, { Origin: "https://evil.example" }))).status).toBe(403);
    expect((await endpoint.handle("refresh", post(h1, { Origin: "null" }))).status).toBe(403);
    expect((await endpoint.handle("refresh", rq({ headers: { "X-Mateu-Bff": "1" } }))).status).toBe(405);
    settings["mateu.auth.bff.allowed-origins"] = "https://evil.example";
    expect((await endpoint.handle("refresh", post(h1, { Origin: "https://evil.example" }))).status).toBe(200);
  });

  it("without a handle there is no session; the session ends at its max age", async () => {
    expect((await endpoint.handle("refresh", post(null))).status).toBe(401);
    expect((await endpoint.handle("refresh", post("made-up"))).status).toBe(401);
    settings["mateu.auth.bff.session-max-age"] = "60";
    const h1 = await signIn();
    now += 61_000;
    expect((await endpoint.handle("refresh", post(h1))).status).toBe(401);
  });

  it("logout revokes and answers the end-session url", async () => {
    const h1 = await signIn();
    const answer = await endpoint.handle("logout", post(h1));
    expect(answer.status).toBe(200);
    const url = JSON.parse(answer.body).endSessionUrl as string;
    expect(url.startsWith(ISSUER + "/logout?id_token_hint=")).toBe(true);
    expect(url).toContain("post_logout_redirect_uri=https%3A%2F%2Fapp.example%2F");
    expect(url).toContain("client_id=mateu-web");
    expect(answer.cookies[0]).toContain("Max-Age=0");
    expect((await endpoint.handle("refresh", post(h1))).status).toBe(401);
  });

  it("cookies are Secure unless plain http on a loopback host, or the setting says so", async () => {
    // plain http on a public name: still Secure (the browser then refuses it — use https)
    expect((await endpoint.handle("sso/login", rq({ scheme: "http" }))).cookies[0]).toContain("; Secure");
    for (const local of ["localhost:8080", "127.0.0.1:8594", "[::1]:80", "app.localhost"]) {
      expect((await endpoint.handle("sso/login", rq({ scheme: "http", headers: { Host: local } }))).cookies[0]).not.toContain("Secure");
    }
    expect(isLoopback("127.evil.example")).toBe(false);
    expect(isLoopback("localhost.evil.example")).toBe(false);
    settings["mateu.auth.bff.secure-cookies"] = "false";
    expect((await endpoint.handle("sso/login", rq({ scheme: "http" }))).cookies[0]).not.toContain("Secure");
    settings["mateu.auth.bff.secure-cookies"] = "true";
    expect((await endpoint.handle("sso/login", rq({ scheme: "http", headers: { Host: "localhost" } }))).cookies[0]).toContain("; Secure");
  });
});
