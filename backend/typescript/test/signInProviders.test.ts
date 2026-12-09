// Sign-in providers: conformance/client/sign-in.json (settings → the manifest's `auth` block and the
// page's <meta name="mateu-auth">) byte for byte as Java (the reference), .NET and Python.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { authBlock, configureSignIn, envName, signInMeta, withSignInMeta, type SignInSupplied } from "../src/core/signInProviders.js";

const CORPUS = resolve(dirname(fileURLToPath(import.meta.url)), "../../../conformance/client/sign-in.json");

interface Case {
  name: string;
  settings: Record<string, string>;
  code?: SignInSupplied;
  auth: unknown;
  meta: string | null;
  warnings: number;
}

const cases = (JSON.parse(readFileSync(CORPUS, "utf8")) as { cases: Case[] }).cases;

describe("conformance/client/sign-in.json", () => {
  test.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    // the settings arrive as environment variables in this port
    const env = Object.fromEntries(Object.entries(c.settings).map(([k, v]) => [envName(k), v]));
    const warnings: string[] = [];
    const auth = authBlock((key) => env[envName(key)], c.code ?? {}, undefined, (w) => warnings.push(w));
    expect(auth === undefined ? null : JSON.stringify(auth)).toBe(c.auth === null ? null : JSON.stringify(c.auth));
    expect(signInMeta(auth) ?? null).toBe(c.meta);
    expect(warnings.length, warnings.join("\n")).toBe(c.warnings);
  });
});

const TEMPLATE = "<html><head><title>T</title></head><body></body></html>";

describe("the served page", () => {
  afterEach(() => {
    delete process.env["MATEU_AUTH_PROVIDERS"];
    configureSignIn({});
  });

  test("carries the web providers", () => {
    process.env["MATEU_AUTH_PROVIDERS"] = "github";
    expect(withSignInMeta(TEMPLATE)).toContain(
      '<meta name="mateu-auth" content="{&quot;loginOnStart&quot;:true,&quot;providers&quot;:' +
        "[{&quot;id&quot;:&quot;github&quot;,&quot;type&quot;:&quot;redirect&quot;," +
        "&quot;label&quot;:&quot;GitHub&quot;,&quot;icon&quot;:&quot;github&quot;," +
        "&quot;url&quot;:&quot;/oauth2/authorization/github&quot;," +
        '&quot;platforms&quot;:[&quot;web&quot;]}]}"></head>',
    );
    delete process.env["MATEU_AUTH_PROVIDERS"];
    expect(withSignInMeta(TEMPLATE)).toBe(TEMPLATE);
  });

  test("code-declared providers reach it; a native-only one does not", () => {
    configureSignIn({ providers: [{ id: "google", clientId: "x.apps.googleusercontent.com" }] });
    expect(withSignInMeta(TEMPLATE)).toBe(TEMPLATE);
    configureSignIn({ providers: [{ id: "acme", url: "/login" }], loginOnStart: false });
    expect(withSignInMeta(TEMPLATE)).toContain("&quot;loginOnStart&quot;:false");
  });
});
