// The server half of a `bff` sign-in provider — the port of Java's BffAuthEndpoint (same contract,
// same answers): Mateu's server is the OpenID Connect client, the refresh token never reaches the
// browser, which holds an opaque HttpOnly SameSite=Strict handle that rotates on every refresh.
//
//   GET  <base>/mateu/auth/bff/<id>/login?returnTo=  → the provider (PKCE + state + nonce)
//   GET  <base>/mateu/auth/bff/callback              → redeem, set the handle, back to returnTo
//   POST <base>/mateu/auth/bff/refresh               → {accessToken, expiresIn, provider}, rotated
//   POST <base>/mateu/auth/bff/logout                → {endSessionUrl?}
//
// A handle presented after it was replaced (past the grace window), or any older one, is a reuse:
// the whole family is revoked. Refresh and logout need `X-Mateu-Bff: 1` and an Origin of this site.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { consoleLogger } from "./errors.js";
import { bffProvider as configuredBffProvider, BFF_PATH, envSettings, type BffProvider, type Settings } from "./signInProviders.js";

export const PATH = BFF_PATH;
export const COOKIE = "mateu_bff";
export const STATE_COOKIE = "mateu_bff_state";
export const HEADER = "X-Mateu-Bff";
export const ERROR_PARAM = "mateu_auth_error";
export const REDIRECT_URI = "mateu.auth.bff.redirect-uri";
export const SECURE_COOKIES = "mateu.auth.bff.secure-cookies";
export const ALLOWED_ORIGINS = "mateu.auth.bff.allowed-origins";
export const SESSION_MAX_AGE = "mateu.auth.bff.session-max-age";
export const GRACE_SECONDS = "mateu.auth.bff.grace-seconds";

const DEFAULT_SESSION_MAX_AGE = 12 * 60 * 60;
const DEFAULT_GRACE_SECONDS = 10;
export const PENDING_TTL_MS = 10 * 60 * 1000;
const REFRESH_AHEAD_MS = 60_000;
const ID = /^[A-Za-z0-9_-]+$/;
const ERROR_CODE = /^[a-z_]{1,40}$/;

export interface BffSession {
  familyId: string;
  providerId: string;
  currentHandle: string;
  previousHandle: string | null;
  rotatedAt: number;
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string | null;
  idToken: string | null;
  createdAt: number;
  expiresAt: number;
}

export interface BffPendingLogin {
  providerId: string;
  nonce: string;
  codeVerifier: string;
  redirectUri: string;
  returnTo: string;
  createdAt: number;
}

/** Where the server half lives; the default is this process's memory (one instance only). */
export interface BffSessionStore {
  savePending(state: string, pending: BffPendingLogin): void | Promise<void>;
  takePending(state: string): BffPendingLogin | null | Promise<BffPendingLogin | null>;
  /** Afterwards byHandle finds it by EVERY handle the family has had, until deleted or expired. */
  save(session: BffSession): void | Promise<void>;
  byHandle(handleHash: string): BffSession | null | Promise<BffSession | null>;
  delete(familyId: string): void | Promise<void>;
}

/** The most handles (the current one and the retired ones) one session may have had. */
export const MAX_HANDLES_PER_SESSION = 10_000;

export class InMemoryBffSessionStore implements BffSessionStore {
  private readonly pending = new Map<string, BffPendingLogin>();
  private readonly families = new Map<string, BffSession>();
  private readonly handles = new Map<string, string>();
  private readonly issued = new Map<string, Set<string>>();
  constructor(private readonly clock: () => number = Date.now) {}

  savePending(state: string, login: BffPendingLogin): void {
    const now = this.clock();
    for (const [k, p] of this.pending) if (now - p.createdAt > PENDING_TTL_MS) this.pending.delete(k);
    // a flood of abandoned logins must not grow the heap without bound — and must not lock
    // everyone out either: the OLDEST make room (a Map keeps the order they started in).
    // Refusing the new one let anyone who started 10 000 sign-ins (a plain GET) answer "expired"
    // to every real one for the next ten minutes.
    this.pending.delete(state);
    for (const oldest of this.pending.keys()) {
      if (this.pending.size < 10_000) break;
      this.pending.delete(oldest);
    }
    this.pending.set(state, login);
  }

