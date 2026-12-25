# Mateu server-side for TypeScript / Node — design

Status: approved by the owner 2026-12-06 ("el backend en ts también"). v1 implemented in
`backend/typescript` (PR #1398): all 142 conformance cases match the Java goldens exactly
(`KNOWN_GAPS` in `test/conformance.test.ts` is empty and may only stay so). Fourth producer of the wire,
after Java (the reference), .NET (`backend/dotnet`) and Python (`backend/python`). Lives in
`backend/typescript/`.

## 1. What it is (and is not)

Same principle as the other ports: the renderers are backend-agnostic, so the job is **"emit the
same JSON"**, not "port the framework". A Node app declares classes, Mateu serves
`POST …/mateu/v3/sync/{route}` (+ `…/mateu/v3/sse/{route}`) and answers `UIIncrementDto`. The
yardstick is the shared conformance corpus (`conformance/cases`), with the same normaliser rules and
an empty allow-list as the end state.

The engine follows the **Python port** shape (it is the closest idiom: a dynamic language, no
runtime types, decorators/markers instead of annotations): a registry of `@ui` classes, a
reflection-equivalent mapper (class → component tree), a sync handler that dispatches
(app shell, CRUD, wizard, listing, plain view), the error boundary and the route registry / YAML
specs reader.

## 2. Authoring surface: TC39 decorators (stage 3), not a schema library

TypeScript has no runtime types. Two candidates carry a declarative surface anyway:

| | Decorators (TC39 stage 3, no `reflect-metadata`) | A schema library (zod, valibot…) |
|---|---|---|
| Shape of a screen | a **class**, like `@UI` in Java, `[UI]` in C#, `@ui` in Python | a schema object + a separate class/handlers for actions |
| Actions, CRUD, wizard, app shell, menus | methods + class decorators — one place | needs a second vocabulary next to the schema |
| Field type | inferred from the initializer (`"Ada"` → string, `36` → integer, `1.5` → number, `true` → bool, `new Date()`/`LocalDate` → date, an array of rows → grid); declared with a decorator when the value cannot say (`@enumOf(Colour)`, `@integer`, `@listOf(Row)`) | carried by the schema |
| Validation | `@required`, `@min`, `@max`, `@length`, `@pattern` — the same names and the same messages as the ports | the library's own rules (a second set of messages to keep identical) |
| Dependency | none (TypeScript ≥ 5.2 emits them; `Symbol.metadata` polyfilled by Mateu) | a runtime dependency in every app |
| Docs / skills / teaching | one mental model across the four servers | different from the other three |

**Decision: decorators.** They keep ONE mental model across Java/.NET/Python/TS ("a class is a
screen, members are fields, methods are actions"), carry every declarative feature the ports carry
(sections, tabs, stereotypes, actions, CRUD, capability listings, app shell, menus, wizards), need no
runtime dependency, and the docs/AI skills translate one to one. The cost — fields need an
initializer (or a type decorator) because a bare `name!: string` does not exist at runtime — is the
same rule as Python's "fields have a default", and it is checked: a decorated field with no value
and no declared type is a configuration error at registration.

Mechanics: field order is the own-property order of a fresh instance (`useDefineForClassFields`,
the ES2022 default) — declaration order — so undecorated fields are seen too; decorators write into
`context.metadata` (`Symbol.metadata`, polyfilled with `Symbol.for("Symbol.metadata")` by the
package entry, which every app imports before declaring a class). No `experimentalDecorators`, no
`reflect-metadata`.

```ts
import { ui, title, section, required, button, Message } from "@mateu-io/server";

@ui("/person") @title("Person")
class Person {
  @section("Identity") @required name = "Ada";
  age = 36;
  @button() greet() { return Message.info(`Hello ${this.name}`); }
}
```

Fluent component trees (`Text`, `Button`, `MetricCard`, `Card`, layouts…) are plain classes/records
with the wire's member names, as in the ports.

## 3. Packaging and runtime

- npm package **`@mateu-io/server`** (scope `@mateu` free on 2026-12-06; `mateu-ui` — the PyPI name —
  is taken on npm by an older, unrelated-to-this-port package, and `mateu` reads like the web client
  lib `libs/mateu`). One package, subpath exports:
  `@mateu-io/server` (authoring + core), `@mateu-io/server/node` (Node `http`), `/express`, `/fastify`,
  `/hono`, `/fetch` (a Web `Request → Response` handler: Hono, Bun, Deno, workers).
  Framework packages are optional peer dependencies — an app installs only its own.
- ESM only, Node ≥ 22, TypeScript `strict`, `vitest`, `eslint` (typescript-eslint). Runtime
  dependencies: `yaml` (reading `specs/ui`) only.
- Version in lockstep with the Maven release (`3.0.N` → npm `3.0.N`), published by a release job
  that mirrors the PyPI/NuGet ones: only with `NPM_TOKEN` or npm trusted publishing configured.

## 4. Layout

```
backend/typescript/
  scripts/generate-wire.mjs  ← wire DTO types GENERATED from backend/shared/uidl/wire-schema.json
  src/dtos/wire.ts           ← (generated, committed; a test fails when it is stale)
  src/uidl/                  ← public API: decorators, markers, fluent components, Crud/Listing/Wizard, Message, UICommand
  src/core/                  ← registry, mapper (forms, fields, sections, tabs, validation, actions),
                               sync handler (app, crud, listing, wizard, view), errors, routes, yaml
  src/http/                  ← the framework-neutral core: MateuHttp.handle({method, path, headers, body, principal})
  src/adapters/              ← node, express, fastify, hono, fetch (thin)
  test/                      ← vitest: conformance runner + unit tests
```

## 5. HTTP: one neutral handler, thin adapters

`MateuHttp.handle(rq)` → `{status, headers, body}` owns everything the other servers own at the
transport: the routes (`…/mateu/v3/sync/*`, `…/mateu/v3/sse/*`, the renderer page and its assets),
the error boundary (exact texts of the three backends), CORS (OFF unless
`MATEU_CORS_ALLOWED_ORIGINS` / `corsOrigins`), `X-Mateu-Build`, gzip of text assets, the JSON body
guard. An adapter only converts its request/response and hands over the caller identity the host
framework authenticated (`principal`) — Mateu never authenticates (same rule as Java's
`IdentityResolver`: no token decoding, anonymous otherwise).

Serving the page: like the ports, `MATEU_UI=<renderer jar or its static/ folder>` (or the
`ui` option) — the jar is read as a zip with no dependency (Node's `zlib` inflates the entries).

## 6. v1 scope (rows of `reference/parity.md`)

In v1: forms, sections, tabs, zones, field types, stereotypes, validation (both legs), actions +
messages/commands, banners/FABs/KPIs/badges/toolbar, `Crud` (list/detail/edit/new/save/delete,
in-memory search/filter/sort/page) and capability listings, app shell + menu (`@app`,
`@menuItem`, code `AppShell`), wizards, dashboard/welcome archetypes, the route registry with
`specs/ui` (routes.yaml, sources.yaml, YAML pages incl. `actions:`), the security defaults
(strict actions, `eyesOnly`/`readOnlyUnless`/`disabledUnless`, CORS off), error boundary,
`X-Mateu-Build`, gzip, SSE endpoint (a sync answer as one event).

Also in (closing the corpus): routed tabs and subresources, back-link chains, the `__restfetch__` proxy
+ sources.yaml catalogue + environments (the URL-template evaluator is libs/mateu's `expression.ts`,
a pinned copy, so both legs agree; it runs the `source-templates` client corpus), YAML app shells and
`type: UI` mounts, field types, page templates (the layout is the expander's `pageTemplates.ts` /
`pageHeader.ts`, pinned copies, held to the expander's Java goldens), CollectionDetail, the long tail
of fluent components.

Later (follow the parity matrix, one row at a time): the remaining archetypes (GeneralOverview,
Foldout, CalendarPage, TodoList…), the static bundle exporter, MCP + authoring plane + live push, micro frontends,
offline queue / idempotency keys, uploads, presence, observability, PWA/mobile manifest,
the public test harness. The conformance runner lists every case it does not pass yet in
`KNOWN_GAPS` (the TS twin of `KNOWN_DIVERGENCES`, which may only shrink).
