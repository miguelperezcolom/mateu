---
title: "Deploy to production"
description: "Packaging, reverse proxies and paths, response compression, authentication, stateless view models, static bundles on a CDN, CSP and CORS — the checklist for running a Mateu app in production."
---

A Mateu app is an ordinary application of its framework — a Spring Boot jar, a Quarkus app, a
Micronaut or Helidon jar — that also serves the renderer's static assets and the Mateu action
endpoint. Most of production is therefore what you already do for that framework. This page covers
what is specific to Mateu.

## 1. Package

Package exactly as the framework expects. On the Java runtimes the renderer (`mateu-vaadin` or
`mateu-redwood`) is a jar of static assets on the classpath and travels inside your artifact; the
.NET and Python servers do not package it — ship the renderer jar (or its extracted `static/`
folder) next to the app and point `MATEU_UI` at it.

| Runtime | Build | Run |
|---|---|---|
| Spring Boot (MVC / WebFlux) | `mvn package` | `java -jar target/<artifactId>-<version>.jar` |
| Quarkus | `mvn package` (fast-jar) | `java -jar target/quarkus-app/quarkus-run.jar` |
| Micronaut | `mvn package` | `java -jar target/app.jar` |
| Helidon MP | `mvn package` | `java -jar target/<artifactId>.jar` (the Helidon parent drops the version from the name) |
| ASP.NET Core | `dotnet publish -c Release -o out` | `MATEU_UI=mateu-vaadin-<version>.jar dotnet out/<App>.dll` |
| FastAPI | — | `MATEU_UI=mateu-vaadin-<version>.jar uvicorn main:app --host 0.0.0.0 --port 8080` |

Checks before you ship:

- **Pin `mateu.version`** to a release and keep every `io.mateu` artifact on that same version.
- The Mateu **annotation processor ran**: the jar contains one generated controller per `@UI` class
  (`*MateuController`). An app whose processor did not run boots and answers 404 everywhere; Spring
  MVC/WebFlux apps log *"Mateu found no UI to serve"* at startup.
- **Sample mode is off.** A generated YAML-only app turns `mateu.sources.mock` on in its main class
  until your API exists, and a generated static project ships `-Dmateu.bundle.mock=true` in
  `.mvn/maven.config`: both answer every REST source with its `sample:` data. Delete that line of
  the main class (or run with `MATEU_SOURCES_MOCK=false`) and that line of `.mvn/maven.config`
  before building for production.
- **Development mode is off**: no `mateu.dev` / `MATEU_DEV` in the production configuration (see
  [Live reload](/java-user-manual/build/live-reload/)).
- For a multi-module app, the UI modules were compiled with `mateu-annotation-processor-indexer` and are on
  the app's `annotationProcessorPaths` (see [service-owned UI modules](/java-user-manual/real-world/service-owned-ui-modules/)).
- Helidon MP: the app has a `META-INF/beans.xml` and `jersey-media-json-jackson` on the runtime
  classpath — without them every route answers 404 or the UI renders empty.