  takePending(state: string): BffPendingLogin | null {
    const login = this.pending.get(state);
    this.pending.delete(state);
    return !login || this.clock() - login.createdAt > PENDING_TTL_MS ? null : login;
  }

  save(session: BffSession): void {
    this.families.set(session.familyId, session);
    const mine = this.issued.get(session.familyId) ?? new Set<string>();
    this.issued.set(session.familyId, mine);
    for (const h of [session.currentHandle, session.previousHandle]) {
      if (h) {
        this.handles.set(h, session.familyId);
        mine.add(h);
      }
    }
    // Every refresh retires a handle, remembered for as long as the session lives so that
    // presenting it is told as a reuse: a signed-in client refreshing in a loop made the store
    // hold one more per request, without end. Past this many the session is revoked WHOLE and the
    // user signs in again — never trimmed: forgetting the oldest handles would let a stolen one
    // pass for an unknown one instead of revoking the session.
    if (mine.size > MAX_HANDLES_PER_SESSION) {
      console.warn(`[mateu] bff: a session was refreshed more than ${MAX_HANDLES_PER_SESSION} times: revoked, the user signs in again`);
      this.delete(session.familyId);
    }
    const now = this.clock();
    for (const s of [...this.families.values()]) if (s.expiresAt < now) this.delete(s.familyId);
  }

  byHandle(handleHash: string): BffSession | null {
    const family = this.handles.get(handleHash);
    const session = family === undefined ? undefined : this.families.get(family);
    if (!session) return null;
    if (session.expiresAt < this.clock()) {
      this.delete(session.familyId);
      return null;
    }
    return session;
  }

  delete(familyId: string): void {
    this.families.delete(familyId);
    for (const h of this.issued.get(familyId) ?? []) if (this.handles.get(h) === familyId) this.handles.delete(h);
    this.issued.delete(familyId);
  }

  get size(): number {
    return this.families.size;
  }
}

export interface Discovery {
  issuer: string | null;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  endSessionEndpoint: string | null;
  revocationEndpoint: string | null;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  expiresIn: number;
}

export class BffFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** What the endpoints ask the identity provider, as its confidential client. */
export interface BffIdentityProvider {
  discover(issuer: string): Promise<Discovery>;
  redeem(p: BffProvider, d: Discovery, code: string, verifier: string, redirectUri: string): Promise<Tokens>;
  refresh(p: BffProvider, d: Discovery, refreshToken: string): Promise<Tokens>;
  revoke(p: BffProvider, d: Discovery, refreshToken: string | null): Promise<void>;
}

const enc = (v: string) => encodeURIComponent(v);
const formEnc = (v: string) => new URLSearchParams({ v }).toString().slice(2);

/** Discovery (cached for an hour), the token endpoint with client_secret_basic, RFC 7009 revocation. */
export class HttpBffIdentityProvider implements BffIdentityProvider {
  private readonly cache = new Map<string, { discovery: Discovery; at: number }>();

  async discover(issuer: string): Promise<Discovery> {
    const cached = this.cache.get(issuer);
    if (cached && Date.now() - cached.at < 3_600_000) return cached.discovery;
    const trimmed = withoutTrailingSlashes(issuer);
    const json = await this.json(trimmed + "/.well-known/openid-configuration", { headers: { Accept: "application/json" } }, "discovery");
    const text = (k: string) => (typeof json[k] === "string" && (json[k] as string).trim() ? (json[k] as string) : null);
    const discovery: Discovery = {
      issuer: text("issuer"),
      authorizationEndpoint: text("authorization_endpoint") ?? "",
      tokenEndpoint: text("token_endpoint") ?? "",
      endSessionEndpoint: text("end_session_endpoint"),
      revocationEndpoint: text("revocation_endpoint"),
    };
    if (!discovery.authorizationEndpoint || !discovery.tokenEndpoint) throw new BffFailure("discovery", `the discovery document of ${issuer} lacks endpoints`);
    if (discovery.issuer && withoutTrailingSlashes(discovery.issuer) !== trimmed) throw new BffFailure("discovery", "the discovery document names another issuer");
    this.cache.set(issuer, { discovery, at: Date.now() });
    return discovery;
  }

  redeem(p: BffProvider, d: Discovery, code: string, verifier: string, redirectUri: string): Promise<Tokens> {
    return this.token(p, d.tokenEndpoint, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri });
  }

  refresh(p: BffProvider, d: Discovery, refreshToken: string): Promise<Tokens> {
    return this.token(p, d.tokenEndpoint, { grant_type: "refresh_token", refresh_token: refreshToken });
  }

  async revoke(p: BffProvider, d: Discovery, refreshToken: string | null): Promise<void> {
    if (!d.revocationEndpoint || !refreshToken) return;
    try {
      await this.post(p, d.revocationEndpoint, { token: refreshToken, token_type_hint: "refresh_token" });
    } catch {
      // best effort
    }
  }

  private async token(p: BffProvider, url: string, form: Record<string, string>): Promise<Tokens> {
    const json = await this.post(p, url, form);
    const access = typeof json["access_token"] === "string" ? json["access_token"] : null;
    if (!access) throw new BffFailure("token_error", "the token endpoint returned no access token");
    const expiresIn = typeof json["expires_in"] === "number" && json["expires_in"] > 0 ? json["expires_in"] : 300;
    const str = (k: string) => (typeof json[k] === "string" && (json[k] as string) ? (json[k] as string) : null);
    return { accessToken: access, refreshToken: str("refresh_token"), idToken: str("id_token"), expiresIn };
  }

  private async post(p: BffProvider, url: string, form: Record<string, string>): Promise<Record<string, unknown>> {
    const basic = Buffer.from(formEnc(p.clientId) + ":" + formEnc(p.clientSecret)).toString("base64");
    const body = Object.entries(form)
      .map(([k, v]) => formEnc(k) + "=" + formEnc(v))
      .join("&");
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", Authorization: "Basic " + basic },
        body,
      });
    } catch (e) {
      throw new BffFailure("unreachable", `${url}: ${String(e)}`);
    }
    const text = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    if (!response.ok) {
      const error = typeof json["error"] === "string" && ERROR_CODE.test(json["error"]) ? json["error"] : "token_error";
      throw new BffFailure(error, `${url} answered ${response.status}`);
    }
    return json;
  }

  private async json(url: string, init: RequestInit, code: string): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      throw new BffFailure("unreachable", `${url}: ${String(e)}`);
    }
    if (!response.ok) throw new BffFailure(code, `${url} answered ${response.status}`);
    try {
      return (await response.json()) as Record<string, unknown>;
    } catch {
      throw new BffFailure(code, `${url} is not JSON`);
    }
  }
}

/** What the endpoint needs from a request. */
export interface BffRequest {
  method: string;
  query(name: string): string | null | undefined;
  header(name: string): string | null | undefined;
  /** The scheme the request arrived with. */
  scheme: string;
  /** The app's public base ("" at the root). */
  base: string;
  /** Whether X-Forwarded-Proto / X-Forwarded-Host are trusted. */
  trustForwarded?: boolean;
}

export interface BffAnswer {
  status: number;
  headers: Record<string, string>;
  /** Every Set-Cookie of the answer (there may be two). */
  cookies: string[];
  body: string;
}

interface Site {
  origin: string;
  base: string;
  secure: boolean;
}

export interface BffOptions {
  providers?: (id: string) => BffProvider | undefined;
  store?: BffSessionStore;
  idp?: BffIdentityProvider;
  settings?: Settings;
  clock?: () => number;
}

const sharedStore = new InMemoryBffSessionStore();
const sharedIdp = new HttpBffIdentityProvider();

export const random = (bytes: number) => randomBytes(bytes).toString("base64url");
export const challenge = (verifier: string) => createHash("sha256").update(verifier, "ascii").digest("base64url");
/** What the store keeps instead of a handle. */
export const hashHandle = (handle: string) => createHash("sha256").update(handle, "ascii").digest("base64url");