A container image needs nothing special: a JRE 21 base image and the jar. The starters in
[`starters/`](https://github.com/miguelperezcolom/mateu/tree/master/starters) are a good base.

## 2. Paths, reverse proxies and load balancers

The browser talks to two kinds of URLs:

- the **app's routes** and its **action endpoint**, under the path of the `@UI` mount:
  `@UI("/admin")` serves `/admin/**` and posts actions to `/admin/mateu/v3/…`. Do not use that path to
  decide who may use the UI;
- the renderer's **static assets** under `/assets/**`.

What follows from it:

- Serve the app at the **root of its host** (`https://admin.example.com/`), or under a **path
  prefix**: a servlet context path (`server.servlet.context-path=/crm`, and each framework's
  equivalent) works as it is, and behind a proxy that **strips** the prefix set
  `mateu.public-base-path=/crm` (or trust the proxy's `X-Forwarded-Prefix`:
  `mateu.trust-forwarded-prefix=true`, also spelled `mateu.forwarded-prefix.trusted`). The page is
  then written for `/crm/…` — see [Serving the app under a path prefix](/deploy/under-a-path-prefix/).
- Several Mateu apps behind one host: give each its own prefix (`/crm/`, `/billing/`) and each loads
  its own `/crm/assets/…`, so they may run different Mateu releases. Apps that share the host's
  root (each only its own `@UI` path) all load `/assets/**` from the same place, so they must run the
  **same Mateu release**.
- Long-running actions (`LongTask`, streamed responses) use **server-sent events**. Every event
  stream carries `X-Accel-Buffering: no` and `Cache-Control: no-cache, no-transform`, so nginx's
  default buffering is off for it and nothing compresses it on the way. A proxy that ignores those
  headers still needs buffering turned off for `…/mateu/v3/sse/` (`proxy_buffering off;`). Either
  way, raise the proxy's **read timeout** above your longest silent stretch: a task that sends nothing
  for longer is cut off.
- Sticky sessions are **not** needed — see the next section.

### Compress the responses

Every action answers with JSON, and that JSON compresses well: over Mateu's conformance corpus a
response is about **three times smaller gzipped** (58 KB raw, 20 KB gzip). Mateu ships UI only, so
compression is your server's or your proxy's job — and most frameworks leave it off:

| Runtime | Turn it on |
|---|---|
| Spring Boot (MVC / WebFlux) | `server.compression.enabled=true` (JSON is in the default `server.compression.mime-types`) |
| Quarkus | `quarkus.http.enable-compression=true` |
| Micronaut | on by default (Netty compresses responses above `micronaut.server.netty.compression-threshold`) |
| Helidon MP / anything else | compress at the reverse proxy |

At a proxy, compress `application/json` (nginx: `gzip on; gzip_types application/json;`) but keep
`text/event-stream` **out** of the list: a compressed event stream is held back until a block fills,
which is the buffering the previous point warns about. The renderer's static assets are hashed and
cacheable; compress them there too, or let the CDN do it.

## 3. Stateless view models

Mateu keeps no UI state on the server between requests: the browser sends the component state with
every action, and a routed view model is **instantiated fresh on every request**. That is what makes
any instance able to answer any request, so you can scale horizontally behind a plain load balancer.

Keep it that way:

- Do not register a view model with mutable fields as a **singleton** bean. Leave it a plain class
  (Mateu instantiates it and still injects `@Autowired`/`@Inject` fields), or make the bean
  **prototype**-scoped. A singleton view model shares one user's half-typed form with everybody.
- Keep data in your stores and services, not in static fields of a view model (the in-memory stores
  of the starters and demos are for demos).
- That includes `AutoCrud`/`Crud` subclasses, even when they only hold `final` injected services:
  the orchestrator keeps the request's routing in the instance. Given a shared bean (singleton,
  `@ApplicationScoped`), Mateu builds a fresh instance per request instead and logs a one-time
  warning — container interceptors do not apply to it — so make them plain classes or
  prototype/`@Dependent` beans.

## 4. Authentication and authorization

Mateu is the UI. It helps with security; [your application is responsible for it](/deploy/who-secures-what/).

Mateu does not authenticate users itself; it reads an identity the platform established:

- **Login**: put your identity provider in front of the app — an OIDC-aware gateway, Spring Security,
  Quarkus OIDC…
- **Authorization**: `@EyesOnly`, `@ReadOnlyUnless` and `@DisabledUnless` check roles, groups,
  scopes and permissions of the caller your framework authenticated (see
  [Security](/java-user-manual/advanced/security/)) — never a token Mateu decodes itself.