/** The value of cookie `name` in a Cookie header, or null. */
export function cookieOf(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const pair = part.trim();
    const eq = pair.indexOf("=");
    if (eq > 0 && pair.slice(0, eq) === name) {
      const value = pair.slice(eq + 1).trim();
      return value || null;
    }
  }
  return null;
}

/** The operation of a request path: what follows `/mateu/auth/bff/`; null for none. */
export function opOf(path: string | null | undefined): string | null {
  if (!path) return null;
  const at = path.lastIndexOf(PATH + "/");
  if (at < 0) return null;
  return path.slice(at + PATH.length + 1).split("?", 1)[0];
}

/** `s` without its trailing slashes (a loop, not a regex: linear on any input). */
export const withoutTrailingSlashes = (s: string): string => {
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 47) end--;
  return s.slice(0, end);
};

/** `localhost`, `*.localhost`, `127.x.x.x` or `[::1]`, any port. */
export const isLoopback = (hostAndPort: string): boolean => {
  const h = hostAndPort.toLowerCase();
  if (h.startsWith("[")) return h.startsWith("[::1]");
  const name = h.split(":")[0];
  return name === "localhost" || name.endsWith(".localhost") || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(name);
};

/** `name=value; Path=<base>/mateu/auth/bff; HttpOnly; SameSite=…[; Secure]; Max-Age=…` */
export function cookie(name: string, value: string, site: Site, sameSite: string, maxAge: number): string {
  return `${name}=${value}; Path=${site.base}${PATH}; HttpOnly; SameSite=${sameSite}${site.secure ? "; Secure" : ""}; Max-Age=${maxAge}`;
}

/** `returnTo` when it is a URL of this site, else the app's root. */
export function sameSite(returnTo: string | null | undefined, site: Site): string {
  const home = site.origin + site.base + "/";
  if (!returnTo || !returnTo.trim()) return home;
  if (returnTo.startsWith("/") && !returnTo.startsWith("//") && !returnTo.startsWith("/\\")) return site.origin + returnTo;
  const m = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]+)/.exec(returnTo);
  return m && `${m[1].toLowerCase()}://${m[2].toLowerCase()}` === site.origin ? returnTo : home;
}

export function withQuery(url: string, query: Record<string, string>): string {
  let out = url;
  let sep = url.includes("?") ? "&" : "?";
  for (const [k, v] of Object.entries(query)) {
    out += sep + enc(k) + "=" + enc(v);
    sep = "&";
  }
  return out;
}

export function withError(url: string, code: string): string {
  const hash = url.indexOf("#");
  const head = hash >= 0 ? url.slice(0, hash) : url;
  const tail = hash >= 0 ? url.slice(hash) : "";
  return withQuery(head, { [ERROR_PARAM]: code }) + tail;
}

/** Why the id token cannot be accepted, or null. */
export function idTokenProblem(idToken: string | null, p: BffProvider, d: Discovery, nonce: string | null): string | null {
  if (!idToken) return "no id token (is 'openid' among the scopes?)";
  const parts = idToken.split(".");
  if (parts.length < 2) return "not a JWT";
  let claims: Record<string, unknown>;
  try {
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return "unreadable claims";
  }
  const expected = withoutTrailingSlashes(d.issuer ?? p.issuer);
  if (expected !== withoutTrailingSlashes(String(claims["iss"] ?? ""))) return "another issuer";
  const aud = claims["aud"];
  const audiences = Array.isArray(aud) ? aud.map(String) : aud === undefined ? [] : [String(aud)];
  if (!audiences.includes(p.clientId)) return "another audience";
  if (!nonce || claims["nonce"] !== nonce) return "another nonce";
  return null;
}

const json = (status: number, body: unknown, cookies: string[] = []): BffAnswer => ({
  status,
  headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
  cookies,
  body: JSON.stringify(body),
});

const redirect = (location: string, cookies: string[]): BffAnswer => ({
  status: 302,
  headers: { "Cache-Control": "no-store", Location: location },
  cookies,
  body: "",
});

export class BffAuthEndpoint {
  private readonly providers: (id: string) => BffProvider | undefined;
  private readonly store: BffSessionStore;
  private readonly idp: BffIdentityProvider;
  private readonly settings: Settings;
  private readonly clock: () => number;
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(options: BffOptions = {}) {
    this.settings = options.settings ?? envSettings;
    this.providers = options.providers ?? ((id) => configuredBffProvider(id, this.settings));
    this.store = options.store ?? sharedStore;
    this.idp = options.idp ?? sharedIdp;
    this.clock = options.clock ?? Date.now;
  }

  async handle(op: string | null, rq: BffRequest): Promise<BffAnswer> {
    if (op === null) return json(404, { error: "not_found" });
    try {
      const method = (rq.method ?? "").toUpperCase();
      if (method === "GET" && op.endsWith("/login")) return await this.login(op.slice(0, -"/login".length), rq);
      if (method === "GET" && op === "callback") return await this.callback(rq);
      if (op === "refresh" || op === "logout") {
        if (method !== "POST") return json(405, { error: "method_not_allowed" });
        const refused = this.csrfRefusal(rq);
        if (refused) return refused;
        return op === "refresh" ? await this.refresh(rq) : await this.logout(rq);
      }
      return json(404, { error: "not_found" });
    } catch (e) {
      if (e instanceof BffFailure) {
        consoleLogger.warn(`bff: the identity provider failed: ${e.message}`);
        return json(502, { error: e.code });
      }
      throw e;
    }
  }

  private async login(id: string, rq: BffRequest): Promise<BffAnswer> {
    const provider = ID.test(id) ? this.providers(id) : undefined;
    if (!provider) return json(404, { error: "unknown_provider" });
    const site = this.site(rq);
    const discovery = await this.idp.discover(provider.issuer);
    const state = random(32);
    const nonce = random(32);
    const verifier = random(48);
    const redirectUri = this.redirectUri(site);
    const returnTo = sameSite(rq.query("returnTo"), site);
    await this.store.savePending(state, { providerId: id, nonce, codeVerifier: verifier, redirectUri, returnTo, createdAt: this.clock() });
    const query: Record<string, string> = {
      response_type: "code",
      client_id: provider.clientId,
      redirect_uri: redirectUri,
      scope: provider.scopes.join(" "),
      state,
      nonce,
      code_challenge: challenge(verifier),
      code_challenge_method: "S256",
    };
    if (provider.audience) query["audience"] = provider.audience;
    return redirect(withQuery(discovery.authorizationEndpoint, query), [cookie(STATE_COOKIE, state, site, "Lax", 600)]);
  }

  private async callback(rq: BffRequest): Promise<BffAnswer> {
    const site = this.site(rq);
    const cookies = [cookie(STATE_COOKIE, "", site, "Lax", 0)];
    const state = rq.query("state");
    const bound = cookieOf(rq.header("Cookie"), STATE_COOKIE);
    const pending = state ? await this.store.takePending(state) : null;
    const home = site.origin + site.base + "/";
    if (!pending || this.clock() - pending.createdAt > PENDING_TTL_MS) return redirect(withError(home, "expired"), cookies);
    if (!bound || !state || bound.length !== state.length || !timingSafeEqual(Buffer.from(bound), Buffer.from(state))) {
      return redirect(withError(pending.returnTo, "state_mismatch"), cookies);
    }
    const error = rq.query("error");
    if (error) return redirect(withError(pending.returnTo, ERROR_CODE.test(error) ? error : "denied"), cookies);
    const code = rq.query("code");
    const provider = this.providers(pending.providerId);
    if (!code || !provider) return redirect(withError(pending.returnTo, "invalid_callback"), cookies);
    let tokens: Tokens;
    let discovery: Discovery;
    try {
      discovery = await this.idp.discover(provider.issuer);
      tokens = await this.idp.redeem(provider, discovery, code, pending.codeVerifier, pending.redirectUri);
    } catch (e) {
      if (!(e instanceof BffFailure)) throw e;
      consoleLogger.warn(`bff: the authorization code could not be redeemed: ${e.message}`);
      return redirect(withError(pending.returnTo, "token_error"), cookies);
    }
    const problem = idTokenProblem(tokens.idToken, provider, discovery, pending.nonce);
    if (problem) {
      consoleLogger.warn(`bff: the id token was refused: ${problem}`);
      return redirect(withError(pending.returnTo, "invalid_id_token"), cookies);
    }
    const now = this.clock();
    const handle = random(32);
    const maxAge = this.positive(SESSION_MAX_AGE, DEFAULT_SESSION_MAX_AGE);
    await this.store.save({
      familyId: random(16),
      providerId: provider.id,
      currentHandle: hashHandle(handle),
      previousHandle: null,
      rotatedAt: now,
      accessToken: tokens.accessToken,
      accessExpiresAt: now + tokens.expiresIn * 1000,
      refreshToken: tokens.refreshToken,
      idToken: tokens.idToken,
      createdAt: now,
      expiresAt: now + maxAge * 1000,
    });
    cookies.push(cookie(COOKIE, handle, site, "Strict", maxAge));
    return redirect(pending.returnTo, cookies);
  }