- **Authenticate in your framework.** Mateu does not authenticate: it takes roles only from the
  principal your framework authenticated (Spring Security resource server, Quarkus OIDC, Micronaut
  Security, MicroProfile JWT) or a `PrincipalResolver` you register. Without one, restricted UI is
  hidden for everyone — see [Security](/java-user-manual/advanced/security/#how-authorization-works).
- A YAML-authored app restricts routes, menu items, actions and components with the same rules —
  see [Permissions in YAML](/define/yaml/permissions/).
- Enforce permissions in your **services** too. Hiding a button is UX; the action method behind it
  must still check who is calling.

## 5. A static bundle on a CDN

Screens that need no server logic can ship as a **static bundle** — `mvn package` with the
`mateu-bundle-maven-plugin`'s `bundle` goal bound (a generated static project has it; the demos put
it behind a `bundle` profile, hence `mvn -Pbundle package` there) — and be served by any CDN or object store with no Mateu backend at runtime. See
[Static bundle](/deploy/static-bundle/) and [100% static UI](/deploy/static-ui/).

For production:

- Serve `index.html` with **no caching** (or a short TTL) and the hashed assets with a long one
  (`Cache-Control: public, max-age=31536000, immutable`).
- Configure the host's **SPA fallback** — every unknown path answers `index.html` — so deep links
  work.
- `staticOnly` (`-Dmateu.bundle.static=true`) fails the build if a route still needs a server: turn
  it on for bundles that have no backend.
- The bundle calls your REST APIs **from the browser**: those APIs need CORS for the CDN's origin,
  and must never receive a secret the browser can read. Use a source in `proxy` mode (served through
  a Mateu backend, which injects `${secret.…}` server-side) for anything that needs a key.
- Re-pointing a bundle to another environment means editing the source catalogue in
  `manifest.json` — no rebuild of the screens — or rebuilding with
  `-Dmateu.bundle.environment=pro` (the `structureHash` does not change).

### Environments and secrets

Keep one `sources.yaml` and one [environment file](/deploy/environments/) per
deployment (`specs/ui/environments/pre.yaml`, `pro.yaml`), and select it with `MATEU_ENVIRONMENT`
(or `-Dmateu.environment`) on the server, `-Dmateu.bundle.environment` for a bundle. Environment
files hold base URLs, URLs, headers and the proxy flag — **never a secret**: write `${secret.X}` and
set `MATEU_SECRET_X` on the server, which resolves it on the proxy leg only. A literal credential
header in an environment file is warned about at startup.

## 6. Content Security Policy

**Mateu sends browser security headers by default** (every backend). This is the default CSP, a baseline that breaks no Mateu feature:

```text
object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```

The other default headers:
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- a `Permissions-Policy` that leaves the camera, microphone and geolocation to the app itself and turns off payment, USB and motion sensors;
- `Cross-Origin-Opener-Policy: same-origin-allow-popups`.

A header your application sets itself wins.

**For production, turn on the strict policy** with `mateu.security-headers.strict-csp=true`:

```text
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:;
font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none';
base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```

Then add the origins your UI uses:

| Property (env `MATEU_SECURITY_HEADERS_<KEY>`) | Default | What it does |
|---|---|---|
| `mateu.security-headers.enabled` | `true` | `false`: none of the headers |
| `mateu.security-headers.strict-csp` | `false` | `true`: the strict policy above |
| `mateu.security-headers.script-src`, `.style-src`, `.connect-src`, `.font-src`, `.img-src`, `.frame-src` | — | Origins added to that directive of the strict policy (space or comma separated) |
| `mateu.security-headers.frame-ancestors` | `'self'` | Who may frame the UI |
| `mateu.security-headers.csp-report-only` | `false` | Send the policy as `Content-Security-Policy-Report-Only` |
| `mateu.security-headers.content-security-policy` | — | Replaces the policy whole; blank: no CSP |
| `mateu.security-headers.permissions-policy`, `.referrer-policy`, `.content-type-options`, `.cross-origin-opener-policy` | as above | That header's value; blank: not sent |
| `mateu.security-headers.frame-options`, `.cross-origin-resource-policy` | not sent | `X-Frame-Options` / `Cross-Origin-Resource-Policy`. `frame-ancestors` already covers framing. A same-site CORP would block assets a federated shell on another site loads |

TypeScript takes the same keys in `securityHeaders`, Python in `add_mateu(..., security_headers={...})`, and .NET in `MateuOptions.SecurityHeaders`.