  private async refresh(rq: BffRequest): Promise<BffAnswer> {
    const site = this.site(rq);
    const presented = cookieOf(rq.header("Cookie"), COOKIE);
    if (!presented) return this.noSession(site, "no_session");
    const hashed = hashHandle(presented);
    const found = await this.store.byHandle(hashed);
    if (!found) return this.noSession(site, "no_session");
    return this.serialized(found.familyId, () => this.refreshLocked(hashed, site));
  }

  private async refreshLocked(hashed: string, site: Site): Promise<BffAnswer> {
    let session = await this.store.byHandle(hashed);
    const now = this.clock();
    if (!session || session.expiresAt < now) {
      if (session) await this.store.delete(session.familyId);
      return this.noSession(site, "no_session");
    }
    const provider = this.providers(session.providerId);
    if (!provider) {
      await this.store.delete(session.familyId);
      return this.noSession(site, "no_session");
    }
    if (hashed !== session.currentHandle) {
      if (hashed === session.previousHandle && now - session.rotatedAt <= this.grace() * 1000) return this.tokenAnswer(session, null, site, now);
      consoleLogger.warn(
        `bff: a superseded session handle was presented again (provider ${session.providerId}): the session is revoked — a copy of the cookie was kept somewhere`,
      );
      await this.revoke(provider, session);
      await this.store.delete(session.familyId);
      return this.noSession(site, "reuse_detected");
    }
    if (session.accessExpiresAt - now < REFRESH_AHEAD_MS) {
      if (!session.refreshToken) {
        await this.store.delete(session.familyId);
        return this.noSession(site, "expired");
      }
      try {
        const t = await this.idp.refresh(provider, await this.idp.discover(provider.issuer), session.refreshToken);
        session = {
          ...session,
          accessToken: t.accessToken,
          accessExpiresAt: now + t.expiresIn * 1000,
          refreshToken: t.refreshToken ?? session.refreshToken,
          idToken: t.idToken ?? session.idToken,
        };
      } catch (e) {
        if (!(e instanceof BffFailure)) throw e;
        await this.store.delete(session.familyId);
        return this.noSession(site, "expired");
      }
    }
    const handle = random(32);
    session = { ...session, previousHandle: session.currentHandle, currentHandle: hashHandle(handle), rotatedAt: now };
    await this.store.save(session);
    return this.tokenAnswer(session, handle, site, now);
  }

  private tokenAnswer(session: BffSession, newHandle: string | null, site: Site, now: number): BffAnswer {
    const cookies = newHandle ? [cookie(COOKIE, newHandle, site, "Strict", Math.max(1, Math.floor((session.expiresAt - now) / 1000)))] : [];
    return json(200, { accessToken: session.accessToken, expiresIn: Math.max(0, Math.floor((session.accessExpiresAt - now) / 1000)), provider: session.providerId }, cookies);
  }