What a UI may need to add:

- `script-src 'self'` plus the CDN of your identity provider's JS adapter if you use one (Keycloak).
- **No `'unsafe-eval'`**: client-side expressions — `${…}` in labels, rules, `@Disabled(expression)`,
  visibility rules — run in Mateu's own sandboxed evaluator. Only a page that opts into RunJS
  (`<meta name="mateu-allow-run-js" content="true">`) needs `'unsafe-eval'`, and only that page.
- `style-src 'self' 'unsafe-inline'` — web components set inline styles.
- `connect-src 'self'` plus every REST API your screens call directly (`@RestOptions`,
  `@RestListing`, sources in direct mode).
- The **Redwood** renderer loads Oracle JET from Oracle's CDN (`https://static.oracle.com`): allow it
  in `script-src`, `style-src`, `font-src` and `img-src`.
- `img-src data:` if you use `@UploadableImage`, `@Signature` or `@PhotoCapture` (their values are
  data URIs).
- `manifest-src 'self'` and `worker-src 'self'`: every UI is an
  [installable app](/deploy/install-as-app/) with a web app manifest and a service worker
  (`mateu.pwa.enabled=false` turns that off).

Start in `Content-Security-Policy-Report-Only` mode and tighten from the reports.

## 7. CORS

A browser only needs CORS when the page and the backend are on **different origins** — a static
bundle on a CDN calling your APIs, a renderer served separately from its backend, a micro-frontend
embedded in another product. A Mateu app served by its own backend (the normal case) needs none.

CORS is **off by default** on every adapter (Spring MVC, WebFlux, Quarkus, Micronaut, Helidon): only
same-origin pages may call the Mateu endpoints. Allow the exact origins you need:

```properties
mateu.cors.allowed-origins=https://app.example.com,https://cdn.example.com
# only if the browser must send cookies / Authorization with a credentialed request
mateu.cors.allow-credentials=true
```

`*` is refused together with credentials. On Micronaut, a server bound to localhost also refuses
non-localhost origins unless `micronaut.server.cors.localhost-pass-through=true`. .NET: configure
ASP.NET Core's CORS middleware for the Mateu endpoints; Python: `add_mateu(app, cors_origins=[...])`.

The runtime bundle (`GET /mateu/v3/bundle`) is **off** unless `mateu.bundle.endpoint.enabled=true`: it
renders every screen for anonymous callers, so keep it off unless something consumes it.

The MCP endpoint (`POST /mateu/mcp`) is likewise **off** unless `mateu.mcp.enabled=true` — turn it on
only where an agent should operate the app, behind the same authentication as the UI.

## 8. Before go-live

- [ ] The application asks for a sign-in: [the two-step check](/deploy/sign-in/#check-your-application-in-a-minute) passes on every UI, there is a role on every class a request can open, and services check permissions. Mateu is the UI. It helps with security; [your application is responsible for it](/deploy/who-secures-what/).
- [ ] `mateu.version` pinned to a release; all `io.mateu` artifacts on it
- [ ] Generated controllers present in the artifact; every menu entry loads
- [ ] Served at the host root, or `@UI` path + `/assets/**` both routed to the backend, or under a prefix (context path, or `X-Forwarded-Prefix` with `mateu.forwarded-prefix.trusted=true`)
- [ ] Proxy read timeout above your longest silent stretch of a stream (if you use long-running actions)
- [ ] JSON responses compressed by the server or the proxy (`server.compression.enabled=true` on Spring Boot)
- [ ] No singleton view model with mutable fields
- [ ] CSP set (report-only first), CORS limited to the origins you need
- [ ] Static bundle: SPA fallback, cache headers, `staticOnly` on, no secrets in direct sources
- [ ] Runtime bundle endpoint off (`mateu.bundle.endpoint.enabled` unset) unless something consumes it
- [ ] Sample mode off (`mateu.sources.mock`, `-Dmateu.bundle.mock`) and development mode off (`mateu.dev`)