  private async logout(rq: BffRequest): Promise<BffAnswer> {
    const site = this.site(rq);
    const cookies = [cookie(COOKIE, "", site, "Strict", 0)];
    const presented = cookieOf(rq.header("Cookie"), COOKIE);
    const body: Record<string, string> = {};
    if (presented) {
      const session = await this.store.byHandle(hashHandle(presented));
      if (session) {
        await this.store.delete(session.familyId);
        const provider = this.providers(session.providerId);
        if (provider) {
          await this.revoke(provider, session);
          try {
            const d = await this.idp.discover(provider.issuer);
            if (d.endSessionEndpoint) {
              const query: Record<string, string> = {};
              if (session.idToken) query["id_token_hint"] = session.idToken;
              query["post_logout_redirect_uri"] = site.origin + site.base + "/";
              query["client_id"] = provider.clientId;
              body["endSessionUrl"] = withQuery(d.endSessionEndpoint, query);
            }
          } catch {
            // signed out here anyway
          }
        }
      }
    }
    return json(200, body, cookies);
  }

  private async revoke(provider: BffProvider, session: BffSession): Promise<void> {
    try {
      await this.idp.revoke(provider, await this.idp.discover(provider.issuer), session.refreshToken);
    } catch {
      // best effort
    }
  }

  private csrfRefusal(rq: BffRequest): BffAnswer | null {
    if (rq.header(HEADER) !== "1") return json(403, { error: "missing_header" });
    const origin = rq.header("Origin");
    if (origin === "null") return json(403, { error: "foreign_origin" });
    if (origin) {
      const site = this.site(rq);
      if (origin.toLowerCase() !== site.origin && !this.allowedOrigins().includes(origin)) return json(403, { error: "foreign_origin" });
    }
    if ((rq.header("Sec-Fetch-Site") ?? "").toLowerCase() === "cross-site") return json(403, { error: "foreign_origin" });
    return null;
  }

  private allowedOrigins(): string[] {
    return (this.settings(ALLOWED_ORIGINS) ?? "").split(/[,\s]+/).filter((s) => s);
  }

  site(rq: BffRequest): Site {
    let scheme = (rq.scheme || "http").toLowerCase();
    let host = rq.header("Host") ?? undefined;
    if (rq.trustForwarded) {
      const proto = (rq.header("X-Forwarded-Proto") ?? "").split(",")[0].trim();
      if (/^https?$/i.test(proto)) scheme = proto.toLowerCase();
      const fh = (rq.header("X-Forwarded-Host") ?? "").split(",")[0].trim();
      if (fh) host = fh;
    }
    if (!host || !/^[A-Za-z0-9.\-[\]:]+$/.test(host)) host = "localhost";
    const secureSetting = (this.settings(SECURE_COOKIES) ?? "").trim();
    // Secure by default; only plain http on a loopback host (local development) goes without it,
    // unless mateu.auth.bff.secure-cookies says otherwise (false: the explicit development switch)
    const secure = secureSetting ? secureSetting.toLowerCase() === "true" : scheme === "https" || !isLoopback(host);
    return { origin: `${scheme}://${host.toLowerCase()}`, base: rq.base ?? "", secure };
  }

  private redirectUri(site: Site): string {
    const configured = (this.settings(REDIRECT_URI) ?? "").trim();
    return configured || site.origin + site.base + PATH + "/callback";
  }

  private grace(): number {
    const raw = (this.settings(GRACE_SECONDS) ?? "").trim();
    const n = raw ? Number.parseInt(raw, 10) : NaN;
    return Number.isFinite(n) ? Math.max(0, n) : DEFAULT_GRACE_SECONDS;
  }

  private positive(key: string, fallback: number): number {
    const n = Number.parseInt((this.settings(key) ?? "").trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  private noSession(site: Site, error: string): BffAnswer {
    return json(401, { error }, [cookie(COOKIE, "", site, "Strict", 0)]);
  }

  /** One refresh per family at a time (two tabs refreshing at once see one rotation). */
  private async serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const before = this.locks.get(key) ?? Promise.resolve();
    const run = before.then(fn, fn);
    const settled = run.catch(() => undefined);
    this.locks.set(key, settled);
    try {
      return await run;
    } finally {
      if (this.locks.get(key) === settled) this.locks.delete(key);
    }
  }
}
